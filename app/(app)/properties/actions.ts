"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tenantNames } from "@/lib/attention";
import { requireOwnerOf } from "@/lib/auth";
import { getBookings } from "@/lib/bookings";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import { agreementSettled, getHomeLease } from "@/lib/housing";
import { EXTRA_KINDS, extraDocumentPath, extraNumbers, extrasOf, extrasToSave, linkDateError, movingDocuments, parseExtras, type ExtraField } from "@/lib/extras";
import { EXTRA_WORDS, messages } from "@/lib/i18n";
import { todayIso, type Locale } from "@/lib/i18n/locale";
import { getLeases } from "@/lib/leases";
import { getProperty, getPropertyLinks, getPropertyUses, landRegisterOf, listExtras, UUID, type Property } from "@/lib/properties";
import { parseSection, sectionsFor, type Section } from "@/lib/property-sections";
import { landRegisterKey } from "@/lib/land-register";
import { getOrganization, listOwnedOrganizations } from "@/lib/organization";
import { createClient } from "@/lib/supabase/server";
import { bookingConflicts, homeLeaseConflict, isUse, leaseConflicts, usesAllowed, type UsePeriod } from "@/lib/uses";
import { isMainType } from "@/lib/wizard";
import { isPhotoPath, MAX_DOCUMENT_BYTES, parseProperty, parseSalePrice, parseUnlink, parseUseHistory, placeOf, type FieldError, type LinkField, type PropertyField, type PropertyType, type UseHistoryError } from "@/lib/validate";

export type PropertyFormState = {
  errors?: Partial<Record<PropertyField | ExtraField | LinkField | "mainId", FieldError>>;
  historyErrors?: Record<string, UseHistoryError>; // "history.<row>", or "history" for the whole list
  // A lease the new history would leave outside long-term rental: end or cancel it first. home: the home's rental
  // agreement (Housing) it would put in a rental (names: who it is rented from). bookingFuture / bookingPast: a booking
  // it would leave outside short-term rental (names: its guest, empty once removed: the form says so).
  conflict?: { when: "running" | "future" | "past" | "home" | "bookingFuture" | "bookingPast"; names: string; start: string; end: string | null };
  values?: Partial<Record<PropertyField | LinkField, string>>; // what was typed, so a failed save keeps it
  failed?: boolean;
  done?: boolean; // an edit was saved, so its dialog closes
};

const FIELDS: PropertyField[] = [
  "street", "postalCode", "city", "type", "floor", "buildingFloors", "livingArea", "rooms", "yearBuilt",
  "purchaseYear", "purchasePrice", "cadastralOffice", "cadastralBranch", "cadastralMunicipality", "cadastralParcelNumber",
  "ownFunds", "loanAmount", "loanPayment", "loanStart", "loanEnd", "currency", "country", "ownership", "payment", "paymentNote",
  "plotArea", "spaceNumber", "berthLength", "berthWidth", "photoX", "photoY", "photoZoom", "name",
];

// Step 1 of a property photo: a one-time upload address, so the browser sends the photo (already shrunk to a JPEG)
// straight to private storage. The form then saves the path with the property. propertyId can be a new property's
// id, made by its dialog before the property exists.
// shortcut: a photo uploaded on a form that is then abandoned stays in storage unused; clean up if that ever adds up.
export async function preparePhotoUpload(propertyId: string, size: number) {
  await requireOwnerOf();
  if (!UUID.test(propertyId) || !Number.isInteger(size) || size < 1 || size > MAX_DOCUMENT_BYTES) return { ok: false } as const;
  const path = `property-photos/${propertyId}/${crypto.randomUUID()}.jpg`;
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUploadUrl(path);
  if (error) return { ok: false } as const;
  return { ok: true, path, token: data.token } as const;
}

