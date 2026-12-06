import { notFound, redirect } from "next/navigation";
import { DetailList } from "@/components/details";
import { DocumentList } from "@/components/document-list";
import { DocumentViewer } from "@/components/document-viewer";
import { EmptyState } from "@/components/empty-state";
import { ArrowUpRightIcon, PlusIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { getHomeLease, type HomeLease } from "@/lib/housing";
import { messages } from "@/lib/i18n";
import { formatAmountInput, formatDate, formatMoney, todayIso } from "@/lib/i18n/locale";
import { getProperty, getPropertyUses, paymentOf, propertyFormValues } from "@/lib/properties";
import { buttonClass, cardClass, iconButtonClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";
import { propertyUseOn, tabsFor } from "@/lib/uses";
import { LOAN_FIELDS } from "@/lib/validate";
import { SectionEdit } from "../../section-edit";
import { cancelHomeLease, moveOut, saveHomeLease, saveLoan } from "./actions";
import { AgreementEdit, AgreementFacts, AgreementRentPaid, type Agreement } from "./agreement";
import { EndAgreementDialog, HomeLeaseDialog, LoanDialog } from "./forms";
import { canEdit } from "@/lib/roles";
import { titled } from "@/lib/page-title";

export const generateMetadata = titled((t) => t.property.tabs.housing);

// OWNER > Housing, for a home or a property not in use (docs/property-uses.md §4): how it is held, as set in the
// property's details (Ownership, and for one the owners own, how it was paid), and what that brings. For one they rent,
// the rental agreement; for a loan, the loan (paid off once its end has passed): each a card like a lease on Lease &
// rent, with its details, its documents to open (the first one shows beside it) and one Edit at the bottom right, where
// everything is changed, documents too (a co-owner has Documents there instead). For Cash or Other, one line, with the
// arrow to the property's details. An archived property stays as it was.
export default async function HousingPage({ params, searchParams }: PageProps<"/properties/[id]/housing">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const member = await requireMember();
  const property = await getProperty(id);
  if (!property) notFound();
  const today = todayIso();
  const base = `/properties/${property.id}`;
  const uses = await getPropertyUses(property.id);
  const use = propertyUseOn(uses, today);
  // A rental has no Housing (an old link goes to the Overview).
  if (!tabsFor(use).some((group) => group.tabs.includes("housing"))) redirect(base);
  const { housing: t, documents: td, property: tp } = messages(member.locale);
  const open = property.archived_at === null;
  const canChange = open && canEdit(member);
  const [lease, documents] = await Promise.all([getHomeLease(property.id), getDocuments(property.id)]);
  const rented = property.ownership === "rent";
  const payment = paymentOf(property);
  const withLoan = !rented && payment === "loan";
  const money = (cents: number) => formatMoney(member.locale, cents, property.currency);
  const date = (iso: string) => formatDate(member.locale, iso);
  const amount = (cents: number | null) => (cents === null ? "" : formatAmountInput(member.locale, cents));
  const here = `${base}/housing`;

  // The agreement's documents, or the loan's (the property's own documents of that type): a list to open, the first one
  // shown beside it by itself; added and removed in Edit, or by a co-owner in Documents.
  const category = rented ? "home_lease" : "loan";
  const shown = documents.filter((d) => d.category === category && d.extra_id === null); // not a rented extra's (its card)
  const selected = shown.find((d) => d.id === query.doc) ?? shown[0] ?? null;
  const editDocuments = sectionDocuments(shown, member, open);
  const documentsPart = (
    <div className="flex flex-col gap-2">
      <h3 className={sectionTitleClass}>{t.documents}</h3>
      <DocumentList documents={shown} locale={member.locale} canRemove={() => false} labels={td} viewHref={(d) => `${here}?doc=${d.id}`} />
    </div>
  );
  const cardHead = (headingId: string, title: string, subtitle: string) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      <h2 id={headingId} className={sectionTitleClass}>
        {title}
      </h2>
      <p className="text-sm break-words text-muted">{subtitle}</p>
    </div>
  );

  // The rental agreement (agreement.tsx, as a rented extra's on the Extras tab): its facts, its months paid and its
  // documents, then Edit: its terms, its Rent section and documents, with End agreement… at the bottom left.
  const agreementCard = (lease: HomeLease) => {
    const a: Agreement = { lease, propertyId: property.id, extraId: null, currency: property.currency, member, today, here, year: query.year };
    return (
      <section aria-labelledby="housing-agreement" className={cardClass}>
        {cardHead("housing-agreement", t.agreement, `${tp.ownerships.rent} · ${lease.landlord_name}`)}
        <AgreementFacts a={a} />
        <AgreementRentPaid a={a} canMark={canChange} />
        {documentsPart}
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
                  moveOut={moveOut.bind(null, property.id, null)}
                  cancel={cancelHomeLease.bind(null, property.id, null)}
                  depositCents={lease.deposit_cents}
                  initial={{ endDate: lease.end_date ?? today, returned: amount(lease.deposit_returned_cents), returnedOn: lease.deposit_returned_on ?? "" }}
                />
              }
            />
          </div>
        )}
      </section>
    );
  };

  // No agreement yet: Add rental agreement (its terms, rent and documents).
  const noAgreementCard = (
    <section aria-labelledby="housing-agreement" className={cardClass}>
      {cardHead("housing-agreement", t.agreement, tp.ownerships.rent)}
      <EmptyState
        text={t.noAgreement}
        help={await emptyHowTo("home")}
        action={
          canChange ? (
            <HomeLeaseDialog
              label={
                <>
                  <PlusIcon />
                  {t.add}
                </>
              }
              buttonClassName={`${buttonClass} inline-flex shrink-0 items-center gap-2`}
              t={t}
              files={td}
              propertyId={property.id}
              action={saveHomeLease.bind(null, property.id, null)}
              initial={{ startDate: today }}
              editing={false}
              withRent
              documents={editDocuments}
            />
          ) : undefined
        }
      />
    </section>
  );

  // The loan: its figures (paid off once its end has passed), its documents, and Edit: the same loan fields as in the
  // property's details, and its documents.
  const values = propertyFormValues(property, member.locale);
  const loanCard = (
    <section aria-labelledby="housing-loan" className={cardClass}>
      {cardHead("housing-loan", t.loan, tp.ownerships.own)}
      {property.loan_amount_cents === null && property.loan_payment_cents === null ? (
        <p className="text-muted">{t.noLoan}</p>
      ) : (
        <DetailList
          rows={[
            [t.loanTiles.own, property.own_funds_cents === null ? null : money(property.own_funds_cents)],
            [t.loanTiles.amount, property.loan_amount_cents === null ? null : money(property.loan_amount_cents)],
            [t.loanTiles.payment, property.loan_payment_cents === null ? null : money(property.loan_payment_cents)],
            [t.loanTiles.start, property.loan_start && date(property.loan_start)],
            [t.loanTiles.end, property.loan_end && date(property.loan_end)],
          ]}
        />
      )}
      {/* Paid off: its end has passed, so its payments no longer count. */}
      {property.loan_end && property.loan_end < today && <p className="text-sm text-muted">{t.paidOff.replace("{date}", date(property.loan_end))}</p>}
      {documentsPart}
      {canChange && (
        <div className="flex justify-end">
          <LoanDialog
            label={t.edit}
            buttonClassName={secondaryButtonClass}
            t={t}
            tp={tp}
            files={td}
            propertyId={property.id}
            action={saveLoan.bind(null, property.id)}
            initial={Object.fromEntries(LOAN_FIELDS.map((field) => [field, values[field]]))}
            documents={editDocuments}
          />
        </div>
      )}
    </section>
  );

  // Cash or Other: how it is held, in one line (no housing costs), changed in the property's details (the arrow).
  const held = [tp.ownerships.own, payment && tp.payments[payment], payment === "other" && property.payment_note].filter(Boolean).join(" · ");
  const heldCard = (
    <section aria-labelledby="housing-held" className={cardClass}>
      <div className="flex items-start justify-between gap-4">
        {cardHead("housing-held", use === "primary_home" || use === "holiday_home" ? t.choice : t.choiceIdle, held)}
        {canChange && (
          // Opens How you got it, the section of the property's Edit that holds how it is held.
          <SectionEdit
            section="acquired"
            label={<ArrowUpRightIcon />}
            ariaLabel={t.editHow}
            buttonClassName={iconButtonClass}
            title={tp.wizard.howGotIt}
            t={tp}
            property={property}
            uses={uses}
          />
        )}
      </div>
      <p className="text-sm text-muted">{t.noCosts}</p>
    </section>
  );

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      {rented ? (lease ? agreementCard(lease) : noAgreementCard) : withLoan ? loanCard : heldCard}
      {(rented || withLoan) && <DocumentViewer document={selected} empty={td.none} labels={td} />}
    </div>
  );
}
