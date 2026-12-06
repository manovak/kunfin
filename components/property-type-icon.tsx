import type { ReactNode } from "react";
import type { Use } from "@/lib/uses";
import type { Payment, PropertyType } from "@/lib/validate";
import type { Start } from "@/lib/wizard";

// One stroke icon per property type; it takes its colour from the text around it and is hidden from screen readers
// (the type's name is next to it). An unknown type shows nothing.
const PATHS: Record<PropertyType, ReactNode> = {
  apartment: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="1" />
      <path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" />
    </>
  ),
  house: (
    <>
      <path d="M3 11 12 4l9 7" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  business: (
    <>
      <path d="M4 9h16l-1-5H5z" />
      <path d="M5 9v11h14V9" />
      <path d="M9 20v-6h6v6" />
    </>
  ),
  building_plot: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" strokeDasharray="3 2" />
      <path d="M12 9v6M9 12h6" />
    </>
  ),
  agricultural_plot: (
    <>
      <path d="M12 21V10" />
      <path d="M12 14c-3 0-5-2-5-5 3 0 5 2 5 5zM12 12c3 0 5-2 5-5-3 0-5 2-5 5z" />
      <path d="M4 21h16" />
    </>
  ),
  forest: (
    <>
      <path d="M12 3 6 12h3l-3 5h12l-3-5h3z" />
      <path d="M12 17v4" />
    </>
  ),
  garage: (
    <>
      <path d="M3 10 12 4l9 6v10H3z" />
      <path d="M7 20v-7h10v7M7 16h10" />
    </>
  ),
  parking: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" />
    </>
  ),
  storage: (
    <>
      <path d="M4 8 12 4l8 4v10l-8 4-8-4z" />
      <path d="M4 8l8 4 8-4M12 12v10" />
    </>
  ),
  berth: (
    <>
      <circle cx="12" cy="5" r="2" />
      <path d="M12 7v14M8 11h8M5 14a7 7 0 0 0 14 0" />
    </>
  ),
};

// The stroke every icon here is drawn with.
function Stroke({ className, children }: { className: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}

export function PropertyTypeIcon({ type, className = "size-5" }: { type: string; className?: string }) {
  if (!Object.hasOwn(PATHS, type)) return null;
  return <Stroke className={className}>{PATHS[type as PropertyType]}</Stroke>;
}

// The Add property wizard's starting cards: the type's icon where a card is one kind of property, a calendar for a
// holiday rental (bookings) and a sun for a holiday home.
const START_ICONS: Record<Start, ReactNode> = {
  our_home: PATHS.house,
  rent_out: PATHS.apartment,
  holiday_rental: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  holiday_home: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  business: PATHS.business,
  building_plot: PATHS.building_plot,
  land_or_forest: PATHS.forest,
  garage_or_parking: PATHS.garage,
  storage: PATHS.storage,
  berth: PATHS.berth,
};
export const StartIcon = ({ start, className }: { start: Start; className: string }) => <Stroke className={className}>{START_ICONS[start]}</Stroke>;

// How an owned property was paid: a banknote, a bank, three dots.
const PAYMENT_ICONS: Record<Payment, ReactNode> = {
  cash: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  loan: (
    <>
      <path d="M3 10 12 4l9 6" />
      <path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18" />
    </>
  ),
  other: (
    <>
      <circle cx="6" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="18" cy="12" r="1" />
    </>
  ),
};
export const PaymentIcon = ({ payment, className }: { payment: Payment; className: string }) => <Stroke className={className}>{PAYMENT_ICONS[payment]}</Stroke>;

// Who owns it: a key for one we own, the arrows of a payment that comes round again for one we rent.
const OWNERSHIP_ICONS: Record<"own" | "rent", ReactNode> = {
  own: (
    <>
      <circle cx="7.5" cy="12" r="3.5" />
      <path d="M11 12h10M17 12v3M20 12v2" />
    </>
  ),
  rent: (
    <>
      <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </>
  ),
};
export const OwnershipIcon = ({ ownership, className }: { ownership: "own" | "rent"; className: string }) => <Stroke className={className}>{OWNERSHIP_ICONS[ownership]}</Stroke>;

// On its own (one box) or belonging to a property (a link).
const BELONGS_ICONS: Record<"alone" | "main", ReactNode> = {
  alone: <rect x="6" y="6" width="12" height="12" rx="2" />,
  main: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
};
export const BelongsIcon = ({ belongs, className }: { belongs: "alone" | "main"; className: string }) => <Stroke className={className}>{BELONGS_ICONS[belongs]}</Stroke>;

// A use: a lease for a tenant, the holiday rental's calendar, a bed to live there (not the house, a type beside it),
// the holiday home's sun, a person for our own use, and a crossed circle for not in use.
const USE_ICONS: Record<Use, ReactNode> = {
  long_term: (
    <>
      <path d="M7 3h7l4 4v14H7z" />
      <path d="M14 3v4h4M10 12h5M10 16h3" />
    </>
  ),
  short_term: START_ICONS.holiday_rental,
  primary_home: (
    <>
      <path d="M3 19V6M3 15h18v4M21 15v-2a3 3 0 0 0-3-3h-7v5" />
      <circle cx="7" cy="11.5" r="1.5" />
    </>
  ),
  holiday_home: START_ICONS.holiday_home,
  own_use: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  not_in_use: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m6.5 6.5 11 11" />
    </>
  ),
};
export const UseIcon = ({ use, className }: { use: Use; className: string }) => <Stroke className={className}>{USE_ICONS[use]}</Stroke>;
