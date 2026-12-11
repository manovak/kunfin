"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { CompanyTile } from "@/components/company-tile";
import { EmptyState } from "@/components/empty-state";
import { SelectBox } from "@/components/form-parts";
import { CheckIcon } from "@/components/icons";
import type { Messages } from "@/lib/i18n/en";
import type { Role } from "@/lib/roles";
import { buttonRowClass, confirmDialogClass, dangerButtonClass, errorTextClass, okTextClass, roleSelectClass, secondaryButtonClass } from "@/lib/ui";
import { setRole, type RoleError } from "./actions";

type T = Messages["settings"];
// error: why a change to this person was just refused (Settings → Members shows it in their line).
type Person = { id: string; name: string; email: string; seen: string; more: ReactNode; error?: string };
// logo and color: its tile (CompanyTile), on a phone's line per company.
type Company = { id: string; name: string; logo: string | null; color: string };

const ROLE_ORDER = ["owner", "editor", "viewer"] as const;
// How much a role may do, to tell a lower one (asks first) from a higher one (saves at once).
const RANK: Record<string, number> = { owner: 3, editor: 2, viewer: 1, "": 0 };

// Who has access to what: people down, companies across, a role picker in each cell that saves at once ("Saved", or
// why not); taking access away or lowering a role asks first. From sm a table (the person column stays in view while it
// scrolls); on a phone a card per person, a line per company. roles: each person's role per company id. action: the
// card's button (+ Invite).
export function AccessGrid({ t, common, companies, people, roles, header, action, locked = false }: {
  t: T;
  common: Messages["common"];
  companies: Company[];
  people: Person[];
  roles: Record<string, Record<string, Role>>;
  header: ReactNode;
  action: ReactNode;
  locked?: boolean; // the demo: roles shown, not changed
}) {
  const m = t.members;
  const [shown, setShown] = useState(roles);
  const [status, setStatus] = useState<"idle" | "saved" | RoleError>("idle");
  const [asking, setAsking] = useState<{ person: Person; company: Company; role: string } | null>(null);
  const [, startSaving] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  const save = (person: Person, companyId: string, role: string) => {
    const before = shown;
    const next = { ...shown, [person.id]: { ...shown[person.id] } };
    if (role === "") delete next[person.id][companyId];
    else next[person.id][companyId] = role as Role;
    setShown(next);
    startSaving(async () => {
      const { error } = await setRole(companyId, person.id, role);
      setStatus(error ?? "saved");
      if (error) setShown(before);
    });
  };

  const picker = (person: Person, company: Company) => {
    const role = (shown[person.id]?.[company.id] as Role | undefined) ?? "";
    return (
      <SelectBox
        aria-label={`${person.name}: ${company.name}`}
        value={role}
        disabled={locked}
        onChange={(event) => {
          const next = event.target.value;
          if (RANK[next] < RANK[role]) {
            setAsking({ person, company, role: next });
            dialog.current?.showModal();
          } else save(person, company.id, next);
        }}
        className={`${roleSelectClass(role)} disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <option value="">{m.noAccess}</option>
        {ROLE_ORDER.map((r) => (
          <option key={r} value={r}>
            {t.roles[r]}
          </option>
        ))}
      </SelectBox>
    );
  };
  const error = (person: Person) =>
    person.error && (
      <span role="alert" className={`${errorTextClass} block`}>
        {person.error}
      </span>
    );
  const question =
    asking &&
    (asking.role === ""
      ? m.removeAccess.replace("{name}", asking.person.name).replace("{company}", asking.company.name)
      : m.lowerRole
          .replace("{name}", asking.person.name)
          .replace("{role}", t.roles[asking.role as Role])
          .replace("{company}", asking.company.name));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        {header}
        <div className="flex flex-wrap items-center gap-3">
          {/* Out of the row while empty (empty:absolute), so no gap before + Invite; still on the page, so "Saved" is read out. */}
          <p role="status" className={`empty:absolute ${status === "idle" || status === "saved" ? `${okTextClass} flex min-h-10 items-center gap-1.5` : errorTextClass}`}>
            {status === "saved" && (
              <>
                <CheckIcon />
                {common.saved}
              </>
            )}
            {status !== "idle" && status !== "saved" && m.errors[status]}
          </p>
          {action}
        </div>
      </div>
      {people.length === 0 ? (
        <EmptyState text={m.emptyTitle} hint={m.emptyHint} />
      ) : (
        <>
          {/* A phone: a card per person, a line per company (its tile, its name, its picker), Edit at the foot. */}
          <ul className="sm:hidden">
            {people.map((person) => (
              <li key={person.id} className="flex flex-col gap-2 border-t border-line py-4 first:border-t-0 first:pt-0">
                <span className="flex flex-col">
                  <span className="font-semibold wrap-anywhere">{person.name}</span>
                  <span className="text-sm text-muted wrap-anywhere">{person.email}</span>
                  <span className="text-xs text-muted">{person.seen}</span>
                  {error(person)}
                </span>
                <span className="flex flex-col">
                  {companies.map((company) => (
                    <span key={company.id} className="flex min-h-11 items-center gap-2.5">
                      <CompanyTile name={company.name} logo={company.logo} color={company.color} className="size-7 rounded-lg text-xs" />
                      <span className="min-w-0 flex-1 text-sm wrap-anywhere">{company.name}</span>
                      {picker(person, company)}
                    </span>
                  ))}
                </span>
                {person.more && <span className="flex justify-end">{person.more}</span>}
              </li>
            ))}
          </ul>
          {/* From sm the table; relative, so its screen-reader text stays inside the scroll box instead of widening the page. */}
          <div className="relative overflow-x-auto max-sm:hidden">
            <table className="border-collapse">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="sticky left-0 z-10 bg-surface py-2.5 pr-6 text-left text-sm font-normal text-muted">
                    {m.person}
                  </th>
                  {companies.map((c) => (
                    <th key={c.id} scope="col" className="py-2.5 pr-1.5 pl-5.5 text-left align-bottom text-sm font-normal text-muted">
                      <span className="block w-30">{c.name}</span>
                    </th>
                  ))}
                  <th scope="col">
                    <span className="sr-only">{common.edit}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.id} className="border-b border-rule last:border-b-0">
                    <td className="sticky left-0 z-10 bg-surface py-3 pr-6">
                      <span className="block w-56 font-semibold wrap-anywhere">{person.name}</span>
                      <span className="block w-56 text-sm text-muted wrap-anywhere">{person.email}</span>
                      <span className="block w-56 text-xs text-muted">{person.seen}</span>
                      <span className="block w-56">{error(person)}</span>
                    </td>
                    {companies.map((company) => (
                      <td key={company.id} className="px-1.5 py-3">
                        {picker(person, company)}
                      </td>
                    ))}
                    <td className="py-3 pr-1 pl-1">{person.more}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <dialog ref={dialog} className={confirmDialogClass} onClose={() => setAsking(null)}>
        <p className="font-semibold">{question}</p>
        <div className={`${buttonRowClass} mt-4`}>
          <button type="button" className={secondaryButtonClass} onClick={() => dialog.current?.close()}>
            {common.cancel}
          </button>
          <button
            type="button"
            className={dangerButtonClass}
            onClick={() => {
              if (asking) save(asking.person, asking.company.id, asking.role);
              dialog.current?.close();
            }}
          >
            {asking?.role === "" ? common.remove : m.lowerAnswer}
          </button>
        </div>
      </dialog>
    </>
  );
}
