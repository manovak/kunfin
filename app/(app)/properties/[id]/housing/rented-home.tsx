import type { SectionDocument } from "@/components/documents-section";
import { DocumentTiles } from "@/components/document-list";
import { SubmitButton } from "@/components/form-parts";
import { PlusIcon } from "@/components/icons";
import { Fact, RentHero, rentStatus } from "@/components/rent-hero";
import { formatPhone, phoneParts } from "@/lib/contractor-form";
import type { DocumentRow } from "@/lib/documents";
import type { HomeLease } from "@/lib/housing";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, plural } from "@/lib/i18n/locale";
import { addMonths, inForce } from "@/lib/lease-rules";
import type { Property } from "@/lib/properties";
import { headerMonth } from "@/lib/rent-payments";
import { buttonClass, cardClass, rowClass, secondaryButtonClass, sectionTitleClass, smallButtonClass } from "@/lib/ui";
import { cancelHomeLease, markRentPaid, moveOut, removeLandlordContact, saveLandlordContact } from "./actions";
import { AgreementEdit, AgreementRentPaid, type Agreement } from "./agreement";
import { EndAgreementDialog } from "./forms";
import { LandlordContactDialog } from "./landlord-contact";

// Phone, email and web wrap (a long one breaks anywhere) rather than push the card past a phone's edge.
const linkClass = "min-w-0 wrap-anywhere text-brand hover:underline";

