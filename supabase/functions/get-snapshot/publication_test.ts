import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { pickCompletePublication, type PublicationRow } from "./publication.ts";

const pub = (id: string, month: string, total = 26): PublicationRow => ({
  id, month, published_at: `${month}-01T02:00:00Z`, total_units: total, succeeded_units: total, budget_included: true,
});

Deno.test("a publication with no stored records is never served", () => {
  const picked = pickCompletePublication(
    [pub("dec", "2026-12"), pub("nov", "2026-11"), pub("oct", "2026-10")],
    { dec: { unitRows: 0, budgetRows: 0 }, nov: { unitRows: 26, budgetRows: 0 }, oct: { unitRows: 26, budgetRows: 1 } },
  );
  assertEquals(picked?.id, "oct");
});

Deno.test("a publication missing one unit is skipped", () => {
  const picked = pickCompletePublication(
    [pub("b", "2026-11"), pub("a", "2026-10")],
    { b: { unitRows: 25, budgetRows: 1 }, a: { unitRows: 26, budgetRows: 1 } },
  );
  assertEquals(picked?.id, "a");
});

Deno.test("the newest complete publication wins regardless of input order", () => {
  const picked = pickCompletePublication(
    [pub("a", "2026-09"), pub("b", "2026-10")],
    { a: { unitRows: 26, budgetRows: 1 }, b: { unitRows: 26, budgetRows: 1 } },
  );
  assertEquals(picked?.id, "b");
});

Deno.test("nothing complete means nothing is served", () => {
  assertEquals(pickCompletePublication([pub("a", "2026-12")], { a: { unitRows: 0, budgetRows: 0 } }), null);
});

Deno.test("a staged or invalidated publication is never served, even with all records stored", () => {
  const staged = { ...pub("s", "2026-12"), status: "staged" };
  const invalid = { ...pub("i", "2026-11"), status: "invalidated" };
  const good = { ...pub("g", "2026-10"), status: "published" };
  const full = { unitRows: 26, budgetRows: 1 };
  assertEquals(pickCompletePublication([staged, invalid, good], { s: full, i: full, g: full })?.id, "g");
});
