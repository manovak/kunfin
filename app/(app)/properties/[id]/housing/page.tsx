import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { ArrowUpRightIcon, PlusIcon } from "@/components/icons";
import { requireMember } from "@/lib/auth";
import { emptyHowTo } from "@/lib/empty-how-to";
import { getDocuments, sectionDocuments } from "@/lib/documents";
import { getHomeLease } from "@/lib/housing";
import { messages } from "@/lib/i18n";
import { todayIso } from "@/lib/i18n/locale";
import { getProperty, getPropertyUses, paymentOf, propertyFormValues } from "@/lib/properties";
import { buttonClass, cardClass, iconButtonClass, secondaryButtonClass, sectionTitleClass } from "@/lib/ui";
import { propertyUseOn, tabsFor } from "@/lib/uses";
import { LOAN_FIELDS } from "@/lib/validate";
import { SectionEdit } from "../../section-edit";
import { saveHomeLease, saveLoan } from "./actions";
import { type Agreement } from "./agreement";
import { HomeLeaseDialog, LoanDialog } from "./forms";
import { LoanHome } from "./loan-home";
import { RentedHome } from "./rented-home";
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
  const here = `${base}/housing`;

  // The agreement's documents, or the loan's (the property's own documents of that type): a list to open, the first one
  // shown beside it by itself; added and removed in Edit, or by a co-owner in Documents.
  const category = rented ? "home_lease" : "loan";
  const shown = documents.filter((d) => d.category === category && d.extra_id === null); // not a rented extra's (its card)
  const editDocuments = sectionDocuments(shown, member, open);
  const cardHead = (headingId: string, title: string, subtitle: string) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      <h2 id={headingId} className={sectionTitleClass}>
        {title}
      </h2>
      <p className="text-sm break-words text-muted">{subtitle}</p>
    </div>
  );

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

  const values = propertyFormValues(property, member.locale);
  // The loan's Edit: the same loan fields as in the property's details, and its documents.
  const loanEdit = canChange && (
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

  // A rented home: the rent header and its agreement beside the landlord's contacts (rented-home.tsx; its documents
  // open over the page, no viewer beside them, 12.12.2026). Otherwise its card, a loan's documents shown beside it.
  if (rented && lease) {
    const a: Agreement = { lease, propertyId: property.id, extraId: null, currency: property.currency, member, today, here, year: query.year };
    return <RentedHome a={a} property={property} canChange={canChange} shown={shown} editDocuments={editDocuments} />;
  }
  // A loan: the same header and facts as a rented home (loan-home.tsx, 12.12.2026).
  if (withLoan) return <LoanHome property={property} locale={member.locale} today={today} shown={shown} edit={loanEdit} />;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">{rented ? noAgreementCard : heldCard}</div>
  );
}
