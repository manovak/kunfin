import { ClearQuery } from "@/components/clear-query";
import { colorOf } from "@/components/company-tile";
import { DialogButton, DialogDone, LockedButton } from "@/components/dialog";
import { ConfirmButton } from "@/components/form-parts";
import { CheckIcon, PlusIcon } from "@/components/icons";
import { requireOwnerOf } from "@/lib/auth";
import { isDemo } from "@/lib/demo";
import { messages } from "@/lib/i18n";
import { formatDate, todayIso } from "@/lib/i18n/locale";
import { daysLeft } from "@/lib/invites";
import { isRole, type Role } from "@/lib/roles";
import { ownedCompanyIds } from "@/lib/data/companies";
import { directory as listDirectory, openInvites as listOpenInvites, rolesInOwned } from "@/lib/data/people";
import type { Json } from "@/lib/db/types";
import { listOrganizations, logoSrc, shownName } from "@/lib/organization";
import {
  buttonClass,
  cardClass,
  errorTextClass,
  noteClass,
  sectionTitleClass,
  settingLabelAboveClass,
  settingRowClass,
  smallButtonClass,
  roleTagClass,
  statusTagClass,
  textLinkClass,
} from "@/lib/ui";
import { SettingsTitle } from "../menu";
import { cancelInvite, newInviteLink, newSignInLink, removeMember, setAdmin, type RoleError } from "./actions";
import { AccessGrid } from "./access-grid";
import { CopyNewLink, InviteDialog } from "./invite-dialog";
import { TurnOffTheirTwoStep } from "./two-step-off";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.settings.sections.members);

// What each role can do: [the line's key, administrator, owner, editor, viewer].
const MATRIX = [
  ["see", 1, 1, 1, 1],
  ["work", 1, 1, 1, 0],
  ["supplier", 1, 1, 1, 0],
  ["properties", 1, 1, 0, 0],
  ["settings", 1, 1, 0, 0],
  ["people", 1, 1, 0, 0],
  ["companies", 1, 0, 0, 0],
  ["admins", 1, 0, 0, 0],
  ["own", 1, 1, 1, 1],
] as const;
const COLUMNS = ["admin", "owner", "editor", "viewer"] as const;
const ERRORS: RoleError[] = ["notAllowed", "lastAdmin", "failed"];

// An invite's roles column ([{organization_id, role}], written by create_invitation), the well-formed entries.
function inviteRoles(roles: Json): { organization_id: string; role: Role }[] {
  if (!Array.isArray(roles)) return [];
  return roles.flatMap((r) =>
    r && typeof r === "object" && !Array.isArray(r) && typeof r.organization_id === "string" && isRole(r.role) ? [{ organization_id: r.organization_id, role: r.role }] : [],
  );
}

