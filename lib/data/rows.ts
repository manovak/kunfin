import type { Insertable, Selectable } from "kysely";
import type { DB } from "../db/types.ts";

// Rows as the pages read them: a time (datetime) as ISO text ("2026-12-07T10:00:00.000Z"), as before the move to
// MySQL/MariaDB; a date is already "YYYY-MM-DD" (lib/db/client.ts) and everything else stays as it is.
export type RowOf<R> = { [K in keyof R]: R[K] extends Date ? string : R[K] extends Date | null ? string | null : R[K] };

// A table's row as the pages read it (what lib/data hands out): its columns but the generated ones (as main_key).
export type Row<T extends keyof DB> = RowOf<Pick<Selectable<DB[T]>, keyof Insertable<DB[T]> & keyof Selectable<DB[T]>>>;

export function asRow<R extends object>(row: R): RowOf<R> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value])) as RowOf<R>;
}