// A home the owners rent (Housing, docs/ui.md, The rent header; as Lease & rent): the rent header (who they rent it
// from, the rent, the month that needs paying with Mark this month paid; the year's Rent paid on the right), then the
// agreement's facts one per row with its documents and its Edit (End agreement… inside, bottom left), beside the
// landlord's contacts, each with its Edit (Remove contact inside) and Add contact. canChange: owners and editors on a
// property that isn't archived. shown: the agreement's documents (to open), editDocuments: the same for its Edit.
export function RentedHome({ a, property, canChange, shown, editDocuments }: {
  a: Agreement;
  property: Property;
  canChange: boolean;
  shown: DocumentRow[];
  editDocuments: SectionDocument[];
}) {
  const { lease, today, member } = a;
  const { housing: t, lease: tl, documents: td } = messages(member.locale);
  const date = (d: string) => formatDate(member.locale, d);
  const money = (cents: number) => formatMoney(member.locale, cents, lease.currency);
  const amount = (cents: number | null) => (cents === null ? "" : formatAmountInput(member.locale, cents));
  const started = lease.start_date <= today;
  const ended = lease.end_date !== null && lease.end_date < today;
  const rentDay = !started ? lease.start_date : ended && lease.end_date ? lease.end_date : today;
  const rentShown = inForce(lease.home_rent, rentDay);
  const paid = new Map(lease.rent_payment.map((p) => [p.month, p.paid_on]));
  const head = started && !ended ? headerMonth({ ...lease, rents: lease.home_rent }, paid, today) : null;
  const status = rentStatus({ head, startDate: lease.start_date, endDate: lease.end_date, today, locale: member.locale, t: t.hero });
  const mark = canChange && head && (head.state === "late" || head.state === "due") && (
    <form action={markRentPaid.bind(null, lease.id, head.month)}>
      <SubmitButton className={`${buttonClass} whitespace-nowrap`}>{head.month === addMonths(today, 0) ? t.hero.markThisMonth : t.hero.markEarlier}</SubmitButton>
    </form>
  );
  // A new contact's phone starts with the home's country when it has a prefix there (else Croatia's, as Contractors).
  const homeCountry = phoneParts(null, property.country ?? "HR").country;
  const contact = (c: HomeLease["home_lease_contact"][number]) => {
    const phone = phoneParts(c.phone, homeCountry);
    return { name: c.name, phoneCountry: phone.country, phone: phone.national, email: c.email ?? "", website: c.website ?? "" };
  };

  return (
    <div className="flex flex-col gap-4">
      <RentHero
        id="housing-rent"
        lead={
          <>
            {t.hero.from}
            <span className="font-semibold text-ink">{lease.landlord_name}</span>
          </>
        }
        amount={rentShown ? money(rentShown.amount_cents) : "—"}
        perMonth={t.hero.perMonth}
        status={status}
        actions={mark}
        months={<AgreementRentPaid a={a} canMark={canChange} headingClass="font-semibold" />}
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section aria-labelledby="housing-agreement" className={cardClass}>
          <h2 id="housing-agreement" className={`${sectionTitleClass} flex min-h-10 items-center`}>
            {t.factsTitle}
          </h2>
          <dl className="-mt-2 flex flex-col">
            <Fact label={tl.fields.startDate}>{date(lease.start_date)}</Fact>
            {lease.end_date && <Fact label={tl.fields.endDate}>{date(lease.end_date)}</Fact>}
            {lease.notice_months !== null && <Fact label={tl.facts.notice}>{plural(member.locale, lease.notice_months, tl.facts.noticeValue)}</Fact>}
            <Fact label={tl.rent}>{rentShown ? tl.facts.rentValue.replace("{amount}", money(rentShown.amount_cents)) : "—"}</Fact>
            {!ended &&
              lease.home_rent
                .filter((r) => r.valid_from > rentDay)
                .map((r) => (
                  <Fact key={r.id} label={tl.facts.newRentFrom.replace("{date}", date(r.valid_from))}>
                    {tl.facts.rentValue.replace("{amount}", money(r.amount_cents))}
                  </Fact>
                ))}
            <Fact label={tl.facts.dueDate}>{lease.due_day === 31 ? tl.facts.dueLast : tl.facts.dueDay.replace("{day}", String(lease.due_day ?? 1))}</Fact>
            <Fact label={tl.fields.deposit}>{lease.deposit_cents === null ? tl.facts.depositNone : money(lease.deposit_cents)}</Fact>
            {lease.deposit_cents !== null && (
              <Fact label={tl.depositPaid}>{lease.deposit_paid_on ? date(lease.deposit_paid_on) : <span className="text-muted">{tl.facts.notRecorded}</span>}</Fact>
            )}
            {lease.deposit_returned_on && <Fact label={t.fields.returned}>{`${money(lease.deposit_returned_cents ?? 0)} · ${date(lease.deposit_returned_on)}`}</Fact>}
          </dl>
          <div className="flex flex-col gap-3 border-t border-rule pt-4">
            <h3 className="font-semibold">
              {td.title} <span className="font-normal text-muted tabular-nums">{shown.length}</span>
            </h3>
            <DocumentTiles documents={shown} locale={member.locale} canRemove={() => false} labels={td} preview={td} />
          </div>
          {canChange && (
            <div className="flex justify-end">
              <AgreementEdit
                a={a}
                label={t.edit}
                buttonClassName={secondaryButtonClass}
                documents={editDocuments}
                footerStart={
                  <EndAgreementDialog
                    t={t}
                    subtitle={lease.landlord_name}
                    buttonClassName={secondaryButtonClass}
                    moveOut={moveOut.bind(null, a.propertyId, null)}
                    cancel={cancelHomeLease.bind(null, a.propertyId, null)}
                    depositCents={lease.deposit_cents}
                    initial={{ endDate: lease.end_date ?? today, returned: amount(lease.deposit_returned_cents), returnedOn: lease.deposit_returned_on ?? "" }}
                  />
                }
              />
            </div>
          )}
        </section>

        <section aria-labelledby="housing-contacts" className={cardClass}>
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
            <h2 id="housing-contacts" className={sectionTitleClass}>
              {t.contacts.title}
            </h2>
            {canChange && (
              <LandlordContactDialog
                t={t.contacts}
                label={
                  <>
                    <PlusIcon />
                    {t.contacts.add}
                  </>
                }
                buttonClassName={`${secondaryButtonClass} inline-flex shrink-0 items-center gap-2 whitespace-nowrap`}
                title={t.contacts.addTitle}
                action={saveLandlordContact.bind(null, a.propertyId, null)}
                initial={{ name: "", phoneCountry: homeCountry, phone: "", email: "", website: "" }}
              />
            )}
          </div>
          {lease.home_lease_contact.length === 0 ? (
            <p className="text-sm text-muted">{t.contacts.none}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {lease.home_lease_contact.map((c) => (
                <li key={c.id} className={`${rowClass} flex flex-col gap-2 py-3.5`}>
                  <p className="font-semibold wrap-anywhere">{c.name}</p>
                  {(c.phone || c.email || c.website) && (
                    <dl className="flex flex-col gap-0.5 text-sm">
                      {c.phone && (
                        <div className="flex min-w-0 gap-3">
                          <dt className="w-16 shrink-0 text-muted">{t.contacts.phone}</dt>
                          <dd className="min-w-0">
                            <a href={`tel:${c.phone}`} className={`${linkClass} tabular-nums`}>
                              {formatPhone(c.phone)}
                            </a>
                          </dd>
                        </div>
                      )}
                      {c.email && (
                        <div className="flex min-w-0 gap-3">
                          <dt className="w-16 shrink-0 text-muted">{t.contacts.email}</dt>
                          <dd className="min-w-0">
                            <a href={`mailto:${c.email}`} className={linkClass}>
                              {c.email}
                            </a>
                          </dd>
                        </div>
                      )}
                      {c.website && (
                        <div className="flex min-w-0 gap-3">
                          <dt className="w-16 shrink-0 text-muted">{t.contacts.website}</dt>
                          <dd className="min-w-0">
                            <a href={c.website} target="_blank" rel="noreferrer" className={linkClass}>
                              {c.website.replace(/^https?:\/\//, "")}
                            </a>
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}
                  {canChange && (
                    <div className="flex justify-end">
                      <LandlordContactDialog
                        t={t.contacts}
                        label={t.contacts.edit}
                        buttonClassName={smallButtonClass}
                        title={t.contacts.editTitle}
                        action={saveLandlordContact.bind(null, a.propertyId, c.id)}
                        initial={contact(c)}
                        remove={{ action: removeLandlordContact.bind(null, a.propertyId, c.id), question: t.contacts.removeQuestion.replace("{name}", c.name) }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
