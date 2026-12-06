import Link from "next/link";
import { markRentPaid } from "@/app/(app)/properties/[id]/housing/actions";
import { markRentReceived } from "@/app/(app)/properties/[id]/lease/actions";
import { completeReminder } from "@/app/(app)/reminders/actions";
import { ReminderDialog, type ReminderProperty } from "@/app/(app)/reminders/reminder-form";
import { ArrowUpIcon, BanknoteIcon, BellIcon, CheckIcon, DatabaseIcon, HomeIcon, KeyIcon, PlusIcon, ReceiptIcon, ShieldIcon, UserIcon, WalletIcon } from "@/components/icons";
import { attentionTone, daysUntil, soonestFirst, type AttentionItem } from "@/lib/attention";
import type { Member } from "@/lib/auth";
import type { Messages } from "@/lib/i18n/en";
import { formatDate, formatMoney, type Locale } from "@/lib/i18n/locale";
import { canEditReminder } from "@/lib/reminders";
import { attentionRowClass, buttonClass, cardHeaderClass, chipButtonClass, highlightRowClass, rowClass, sectionTitleClass } from "@/lib/ui";
import { REPEATS } from "@/lib/validate";
import { EmptyState } from "@/components/empty-state";
import { FitList } from "@/components/fit-list";

// What every row needs: the viewer (who may edit which reminder), today, property names, and the properties a
// reminder can be for ([id, "Street, City", its extras], for its dialog); extraNames: the name of any extra a reminder
// can be for, by id (lib/extras.ts extraNamesOf), one archived or unlinked since too.
export type AttentionContext = {
  locale: Locale;
  t: Messages["reminders"];
  today: string;
  member: Pick<Member, "id" | "role">;
  propertyNames: Map<string, string>;
  properties: ReminderProperty[];
  extraNames: Map<string, string>;
};

const ICONS = { reminder: BellIcon, insurance: ShieldIcon, leaseStart: HomeIcon, leaseEnd: KeyIcon, rentChange: ArrowUpIcon, depositReturn: WalletIcon, depositUnpaid: WalletIcon, homeRentDue: BanknoteIcon, tenantRent: BanknoteIcon, backupDue: DatabaseIcon, tenantReview: UserIcon };

// Title; where it links to (the tab the item comes from; a reminder opens its Edit dialog instead);
// the property; and one extra detail (how a reminder repeats, the insurer, or the tenants).
export function describe(item: AttentionItem, c: AttentionContext) {
  const { t } = c;
  const property = item.propertyId ? (c.propertyNames.get(item.propertyId) ?? null) : t.allProperties;
  switch (item.kind) {
    case "reminder": {
      // One for an extra of the property names it after the property ("Ilica 5, Zagreb · Parking 1").
      const extraId = item.reminder.extra_id;
      const extra = extraId ? c.extraNames.get(extraId) : undefined;
      const repeat = REPEATS.find((r) => r === item.reminder.repeat);
      // A fixed cost's own reminder links to Bills, where it is changed with its cost; a maintenance entry's to
      // Maintenance, where it is changed with its entry.
      // A contract's end links to its utility (Tenant bills sends on to Bills & utilities where that is the tab) or fixed cost.
      const tab = item.reminder.contract_id
        ? "bills"
        : item.reminder.maintenance_id
          ? "maintenance"
          : item.reminder.provider_id
            ? item.reminder.provider?.utility_id
              ? "tenant-bills"
              : "bills"
            : null;
      const ownHref = tab && item.propertyId ? `/properties/${item.propertyId}/${tab}` : null;
      return { title: item.reminder.title, href: ownHref, property: extra ? join([property, extra]) : property, extra: repeat ? t.every[repeat] : null };
    }
    case "insurance":
      return { title: t.kinds.insurance, href: `/properties/${item.propertyId}/insurance`, property, extra: item.insurer };
    case "leaseStart":
      return { title: t.kinds.leaseStart, href: `/properties/${item.propertyId}/lease`, property, extra: item.tenants || null };
    case "leaseEnd":
      return { title: t.kinds.leaseEnd, href: `/properties/${item.propertyId}/lease`, property, extra: item.tenants || null };
    case "rentChange":
      return { title: t.kinds.rentChange.replace("{amount}", formatMoney(c.locale, item.amountCents, item.currency)), href: `/properties/${item.propertyId}/lease`, property, extra: null };
    case "depositUnpaid":
      return { title: t.kinds.depositUnpaid, href: `/properties/${item.propertyId}/lease`, property, extra: item.tenants || null };
    case "depositReturn": // the ended lease's own page, where the return is recorded
      return { title: t.kinds.depositReturn, href: `/properties/${item.propertyId}/lease/${item.leaseId}`, property, extra: item.tenants || null };
    case "homeRentDue": {
      // A rented home's rent, from Housing; a rented extra's from its card on the Extras tab, named after the property
      // ("Storgatan 12, Solna · Storage") as an extra's reminders are.
      const title = t.kinds.homeRent.replace("{amount}", formatMoney(c.locale, item.amountCents, item.currency));
      if (!item.extraId) return { title, href: `/properties/${item.propertyId}/housing`, property, extra: null };
      return { title, href: `/properties/${item.propertyId}/extras#extra-${item.extraId}`, property: join([property, c.extraNames.get(item.extraId)]), extra: null };
    }
    case "backupDue": // administrators: the whole app's backup, made in Settings → Backup & Export
      return { title: t.kinds.backup, href: "/settings/data", property: null, extra: t.kinds.backupHint };
    case "tenantReview": // administrators: remove or keep a former tenant's data (their own window), in Settings → Backup & Export
      return { title: t.kinds.tenantReview, href: `/settings/data?review=${item.tenantId}`, property, extra: t.kinds.tenantReviewOf.replace("{name}", item.tenantName).replace("{date}", formatDate(c.locale, item.left)) };
    case "tenantRent": // a tenant's rent, from Lease & rent
      return { title: t.kinds.tenantRent.replace("{tenants}", item.tenants), href: `/properties/${item.propertyId}/lease`, property, extra: formatMoney(c.locale, item.amountCents, item.currency) };
  }
}

