// Former tenants' data (Settings → Backup & Export → Personal data): 3 years after a tenant left (their lease ended or
// was cancelled, or they were taken off it), their phone, email and OIB come up for review; 11 years after the end of
// the year their lease ended (as long as bookkeeping records are kept), its documents. Each stays until an administrator
// removes it or keeps it one more year (the tenant's review_after, the lease's documents_review_after). Names, leases
// and rent always stay. Plain, so tested; dates are YYYY-MM-DD.
import { shiftDate } from "./lease-rules.ts";

export const REVIEW_YEARS = 3;
export const DOCUMENT_YEARS = 11;
export const DETAILS = ["phone", "email", "oib"] as const;
export type Detail = (typeof DETAILS)[number];

type TenantIn = { id: string; first_name: string; last_name: string; phone: string | null; email: string | null; oib: string | null; contact_cleared_at: string | null; review_after: string | null; left: string | null };
type DocumentIn = { id: string; name: string; added: string };
// A lease with the day it stopped (its end, or the day it was cancelled; null while it runs), its property, its
// documents and its tenants (the first one carries the documents).
type LeaseIn = { id: string; propertyId: string; property: string; ended: string | null; documentsReviewAfter: string | null; documents: DocumentIn[]; tenants: TenantIn[] };
export type TenantReview = {
  id: string;
  leaseId: string;
  name: string;
  propertyId: string;
  property: string;
  left: string;
  reviewOn: string; // the sooner of the two below
  details: Detail[];
  contactsOn: string | null;
  documents: DocumentIn[];
  documentsOn: string | null;
};

const soonest = (dates: (string | null)[]) => dates.filter((d): d is string => d !== null).sort()[0];

// Every former tenant with contact details or lease documents left, with the day each comes up, soonest first.
export function tenantReviews(leases: LeaseIn[], today: string): TenantReview[] {
  return leases
    .flatMap((lease) => {
      const documentsOn =
        lease.ended && lease.ended < today && lease.documents.length > 0
          ? (lease.documentsReviewAfter ?? `${Number(lease.ended.slice(0, 4)) + DOCUMENT_YEARS}-12-31`)
          : null;
      return lease.tenants.flatMap((t, i) => {
        const left = soonest([t.left, lease.ended]);
        if (!left || left >= today) return [];
        const details = t.contact_cleared_at ? [] : DETAILS.filter((d) => t[d]);
        const contactsOn = details.length > 0 ? (t.review_after ?? shiftDate(left, 12 * REVIEW_YEARS)) : null;
        const docsOn = i === 0 ? documentsOn : null; // once per lease
        const reviewOn = soonest([contactsOn, docsOn]);
        if (!reviewOn) return [];
        return [
          {
            id: t.id,
            leaseId: lease.id,
            name: `${t.first_name} ${t.last_name}`,
            propertyId: lease.propertyId,
            property: lease.property,
            left,
            reviewOn,
            details,
            contactsOn,
            documents: docsOn ? lease.documents : [],
            documentsOn: docsOn,
          },
        ];
      });
    })
    .sort((a, b) => a.reviewOn.localeCompare(b.reviewOn) || a.name.localeCompare(b.name));
}

// Those due by `until` (today, or the reminders' 30 days ahead), each with only what is due by then.
export const dueBy = (reviews: TenantReview[], until: string) =>
  reviews
    .filter((r) => r.reviewOn <= until)
    .map((r) => ({
      ...r,
      details: r.contactsOn && r.contactsOn <= until ? r.details : [],
      documents: r.documentsOn && r.documentsOn <= until ? r.documents : [],
    }));
