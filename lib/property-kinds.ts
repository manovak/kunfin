import { kindOfType, type TypeKind } from "./validate.ts";

// The kinds in the order the filter chips show them (Settings → Properties).
export const KIND_ORDER: TypeKind[] = ["building", "land", "space", "water"];

// How many of the given property types are of each kind; a kind with none is left out, an unknown type is ignored.
export function kindCounts(types: string[]): Partial<Record<TypeKind, number>> {
  const counts: Partial<Record<TypeKind, number>> = {};
  for (const type of types) {
    const kind = kindOfType(type);
    if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}