// A new property (the Add property wizard), created with the id the wizard made (newId), its use (use) from today and,
// for an apartment, house or business space, what comes with it (the extras step: lib/extras.ts), in one transaction
// (create_property). It goes into the company its form names (organizationId; Settings → Properties' company), else
// the one the page is in. Owners of that company only; the database refuses others too. Its Edit saves each section
// on its own (below). Rented extras' fixed costs are named in the language of who adds them.
export async function saveProperty(_state: PropertyFormState, formData: FormData): Promise<PropertyFormState> {
  const organizationId = String(formData.get("organizationId") ?? "") || (await getOrganization()).id;
  if (!UUID.test(organizationId)) return { failed: true };
  const member = await requireOwnerOf(organizationId);
  const values = typedValues(formData, FIELDS);
  const parsed = parseProperty(formData);
  const extras = isMainType(String(formData.get("type"))) ? parseExtras((name) => formData.get(name), EXTRA_KINDS) : { value: [], errors: {} };
  if (!parsed.ok || Object.keys(extras.errors).length > 0) return { errors: { ...(parsed.ok ? {} : parsed.errors), ...extras.errors }, values };
  const id = String(formData.get("newId") ?? "");
  if (!UUID.test(id)) return { failed: true, values };
  // A use its type offers (usesFor); one without (none of its type's picked) is told so under Type too.
  const use = formData.get("use");
  if (!isUse(use) || !usesAllowed(parsed.value.type, [use])) return { errors: { type: "useNotForType" }, values };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_property", {
    p_property: { ...parsed.value, id, organization_id: organizationId },
    p_use: use,
    p_extras: extrasToSave(extras.value, extraWords(member.locale)),
  });
  const refused = refusal(error);
  if (refused || !data) return { ...(refused ?? { failed: true }), values };
  revalidatePath("/", "layout");
  redirect(`/properties/${data}`); // the new property opens its page
}

// "Belongs to a property" (the wizard's Garage or parking and Storage cards, and + Add extra): how many of one kind
// (type), owned or rented, added to the main property mainId in one transaction (add_extras), named as extraNames
// names them. The main property must be an apartment, house or business space, not archived; owners of its company
// only (the database refuses others too). Its page opens, where the extras are listed; from + Add extra (stay: the
// Overview's Extras card, the Edit's Extras window) the window just closes, so Settings stays Settings.
export async function addExtras(mainId: string, _state: PropertyFormState, formData: FormData): Promise<PropertyFormState> {
  const main = await getProperty(mainId); // null for an id that is no UUID
  if (!main || main.main_property_id || main.archived_at || !isMainType(main.type)) return { failed: true };
  const member = await requireOwnerOf(main.organization_id);
  const kind = EXTRA_KINDS.find((k) => k === formData.get("type"));
  if (!kind) return { errors: { type: "required" } };
  const extras = parseExtras((name) => formData.get(name), [kind]);
  if (Object.keys(extras.errors).length > 0) return { errors: extras.errors };
  if (extras.value.length === 0) return { failed: true }; // the wizard counts from 1
  const supabase = await createClient();
  // Numbered on from the highest of the extras it has, archived ones too, so a name never comes back ("Garage" → "Garage 2").
  const from = extraNumbers(extrasOf(await listExtras(main.organization_id), main.id), EXTRA_WORDS);
  const { error } = await supabase.rpc("add_extras", { p_main: main.id, p_extras: extrasToSave(extras.value, extraWords(member.locale), from) });
  if (error) return { failed: true };
  revalidatePath("/", "layout");
  if (formData.get("stay") === "1") return { done: true };
  redirect(`/properties/${main.id}`);
}

// What new extras are called, in the language of who adds them ("Parking 1").
const extraWords = (locale: Locale) => messages(locale).property.extraNames;

// The fields of Unlink, Sold and Link one you have, kept as typed when a save fails.
const LINK_FIELDS = ["on", "use", "extraId", "salePrice", "street", "postalCode", "city", "country"] as const;

