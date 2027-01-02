import { describe, expect, it } from "vitest";

import {
  diffByKey,
  isMultiComponent,
  seedItemPicks,
  seedSheetPicks,
  setSheetPickType,
  sheetPicksTotal,
  toggleSheetPick,
  variationRowKey,
  type SheetPick,
} from "../selection-sheet-multi";

// Saved rows of one garment order: Jeans (multi) with Length + Waist, and
// a Shirt (single) row.
const rows = [
  { id: "r1", type: "variation", garment_style_component_id: "c-jeans", variation_id: "v-len", variation_type_id: "t-short" },
  { id: "r2", type: "variation", garment_style_component_id: "c-jeans", variation_id: "v-waist", variation_type_id: "t-tight" },
  { id: "r3", type: "variation", garment_style_component_id: "c-shirt", variation_id: "v-sleeve", variation_type_id: null },
];
const multi = new Set(["c-jeans"]);

type Row = (typeof rows)[number];
type Want = { garment_style_component_id: string; variation_id: string };
const keyOf = (r: Row | Want) =>
  variationRowKey(
    r.garment_style_component_id,
    r.variation_id,
    multi.has(r.garment_style_component_id),
  );
const desiredFrom = (picks: SheetPick[], shirtVar = "v-sleeve"): Want[] => [
  ...picks.map((p) => ({ garment_style_component_id: "c-jeans", variation_id: p.variationId })),
  { garment_style_component_id: "c-shirt", variation_id: shirtVar },
];

const jeansCatalog = {
  variations: [
    { id: "v-len", price: 49, variation_types: [{ id: "t-short", price: 149 }, { id: "t-long", price: 199 }] },
    { id: "v-waist", price: 49, variation_types: [{ id: "t-tight", price: 149 }] },
    { id: "v-zip", price: 99, variation_types: [] },
  ],
};

describe("edit sheet: multi items", () => {
  it("knows multi from the catalogue setting (NULL = single)", () => {
    expect(isMultiComponent({ selection_mode: "multi" })).toBe(true);
    expect(isMultiComponent({ selection_mode: "single" })).toBe(false);
    expect(isMultiComponent({ selection_mode: null })).toBe(false);
    expect(isMultiComponent({})).toBe(false);
  });

  it("shows every saved alteration of a multi item", () => {
    expect(seedSheetPicks(rows, "c-jeans")).toEqual([
      { variationId: "v-len", variationTypeId: "t-short" },
      { variationId: "v-waist", variationTypeId: "t-tight" },
    ]);
  });

  it("add one: a new area becomes one new row, the others untouched", () => {
    const picks = toggleSheetPick(seedSheetPicks(rows, "c-jeans"), "v-zip", null);
    const d = diffByKey(rows, desiredFrom(picks), keyOf, keyOf);
    expect(d.remove).toEqual([]);
    expect(d.create).toEqual([{ garment_style_component_id: "c-jeans", variation_id: "v-zip" }]);
    expect(d.keep.map((k) => k.existing.id).sort()).toEqual(["r1", "r2", "r3"]);
  });

  it("remove one: only that row is deleted, the others stay", () => {
    const picks = toggleSheetPick(seedSheetPicks(rows, "c-jeans"), "v-len", null);
    expect(picks).toEqual([{ variationId: "v-waist", variationTypeId: "t-tight" }]);
    const d = diffByKey(rows, desiredFrom(picks), keyOf, keyOf);
    expect(d.remove.map((r) => r.id)).toEqual(["r1"]);
    expect(d.create).toEqual([]);
    expect(d.keep.map((k) => k.existing.id).sort()).toEqual(["r2", "r3"]);
  });

  it("changing one area's exact alteration updates only that row", () => {
    const picks = setSheetPickType(seedSheetPicks(rows, "c-jeans"), "v-len", "t-long");
    expect(picks).toEqual([
      { variationId: "v-len", variationTypeId: "t-long" },
      { variationId: "v-waist", variationTypeId: "t-tight" },
    ]);
    const d = diffByKey(rows, desiredFrom(picks), keyOf, keyOf);
    expect(d.remove).toEqual([]);
    expect(d.create).toEqual([]);
  });

  it("single items keep one row per item (a change is an update)", () => {
    const d = diffByKey(rows, desiredFrom(seedSheetPicks(rows, "c-jeans"), "v-cuff"), keyOf, keyOf);
    expect(d.remove).toEqual([]);
    expect(d.create).toEqual([]);
    const shirt = d.keep.find((k) => k.existing.id === "r3");
    expect(shirt?.desired.variation_id).toBe("v-cuff");
  });

  it("row keys: per item for single, per area for multi", () => {
    expect(variationRowKey("c-shirt", "v-a", false)).toBe("variation:c-shirt");
    expect(variationRowKey("c-jeans", "v-a", true)).toBe("variation:c-jeans:v-a");
  });

  it("total: each area's price + its exact alteration's price", () => {
    const picks = seedSheetPicks(rows, "c-jeans");
    expect(sheetPicksTotal(jeansCatalog, picks)).toBe(396);
    expect(sheetPicksTotal(jeansCatalog, toggleSheetPick(picks, "v-zip", null))).toBe(495);
    expect(sheetPicksTotal(jeansCatalog, toggleSheetPick(picks, "v-len", null))).toBe(198);
    expect(sheetPicksTotal(jeansCatalog, [])).toBe(0);
  });
});