// Members (owners and administrators, round 21): the administrators, then who has access to what (the companies you
// own across, a role per cell that saves at once), with what each role can do in a window. An administrator's "…" on a
// person makes or unmakes an administrator, or removes them from kunfin.
export default async function MembersPage({ searchParams }: PageProps<"/settings/members">) {
  const member = await requireOwnerOf();
  const demo = isDemo(); // people stay as the demo made them (lib/data refuses these too)
  const { settings: t, common } = messages(member.locale);
  const m = t.members;
  const { error: failed, at } = await searchParams;
  const actor = { userId: member.id };
  const [listed, all, owned, open, roleRows] = await Promise.all([
    listDirectory(actor),
    listOrganizations(), // A–Z; archived ones are not in the grid
    ownedCompanyIds(actor), // an administrator: every company
    listOpenInvites(actor), // all for an administrator, else those to companies you own
    rolesInOwned(actor),
  ]);
  const directory = { data: listed.map((p) => ({ ...p, last_active: p.last_active?.toISOString() ?? null })) };
  const invitations = {
    data: open.map((i) => ({ ...i, roles: i.roles as unknown as Json, created_at: i.created_at.toISOString(), expires_at: i.expires_at.toISOString() })),
  };
  const names = new Map(directory.data.map((p) => [p.user_id, p.display_name || p.email]));
  const orgName = new Map(all.map((o) => [o.id, shownName(o) || "—"]));
  const ownIds = new Set(owned);
  const companies = all
    .filter((o) => !o.archived_at && (member.isAdmin || ownIds.has(o.id)))
    .map((o) => ({ id: o.id, name: shownName(o) || "—", logo: logoSrc({ slug: o.slug, logoPath: o.logo_path }), color: colorOf(all, o.id) }));
  const roles: Record<string, Record<string, Role>> = {};
  for (const r of roleRows) if (isRole(r.role)) (roles[r.user_id] ??= {})[r.organization_id] = r.role;

  const seen = (at: string | null) => (at ? m.lastActive.replace("{date}", formatDate(member.locale, todayIso(new Date(at)))) : m.neverActive);
  const nameOf = (p: { user_id: string; display_name: string; email: string }) =>
    p.user_id === member.id ? m.you.replace("{name}", p.display_name || p.email) : p.display_name || p.email;
  // A person's roles in words, for their Edit: "Owner in Adria Homes · Editor in Nordic Flats".
  const rolesInWords = (id: string) =>
    companies
      .filter((c) => roles[id]?.[c.id])
      .map((c) => m.rolesRow.in.replace("{role}", t.roles[roles[id][c.id]]).replace("{company}", c.name))
      .join(" · ");
  // An administrator's Edit on someone else (docs/ui.md, One Edit per item): a settings list (Administrator with Make or
  // Remove, which asks first; their roles in words; Password with Copy sign-in link), Remove user bottom left (asks
  // first) and Done; nothing to save.
  const more = (p: { user_id: string; display_name: string; email: string; is_admin: boolean; two_step: boolean }) =>
    member.isAdmin && p.user_id !== member.id ? (
      demo ? (
        <LockedButton label={common.edit} className={smallButtonClass} />
      ) : (
      <DialogButton
        label={common.edit}
        ariaLabel={m.editPerson.replace("{name}", nameOf(p))}
        buttonClassName={smallButtonClass}
        title={nameOf(p)}
        subtitle={p.email}
        width="max-w-md"
        remove={{ action: removeMember.bind(null, p.user_id), question: m.removeConfirm.replace("{name}", nameOf(p)), label: m.removeMember }}
      >
        <div className="flex flex-col">
          <div className={settingRowClass}>
            <span className={settingLabelAboveClass}>{m.adminRow.label}</span>
            <span className="min-w-0 flex-1 basis-48">
              <span className="font-semibold">{p.is_admin ? m.adminRow.yes : m.adminRow.no}</span>
              <span className="block text-sm text-muted">{m.adminRow.hint}</span>
            </span>
            {/* Asks first: it gives or takes away everything in every company. */}
            <form action={setAdmin.bind(null, p.user_id, !p.is_admin)}>
              <ConfirmButton
                question={(p.is_admin ? m.unmakeAdminConfirm : m.makeAdminConfirm).replace("{name}", nameOf(p))}
                className={smallButtonClass}
                answer={p.is_admin ? undefined : m.makeAdmin}
                tone={p.is_admin ? "danger" : "main"}
              >
                {p.is_admin ? m.unmakeAdmin : m.makeAdmin}
              </ConfirmButton>
            </form>
          </div>
          {!p.is_admin && (
            <div className={settingRowClass}>
              <span className={settingLabelAboveClass}>{m.rolesRow.label}</span>
              <span className="min-w-0 flex-1 basis-48">
                <span className="text-sm">{rolesInWords(p.user_id) || m.rolesRow.none}</span>
                <span className="block text-sm text-muted">{m.rolesRow.hint}</span>
              </span>
            </div>
          )}
          {/* Forgot their password: a one-time link to choose a new one, made and copied in one press (app/reset). */}
          <div className={settingRowClass}>
            <span className={settingLabelAboveClass}>{m.signIn.label}</span>
            <span className="min-w-0 flex-1 basis-48">
              <span className="font-semibold">{m.signIn.title}</span>
              <span className="block text-sm text-muted">{m.signIn.hint}</span>
            </span>
            <CopyNewLink make={newSignInLink.bind(null, p.user_id)} label={m.signIn.copy} copiedLabel={m.copied} failedLabel={m.signIn.failed} />
          </div>
          {/* Lost their phone and backup codes: turn their two-step sign-in off (their password then gets them in). */}
          <div className={settingRowClass}>
            <span className={settingLabelAboveClass}>{m.twoStep.label}</span>
            <span className="min-w-0 flex-1 basis-48">
              <span className="font-semibold">{p.two_step ? m.twoStep.on : m.twoStep.off}</span>
              <span className="block text-sm text-muted">{p.two_step ? m.twoStep.onHint : m.twoStep.offHint}</span>
            </span>
            {p.two_step && <TurnOffTheirTwoStep t={t} m={m} cancel={common.cancel} userId={p.user_id} name={nameOf(p)} />}
          </div>
        </div>
        <DialogDone done={m.done} />
      </DialogButton>
      )
    ) : null;

  // A refused change (administrator, Remove user): its reason in that person's line, or at the top when it names none.
  const outcome = typeof failed === "string" && ERRORS.includes(failed as RoleError) ? m.errors[failed as RoleError] : null;
  const failedAt = outcome && directory.data.some((p) => p.user_id === at) ? at : null;
  const outcomeOf = (id: string) => (failedAt === id ? (outcome ?? undefined) : undefined);

  const admins = directory.data.filter((p) => p.is_admin);
  const people = directory.data
    .filter((p) => !p.is_admin)
    .map((p) => ({ id: p.user_id, name: nameOf(p), email: p.email, seen: seen(p.last_active), more: more(p), error: outcomeOf(p.user_id) }));

  const rolesWindow = (
    <DialogButton label={m.rolesLink} buttonClassName={`${textLinkClass} self-start text-sm`} title={m.rolesTitle} subtitle={m.rolesHint} width="max-w-3xl">
      <div className="flex flex-col gap-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {COLUMNS.map((role) => (
            <div key={role} className="flex flex-col items-start gap-1.5 rounded-2xl bg-surface-2 px-4 py-2.5">
              <span className={roleTagClass(role)}>{t.roles[role]}</span>
              <span className="text-sm text-muted">{t.roleHelp[role]}</span>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">{m.rolesTitle}</span>
                </th>
                {COLUMNS.map((role) => (
                  <th key={role} scope="col" className="px-1.5 py-2 text-center text-sm font-normal text-muted">
                    {t.roles[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX.map(([key, ...cells]) => (
                <tr key={key} className="border-t border-rule">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">
                    {m.matrix[key]}
                  </th>
                  {cells.map((yes, i) => (
                    <td key={COLUMNS[i]} className="text-center text-brand">
                      {yes ? (
                        <span role="img" aria-label={m.matrixYes} className="inline-flex">
                          <CheckIcon />
                        </span>
                      ) : (
                        <span role="img" aria-label={m.matrixNo} className="text-faint">
                          —
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </DialogButton>
  );

  return (
    <div className="flex flex-col gap-5">
      <SettingsTitle t={t} section="members" />
      {/* One column, wider than My account's so the grid fits four companies before it scrolls. */}
      <div className="flex max-w-6xl flex-col gap-5">
        {demo && <p className={noteClass}>{common.demo.people}</p>}
        {outcome && <ClearQuery />}
        {outcome && !failedAt && (
          <p role="alert" className={errorTextClass}>
            {outcome}
          </p>
        )}
        <section aria-labelledby="admins" className={`${cardClass} gap-1`}>
          <div className="flex flex-col gap-0.5">
            <h2 id="admins" className={sectionTitleClass}>
              {m.adminsTitle}
            </h2>
            <p className="text-sm text-muted">{m.adminsHint}</p>
          </div>
          {/* No Administrator tag: the card says it. Last active on the right, then a slot as wide as Edit on every line
              (empty on yours), so the dates line up; on a phone the date goes under the email. */}
          <ul>
            {admins.map((p) => (
              <li key={p.user_id} className={settingRowClass}>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold wrap-anywhere">{nameOf(p)}</span>
                  <span className="block text-sm text-muted wrap-anywhere">{p.email}</span>
                </span>
                <span className="order-last w-full text-xs text-muted sm:order-none sm:w-auto">{seen(p.last_active)}</span>
                <span className="flex w-20 justify-end">{more(p)}</span>
                {outcomeOf(p.user_id) && (
                  <p role="alert" className={`${errorTextClass} order-last w-full`}>
                    {outcomeOf(p.user_id)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="access" className={cardClass}>
          <AccessGrid
            t={t}
            common={common}
            companies={companies}
            people={people}
            roles={roles}
            locked={demo}
            header={
              <span className="flex flex-col">
                <h2 id="access" className={sectionTitleClass}>
                  {m.accessTitle}
                </h2>
                {rolesWindow}
              </span>
            }
            action={
              demo ? (
                <LockedButton
                  label={
                    <>
                      <PlusIcon />
                      {m.invite}
                    </>
                  }
                  className={`${buttonClass} inline-flex items-center gap-2`}
                />
              ) : (
                <InviteDialog t={t} common={common} companies={companies} canInviteAdmin={member.isAdmin} />
              )
            }
          />
          <p className="text-sm text-muted">{m.rule}</p>
        </section>
        {invitations.data.length > 0 && (
          <section aria-labelledby="waiting" className={`${cardClass} gap-1`}>
            <div className="flex flex-col gap-0.5">
              <h2 id="waiting" className={sectionTitleClass}>
                {m.waitingTitle}
              </h2>
              <p className="text-sm text-muted">{m.waitingHint}</p>
            </div>
            <ul>
              {invitations.data.map((invite) => {
                const left = daysLeft(invite.expires_at);
                return (
                  <li key={invite.id} className={settingRowClass}>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold break-all">{invite.email}</span>
                        <span className={statusTagClass(left > 0 ? "connected" : "ended")}>{left > 0 ? m.daysLeft.replace("{n}", String(left)) : m.ranOut}</span>
                      </span>
                      <span className="text-sm text-muted">
                        {m.invitedBy
                          .replace("{name}", (invite.invited_by && names.get(invite.invited_by)) || "—")
                          .replace("{date}", formatDate(member.locale, todayIso(new Date(invite.created_at))))}
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        {invite.is_admin ? (
                          <span className={roleTagClass("admin")}>{t.roles.admin}</span>
                        ) : (
                          inviteRoles(invite.roles).map((r) => (
                            <span key={r.organization_id} className={roleTagClass(r.role)}>
                              {orgName.get(r.organization_id) ?? "—"} · {t.roles[r.role]}
                            </span>
                          ))
                        )}
                      </span>
                    </span>
                    <span className="flex gap-2">
                      <CopyNewLink make={newInviteLink.bind(null, invite.id)} label={m.copyNew} copiedLabel={m.copied} failedLabel={m.newLinkFailed} />
                      <form action={cancelInvite.bind(null, invite.id)}>
                        <ConfirmButton
                          question={m.cancelInviteConfirm.replace("{email}", invite.email)}
                          className={smallButtonClass}
                          answer={m.cancelInviteAnswer}
                          dismiss={m.keepInvite}
                        >
                          {m.cancelInvite}
                        </ConfirmButton>
                      </form>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