const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

function Title({ text, href, className }: { text: string; href: string | null; className: string }) {
  return href ? (
    <Link href={href} className={`${className} underline-offset-2 hover:underline`}>
      {text}
    </Link>
  ) : (
    <span className={className}>{text}</span>
  );
}

// A line's label: "Today", or "Overdue" once late; nothing otherwise (its colour already tells how soon).
function label(date: string, c: AttentionContext) {
  const days = daysUntil(date, c.today);
  return days < 0 ? c.t.overdue : days === 0 ? c.t.today : null;
}

// A line of the Dashboard's Needs attention card: the date, a plain icon, the title and its details, then "Today" or
// a red "Overdue" (nothing for a later date) and Done or Review. Below about 400 px the chip and button wrap under the title instead of
// squeezing it, and the date stays centred beside both lines. A reminder has Done on its current date (not on the
// later repeats the calendar shows); a rented home's rent has Done too (its month paid today); an item worked out from a policy or lease has Review, which opens its tab. A fixed
// cost's own reminder (set on Bills) shows a bill instead of the bell.
// flat: a tile in the calendar's day popup, without the date column.
// done: greyed, with a check and no button (the calendar's history). highlight: a line that needs you (Coming up, Needs
// attention), toned by its date (attentionTone): soft red once late, with its date, icon and chip in red; soft blue
// when due within 7 days; white after that. oneLine: the title and its details are one line each, cut with "…", and
// the buttons stay beside them, so every line is as tall (Needs attention shows exactly four); the date is a small
// line above the title instead of a column, and the chip is left out (the line's colour tells, the date red once late).
export function AttentionRow({ item, c, done = false, flat = false, highlight = false, oneLine = false }: {
  item: AttentionItem; c: AttentionContext; done?: boolean; flat?: boolean; highlight?: boolean; oneLine?: boolean;
}) {
  const cut = oneLine ? "truncate" : "";
  const d = describe(item, c);
  const overdue = !done && item.date < c.today;
  const tone = attentionTone(item.date, c.today);
  const href = done && item.kind === "reminder" ? null : d.href;
  // An open reminder this member may change: its title opens the Edit dialog (a done one is no longer edited, and a
  // fixed cost's own one is changed on Bills, a maintenance entry's on Maintenance).
  const own = item.kind === "reminder" && Boolean(item.reminder.contract_id || item.reminder.maintenance_id || item.reminder.provider_id);
  const editable = !done && item.kind === "reminder" && !own && canEditReminder(c.member) ? item.reminder : null;
  const canComplete = item.kind === "reminder" && !done && item.date === item.reminder.due_on && canEditReminder(c.member);
  // A rented home's rent: Done marks its month paid today (owners and editors; a viewer has Review, which opens Housing).
  const canPay = (item.kind === "homeRentDue" || item.kind === "tenantRent") && !done && canEditReminder(c.member);
  const Svg = done ? CheckIcon : item.kind === "reminder" && (item.reminder.contract_id || item.reminder.provider_id) ? ReceiptIcon : ICONS[item.kind];
  const row = flat
    ? rowClass
    : highlight
      ? `${highlightRowClass} ${attentionRowClass[tone]}`
      : "border-t border-rule px-5 py-3 first:border-t-0";
  const accent = highlight && tone !== "plain" ? (overdue ? "text-danger" : "text-on-brand-soft") : "text-muted"; // the icon's colour
  // How soon: on a highlighted line a white chip in the line's colour; elsewhere grey, red once late.
  const chip = highlight && tone !== "plain" ? `bg-surface font-semibold ${accent}` : overdue ? "bg-danger-soft font-semibold text-on-danger-soft" : "bg-surface-2 text-muted";
  const dateColor = highlight && overdue ? "font-semibold text-danger" : "text-muted";
  return (
    <li className={`flex items-center gap-4 ${row} ${done ? "text-muted" : ""}`}>
      {!flat && !oneLine && (
        <span className={`w-24 shrink-0 text-sm tabular-nums ${dateColor}`}>{formatDate(c.locale, item.date)}</span>
      )}
      <span className={`flex min-w-0 flex-1 items-center gap-x-4 gap-y-2 ${oneLine ? "" : "flex-wrap"}`}>
        <span className="flex min-w-0 flex-1 basis-40 items-center gap-3">
          <span aria-hidden="true" className={`shrink-0 ${accent}`}>
            <Svg />
          </span>
          <span className="min-w-0">
            {oneLine && <span className={`block text-xs tabular-nums ${dateColor}`}>{formatDate(c.locale, item.date)}</span>}
            {editable ? (
              <ReminderDialog
                label={d.title}
                buttonClassName={`block max-w-full text-left font-semibold break-words underline-offset-2 hover:underline ${cut}`}
                t={c.t}
                properties={c.properties}
                reminder={{ ...editable, extra_name: editable.extra_id ? c.extraNames.get(editable.extra_id) : undefined }}
              />
            ) : (
              <Title text={d.title} href={href} className={`block font-semibold break-words ${cut}`} />
            )}
            <span className={`block text-sm text-muted ${cut}`}>{join([d.property, d.extra])}</span>
          </span>
        </span>
        {!done && (
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {!flat && !oneLine && !done && label(item.date, c) && (
              <span className={`rounded-full px-2.5 py-1 text-xs ${chip}`}>{label(item.date, c)}</span>
            )}
            {canComplete && (
              <form action={completeReminder.bind(null, item.reminder.id)}>
                <button type="submit" aria-label={`${c.t.done}: ${d.title}`} className={chipButtonClass}>
                  {c.t.done}
                </button>
              </form>
            )}
            {item.kind === "homeRentDue" && canPay && (
              <form action={markRentPaid.bind(null, item.homeLeaseId, item.month)}>
                <button type="submit" aria-label={`${c.t.done}: ${d.title}`} className={chipButtonClass}>
                  {c.t.done}
                </button>
              </form>
            )}
            {item.kind === "tenantRent" && canPay && (
              <form action={markRentReceived.bind(null, item.leaseId, item.month)}>
                <button type="submit" aria-label={`${c.t.done}: ${d.title}`} className={chipButtonClass}>
                  {c.t.done}
                </button>
              </form>
            )}
            {item.kind !== "reminder" && !canPay && (
              <Link href={d.href ?? "/"} aria-label={`${c.t.review}: ${d.title}`} className={chipButtonClass}>
                {c.t.review}
              </Link>
            )}
          </span>
        )}
      </span>
    </li>
  );
}

