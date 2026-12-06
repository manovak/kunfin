import { test } from "node:test";
import assert from "node:assert/strict";
import { exportSheets, type ExportTexts } from "./export-sheets.ts";

const t: ExportTexts = {
  summary: "Summary",
  income: "Income",
  costs: "Costs",
  title: "{company} · {year}",
  note: "",
  totalIn: "Total in {currency}",
  columns: { property: "Property", city: "City", country: "Country", currency: "Currency", income: "Income", costs: "Costs", result: "Result", date: "Date", what: "What", kind: "Kind", amount: "Amount" },
  parts: { housing: "Housing", bills: "Bills", utilities: "Utilities", insurance: "Insurance", maintenance: "Maintenance", extras: "Extras" },
};

test("exportSheets: a summary row per property and a total per currency; income and costs by date, with their kind", () => {
  const split = { name: "Gundulićeva 12", city: "Split", country: "Croatia", currency: "EUR", items: [
    { date: "2025-02-01", cents: 80000, type: "rent" as const, what: "Rent" },
    { date: "2025-01-01", cents: 80000, type: "rent" as const, what: "Rent" },
    { date: "2025-01-10", cents: 4820, type: "cost" as const, what: "Electricity" },
    { date: "2025-03-15", cents: 18290, type: "insurance" as const, what: "Insurance" },
  ] };
  const zadar = { name: "Obala 3", city: "Zadar", country: "Croatia", currency: "EUR", items: [{ date: "2025-01-10", cents: 26000, type: "maintenance" as const, what: "Maintenance: boiler" }] };
  const goteborg = { name: "Kungsgatan 8", city: "Göteborg", country: "Sweden", currency: "SEK", items: [{ date: "2025-01-25", cents: 1100000, type: "rent" as const, what: "Rent" }] };
  const [summary, income, costs] = exportSheets("Adria Homes", "2025", "Made 22.11.2026.", [split, zadar, goteborg], t);

  assert.deepEqual(summary.rows[0].cells, ["Adria Homes · 2025"]);
  // Property, city, country, currency, income, housing, bills, utilities, insurance, maintenance, extras, costs, result.
  assert.deepEqual(summary.rows[4].cells, ["Gundulićeva 12", "Split", "Croatia", "EUR", { cents: 160000 }, { cents: 0 }, { cents: 4820 }, { cents: 0 }, { cents: 18290 }, { cents: 0 }, { cents: 0 }, { cents: 23110 }, { cents: 136890 }]);
  const totals = summary.rows.slice(-2).map((row) => row.cells);
  assert.deepEqual(totals[0], ["Total in EUR", null, null, "EUR", { cents: 160000 }, { cents: 0 }, { cents: 4820 }, { cents: 0 }, { cents: 18290 }, { cents: 26000 }, { cents: 0 }, { cents: 49110 }, { cents: 110890 }]);
  assert.equal(totals[1][0], "Total in SEK"); // never added to euros

  assert.deepEqual(income.rows.slice(1).map((row) => row.cells.slice(0, 2)), [[{ date: "2025-01-01" }, "Gundulićeva 12"], [{ date: "2025-01-25" }, "Kungsgatan 8"], [{ date: "2025-02-01" }, "Gundulićeva 12"]]);
  // Same day: by property; each with its kind.
  assert.deepEqual(costs.rows[1].cells, [{ date: "2025-01-10" }, "Gundulićeva 12", "Bills", "Electricity", { cents: 4820 }, "EUR"]);
  assert.deepEqual(costs.rows[2].cells, [{ date: "2025-01-10" }, "Obala 3", "Maintenance", "Maintenance: boiler", { cents: 26000 }, "EUR"]);
});
