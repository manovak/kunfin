import { dropAllTables } from "./drop.ts";

// For the database tests only: empties the test database (TEST_DATABASE_URL), so a test can start from nothing. It
// refuses any database whose name doesn't end in _test.
export async function emptyTestDatabase(target: string) {
  await dropAllTables(target, (name) => name.endsWith("_test"));
}