// Overview: everything coming up for this property in one list, soonest first, as compact rows like the Dashboard's
// Needs attention (the date above the title; toned by date: red once late, blue within 7 days, white after): the
// items of the next 30 days (a late reminder stays there, red, until it is done) and every later date however far off
// (ahead). Beside the money card the card is as tall as that card, below xl a fixed height of about four rows; either
// way it shows only the rows that fit whole (FitList), and the rest come in as their dates move closer. With Add
// reminder (the only place on the property page to add one; it opens over the page, set to this property). With nothing coming up the card keeps its frame: a sentence and the
// button. The card's px-1 lines every date and button up at 24 px from its edges.
export function ComingUp({ items, ahead, c, propertyId, className }: {
  items: AttentionItem[];
  ahead: AttentionItem[];
  c: AttentionContext;
  propertyId: string;
  className: string;
}) {
  const add = (
    <ReminderDialog
      label={
        <>
          <PlusIcon />
          {c.t.addPlain}
        </>
      }
      buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
      t={c.t}
      properties={c.properties}
      defaults={{ dueOn: c.today, propertyId }}
    />
  );
  const shown = new Set(items.map((item) => item.key));
  const all = [...items, ...ahead.filter((item) => !shown.has(item.key))].sort(soonestFirst);
  return (
    <section aria-labelledby="coming-up" className={`flex flex-col rounded-3xl bg-surface px-1 pb-2 shadow-card ${className}`}>
      <div className={`${cardHeaderClass} px-4 pt-5 pb-2`}>
        <h2 id="coming-up" className={sectionTitleClass}>
          {c.t.comingUp}
        </h2>
        {add}
      </div>
      {all.length === 0 ? (
        <div className="px-4 pb-3 xl:min-h-93">
          <EmptyState text={c.t.comingUpEmpty} hint={c.t.comingUpEmptyHint} />
        </div>
      ) : (
        // Five rows tall beside Result & return (xl), which is then as tall; more rows when that card is taller.
        <div className="relative h-128 xl:h-auto xl:min-h-93 xl:flex-1">
          <FitList className="absolute inset-0 *:mb-1.5">
            {all.map((item) => (
              <AttentionRow key={item.key} item={item} c={c} highlight oneLine />
            ))}
          </FitList>
        </div>
      )}
    </section>
  );
}
