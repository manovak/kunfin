import { randomUUID } from "node:crypto";
import type { BackupTable } from "./backup.ts";
import { addDays, addMonths, onDay, shiftDate } from "./lease-rules.ts";

// The demo's made-up data (DEMO_MODE=1, lib/data/demo.ts loads it every night): three companies with fourteen
// properties in six countries and three currencies, 2-3 years of history, photos (demo/photos, free stock photos: see
// SOURCES.md there) and sample PDFs, every date counted back (and on) from today so rent, reminders and leases always
// look current. Names, addresses and numbers are invented (CONSTRAINTS.md G3); emails are at example.com and phone
// numbers in the UK's fiction range (+44 7700 900xxx, never anyone's). Pure: the files are described here (a photo's name, a PDF's text) and made by the loader.

type Row = Record<string, unknown>;
export type DemoPerson = "admin" | "owner" | "editor" | "viewer";

// The logins the demo's sign-in page shows, one per role.
export const DEMO_PASSWORD = "kunfin-demo";
export const DEMO_LOGINS: readonly { person: DemoPerson; name: string; email: string }[] = [
  { person: "admin", name: "Elena Marić", email: "administrator@example.com" },
  { person: "owner", name: "Jonas Berg", email: "owner@example.com" },
  { person: "editor", name: "Luka Perić", email: "editor@example.com" },
  { person: "viewer", name: "Sara Lind", email: "viewer@example.com" },
];

// A stored file the loader makes: a photo from demo/photos, or a one-page PDF with a title and lines of text.
export type DemoFile = { path: string; photo: string } | { path: string; pdf: { title: string; lines: string[] } };

export type DemoData = {
  tables: Partial<Record<BackupTable, Row[]>>;
  memberships: { organization_id: string; user_id: string; role: "owner" | "editor" | "viewer" }[];
  files: DemoFile[]; // document rows carry no size_bytes: the loader sets it from the file it makes
};

const id = () => randomUUID();
const at = (date: string, time = "09:00:00") => `${date}T${time}.000Z`;
// The 1st of each month from `from` up to and including `to` (both any day of their month).
const monthsFrom = (from: string, to: string) => {
  const months: string[] = [];
  for (let m = addMonths(from, 0); m <= to; m = addMonths(m, 1)) months.push(m);
  return months;
};
// A made-up amount that changes a little from month to month, higher in winter (heating) or summer (cooling).
const seasonal = (month: string, base: number, swing: number, winter = true) => {
  const m = Number(month.slice(5, 7));
  const cold = Math.cos(((m - 1) / 12) * 2 * Math.PI); // 1 in January, -1 in July
  const noise = ((m * 37 + Number(month.slice(2, 4)) * 11) % 9) - 4;
  return Math.max(100, Math.round(base + swing * (winter ? cold : -cold) + noise * (base / 60)));
};