// ── Opening the sheet: nothing saved stays empty (optional items) ────────

const v = (id: string, price: number | null, types: { id: string; price: number | null }[] = []) => ({
  id,
  price,
  default_type_id: null,
  variation_types: types,
});
// An Alteration-style garment: every item optional (importance NULL).
const alterationCatalog = [
  { id: "c-jeans", importance: null, selection_mode: "multi", default_variation_id: null,
    variations: [v("v-len", 0, [{ id: "t-short", price: 199 }]), v("v-waist", 0, [{ id: "t-tight", price: 199 }])] },
  { id: "c-pants", importance: null, selection_mode: "multi", default_variation_id: null,
    variations: [v("p-len", 49, [{ id: "pt-short", price: 149 }])] },
  { id: "c-shirt", importance: null, selection_mode: null, default_variation_id: null,
    variations: [v("s-sleeve", 49, [{ id: "st-tight", price: 99 }]), v("s-button", 49)] },
  { id: "c-tee", importance: null, selection_mode: null, default_variation_id: "e-len",
    variations: [v("e-len", 149)] },
];
// The customer picked Length + Waist on Jeans only.
const savedRows = [
  { id: "r1", type: "variation", garment_style_component_id: "c-jeans", variation_id: "v-len", variation_type_id: "t-short" },
  { id: "r2", type: "variation", garment_style_component_id: "c-jeans", variation_id: "v-waist", variation_type_id: "t-tight" },
];

/** What the sheet would save right after opening, untouched. */
function openAndSave(catalog: typeof alterationCatalog, rows: typeof savedRows, fresh = false) {
  const multiIds = new Set(catalog.filter(isMultiComponent).map((c) => c.id));
  const desired: (Want & { price: number })[] = [];
  let total = 0;
  for (const comp of catalog) {
    const picks = seedItemPicks(comp, rows, fresh);
    total += sheetPicksTotal(comp, picks);
    for (const p of picks) {
      desired.push({ garment_style_component_id: comp.id, variation_id: p.variationId, price: 0 });
    }
  }
  const key = (r: Want) =>
    variationRowKey(r.garment_style_component_id, r.variation_id, multiIds.has(r.garment_style_component_id));
  return { ...diffByKey(rows, desired, key, key), total };
}

describe("edit sheet: opening + saving without changes", () => {
  it("adds nothing, removes nothing and keeps the price", () => {
    const d = openAndSave(alterationCatalog, savedRows);
    expect(d.create).toEqual([]);
    expect(d.remove).toEqual([]);
    expect(d.keep.map((k) => k.existing.id).sort()).toEqual(["r1", "r2"]);
    // Same as the saved order: (0 + 199) + (0 + 199); no Pants/Shirt/Tee.
    expect(d.total).toBe(398);
  });

  it("optional items with nothing saved start empty (even with a catalogue default)", () => {
    for (const id of ["c-pants", "c-shirt", "c-tee"]) {
      const comp = alterationCatalog.find((c) => c.id === id)!;
      expect(seedItemPicks(comp, savedRows)).toEqual([]);
    }
  });

  it("required items still get their default when nothing is saved", () => {
    const cut = { id: "c-cut", importance: "critical", selection_mode: null, default_variation_id: "k-2",
      variations: [v("k-1", 0), { ...v("k-2", 0, [{ id: "kt-a", price: 0 }]), default_type_id: "kt-a" }] };
    expect(seedItemPicks(cut, savedRows)).toEqual([{ variationId: "k-2", variationTypeId: "kt-a" }]);
    const noDefault = { ...cut, default_variation_id: null };
    expect(seedItemPicks(noDefault, savedRows)).toEqual([{ variationId: "k-1", variationTypeId: null }]);
  });

  it("a saved required item keeps its saved choice", () => {
    const cut = { id: "c-jeans", importance: "critical", selection_mode: null, default_variation_id: "v-waist",
      variations: alterationCatalog[0].variations };
    expect(seedItemPicks(cut, savedRows)).toEqual([{ variationId: "v-len", variationTypeId: "t-short" }]);
  });

  it("a brand-new draft garment (no rows, not yet an order) takes catalogue defaults", () => {
    const tee = alterationCatalog.find((c) => c.id === "c-tee")!;
    expect(seedItemPicks(tee, [], true)).toEqual([{ variationId: "e-len", variationTypeId: null }]);
    expect(seedItemPicks(tee, [], false)).toEqual([]);
  });
});
