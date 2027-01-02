/**
 * Several areas on one item (component selection_mode = "multi"), e.g.
 * "Jeans alteration" → Length + Waist. Pure helpers shared by the Create
 * screen's "Fit, details & add-ons" picker (ExtrasPicker) — kept here so
 * they can be unit-tested.
 *
 * Rules (same as ComponentCards' multi mode):
 *  - one pick per area (variation); tapping a picked area removes it
 *  - inside one area, one exact alteration (variation type) — picking
 *    another type replaces it, never adds a second
 *  - `variationId` / `variationTypeId` mirror the FIRST pick so
 *    single-selection readers keep working
 *  - no picks → no selection (null)
 */

import type {
  ComponentSelection,
  PlacementPick,
  StepComponent,
} from "./myod-steps";

/** True when the Create picker should run as a multi-area picker: a plain
 *  choice component set to multi (not a toggle / placement / axis add-on —
 *  those keep their own flows). */
export function isComponentMulti(component: StepComponent): boolean {
  return (
    component.selectionMode === "multi" &&
    component.kind !== "toggle" &&
    component.options.length > 0 &&
    !(component.placements && component.placements.length > 0) &&
    (component.axes?.length ?? 0) < 2
  );
}

/** A selection's picks; a plain single selection reads as one pick. */
export function componentPicks(
  sel: ComponentSelection | null | undefined,
): PlacementPick[] {
  if (!sel) return [];
  if (sel.picks?.length) return sel.picks;
  if (
    !sel.variationId ||
    sel.variationId === "__toggle_on__" ||
    sel.variationId === "__off__"
  ) {
    return [];
  }
  return [
    {
      variationId: sel.variationId,
      ...(sel.variationTypeId ? { variationTypeId: sel.variationTypeId } : {}),
    },
  ];
}

/** Build the selection for a list of picks (null when empty). */
export function selectionFromPicks(
  picks: PlacementPick[],
): ComponentSelection | null {
  if (!picks.length) return null;
  return {
    variationId: picks[0].variationId,
    ...(picks[0].variationTypeId
      ? { variationTypeId: picks[0].variationTypeId }
      : {}),
    picks,
  };
}

/** Is this area picked? */
export function hasPick(
  sel: ComponentSelection | null | undefined,
  variationId: string,
): boolean {
  return componentPicks(sel).some((p) => p.variationId === variationId);
}

/** The exact alteration chosen inside a picked area, if any. */
export function pickTypeId(
  sel: ComponentSelection | null | undefined,
  variationId: string,
): string | undefined {
  return componentPicks(sel).find((p) => p.variationId === variationId)
    ?.variationTypeId;
}

/** Drop one area; the others stay in their order. */
export function removePick(
  sel: ComponentSelection | null | undefined,
  variationId: string,
): ComponentSelection | null {
  return selectionFromPicks(
    componentPicks(sel).filter((p) => p.variationId !== variationId),
  );
}

/** Add an area, or set its exact alteration (replacing that area's old
 *  one — still one type per area). Other areas are untouched. */
export function setPick(
  sel: ComponentSelection | null | undefined,
  variationId: string,
  variationTypeId?: string,
): ComponentSelection {
  const picks = componentPicks(sel);
  const pick: PlacementPick = {
    variationId,
    ...(variationTypeId ? { variationTypeId } : {}),
  };
  const idx = picks.findIndex((p) => p.variationId === variationId);
  const next =
    idx >= 0
      ? picks.map((p, i) => (i === idx ? pick : p))
      : [...picks, pick];
  return selectionFromPicks(next)!;
}

/** Tap on an area with no exact-alteration list: in ↔ out. */
export function togglePick(
  sel: ComponentSelection | null | undefined,
  variationId: string,
): ComponentSelection | null {
  return hasPick(sel, variationId)
    ? removePick(sel, variationId)
    : setPick(sel, variationId);
}

/** "Done (2 selected)" for a multi picker with picks; plain label else. */
export function multiDoneLabel(
  base: string,
  count: number,
  multi: boolean,
): string {
  return multi && count > 0 ? `${base} (${count} selected)` : base;
}

/** Item-row summary of a multi selection: "Length, Waist". */
export function multiPickSummary(
  component: StepComponent,
  sel: ComponentSelection | null | undefined,
): string {
  return componentPicks(sel)
    .map((p) => component.options.find((o) => o.id === p.variationId)?.label)
    .filter((l): l is string => Boolean(l))
    .join(", ");
}