export function demoData(today: string, people: Record<DemoPerson, string>): DemoData {
  const year = Number(today.slice(0, 4));
  const thisMonth = addMonths(today, 0);
  const lastMonth = addMonths(today, -1);
  const yearsAgo = (n: number, month: number, day = 1) => `${year - n}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  // The first yearly return of `date` after today (an insurance's renewal, a yearly chore).
  const nextOn = (date: string) => {
    let next = date;
    while (next <= today) next = shiftDate(next, 12);
    return next;
  };

  const t: Required<Pick<DemoData["tables"], "organization" | "member" | "company" | "company_contact" | "property" | "property_use" | "property_link" | "home_lease" | "home_lease_contact" | "home_rent" | "booking" | "lease" | "tenant" | "rent_period" | "rent_payment" | "contract" | "contract_amount" | "expense" | "utility" | "tenant_bill" | "provider" | "maintenance" | "reminder" | "document">> = {
    organization: [], member: [], company: [], company_contact: [], property: [], property_use: [], property_link: [], home_lease: [], home_lease_contact: [], home_rent: [], booking: [],
    lease: [], tenant: [], rent_period: [], rent_payment: [], contract: [], contract_amount: [], expense: [], utility: [], tenant_bill: [], provider: [], maintenance: [], reminder: [], document: [],
  };
  const files: DemoFile[] = [];

  // Companies, and who is in them.
  const mm = id();
  const nl = id();
  const cs = id();
  t.organization.push(
    { id: mm, name: "Mare & Monti Properties", slug: "mare-monti", time_zone: "Europe/Zagreb" },
    { id: nl, name: "Fjordglim Holding", slug: "fjordglim-holding", time_zone: "Europe/Stockholm" },
    { id: cs, name: "Casa Serena", slug: "casa-serena", time_zone: "Europe/Rome" },
  );
  const hidden = at(today); // the first-week checklist is hidden: the demo is already full
  const last: Record<DemoPerson, string> = { admin: mm, owner: nl, editor: mm, viewer: mm };
  for (const login of DEMO_LOGINS) {
    // theme: the demo opens in the light look whatever the device says; anyone can switch in Settings → My account.
    t.member.push({ user_id: people[login.person], display_name: login.name, is_admin: login.person === "admin", last_company_id: last[login.person], getting_started_hidden_at: hidden, theme: "light" });
  }
  const memberships: DemoData["memberships"] = [
    { organization_id: nl, user_id: people.owner, role: "owner" },
    { organization_id: mm, user_id: people.editor, role: "editor" },
    { organization_id: mm, user_id: people.viewer, role: "viewer" },
    { organization_id: nl, user_id: people.viewer, role: "viewer" },
    { organization_id: cs, user_id: people.editor, role: "editor" },
    { organization_id: cs, user_id: people.viewer, role: "viewer" },
  ];

  // A phone number for each of the demo's people, one after another from the UK's fiction range (CONSTRAINTS.md G3).
  let phones = 100;
  const phone = () => `+44${7_700_900_000 + phones++}`;

  // Suppliers and contractors, shared by both companies.
  const supplier = (name: string, category: "bills" | "maintenance", country: string, city: string, trades: string[] = [], contact?: [string, string, string]) => {
    const company = id();
    t.company.push({ id: company, name, category, country, city, trades });
    if (contact) t.company_contact.push({ id: id(), company_id: company, name: contact[0], role: contact[1], email: contact[2], phone: phone(), is_main: true });
    return company;
  };
  const adriaPower = supplier("Adria Energija", "bills", "HR", "Zagreb");
  const cityWater = supplier("Gradski vodovod", "bills", "HR", "Split");
  const safeHome = supplier("Sigurni Dom osiguranje", "bills", "HR", "Zagreb");
  const nordPower = supplier("Nordström Energi", "bills", "SE", "Göteborg");
  const trygg = supplier("Trygghet Försäkring", "bills", "SE", "Stockholm");
  const alpen = supplier("Alpenland Versicherung", "bills", "AT", "Wien");
  const plumber = supplier("Vodoinstalater Kovač", "maintenance", "HR", "Split", ["plumbing", "heating"], ["Ivan Kovač", "Owner", "ivan.kovac@example.com"]);
  const electrician = supplier("Elektro Babić", "maintenance", "HR", "Split", ["electrical", "appliances"], ["Ana Babić", "Office", "ured@example.com"]);
  const cleaning = supplier("Čisto Plavo", "maintenance", "HR", "Zadar", ["cleaning", "garden"], ["Nikolina Šarić", "Bookings", "nikolina@example.com"]);
  const pools = supplier("Bazeni Jadran", "maintenance", "HR", "Zadar", ["pool"]);
  const handyman = supplier("Hantverkarna Väst", "maintenance", "SE", "Göteborg", ["handyman", "painting", "carpentry"], ["Mats Ek", "Foreman", "mats.ek@example.com"]);
  const fjell = supplier("Fjellhytta Service", "maintenance", "NO", "Hemsedal", ["carpentry", "chimney", "roofing"], ["Kari Nygaard", "Owner", "kari@example.com"]);
  const nordForsikring = supplier("Nordvest Forsikring", "bills", "NO", "Oslo");
  const assicura = supplier("Assicurazioni Laguna", "bills", "IT", "Trieste");
  const idraulico = supplier("Idraulica Rossi", "maintenance", "IT", "Trieste", ["plumbing", "heating"], ["Paolo Rossi", "Owner", "paolo.rossi@example.com"]);
  const marina = supplier("Marina Lučica", "bills", "HR", "Split");

  // A property with its use(s), the three utilities every new property gets, and its photo (a file in demo/photos).
  const property = (org: string, values: Row, uses: [string, string][], utilities = true, photo?: string) => {
    const p = id();
    const photo_path = photo ? `property-photos/${p}/${id()}.jpg` : null;
    if (photo_path && photo) files.push({ path: photo_path, photo });
    t.property.push({ id: p, organization_id: org, setup_hidden_at: hidden, photo_path, ...values }); // "Finish setting up" shows on the plot only
    for (const [use, from] of uses) t.property_use.push({ id: id(), property_id: p, use, valid_from: from });
    const u: Record<string, string> = {};
    if (utilities) {
      for (const kind of ["electricity", "water", "trash"]) {
        u[kind] = id();
        t.utility.push({ id: u[kind], property_id: p, kind });
      }
    }
    return { id: p, utility: u, currency: String(values.currency ?? "EUR") };
  };
  // A fixed cost with its amounts ([from, cents, frequency]).
  const cost = (p: { id: string; currency: string }, values: Row, amounts: [string, number, string][]) => {
    const c = id();
    t.contract.push({ id: c, property_id: p.id, ...values });
    for (const [from, cents, frequency] of amounts) t.contract_amount.push({ id: id(), contract_id: c, valid_from: addMonths(from, 0), amount_cents: cents, frequency, currency: p.currency });
    return c;
  };
  // A lease with its tenants, rent changes ([from, cents]) and the months received (paid on `payDay`).
  const lease = (p: { id: string; currency: string }, values: Row & { start_date: string; end_date?: string | null; due_day: number }, tenants: [string, string][], rents: [string, number][], paidUntil: string | null, payDay: number, by: string) => {
    const l = id();
    t.lease.push({ id: l, property_id: p.id, notice_months: 2, currency: p.currency, ...values });
    for (const [first, lastName] of tenants) {
      t.tenant.push({ id: id(), lease_id: l, first_name: first, last_name: lastName, phone: phone(), email: `${first}.${lastName}`.toLowerCase().normalize("NFD").replace(/[^a-z.]/g, "") + "@example.com" });
    }
    for (const [from, cents] of rents) t.rent_period.push({ id: id(), lease_id: l, valid_from: from, amount_cents: cents, currency: p.currency });
    if (paidUntil) {
      const end = values.end_date && values.end_date < paidUntil ? values.end_date : paidUntil;
      for (const month of monthsFrom(values.start_date, end)) {
        if (month > today) break;
        t.rent_payment.push({ id: id(), lease_id: l, month, paid_on: onDay(month, Math.min(payDay, 28)), created_by: by });
      }
    }
    return l;
  };
  const tenantBills = (utility: string, from: string, base: number, swing: number, currency: string, winter = true) => {
    for (const month of monthsFrom(from, lastMonth)) t.tenant_bill.push({ id: id(), utility_id: utility, month, amount_cents: seasonal(month, base, swing, winter), currency });
  };
  const job = (p: { id: string; currency: string }, done_on: string, work: string, company: string | null, cost_cents: number | null, paid_by: "owners" | "tenant", notes?: string) => {
    if (done_on > today) return null;
    const m = id();
    t.maintenance.push({ id: m, property_id: p.id, done_on, work, company_id: company, cost_cents, paid_by, notes: notes ?? null, currency: p.currency });
    return m;
  };
  // Holiday stays, season after season (two years back, this one, the next booked ahead up to 8 months): from the
  // first Saturday on or after `from`, a stay most weeks for `weeks` weeks; July and August pay `high`. A stay that
  // ended over 2 years ago has lost its guest's name, as the app does (lib/data/retention.ts).
  const guests = ["Anna Schmidt", "Felix Weber", "Marie Dubois", "Tom Hansen", "Giulia Rossi", "Jan Dvořák", "Emma Lindqvist", "Oliver Brown", "Katarzyna Wójcik", "Pieter de Vries", "Sofia Costa", "Mateo García"];
  const sources = ["airbnb", "booking", "airbnb", "direct", "booking"];
  let n = 0;
  const stays = (p: { id: string; currency: string }, bought: string, from: string, weeks: number, high: number, low: number, taxPerNight: number) => {
    for (let season = year - 2; season <= year + 1; season++) {
      let checkIn = `${season}-${from}`;
      while (new Date(`${checkIn}T00:00:00Z`).getUTCDay() !== 6) checkIn = addDays(checkIn, 1);
      for (let week = 0; week < weeks; week++, checkIn = addDays(checkIn, 7)) {
        if (checkIn < bought || checkIn > addDays(today, 240) || week % 5 === 3) continue;
        const nights = week % 4 === 1 ? 5 : 7; // Saturday to Saturday, sometimes to Thursday
        const checkOut = addDays(checkIn, nights);
        const guestCount = 2 + ((n * 3) % 5);
        const old = checkOut < shiftDate(today, -24);
        t.booking.push({
          id: id(),
          property_id: p.id,
          check_in: checkIn,
          check_out: checkOut,
          guest_name: old ? null : guests[n % guests.length],
          name_removed_at: old ? at(shiftDate(checkOut, 24)) : null,
          guests: guestCount,
          source: sources[n % sources.length],
          payout_cents: (["07", "08"].includes(checkIn.slice(5, 7)) ? high : low) + ((n * 7919) % 25) * 1_000,
          tourist_tax_cents: guestCount * nights * taxPerNight,
          currency: p.currency,
          cancelled_at: n % 11 === 7 && checkIn > today ? at(addDays(today, -6)) : null,
        });
        n++;
      }
    }
  };
  // A sample PDF on a property: its own (a category) or a lease's, a cost's or a job's (a link), added on `on`.
  const doc = (p: { id: string }, name: string, link: { category: string } | { lease_id: string } | { contract_id: string } | { maintenance_id: string | null }, on: string, lines: string[]) => {
    if ("maintenance_id" in link && !link.maintenance_id) return; // its job is in the future on this demo day
    const d = id();
    const path = `${p.id}/${d}.pdf`;
    files.push({ path, pdf: { title: name, lines } });
    t.document.push({ id: d, property_id: p.id, ...link, name: `${name}.pdf`, path, mime_type: "application/pdf", uploaded_by: people.admin, created_at: at(on > today ? today : on, "10:15:00") });
  };
  // A reminder due on `due`, repeating, with the times it was done before (each a year or step earlier).
  const STEP: Record<string, number> = { none: 0, monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };
  const reminder = (org: string, p: string | null, title: string, due: string, repeat: string, doneBefore = 0, notes: string | null = null) => {
    const r = id();
    t.reminder.push({ id: r, organization_id: org, property_id: p, title, due_on: due, starts_on: addDays(due, -14) < today ? today : addDays(due, -14), repeat, notes, created_by: people.admin });
    for (let i = 1; i <= doneBefore; i++) {
      const was = shiftDate(due, -STEP[repeat] * i);
      t.reminder.push({ id: id(), organization_id: org, property_id: p, title, due_on: was, starts_on: was, repeat: "none", repeat_of: r, done_at: at(addDays(was, -2), "16:30:00"), done_by: i % 2 ? people.editor : people.admin, created_by: people.admin });
    }
  };

  // ── Mare & Monti Properties ─────────────────────────────────────────────────────────────────────────────────────
  // A1: a two-bedroom flat in Split, let long-term since it was bought; the second tenants moved in 14 months ago.
  const boughtSplit = yearsAgo(4, 2, 15);
  const split = property(mm, { street: "Ulica Lavande 12", postal_code: "21000", city: "Split", country: "HR", type: "apartment", floor: "3", building_floors: 5, living_area: 62, rooms: 2.5, year_built: 1978, purchase_year: year - 4, purchase_price_cents: 16_500_000, payment: "cash" }, [["long_term", boughtSplit]], true, "split.jpg");
  const firstStart = addMonths(boughtSplit, 1);
  const secondStart = addMonths(today, -14);
  lease(split, { start_date: firstStart, end_date: addDays(secondStart, -1), due_day: 5, deposit_cents: 150_000, deposit_paid_on: firstStart, deposit_returned_cents: 120_000, deposit_returned_on: addDays(secondStart, 20), deposit_return_note: "Repainting the living room after move-out" }, [["Marko", "Jurić"]], [[firstStart, 85_000]], addDays(secondStart, -1), 4, people.editor);
  const splitLease = lease(split, { start_date: secondStart, due_day: 5, deposit_cents: 190_000, deposit_paid_on: secondStart }, [["Petra", "Vuković"], ["Tomislav", "Vuković"]], [[secondStart, 95_000], [addMonths(today, -3), 99_000]], lastMonth, 3, people.editor);
  cost(split, { kind: "hoa", start_date: addMonths(boughtSplit, 1) }, [[boughtSplit, 4_500, "monthly"], [yearsAgo(1, 1), 5_200, "monthly"]]);
  cost(split, { kind: "tax", name: null, start_date: addMonths(boughtSplit, 1) }, [[boughtSplit, 12_000, "yearly"]]);
  const splitPolicy = cost(split, { kind: "insurance", company_id: safeHome, policy_number: "SD-2041-7731", coverage: "Building, water damage, liability", renewal_date: addDays(today, 20), start_date: addMonths(boughtSplit, 1) }, [[boughtSplit, 19_000, "yearly"], [yearsAgo(1, 3), 21_000, "yearly"]]);
  t.provider.push({ id: id(), utility_id: split.utility.electricity, valid_from: addMonths(boughtSplit, 1), company_id: adriaPower, customer_number: "AE-55120-08" });
  t.provider.push({ id: id(), utility_id: split.utility.water, valid_from: addMonths(boughtSplit, 1), company_id: cityWater, customer_number: "GV-77310" });
  tenantBills(split.utility.electricity, addMonths(today, -18), 5_200, 2_300, "EUR", false);
  tenantBills(split.utility.water, addMonths(today, -18), 2_100, 400, "EUR", false);
  const boiler = job(split, shiftDate(addDays(today, 40), -12), "Yearly boiler service", plumber, 9_000, "owners");
  job(split, shiftDate(addDays(today, 40), -24), "Yearly boiler service", plumber, 8_500, "owners");
  job(split, addDays(secondStart, -10), "Repainted the living room", null, 64_000, "owners", "Paid partly from the first tenants' deposit.");
  job(split, addDays(today, -75), "Replaced the kitchen tap", plumber, null, "tenant", "The tenants arranged and paid it themselves.");
  t.expense.push({ id: id(), property_id: split.id, spent_on: addDays(secondStart, -20), description: "New washing machine", amount_cents: 42_000, company_id: electrician, currency: "EUR" });
  reminder(mm, split.id, "Yearly boiler service", addDays(today, 40), "yearly", 2, "Book Vodoinstalater Kovač two weeks ahead.");
  reminder(mm, split.id, "Test the smoke detectors", addDays(today, 9), "half_yearly", 3);
  doc(split, "Purchase contract", { category: "purchase_contract" }, boughtSplit, ["Purchase contract (sample)", "Flat at Ulica Lavande 12, 21000 Split, 3rd floor, 62 m2.", "Price: EUR 165,000. Paid in full on signing.", "Seller and buyer details: made up for the kunfin demo."]);
  doc(split, "Floor plan", { category: "floor_plan" }, boughtSplit, ["Floor plan (sample)", "Living room 24 m2, kitchen 8 m2, two bedrooms 12 and 9 m2, bathroom 5 m2, hall 4 m2.", "Balcony facing south-west."]);
  doc(split, "Lease agreement Vukovic", { lease_id: splitLease }, secondStart, ["Lease agreement (sample)", `Start: ${secondStart}. Until further notice, 2 months' notice.`, "Rent: EUR 950 a month, due on the 5th. Deposit: EUR 1,900.", "Tenants: Petra and Tomislav Vukovic (made up for the kunfin demo)."]);
  doc(split, "Insurance policy SD-2041-7731", { contract_id: splitPolicy }, boughtSplit, ["Insurance policy (sample)", "Sigurni Dom osiguranje, policy SD-2041-7731.", "Covers the building, water damage and liability.", "Premium: EUR 210 a year."]);
  doc(split, "Invoice boiler service", { maintenance_id: boiler }, shiftDate(addDays(today, 40), -12), ["Invoice (sample)", "Vodoinstalater Kovac, Split.", "Yearly boiler service and safety check: EUR 90."]);

  // A2: the garage that comes with the flat, an extra of A1.
  const garage = id();
  t.property.push({ id: garage, organization_id: mm, type: "garage", name: "Garage", space_number: "G-12", street: "Ulica Lavande 12", postal_code: "21000", city: "Split", country: "HR", main_property_id: split.id });
  t.property_use.push({ id: id(), property_id: garage, use: "not_in_use", valid_from: boughtSplit });
  t.property_link.push({ id: id(), property_id: garage, main_property_id: split.id, valid_from: boughtSplit });

  // A3: a holiday house near Zadar, let to guests by the week in summer.
  const boughtHouse = yearsAgo(3, 3, 1);
  const house = property(mm, { street: "Put Maslina 5", postal_code: "23231", city: "Petrčane", country: "HR", type: "house", living_area: 120, plot_area: 450, rooms: 4, building_floors: 2, year_built: 2008, purchase_year: year - 3, purchase_price_cents: 39_000_000, payment: "loan", loan_amount_cents: 20_000_000, loan_payment_cents: 98_000, loan_start: boughtHouse, loan_end: shiftDate(boughtHouse, 240) }, [["short_term", boughtHouse]], true, "petrcane.jpg");
  stays(house, boughtHouse, "06-01", 15, 165_000, 110_000, 160);
  cost(house, { kind: "municipal_fee", name: null, start_date: addMonths(boughtHouse, 0) }, [[boughtHouse, 31_000, "yearly"]]);
  cost(house, { kind: "other", name: "Tourist board membership", start_date: addMonths(boughtHouse, 0) }, [[boughtHouse, 18_000, "yearly"]]);
  const housePolicy = cost(house, { kind: "insurance", company_id: safeHome, policy_number: "SD-3310-0458", coverage: "House, pool, guests' liability", renewal_date: nextOn(boughtHouse), start_date: addMonths(boughtHouse, 0) }, [[boughtHouse, 46_000, "yearly"]]);
  t.provider.push({ id: id(), utility_id: house.utility.electricity, valid_from: addMonths(boughtHouse, 0), company_id: adriaPower, customer_number: "AE-90442-11" });
  let poolJob: string | null = null;
  for (let season = year - 2; season <= year; season++) {
    poolJob = job(house, `${season}-05-20`, "Opened and serviced the pool", pools, 32_000, "owners") ?? poolJob;
    job(house, `${season}-09-25`, "End-of-season deep clean and garden", cleaning, 28_000, "owners");
  }
  doc(house, "Energy certificate", { category: "energy_certificate" }, boughtHouse, ["Energy certificate (sample)", "House at Put Maslina 5, Petrcane. Energy class B.", "Heating: heat pump. Valid for 10 years."]);
  doc(house, "Insurance policy SD-3310-0458", { contract_id: housePolicy }, boughtHouse, ["Insurance policy (sample)", "Sigurni Dom osiguranje, policy SD-3310-0458.", "Covers the house, the pool and guests' liability. Premium: EUR 460 a year."]);
  doc(house, "Invoice pool service", { maintenance_id: poolJob }, today, ["Invoice (sample)", "Bazeni Jadran, Zadar.", "Opening the pool for the season, filters and chemicals: EUR 320."]);
  job(house, yearsAgo(1, 11, 8), "Replaced the outdoor shower mixer", plumber, 21_500, "owners");
  t.expense.push({ id: id(), property_id: house.id, spent_on: yearsAgo(1, 5, 12), description: "Outdoor furniture for the terrace", amount_cents: 129_000, company_id: null, currency: "EUR" });
  reminder(mm, house.id, "Open and service the pool", `${today.slice(5) > "05-20" ? year + 1 : year}-05-20`, "yearly", 2);
  reminder(mm, house.id, "Send the season's price list to the tourist board", `${today.slice(5) > "03-15" ? year + 1 : year}-03-15`, "yearly", 1);

  // A4: a café's premises in Ljubljana, on a five-year lease.
  const boughtShop = yearsAgo(5, 9, 1);
  const shop = property(mm, { street: "Lipova ulica 3", postal_code: "1000", city: "Ljubljana", country: "SI", type: "business", living_area: 85, year_built: 1931, purchase_year: year - 5, purchase_price_cents: 31_000_000, payment: "cash" }, [["not_in_use", boughtShop], ["long_term", addMonths(today, -26)]]);
  const shopStart = addMonths(today, -26);
  const shopLease = lease(shop, { start_date: shopStart, end_date: addDays(shiftDate(shopStart, 60), -1), due_day: 1, deposit_cents: 540_000, deposit_paid_on: addDays(shopStart, -10) }, [["Maja", "Kranjc"]], [[shopStart, 180_000], [addMonths(shopStart, 12), 185_400], [addMonths(shopStart, 24), 190_900]], today.slice(8) >= "02" ? thisMonth : lastMonth, 2, people.admin);
  cost(shop, { kind: "tax", name: null, start_date: addMonths(boughtShop, 0) }, [[boughtShop, 38_000, "yearly"]]);
  cost(shop, { kind: "insurance", company_id: safeHome, policy_number: "SD-5120-2290", coverage: "Building and fixtures", renewal_date: addDays(today, 150), start_date: addMonths(boughtShop, 0) }, [[boughtShop, 54_000, "yearly"]]);
  job(shop, addDays(today, -120), "Electrical safety inspection", electrician, 26_000, "owners");
  reminder(mm, shop.id, "Rent goes up with inflation (lease, clause 4)", addDays(shiftDate(shopStart, 36), -30), "none");
  doc(shop, "Lease agreement Kava Lipa", { lease_id: shopLease }, addDays(shopStart, -12), ["Commercial lease (sample)", "Premises at Lipova ulica 3, Ljubljana, 85 m2, for a cafe.", "Five years from the start date. Rent EUR 1,800 a month, up with inflation each year (clause 4).", "Tenant: Maja Kranjc (made up for the kunfin demo)."]);

  // A5: a building plot in Istria, waiting for a permit.
  const plot = property(mm, { street: "Vinogradska bb", postal_code: "52440", city: "Poreč", country: "HR", type: "building_plot", plot_area: 820, cadastral_parcel_number: "2317/4", cadastral_municipality: "Poreč", setup_hidden_at: null, purchase_year: year - 2, purchase_price_cents: 9_500_000, payment: "cash" }, [["not_in_use", yearsAgo(2, 6, 1)]], false, "porec.jpg");
  cost(plot, { kind: "municipal_fee", name: null, start_date: yearsAgo(2, 6, 1) }, [[yearsAgo(2, 6, 1), 6_000, "yearly"]]);
  reminder(mm, plot.id, "Ask the architect about the building permit", addDays(today, 24), "none", 0, "Plans are with the town office since spring.");

  // ── Fjordglim Holding ─────────────────────────────────────────────────────────────────────────────────────────────
  // B1: a three-room flat in Göteborg, in Swedish kronor.
  const boughtGbg = yearsAgo(3, 8, 1);
  const gbg = property(nl, { street: "Lindvägen 21", postal_code: "41301", city: "Göteborg", country: "SE", type: "apartment", floor: "2", building_floors: 4, living_area: 74, rooms: 3, year_built: 1962, currency: "SEK", purchase_year: year - 3, purchase_price_cents: 395_000_000, payment: "loan", loan_amount_cents: 260_000_000, loan_payment_cents: 1_150_000, loan_start: boughtGbg, loan_end: shiftDate(boughtGbg, 360) }, [["long_term", boughtGbg]], true, "goteborg.jpg");
  const gbgStart = addMonths(boughtGbg, 2);
  const gbgLease = lease(gbg, { start_date: gbgStart, due_day: 27, deposit_cents: 2_300_000, deposit_paid_on: gbgStart }, [["Erik", "Lundgren"]], [[gbgStart, 1_150_000], [`${year}-01-01` > gbgStart ? `${year}-01-01` : addMonths(gbgStart, 12), 1_190_000]], today.slice(8) >= "27" ? thisMonth : lastMonth, 25, people.owner);
  cost(gbg, { kind: "hoa", start_date: addMonths(boughtGbg, 0) }, [[boughtGbg, 345_000, "monthly"], [`${year}-01-01`, 362_000, "monthly"]]);
  cost(gbg, { kind: "insurance", company_id: trygg, policy_number: "TF-88-401266", coverage: "Home and liability", renewal_date: addDays(today, 95), start_date: addMonths(boughtGbg, 0) }, [[boughtGbg, 240_000, "yearly"]]);
  t.provider.push({ id: id(), utility_id: gbg.utility.electricity, valid_from: addMonths(boughtGbg, 0), company_id: nordPower, customer_number: "NE-4471902" });
  tenantBills(gbg.utility.electricity, addMonths(today, -18), 62_000, 31_000, "SEK");
  const bathroom = job(gbg, addDays(today, -200), "Repainted the bathroom", handyman, 1_850_000, "owners");
  doc(gbg, "Hyresavtal Lundgren", { lease_id: gbgLease }, gbgStart, ["Lease agreement (sample)", "Flat at Lindvagen 21, Goteborg, 74 m2, three rooms.", "Rent: SEK 11,500 a month, due on the 27th. Deposit: SEK 23,000.", "Tenant: Erik Lundgren (made up for the kunfin demo)."]);
  doc(gbg, "Invoice bathroom", { maintenance_id: bathroom }, addDays(today, -200), ["Invoice (sample)", "Hantverkarna Vast, Goteborg.", "Bathroom repainted, moisture-proof paint: SEK 18,500."]);
  job(gbg, addDays(today, -32), "Fixed a sticking balcony door", handyman, 240_000, "owners");
  reminder(nl, gbg.id, "Yearly meeting of the housing association", addDays(today, 33), "yearly", 1);

  // B2: a flat in Vienna whose tenant leaves in two months; the next tenant has already signed.
  const boughtVie = yearsAgo(4, 4, 1);
  const vie = property(nl, { street: "Kastaniengasse 9", postal_code: "1070", city: "Wien", country: "AT", type: "apartment", floor: "4", building_floors: 6, living_area: 58, rooms: 2, year_built: 1905, purchase_year: year - 4, purchase_price_cents: 34_000_000, payment: "cash" }, [["long_term", boughtVie]], true, "wien.jpg");
  const vieStart = addMonths(boughtVie, 2);
  const vieEnd = addDays(addMonths(today, 2), -1);
  lease(vie, { start_date: vieStart, end_date: vieEnd, due_day: 3, deposit_cents: 330_000, deposit_paid_on: vieStart }, [["Sophie", "Bauer"]], [[vieStart, 110_000], [addMonths(vieStart, 24), 115_000]], today.slice(8) >= "03" ? thisMonth : lastMonth, 2, people.owner);
  const nextVie = lease(vie, { start_date: addDays(vieEnd, 1), due_day: 3, deposit_cents: 375_000 }, [["Lukas", "Gruber"]], [[addDays(vieEnd, 1), 125_000]], null, 2, people.owner);
  doc(vie, "Mietvertrag Gruber", { lease_id: nextVie }, addDays(today, -9), ["Lease agreement (sample)", "Flat at Kastaniengasse 9, 1070 Wien, 58 m2.", `From ${addDays(vieEnd, 1)}, rent EUR 1,250 a month, due on the 3rd. Deposit: EUR 3,750.`, "Tenant: Lukas Gruber (made up for the kunfin demo)."]);
  cost(vie, { kind: "hoa", name: null, start_date: addMonths(boughtVie, 0) }, [[boughtVie, 21_000, "monthly"]]);
  cost(vie, { kind: "insurance", company_id: alpen, policy_number: "AV-7712-55", coverage: "Household and liability", renewal_date: addDays(today, 210), start_date: addMonths(boughtVie, 0) }, [[boughtVie, 18_000, "yearly"]]);
  reminder(nl, vie.id, "Hand-over with Sophie Bauer: meter readings and keys", vieEnd, "none");

  // B3: the flat in Stockholm the owners rent and live in.
  const homeStart = yearsAgo(2, 9, 1);
  const home = property(nl, { street: "Björkgatan 4", postal_code: "11350", city: "Stockholm", country: "SE", type: "apartment", floor: "1", living_area: 81, rooms: 3, currency: "SEK", ownership: "rent", housing: "rented" }, [["primary_home", homeStart]]);
  const homeLease = id();
  t.home_lease.push({ id: homeLease, property_id: home.id, landlord_name: "Fastighets AB Ekbacken", start_date: homeStart, notice_months: 3, due_day: 25, deposit_cents: 2_800_000, deposit_paid_on: addDays(homeStart, -14), currency: "SEK" });
  // The landlord's contacts on Housing: a desk with its support page, and a person (made up; phones from the fiction range).
  t.home_lease_contact.push(
    { id: id(), home_lease_id: homeLease, name: "Customer service", phone: phone(), email: "kundservice@example.com", website: "https://example.com/support" },
    { id: id(), home_lease_id: homeLease, name: "Anna Berg", phone: phone(), email: "anna.berg@example.com", website: null },
  );
  t.home_rent.push({ id: id(), home_lease_id: homeLease, valid_from: homeStart, amount_cents: 1_420_000, currency: "SEK" });
  t.home_rent.push({ id: id(), home_lease_id: homeLease, valid_from: `${year}-01-01`, amount_cents: 1_465_000, currency: "SEK" });
  for (const month of monthsFrom(homeStart, today.slice(8) >= "25" ? thisMonth : lastMonth)) {
    t.rent_payment.push({ id: id(), home_lease_id: homeLease, month, paid_on: onDay(month, 24), created_by: people.owner });
  }
  reminder(nl, home.id, "Read the electricity meter", addDays(today, 3), "monthly", 2);
  doc(home, "Rental agreement Ekbacken", { category: "home_lease" }, addDays(homeStart, -20), ["Rental agreement (sample)", "Flat at Bjorkgatan 4, Stockholm, 81 m2, three rooms.", "Landlord: Fastighets AB Ekbacken (made up). Rent SEK 14,200 a month, due on the 25th.", "Three months' notice."]);
  reminder(nl, null, "Prepare the yearly accounts for the accountant", `${today.slice(5) > "02-28" ? year + 1 : year}-02-28`, "yearly", 1);

  // A6: a flat in Zagreb whose tenant moved out three weeks ago: her deposit is still to return (the app asks for it),
  // viewings are planned.
  const boughtZg = yearsAgo(6, 5, 1);
  const zg = property(mm, { street: "Ulica Javora 8", postal_code: "10000", city: "Zagreb", country: "HR", type: "apartment", floor: "2", building_floors: 4, living_area: 48, rooms: 2, year_built: 1969, purchase_year: year - 6, purchase_price_cents: 11_800_000, payment: "cash" }, [["long_term", boughtZg]], true, "zagreb.jpg");
  const zgStart = addMonths(boughtZg, 1);
  const zgEnd = addDays(today, -21);
  const zgLease = lease(zg, { start_date: zgStart, end_date: zgEnd, due_day: 10, deposit_cents: 120_000, deposit_paid_on: zgStart }, [["Ivana", "Matić"]], [[zgStart, 52_000], [addMonths(zgStart, 24), 56_000], [addMonths(zgStart, 48), 61_000]], zgEnd, 8, people.editor);
  cost(zg, { kind: "hoa", start_date: zgStart }, [[boughtZg, 3_800, "monthly"]]);
  cost(zg, { kind: "tax", name: null, start_date: zgStart }, [[boughtZg, 9_000, "yearly"]]);
  tenantBills(zg.utility.electricity, addMonths(today, -18), 4_100, 1_900, "EUR");
  reminder(mm, zg.id, "Viewings with three people interested in the Zagreb flat", addDays(today, 4), "none", 0, "The listing went up last week.");
  doc(zg, "Lease agreement Matic", { lease_id: zgLease }, zgStart, ["Lease agreement (sample)", "Flat at Ulica Javora 8, 10000 Zagreb, 48 m2.", "Rent: EUR 520 a month, due on the 10th. Deposit: EUR 1,200.", "Tenant: Ivana Matic (made up for the kunfin demo)."]);
  doc(zg, "Move-out record", { lease_id: zgLease }, zgEnd, ["Move-out record (sample)", `Flat handed back on ${zgEnd}. Keys: 3 of 3.`, "Meters: electricity 18,402 kWh, water 1,206 m3.", "Wall in the bedroom to repaint; otherwise as at move-in."]);
  // A6b: its storage room in the basement, an extra of A6.
  const storage = id();
  t.property.push({ id: storage, organization_id: mm, type: "storage", name: "Storage room", space_number: "S-3", street: "Ulica Javora 8", postal_code: "10000", city: "Zagreb", country: "HR", main_property_id: zg.id });
  t.property_use.push({ id: id(), property_id: storage, use: "not_in_use", valid_from: boughtZg });
  t.property_link.push({ id: id(), property_id: storage, main_property_id: zg.id, valid_from: boughtZg });

  // A7: a berth in a Split marina for the owners' own boat.
  const boughtBerth = yearsAgo(2, 4, 1);
  const berth = property(mm, { street: "Obala Lučice 1", postal_code: "21000", city: "Split", country: "HR", type: "berth", name: "Berth B-14", space_number: "B-14", berth_length: 10, berth_width: 3.5, purchase_year: year - 2, purchase_price_cents: 4_200_000, payment: "cash" }, [["own_use", boughtBerth]], false, "marina.jpg");
  cost(berth, { kind: "other", name: "Marina fee", company_id: marina, start_date: addMonths(boughtBerth, 0) }, [[boughtBerth, 180_000, "yearly"]]);
  cost(berth, { kind: "insurance", company_id: safeHome, policy_number: "SD-7781-3302", coverage: "Berth and pontoon liability", renewal_date: nextOn(boughtBerth), start_date: addMonths(boughtBerth, 0) }, [[boughtBerth, 9_500, "yearly"]]);
  job(berth, addDays(today, -60), "Replaced the mooring lines", null, 18_000, "owners");

  // B4: the owners' own holiday cabin in Norway, in Norwegian kroner, bought with a loan.
  const boughtCabin = yearsAgo(5, 6, 1);
  const cabin = property(nl, { street: "Fjellstien 12", postal_code: "3560", city: "Hemsedal", country: "NO", type: "house", living_area: 64, plot_area: 900, rooms: 3, building_floors: 1, year_built: 1974, currency: "NOK", purchase_year: year - 5, purchase_price_cents: 280_000_000, payment: "loan", loan_amount_cents: 180_000_000, loan_payment_cents: 1_050_000, loan_start: boughtCabin, loan_end: shiftDate(boughtCabin, 300) }, [["holiday_home", boughtCabin]], true, "cabin.jpg");
  cost(cabin, { kind: "municipal_fee", name: null, start_date: addMonths(boughtCabin, 0) }, [[boughtCabin, 420_000, "yearly"]]);
  const cabinPolicy = cost(cabin, { kind: "insurance", company_id: nordForsikring, policy_number: "NV-30-998127", coverage: "Cabin, contents and liability", renewal_date: nextOn(boughtCabin), start_date: addMonths(boughtCabin, 0) }, [[boughtCabin, 650_000, "yearly"]]);
  job(cabin, addDays(today, -95), "Chimney swept and checked", fjell, 120_000, "owners");
  job(cabin, yearsAgo(1, 7, 10), "Grass roof trimmed and drains cleared", fjell, 350_000, "owners");
  reminder(nl, cabin.id, "Turn off the water before the frost", `${today.slice(5) > "10-15" ? year + 1 : year}-10-15`, "yearly", 2);
  doc(cabin, "Forsikringsbevis NV-30-998127", { contract_id: cabinPolicy }, boughtCabin, ["Insurance policy (sample)", "Nordvest Forsikring, policy NV-30-998127.", "Covers the cabin, its contents and liability. Premium: NOK 6,500 a year."]);

  // ── Casa Serena ─────────────────────────────────────────────────────────────────────────────────────────────────
  // C1: a flat in Trieste, let long-term to a couple.
  const boughtTs = yearsAgo(3, 10, 1);
  const ts = property(cs, { street: "Via dei Tigli 6", postal_code: "34121", city: "Trieste", country: "IT", type: "apartment", floor: "3", building_floors: 5, living_area: 70, rooms: 3, year_built: 1912, purchase_year: year - 3, purchase_price_cents: 21_000_000, payment: "cash" }, [["long_term", boughtTs]]);
  const tsStart = addMonths(boughtTs, 2);
  const tsLease = lease(ts, { start_date: tsStart, due_day: 5, deposit_cents: 234_000, deposit_paid_on: tsStart }, [["Marco", "Bianchi"], ["Chiara", "Bianchi"]], [[tsStart, 78_000], [addMonths(tsStart, 12), 80_000], [addMonths(tsStart, 24), 82_000]], today.slice(8) >= "05" ? thisMonth : lastMonth, 4, people.editor);
  cost(ts, { kind: "hoa", start_date: addMonths(boughtTs, 0) }, [[boughtTs, 9_000, "monthly"]]);
  cost(ts, { kind: "tax", name: null, start_date: addMonths(boughtTs, 0) }, [[boughtTs, 64_000, "yearly"]]);
  cost(ts, { kind: "insurance", company_id: assicura, policy_number: "AL-4402-17", coverage: "Building and liability", renewal_date: addDays(today, 60), start_date: addMonths(boughtTs, 0) }, [[boughtTs, 17_500, "yearly"]]);
  tenantBills(ts.utility.electricity, addMonths(today, -18), 4_800, 2_000, "EUR");
  job(ts, addDays(today, -90), "Fixed a leaking radiator valve", idraulico, 14_000, "owners");
  doc(ts, "Contratto di locazione Bianchi", { lease_id: tsLease }, tsStart, ["Lease agreement (sample)", "Flat at Via dei Tigli 6, 34121 Trieste, 70 m2.", "Rent: EUR 780 a month, due on the 5th. Deposit: EUR 2,340.", "Tenants: Marco and Chiara Bianchi (made up for the kunfin demo)."]);

  // C2: a holiday flat at Lake Garda, let to guests from May to September.
  const boughtGarda = yearsAgo(2, 2, 1);
  const garda = property(cs, { street: "Via degli Ulivi 3", postal_code: "37018", city: "Malcesine", country: "IT", type: "apartment", floor: "1", building_floors: 3, living_area: 55, rooms: 2, year_built: 1998, purchase_year: year - 2, purchase_price_cents: 29_000_000, payment: "loan", loan_amount_cents: 15_000_000, loan_payment_cents: 82_000, loan_start: boughtGarda, loan_end: shiftDate(boughtGarda, 300) }, [["short_term", boughtGarda]], true, "garda.jpg");
  stays(garda, boughtGarda, "05-15", 18, 145_000, 98_000, 200);
  cost(garda, { kind: "hoa", start_date: addMonths(boughtGarda, 0) }, [[boughtGarda, 12_000, "monthly"]]);
  cost(garda, { kind: "municipal_fee", name: null, start_date: addMonths(boughtGarda, 0) }, [[boughtGarda, 26_000, "yearly"]]);
  job(garda, addDays(today, -70), "Deep clean after the season", null, 22_000, "owners");
  reminder(cs, garda.id, "Renew the holiday-rental registration", addDays(today, 45), "yearly", 1);

  return { tables: t, memberships, files };
}
