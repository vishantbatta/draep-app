/**
 * Edit-selections sheet (customer order page, admin order page, hub QC):
 * several areas on one multi-mode item (component selection_mode = "multi",
 * e.g. "Jeans alteration" → Length + Waist).
 *
 * Pure helpers so the rules are unit-tested:
 *  - a multi item holds one pick per area (variation), each with at most
 *    one exact alteration (variation type)
 *  - one saved row per pick; removing an area drops only that row
 *  - single items keep one row per item, exactly as before
 */

export interface SheetPick {
  variationId: string;
  variationTypeId: string | null;
}

/** Catalogue components carry selection_mode; NULL/"single" = single. */
export function isMultiComponent(comp: {
  selection_mode?: string | null;
}): boolean {
  return comp.selection_mode === "multi";
}

/** Every saved area of a component, in row order (one per variation). */
export function seedSheetPicks(
  rows: {
    type: string | null;
    garment_style_component_id: string | null;
    variation_id: string | null;
    variation_type_id: string | null;
  }[],
  componentId: string,
): SheetPick[] {
  const out: SheetPick[] = [];
  for (const r of rows) {
    if (
      r.type !== "variation" ||
      r.garment_style_component_id !== componentId ||
      !r.variation_id ||
      out.some((p) => p.variationId === r.variation_id)
    ) {
      continue;
    }
    out.push({
      variationId: r.variation_id,
      variationTypeId: r.variation_type_id ?? null,
    });
  }
  return out;
}

/** Tap an area: picked → removed (others stay); unpicked → added with its
 *  default exact alteration. */
export function toggleSheetPick(
  picks: SheetPick[],
  variationId: string,
  defaultTypeId: string | null,
): SheetPick[] {
  return picks.some((p) => p.variationId === variationId)
    ? picks.filter((p) => p.variationId !== variationId)
    : [...picks, { variationId, variationTypeId: defaultTypeId }];
}

/** Set one area's exact alteration (replaces that area's old one; adds the
 *  area if it was not picked). Other areas are untouched. */
export function setSheetPickType(
  picks: SheetPick[],
  variationId: string,
  variationTypeId: string,
): SheetPick[] {
  const idx = picks.findIndex((p) => p.variationId === variationId);
  if (idx < 0) return [...picks, { variationId, variationTypeId }];
  return picks.map((p, i) => (i === idx ? { variationId, variationTypeId } : p));
}

/** Price of a multi item: per area, area price + its exact alteration's
 *  price — the same additive rule the backend applies per row. */
export function sheetPicksTotal(
  comp: {
    variations: {
      id: string;
      price: number | null;
      variation_types: { id: string; price: number | null }[];
    }[];
  },
  picks: SheetPick[],
): number {
  let total = 0;
  for (const p of picks) {
    const v = comp.variations.find((x) => x.id === p.variationId);
    if (!v) continue;
    total += v.price ?? 0;
    if (p.variationTypeId) {
      const vt = v.variation_types.find((x) => x.id === p.variationTypeId);
      total += vt?.price ?? 0;
    }
  }
  return total;
}

/** Save-diff key of a variation row: one per item for single items, one per
 *  (item, area) for multi items — so removing one area deletes one row. */
export function variationRowKey(
  componentId: string | null,
  variationId: string | null,
  multi: boolean,
): string {
  return multi
    ? `variation:${componentId}:${variationId}`
    : `variation:${componentId}`;
}

/** Save diff: rows to delete, items to create, pairs to compare/update. */
export function diffByKey<E, D>(
  existing: E[],
  desired: D[],
  existingKey: (e: E) => string,
  desiredKey: (d: D) => string,
): {
  remove: E[];
  create: D[];
  keep: { existing: E; desired: D }[];
} {
  const desiredKeys = new Set(desired.map(desiredKey));
  const byKey = new Map<string, E>();
  for (const e of existing) {
    const k = existingKey(e);
    if (!byKey.has(k)) byKey.set(k, e);
  }
  const remove = existing.filter((e) => !desiredKeys.has(existingKey(e)));
  const create: D[] = [];
  const keep: { existing: E; desired: D }[] = [];
  for (const d of desired) {
    const e = byKey.get(desiredKey(d));
    if (e) keep.push({ existing: e, desired: d });
    else create.push(d);
  }
  return { remove, create, keep };
}

/**
 * What the sheet starts with for one item when it opens.
 *  - saved rows → exactly those (multi: every area; single: the first)
 *  - nothing saved, REQUIRED item (importance = critical) → its catalogue
 *    default, else the first option — unchanged, a required item always
 *    has an answer
 *  - nothing saved, optional item → empty, so opening + saving never adds
 *    an alteration nobody picked. Only a brand-new draft garment (`fresh`:
 *    not yet an order, no rows at all) takes the catalogue default — the
 *    same rule the backend uses when it creates a draft, and the sheet
 *    uses for add-ons.
 */
export function seedItemPicks(
  comp: {
    id: string;
    importance: string | null;
    selection_mode?: string | null;
    default_variation_id: string | null;
    variations: {
      id: string;
      default_type_id?: string | null;
      variation_types: { id: string }[];
    }[];
  },
  rows: Parameters<typeof seedSheetPicks>[0],
  fresh = false,
): SheetPick[] {
  const saved = seedSheetPicks(rows, comp.id);
  if (saved.length > 0) {
    return isMultiComponent(comp) ? saved : saved.slice(0, 1);
  }
  const withType = (v: (typeof comp.variations)[number] | undefined) =>
    v
      ? [
          {
            variationId: v.id,
            variationTypeId: v.default_type_id ?? v.variation_types[0]?.id ?? null,
          },
        ]
      : [];
  const def = comp.variations.find((v) => v.id === comp.default_variation_id);
  if (comp.importance === "critical") {
    // Unchanged: the catalogue default (even one missing from the list,
    // which then saves nothing), else the first option.
    if (comp.default_variation_id) {
      return [
        {
          variationId: comp.default_variation_id,
          variationTypeId:
            def?.default_type_id ?? def?.variation_types[0]?.id ?? null,
        },
      ];
    }
    return withType(comp.variations[0]);
  }
  return fresh && rows.length === 0 ? withType(def) : [];
}
