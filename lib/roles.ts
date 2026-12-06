// A person's role in a company (docs/roadmap.md, Permissions). An administrator counts as an owner everywhere.
export const ROLES = ["owner", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

// Owners and editors change the work (leases, bills, costs, maintenance, reminders, documents); viewers only look.
export const canEdit = (member: { role: Role }) => member.role !== "viewer";
// Owners also change the properties themselves, the company's settings and its people.
export const canOwn = (member: { role: Role }) => member.role === "owner";

// The role a person has in a company: an administrator is an owner of every company; without a role there, null.
export function roleIn(isAdmin: boolean, role: unknown): Role | null {
  return isAdmin ? "owner" : isRole(role) ? role : null;
}