// Unlink (an extra's Edit): from a day (after its latest link change, today at the latest) the extra is a property of
// its own, with its use from then and its own address (the form fills in its main property's). What was recorded until
// then stays on the main property; its running costs there end, and its open reminders go with it (unlink_extra), then
// its documents (moveExtraDocuments). Owners of its company only. Documents left behind: the page it was opened on
// (from: Settings → Properties, else the main property's Overview) says so on the main property (A refused change).
export async function unlinkExtra(extraId: string, _state: PropertyFormState, form: FormData): Promise<PropertyFormState> {
  const extra = await getProperty(extraId); // null for an id that is no UUID
  if (!extra || !extra.main_property_id || extra.archived_at) return { failed: true };
  const member = await requireOwnerOf(extra.organization_id);
  const values = typedValues(form, LINK_FIELDS);
  const on = values.on.trim();
  const dateError = linkDateError(await getPropertyLinks(extra.id), on, todayIso());
  const parsed = parseUnlink(form);
  if (dateError || !parsed.ok) return { errors: { ...(parsed.ok ? {} : parsed.errors), ...(dateError && { on: dateError }) }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlink_extra", { p_extra: extra.id, p_on: on, p_use: parsed.value.use, p_address: parsed.value.address });
  if (error) return linkSaved(error, values);
  const main = extra.main_property_id;
  const stayed = await moveExtraDocuments(main, extra.id);
  if (stayed === 0) return linkSaved(null, values);
  revalidatePath("/", "layout");
  const notice = { error: "documentsStayed", ...(stayed > 0 && { n: String(stayed) }), at: main };
  if (form.get("from") !== "settings") redirect(`/properties/${main}/extras?${new URLSearchParams(notice)}`);
  const slug = (await listOwnedOrganizations(member.id, member.isAdmin)).find((o) => o.id === extra.organization_id)?.slug;
  redirect(`/settings/properties?${new URLSearchParams({ ...(slug ? { company: slug } : {}), ...notice })}`);
}

// An unlinked extra's documents on its last main property (lib/extras.ts movingDocuments), one by one: the file copied
// to the extra's folder, the record moved to it (move_extra_document: property, path), the old file removed. Storage
// can't be copied in the database, so this is two steps per document, not one transaction: it stops at the first that
// fails, removes the copy made for it, and leaves it and the rest on the main property, still marked with the extra.
// A record never points at a missing file; an old file whose removal fails is left over, named by no record.
// Returns how many stayed (-1: they couldn't be listed).
async function moveExtraDocuments(mainId: string, extraId: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document")
    .select("id, path, property_id, extra_id, contract_id, maintenance_id, lease_id, expense_id, utility_id")
    .eq("property_id", mainId)
    .eq("extra_id", extraId);
  if (error) return -1;
  const documents = movingDocuments(data, mainId, extraId);
  for (const [i, document] of documents.entries()) {
    const to = extraDocumentPath(document.path, extraId);
    if (!to || (await supabase.storage.from(DOCUMENT_BUCKET).copy(document.path, to)).error) return documents.length - i;
    if ((await supabase.rpc("move_extra_document", { p_document: document.id, p_path: to })).error) {
      await supabase.storage.from(DOCUMENT_BUCKET).remove([to]);
      return documents.length - i;
    }
    await supabase.storage.from(DOCUMENT_BUCKET).remove([document.path]);
  }
  return 0;
}

// Sold (an extra not rented, its ownership unset too: the day and, optional, the price) or Stopped renting (a rented
// one: the day, no price): it is archived, so it leaves its main property's page; its running costs there end, and
// what was recorded stays (end_extra). Owners of its company only.
export async function endExtra(extraId: string, _state: PropertyFormState, form: FormData): Promise<PropertyFormState> {
  const extra = await getProperty(extraId);
  if (!extra || !extra.main_property_id || extra.archived_at) return { failed: true };
  await requireOwnerOf(extra.organization_id);
  const values = typedValues(form, LINK_FIELDS);
  const on = values.on.trim();
  const dateError = linkDateError(await getPropertyLinks(extra.id), on, todayIso());
  const price = extra.ownership === "rent" ? ({ ok: true, value: null } as const) : parseSalePrice(form.get("salePrice"));
  if (dateError || !price.ok) return { errors: { ...(dateError && { on: dateError }), ...(!price.ok && { salePrice: price.error }) }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_extra", { p_extra: extra.id, p_on: on, p_price_cents: price.value ?? undefined });
  return linkSaved(error, values);
}

// Link one you have (the main property's Extras window): a garage, parking spot or storage of the company, on its own
// (lib/extras.ts linkCandidates), becomes its extra from a day; its own past stays its own and its running costs end
// (link_extra). Owners of the main property's company only; the database refuses one that doesn't fit (KU006) or has
// a lease on or after the day (KU009).
export async function linkExtra(mainId: string, _state: PropertyFormState, form: FormData): Promise<PropertyFormState> {
  const main = await getProperty(mainId);
  if (!main || main.main_property_id || main.archived_at || !isMainType(main.type)) return { failed: true };
  await requireOwnerOf(main.organization_id);
  const values = typedValues(form, LINK_FIELDS);
  const extra = await getProperty(values.extraId); // null for an id that is no UUID
  const on = values.on.trim();
  const dateError = extra && linkDateError(await getPropertyLinks(extra.id), on, todayIso());
  if (!extra || dateError) return { errors: { ...(!extra && { extraId: "required" }), ...(dateError && { on: dateError }) }, values };
  const supabase = await createClient();
  const { error } = await supabase.rpc("link_extra", { p_extra: extra.id, p_main: main.id, p_on: on });
  return linkSaved(error, values);
}

// After Unlink, Sold or Link one you have: done, or the database's refusal on the day. KU010: after the company's
// today; KU008: not after the extra's latest link change (both checked before saving; this is the race, or another
// time zone); KU009: a lease on or after the day it is linked.
function linkSaved(error: { code?: string } | null, values: PropertyFormState["values"]): PropertyFormState {
  if (error?.code === "KU010") return { errors: { on: "inFuture" }, values };
  if (error?.code === "KU008") return { errors: { on: "notAfterLink" }, values };
  if (error?.code === "KU009") return { errors: { on: "leaseRunning" }, values };
  if (error) return { failed: true, values };
  revalidatePath("/", "layout");
  return { done: true };
}

// The photo's Change in a property's Edit, saved on its own: the photo ("keep", "" to remove, or a new upload's path)
// and where it sits in the header (photoX, photoY, photoZoom). Owners of the property's company only.
export async function savePropertyPhoto(propertyId: string, _state: PropertyFormState, form: FormData): Promise<PropertyFormState> {
  const saved = await getProperty(propertyId);
  if (!saved) return { failed: true };
  await requireOwnerOf(saved.organization_id);
  const photo = String(form.get("photo") ?? "keep");
  if (photo !== "keep" && photo !== "" && !isPhotoPath(propertyId, photo)) return { failed: true };
  const row = photo === "keep" ? placeOf(form) : { ...placeOf(form), photo_path: photo || null };
  const supabase = await createClient();
  const { error } = await supabase.from("property").update(row).eq("id", propertyId);
  if (error) return { failed: true };
  // A replaced or removed photo's file goes too.
  if (photo !== "keep" && saved.photo_path && saved.photo_path !== photo) await supabase.storage.from(DOCUMENT_BUCKET).remove([saved.photo_path]);
  revalidatePath("/", "layout");
  return { done: true };
}

// A changed use history, saved in one step, unless it would leave a lease outside long-term rental (the first such
// lease is named, so the form can say what to end first), leave a booking outside short-term rental, or put a home's
// rental agreement in a rental. Nothing to do (null) when it is as saved; "saved" once saved.
// The type goes with it (p_type), so a type and uses that only fit together (house as a primary home → garage of our
// own use) pass the database's check (KU005) in one step.
async function saveHistory(id: string, history: UsePeriod[], type: string): Promise<Pick<PropertyFormState, "conflict" | "errors" | "failed"> | "saved" | null> {
  const saved = await getPropertyUses(id);
  if (JSON.stringify(saved) === JSON.stringify(history)) return null;
  const { current, upcoming, previous } = await getLeases(id);
  const leases = [...(current ? [current] : []), ...upcoming, ...previous];
  const clash = leaseConflicts(history, leases, todayIso())[0];
  const lease = clash && leases.find((l) => l.id === clash.leaseId);
  if (clash && lease) return { conflict: { when: clash.when, names: tenantNames(lease), start: lease.start_date, end: lease.end_date } };
  const bookings = await getBookings(id);
  const stay = bookingConflicts(history, bookings, todayIso())[0];
  const booking = stay && bookings.find((b) => b.id === stay.bookingId);
  if (stay && booking) {
    const when = stay.when === "future" ? "bookingFuture" : "bookingPast";
    return { conflict: { when, names: booking.guest_name ?? "", start: booking.check_in, end: booking.check_out } };
  }
  const home = await getHomeLease(id);
  if (home && homeLeaseConflict(history, home)) return { conflict: { when: "home", names: home.landlord_name, start: home.start_date, end: home.end_date } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_property_uses", { p_property_id: id, p_uses: history, p_type: type });
  return refusal(error) ?? "saved";
}

// One section of a property's Edit (lib/property-sections.ts), saved on its own: only its columns change. "what" saves
// the type with the whole use history (historyUse / historyFrom rows): uses its type offers, and no lease, booking or
// home's agreement left outside its use (saveHistory). Owners of the property's company only. Bind propertyId and
// section for useActionState.
export async function savePropertySection(propertyId: string, section: Section, _state: PropertyFormState, form: FormData): Promise<PropertyFormState> {
  const saved = await getProperty(propertyId); // null for an id that is no UUID
  // section comes from the browser (bound), so it is checked too: one of the type's sections (a berth has no land
  // register; an extra has its name, and no What or Where).
  if (!saved || !sectionsFor(saved.type as PropertyType, saved.main_property_id !== null).includes(section)) return { failed: true };
  await requireOwnerOf(saved.organization_id);
  const values = typedValues(form, FIELDS.filter((field) => form.has(field)));
  form.set("savedType", saved.type); // the type changes within the kind of the one saved, not of what the page sent
  const { value, errors } = parseSection(section, form, landRegisterOf(saved));
  const history = section === "what" ? parseUseHistory(form) : null;
  if (Object.keys(errors).length > 0 || history?.ok === false) {
    return { errors, historyErrors: history?.ok === false ? history.errors : undefined, values };
  }
  if (history?.ok) {
    const type = String(value.type);
    if (!usesAllowed(type, history.value.map((period) => period.use))) return { errors: { type: "useNotForType" }, values };
    const outcome = await saveHistory(propertyId, history.value, type);
    // A changed history was saved with the type (save_property_uses' p_type): nothing else to write.
    if (outcome === "saved") {
      revalidatePath("/", "layout");
      return { done: true };
    }
    if (outcome) return { ...outcome, values };
  }
  if (await mustMoveOutFirst(saved, value.ownership)) return { errors: { ownership: "moveOutFirst" }, values };
  const supabase = await createClient();
  const { data, error } = await supabase.from("property").update(value).eq("id", propertyId).select("id").single();
  const refused = refusal(error);
  if (refused || !data) return { ...(refused ?? { failed: true }), values };
  revalidatePath("/", "layout"); // the property's pages, Settings → Properties and the property menu
  return { done: true };
}

// What was typed, with another country's land register, so a failed save keeps it.
function typedValues(form: FormData, fields: readonly (PropertyField | LinkField)[]) {
  const sent = [...fields, ...[...form.keys()].filter((name) => landRegisterKey(name))];
  return Object.fromEntries(sent.map((field) => [field, String(form.get(field) ?? "")]));
}

// One the owners rent stays so until Move out on Housing is done (its agreement has ended, the deposit is settled).
async function mustMoveOutFirst(saved: Property | null, ownership: unknown): Promise<boolean> {
  const home = saved?.ownership === "rent" && ownership === "own" ? await getHomeLease(saved.id) : null;
  return home !== null && !agreementSettled(home, todayIso());
}

// The database's refusals a form can explain. KU003: the currency changed while the property already has amounts (the
// form locks it; this is the race). KU005: a use its type doesn't offer (checked before saving; this is the race).
function refusal(error: { code?: string } | null): Pick<PropertyFormState, "errors" | "failed"> | null {
  if (error?.code === "KU003") return { errors: { currency: "currencyFixed" } };
  if (error?.code === "KU005") return { errors: { type: "useNotForType" } };
  return error ? { failed: true } : null;
}

// Archiving hides a property; nothing is deleted, and restoring brings it back. A main property takes its extras along
// (the database: property_archived): they are archived with it, and restoring it restores those archived with it.
export async function setArchived(id: string, archived: boolean) {
  await requireOwnerOf((await getProperty(id))?.organization_id);
  const supabase = await createClient();
  const { error } = await supabase
    .from("property")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw error;
  revalidatePath("/", "layout");
}

export type MoveState = { failed?: boolean; done?: boolean };

// Move a property to another company (Settings → Properties → Move): an administrator, or an owner of both companies;
// the target an active one. Everything that belongs to it goes along; its reminders and extras by the database
// (property_moved). An extra is never moved on its own (it follows its main property; the database refuses, KU006).
export async function moveProperty(id: string, _state: MoveState, formData: FormData): Promise<MoveState> {
  const property = await getProperty(id);
  const to = String(formData.get("organizationId") ?? "");
  if (!property || !UUID.test(to) || to === property.organization_id) return { failed: true };
  const member = await requireOwnerOf(property.organization_id);
  if (!(await listOwnedOrganizations(member.id, member.isAdmin)).some((o) => o.id === to)) return { failed: true };
  const supabase = await createClient();
  const { error } = await supabase.from("property").update({ organization_id: to }).eq("id", id);
  if (error) return { failed: true };
  revalidatePath("/", "layout");
  return { done: true };
}

// Only a property added by mistake: the database refuses one with leases or costs, or a main property with extras
// (archive it instead), and Settings → Properties and an extra's Edit offer Delete only for empty ones
// (listUsedPropertyIds).
export async function deleteProperty(id: string) {
  const property = await getProperty(id);
  const member = await requireOwnerOf(property?.organization_id);
  const supabase = await createClient();
  const { error } = await supabase.from("property").delete().eq("id", id);
  // An extra added since the page offered Delete, or something recorded with an extra since (a row referring to it:
  // 23503): Settings → Properties says why on the (main) property's row (docs/ui.md, A refused change:
  // ?error=extras&at=<id>) instead of an error page.
  const extra = property?.main_property_id ?? null;
  if (error && property && (extra ? error.code === "23503" : extrasOf(await listExtras(property.organization_id), id).length > 0)) {
    const slug = (await listOwnedOrganizations(member.id, member.isAdmin)).find((o) => o.id === property.organization_id)?.slug;
    redirect(`/settings/properties?${new URLSearchParams({ ...(slug ? { company: slug } : {}), error: extra ? "extraUsed" : "extras", at: extra ?? id })}`);
  }
  if (error) throw error;
  revalidatePath("/", "layout");
}

// "Hide" on a new property's "Finish setting up" card (its Overview): the card stays away for everyone; the owners can
// still add each thing from its tab or the property's Edit.
export async function hideSetup(id: string) {
  const property = await getProperty(id);
  if (!property) return;
  await requireOwnerOf(property.organization_id);
  const supabase = await createClient();
  const { error } = await supabase.from("property").update({ setup_hidden_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
  revalidatePath(`/properties/${id}`);
}
