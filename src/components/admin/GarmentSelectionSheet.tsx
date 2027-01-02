"use client";

/**
 * GarmentSelectionSheet
 *
 * Admin-side catalog-driven style picker for a single garment order, in a
 * bottom sheet with the same UX as the style-captain SelectionSheet:
 *
 *   - Components (Blouse cut, Front neck, Sleeve, …) render as cards; each
 *     variation is a pill (with its price). When the chosen variation has
 *     variation_types (sub-options, e.g. Deep → U-shape), a Type pill row
 *     appears below.
 *   - Add-ons (Piping, Lining, Key Hole, …) render as cards with a
 *     "+ Add / ✓ Added" toggle. Matrix add-ons (2+ option axes) show one
 *     chip row per axis (Where · Style · Shape · Size · Type · Color) and
 *     resolve the picks to one combination — unpriced rows sell free;
 *     others show flat option pills. Placement-based add-ons add
 *     placement chips, one slot each.
 *
 * Two modes, mirroring the old inline GarmentOrderEditor:
 *  - persist (order detail page): on Save, diff the desired items against
 *    the existing `garment_orders_items` rows and create / update / delete
 *    accordingly. Prices are never written — totals re-derive server-side.
 *  - draft (NewOrderSheet wizard): no writes — "Apply selections" hands
 *    the parent the desired DraftItem[] + computed total.
 *
 * When `aiPanel` is provided (the DesignFromImage element), the sheet shows
 * a segmented tab bar — "Manual select" | "Upload reference" — so the AI
 * reference flow lives inside the same sheet. Applying an AI design bumps
 * `sessionId`; the sheet reseeds and flips back to the manual tab with the
 * AI picks loaded for review.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchGarmentTree,
  createTableRow,
  updateTableRow,
  deleteTableRow,
  catalogLabel,
  type GarmentTree,
  type CatalogAddon,
  type CatalogAddonVariation,
  type CatalogVariation,
  type GarmentOrderItemRow,
} from "@/lib/admin-api";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  diffByKey,
  isMultiComponent,
  seedItemPicks,
  setSheetPickType,
  sheetPicksTotal,
  toggleSheetPick,
  variationRowKey,
  type SheetPick,
} from "@/lib/selection-sheet-multi";
import {
  PHOTO_STASH_MAX,
  PhotoGateSheet,
  addonStashKey,
  compStashKey,
  stashKeyForRow,
  toStashedPhotos,
  type PhotoGateRequest,
  type StashedPhoto,
} from "@/components/item-images/PhotoGateSheet";

// ─── Types ─────────────────────────────────────────────────────────────

/** A single selected component, held in local state before saving. */
interface ComponentSelection {
  componentId: string;
  variationId: string;
  variationTypeId: string | null;
}

/**
 * A single selected add-on placement slot: where it goes on the garment and
 * which variation (for matrix add-ons: which axis combination) it uses.
 * The same add-on can occupy several placements, each with its own variation.
 */
interface AddonSlot {
  /** null = the add-on has no placements (piping, boning, …). */
  placement: string | null;
  variationId: string | null;
}

/** A single selected add-on, held in local state before saving. */
interface AddonSelection {
  addonId: string;
  enabled: boolean;
  slots: AddonSlot[];
}

/** A collected draft item (before persistence) for draft mode. */
export interface DraftItem {
  type: "variation" | "add_on";
  garment_style_component_id: string | null;
  variation_id: string | null;
  variation_type_id: string | null;
  addon_id: string | null;
  addon_variation_id: string | null;
  /** JSONB array on the row, e.g. ["Sleeves"]; null where N/A. */
  placement: string[] | null;
  price: number | null;
  /** JSONB column — arrives from the API as an object ({en: "…"}); built as a string when new. */
  label_snapshot: string | Record<string, string> | null;
}

/**
 * What the sheet seeds its selections from. GarmentOrderItemRow satisfies
 * this directly (persist mode); DraftItem satisfies it too (wizard drafts),
 * so both callers can pass their current items as-is.
 */
export type SelectionSeedItem = Pick<
  GarmentOrderItemRow,
  | "type"
  | "garment_style_component_id"
  | "variation_id"
  | "variation_type_id"
  | "addon_id"
  | "addon_variation_id"
  | "placement"
>;

/**
 * Row-level persistence for persist mode's save diff. The default writes
 * through the admin table editor; the /app order page passes a customer
 * adapter backed by the customer selection endpoints (same three ops,
 * customer auth) so the identical sheet + UX serves both audiences.
 */
export interface SelectionRowPersistence {
  /** `multi`: the row is one area of a multi-mode item — drop only it,
   *  keeping the item's other areas. */
  deleteRow(
    item: GarmentOrderItemRow,
    opts?: { multi?: boolean },
  ): Promise<void>;
  createRow(payload: Record<string, unknown>): Promise<GarmentOrderItemRow>;
  updateRow(
    existing: GarmentOrderItemRow,
    payload: Record<string, unknown>,
  ): Promise<GarmentOrderItemRow>;
}

/** Admin default — the original behaviour (admin table editor CRUD). */
const adminTablePersistence: SelectionRowPersistence = {
  deleteRow: (item) => deleteTableRow("garment_orders_items", item.id),
  createRow: (payload) =>
    createTableRow<GarmentOrderItemRow>("garment_orders_items", payload),
  // The table editor returns no body — reuse the payload as the row state,
  // exactly what the pre-adapter code pushed into updatedItems.
  updateRow: async (existing, payload) => {
    await updateTableRow("garment_orders_items", existing.id, payload);
    return { ...existing, ...payload } as GarmentOrderItemRow;
  },
};

interface GarmentSelectionSheetProps {
  open: boolean;
  garmentId: string;
  garmentOrderId: string;
  /** Current items (saved rows or draft items) used to seed the selections. */
  initialItems: SelectionSeedItem[];
  basePrice: number | null;
  /**
   * Change to force a fresh seed even when open/garmentId are unchanged
   * (e.g. each AI-prefill iteration).
   */
  sessionId?: string | number;
  /**
   * AI reference flow (the DesignFromImage element), rendered as an
   * "Upload reference" tab inside the sheet. When the AI applies a design
   * the parent bumps `sessionId` — the sheet reseeds and switches back to
   * the manual tab with the AI picks loaded.
   */
  aiPanel?: ReactNode;
  onClose: () => void;
  /** persist mode: called after a successful save with the refreshed rows. */
  onSaveComplete?: (items: GarmentOrderItemRow[]) => void;
  /**
   * Persist mode's row writer. Defaults to the admin table editor; the
   * customer order page passes its own adapter (customer endpoints).
   */
  persistence?: SelectionRowPersistence;
  /** Draft mode: no writes; Apply hands the parent the desired items. */
  draftMode?: boolean;
  /** When true, shows a subtle "Saving order…" hint (external submit). */
  draftSaving?: boolean;
  onDraftChange?: (items: DraftItem[]) => void;
  onComputedTotalChange?: (total: number) => void;
  /** Sheet title override (default: "Select style" / "Edit selections"). */
  title?: string;
  /** Title size override passed to the sheet (default text-h4). */
  titleClassName?: string;
  /** Draft mode's apply-CTA label (default "Apply selections"). */
  draftApplyLabel?: string;
  /**
   * Read-only mode: the sheet renders the order's saved selections exactly
   * like edit mode (cards, pills, add-ons, photo previews) but pills and
   * toggles do nothing and the footer is a single Close button. No writes,
   * no diffing — for tools that display selections without editing.
   */
  readOnly?: boolean;
  /** Attach stashed reference photos to a saved/created item row (persist
   *  mode, core/item_images). Returns the row's resulting image URLs (null
   *  when unknown) so previews reflect the upload without a refetch. */
  uploadItemPhotos?: (
    row: GarmentOrderItemRow,
    files: File[],
  ) => Promise<string[] | null>;
  /** Persist mode: fresh saved rows for THIS garment order, fetched when
   *  the sheet opens — keeps previews + the saved-photo gate correct on
   *  every reopen even when the host's initialItems are stale. */
  fetchSavedItems?: () => Promise<GarmentOrderItemRow[]>;
  /** Draft mode: hand the stashed photos (keyed by future-row identity) to
   *  the parent so IT can attach them once rows are created. */
  onDraftPhotos?: (photos: Record<string, File[]>) => void;
}

// ─── Helpers ───────────────────────────────────────────────────────────

function formatPrice(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(v);
}

/** Build a label snapshot like "Front neck cut → Deep → U-shape". */
function buildLabelSnapshot(
  componentLabel: string,
  variationLabel: string,
  variationTypeLabel: string | null,
): string {
  if (variationTypeLabel) {
    return `${componentLabel} → ${variationLabel} → ${variationTypeLabel}`;
  }
  return `${componentLabel} → ${variationLabel}`;
}

function buildAddonLabel(
  addonLabel: string,
  variationLabel: string | null,
  placement: string | null = null,
): string {
  const parts = [addonLabel];
  if (placement) parts.push(placement);
  if (variationLabel) parts.push(variationLabel);
  return parts.join(" → ");
}

/**
 * `garment_orders_items.placement` is a JSONB array on the customer path
 * (["Sleeves"]) but a scalar string on rows written by older admin flows.
 * Normalize to a single placement string (arrays are always single-element)
 * or null.
 */
function normalizePlacement(
  p: string | string[] | null | undefined,
): string | null {
  if (Array.isArray(p)) return p[0] ?? null;
  return p ?? null;
}

/** Save-diff key of a row / desired item: one per single item, one per
 *  (multi item, area), one per (add-on, placement). */
function rowKey(
  it: Pick<
    GarmentOrderItemRow,
    "type" | "garment_style_component_id" | "variation_id" | "addon_id"
  > & { placement: string | string[] | null | undefined },
  multiIds: Set<string>,
): string {
  return it.type === "variation"
    ? variationRowKey(
        it.garment_style_component_id,
        it.variation_id,
        multiIds.has(it.garment_style_component_id ?? ""),
      )
    : `add_on:${it.addon_id}:${normalizePlacement(it.placement) ?? ""}`;
}

/**
 * Desired items always carry a freshly-built snapshot ("Blouse length →
 * Regular"), but rows written by the customer flow / older admin flows store
 * none (NULL). A null stored snapshot can't differ from a built one —
 * counting it would flag every seeded row as changed the moment the sheet
 * opens ("Save 8 changes" on a untouched order). Compare only when a stored
 * snapshot exists, the same spirit as the price exclusion in handleSave.
 */
function snapshotDiffers(
  existing: string | Record<string, string> | null | undefined,
  desired: string | Record<string, string> | null,
): boolean {
  if (existing == null) return false;
  return existing !== (desired ?? null);
}

/** Normalize seed items (rows or drafts) into full rows for the diff base. */
function toSeedRows(
  items: SelectionSeedItem[],
  garmentOrderId: string,
): GarmentOrderItemRow[] {
  return items.map((it, i) => {
    const row = it as GarmentOrderItemRow;
    return {
      ...it,
      id: row.id ?? `seed-${i}`,
      garment_order_id: row.garment_order_id ?? garmentOrderId,
      custom_input: row.custom_input ?? null,
      price: row.price ?? null,
      label_snapshot: row.label_snapshot ?? null,
    };
  });
}

// ─── Add-on matrix axes ──────────────────────────────────────────────────
//
// A matrix add-on prices combinations of option axes (shape × size × …),
// one variation row per combination. When an add-on uses 2+ axes we render
// one chip row per axis instead of a flat variation list and resolve the
// picks to the single matching variation row — a row with no price sells
// as a free option.

const ADDON_AXES = ["style", "shape", "size", "type", "color"] as const;

interface AddonAxisInfo {
  /** Variations visible in this context (placement-filtered). */
  pool: CatalogAddonVariation[];
  /** Axis columns with at least one distinct value, in display order. */
  axes: string[];
  /** Distinct values per axis, in variation order. */
  values: Record<string, string[]>;
  /** Fully-specified rows, keyed by axis-value tuple. */
  byKey: Map<string, CatalogAddonVariation>;
}

function axisTuple(axes: string[], row: CatalogAddonVariation): string[] | null {
  const tuple: string[] = [];
  for (const ax of axes) {
    const v = row[ax as keyof CatalogAddonVariation] as string | null;
    if (!v) return null; // row not fully specified on these axes
    tuple.push(v);
  }
  return tuple;
}

// A placement-priced variation (placement column set) is only visible inside
// the slot for its own placement; agnostic rows (null) are visible everywhere
// and act as the fallback when the same combination exists both ways.
function variationPool(
  variations: CatalogAddonVariation[],
  placement: string | null,
): CatalogAddonVariation[] {
  return placement == null
    ? variations.filter((v) => v.placement == null)
    : variations.filter((v) => v.placement == null || v.placement === placement);
}

/**
 * Placement chips the card offers. When the add-on's variations are
 * placement-priced, the chips must come from the placements the variations
 * actually carry — the add-on's `placements` metadata can hold stale values
 * that match no variation row (Key Hole lists "Front neck cut" etc., but
 * every row is priced at Back / Front / Sleeves), which would open a slot
 * with an empty pool and no way to pick a shape or size. Agnostic add-ons
 * (all variations placement-null) keep using the metadata list.
 */
function effectivePlacements(addon: CatalogAddon): string[] {
  const priced: string[] = [];
  for (const v of addon.variations) {
    if (v.placement && !priced.includes(v.placement)) priced.push(v.placement);
  }
  if (priced.length === 0) return addon.placements ?? [];
  // Keep the metadata order where it matches, then surface any priced
  // placement the metadata doesn't list at all.
  const meta = addon.placements ?? [];
  const ordered = meta.filter((p) => priced.includes(p));
  for (const p of priced) if (!ordered.includes(p)) ordered.push(p);
  return ordered;
}

/** placement undefined = all rows (e.g. axis badges); null = agnostic only. */
function deriveAddonAxes(
  variations: CatalogAddonVariation[],
  placement?: string | null,
): AddonAxisInfo {
  const pool =
    placement === undefined ? variations : variationPool(variations, placement);
  const axes: string[] = [];
  const values: Record<string, string[]> = {};
  for (const ax of ADDON_AXES) {
    const vals: string[] = [];
    for (const v of pool) {
      const val = v[ax as keyof CatalogAddonVariation] as string | null;
      if (val && !vals.includes(val)) vals.push(val);
    }
    if (vals.length > 0) {
      axes.push(ax);
      values[ax] = vals;
    }
  }
  const byKey = new Map<string, CatalogAddonVariation>();
  for (const v of pool) {
    const tuple = axisTuple(axes, v);
    if (!tuple) continue;
    const key = tuple.join("\u0000");
    const prev = byKey.get(key);
    // Same combination both ways → the placement-specific price wins.
    if (!prev || (prev.placement == null && v.placement != null)) {
      byKey.set(key, v);
    }
  }
  return { pool, axes, values, byKey };
}

function cap(v: string): string {
  return v ? v[0].toUpperCase() + v.slice(1) : v;
}

// ─── Reference-photo requirements (core/item_images) ───────────────────
//
// The catalog defines min/max photos per option; picking such an option in
// this sheet opens the shared capture gate immediately and the pick only
// lands once the photos are stashed. Stashed photos attach to their item
// rows on save (persist) or ride to the parent (draft) — keys must agree
// between stash time and row time (see PhotoGateSheet module).

function variationPhotoReq(
  componentId: string,
  v: CatalogVariation | undefined,
  typeId: string | null,
): PhotoGateRequest | null {
  const vt = typeId ? v?.variation_types.find((t) => t.id === typeId) : undefined;
  const leafDefines =
    vt && (vt.min_images != null || vt.max_images != null || vt.image_note != null);
  const min = leafDefines ? (vt!.min_images ?? 0) : (v?.min_images ?? 0);
  const max = leafDefines ? (vt!.max_images ?? null) : (v?.max_images ?? null);
  const note = leafDefines ? vt!.image_note : (v?.image_note ?? null);
  if (min < 1) return null;
  return {
    min,
    max,
    note: note?.en ?? null,
    title: catalogLabel(v?.labels, componentId),
    key: compStashKey(componentId, v?.id ?? "", typeId),
  };
}

function addonPhotoReq(
  addon: CatalogAddon,
  avId: string | null,
  placement: string | null,
): PhotoGateRequest | null {
  const av = avId ? addon.variations.find((x) => x.id === avId) : undefined;
  const avDefines =
    av && (av.min_images != null || av.max_images != null || av.image_note != null);
  const min = avDefines ? (av!.min_images ?? 0) : (addon.min_images ?? 0);
  const max = avDefines ? (av!.max_images ?? null) : (addon.max_images ?? null);
  const note = avDefines ? av!.image_note : (addon.image_note ?? null);
  if (min < 1) return null;
  return {
    min,
    max,
    note: note?.en ?? null,
    title: catalogLabel((av ?? addon).labels, addon.id),
    key: addonStashKey(addon.id, avId, placement),
  };
}

/** A saved row that already carries enough photos satisfies its option —
 *  re-tapping the current selection in the edit sheet must not re-demand
 *  photos for photos that are already on the row. */
function existingImagesFor(
  existingItems: GarmentOrderItemRow[],
  key: string,
): number {
  const row = existingItems.find((it) => stashKeyForRow(it) === key);
  return row && Array.isArray(row.images) ? row.images.length : 0;
}

/** The photo URLs already SAVED on the row for a stash key (empty when the
 *  row has none — previews pair these with the session stash). */
function savedImagesFor(
  existingItems: GarmentOrderItemRow[],
  key: string,
): string[] {
  const row = existingItems.find((it) => stashKeyForRow(it) === key);
  return row && Array.isArray(row.images) ? row.images : [];
}

/** Small thumbnail strip under an option's chips: saved-row photos + photos
 *  stashed this session, so the user sees what's attached to the choice
 *  without opening the capture sheet. */
function PhotoPreviewStrip({
  saved,
  stashed,
}: {
  saved: string[];
  stashed: { url: string }[];
}) {
  if (saved.length === 0 && stashed.length === 0) return null;
  return (
    <div className="flex items-center gap-1.5">
      {saved.map((u) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={u}
          src={u}
          alt=""
          className="h-9 w-9 rounded-md object-cover ring-1 ring-hairline"
        />
      ))}
      {stashed.map((p) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={p.url}
          src={p.url}
          alt=""
          className="h-9 w-9 rounded-md object-cover ring-1 ring-accent-text/40"
        />
      ))}
    </div>
  );
}

// ─── Component ─────────────────────────────────────────────────────────

export function GarmentSelectionSheet({
  open,
  garmentId,
  garmentOrderId,
  initialItems,
  basePrice,
  sessionId,
  aiPanel,
  onClose,
  onSaveComplete,
  persistence,
  draftMode = false,
  draftSaving = false,
  uploadItemPhotos,
  fetchSavedItems,
  onDraftPhotos,
  onDraftChange,
  onComputedTotalChange,
  title,
  titleClassName,
  draftApplyLabel,
  readOnly = false,
}: GarmentSelectionSheetProps) {
  const [tree, setTree] = useState<GarmentTree | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Per-component selections: componentId → selection
  const [componentSelections, setComponentSelections] = useState<
    Record<string, ComponentSelection>
  >({});
  // Multi-mode items (selection_mode = multi): every picked area, one saved
  // row each. These components are NOT in componentSelections.
  const [multiPicks, setMultiPicks] = useState<Record<string, SheetPick[]>>(
    {},
  );
  const multiIds = useMemo(
    () =>
      new Set(
        (tree?.components ?? []).filter(isMultiComponent).map((c) => c.id),
      ),
    [tree],
  );

  // Per-addon selections: addonId → selection
  const [addonSelections, setAddonSelections] = useState<
    Record<string, AddonSelection>
  >({});

  // The rows the desired items are diffed against on save.
  const [existingItems, setExistingItems] = useState<GarmentOrderItemRow[]>([]);

  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  // Whether the user has touched any selection since the sheet (re)seeded.
  // A fresh garment order seeds catalog defaults (default variation per
  // component + is_default_on add-ons), which all count as pending writes
  // against its empty saved set — but they are not changes the user made,
  // so the CTA must not claim "Save N changes" until they interact (and on
  // a garment order with no saved rows, never — that save applies initial
  // selections rather than changing saved state).
  const [touched, setTouched] = useState(false);

  // ── Reference-photo gate state (core/item_images) ──────────────────────
  const [photoStash, setPhotoStash] = useState<Record<string, StashedPhoto[]>>({});
  const [photoGate, setPhotoGate] = useState<
    (PhotoGateRequest & { onUse: () => void }) | null
  >(null);

  const gateChain = useCallback(
    (reqs: PhotoGateRequest[], done: () => void) => {
      if (reqs.length === 0) {
        done();
        return;
      }
      const [head, ...rest] = reqs;
      setPhotoGate({ ...head, onUse: () => gateChain(rest, done) });
    },
    [],
  );

  const stashPhotos = useCallback(
    (key: string, files: File[], cap: number | null) => {
      setPhotoStash((cur) => {
        const limit = Math.min(cap ?? PHOTO_STASH_MAX, PHOTO_STASH_MAX);
        const next = [
          ...(cur[key] ?? []),
          ...toStashedPhotos(files),
        ].slice(0, limit);
        return { ...cur, [key]: next };
      });
    },
    [],
  );

  const unstashPhoto = useCallback((key: string, url: string) => {
    setPhotoStash((cur) => {
      const next = (cur[key] ?? []).filter((p) => p.url !== url);
      URL.revokeObjectURL(url);
      return { ...cur, [key]: next };
    });
  }, []);

  // Manual selections vs AI reference (only when aiPanel is provided).
  const [tab, setTab] = useState<"selections" | "reference">("selections");
  // A sessionId bump means the parent reseeded (an AI iteration applied) —
  // land on the manual tab so the picks are right there to review.
  const lastSessionRef = useRef(sessionId);
  useEffect(() => {
    if (lastSessionRef.current !== sessionId) {
      lastSessionRef.current = sessionId;
      setTab("selections");
    }
  }, [sessionId]);

  // ── Load the garment tree + seed selections on open ────────────────────
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSavedCount(null);
    setTouched(false);
    // Every open lands on the manual tab (the AI tab is one tap away).
    setTab("selections");
    const seedRows = toSeedRows(initialItems, garmentOrderId);
    setExistingItems(seedRows);
    fetchGarmentTree(garmentId)
      .then(async (t) => {
        if (cancelled) return;
        setTree(t);

        // Server-fresh saved rows (photos included) — the host's
        // initialItems can be stale after earlier saves/uploads, which
        // would hide already-saved photo previews on reopen.
        let rows = seedRows;
        if (fetchSavedItems && !draftMode) {
          try {
            const fresh = await fetchSavedItems();
            if (!cancelled && fresh.length > 0) {
              rows = toSeedRows(fresh, garmentOrderId);
              setExistingItems(rows);
            }
          } catch {
            // fall back to the host-provided rows
          }
        }

        // Initialise component selections from the seeded items / defaults.
        // Initialise component selections from the saved rows. Required
        // items with nothing saved get their default (unchanged); optional
        // items with nothing saved stay empty (see seedItemPicks).
        const nextComps: Record<string, ComponentSelection> = {};
        const nextMulti: Record<string, SheetPick[]> = {};
        const fresh = draftMode && rows.length === 0;
        for (const comp of t.components) {
          const picks = seedItemPicks(comp, rows, fresh);
          if (isMultiComponent(comp)) {
            nextMulti[comp.id] = picks;
          } else if (picks[0]) {
            nextComps[comp.id] = {
              componentId: comp.id,
              variationId: picks[0].variationId,
              variationTypeId: picks[0].variationTypeId,
            };
          }
        }
        setComponentSelections(nextComps);
        setMultiPicks(nextMulti);

        // Initialise addon selections from the seeded items / defaults.
        // One slot per existing (addon, placement) item — the same add-on
        // can appear on several placements, each with its own variation.
        const nextAddons: Record<string, AddonSelection> = {};
        for (const addon of t.addons) {
          const existing = rows.filter(
            (it) => it.type === "add_on" && it.addon_id === addon.id,
          );
          if (existing.length > 0) {
            nextAddons[addon.id] = {
              addonId: addon.id,
              enabled: true,
              slots: existing.map((it) => ({
                placement: normalizePlacement(it.placement),
                variationId: it.addon_variation_id ?? null,
              })),
            };
          } else if (rows.length === 0) {
            // Fresh garment, nothing saved yet — apply catalog defaults.
            const isPlacementBased = effectivePlacements(addon).length > 0;
            nextAddons[addon.id] = {
              addonId: addon.id,
              enabled: Boolean(addon.is_default_on),
              slots:
                addon.is_default_on && !isPlacementBased
                  ? [
                      {
                        placement: null,
                        variationId: addon.default_variation_id ?? null,
                      },
                    ]
                  : [],
            };
          } else {
            // A saved set exists but has no row for this add-on — the user
            // left it off, so is_default_on must not re-enable it.
            nextAddons[addon.id] = {
              addonId: addon.id,
              enabled: false,
              slots: [],
            };
          }
        }
        setAddonSelections(nextAddons);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load garment tree");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, garmentId, sessionId]);

  // ── Derived total price ────────────────────────────────────────────────
  const computedTotal = useMemo(() => {
    let total = basePrice ?? 0;
    if (!tree) return total;

    // Components: ADDITIVE — variation price + selected type price (B2 + C),
    // matching the backend (pricing._resolve_variation_price).
    for (const comp of tree.components) {
      if (multiIds.has(comp.id)) {
        total += sheetPicksTotal(comp, multiPicks[comp.id] ?? []);
        continue;
      }
      const sel = componentSelections[comp.id];
      if (!sel) continue;
      const v = comp.variations.find((x) => x.id === sel.variationId);
      if (!v) continue;
      total += v.price ?? 0;
      if (sel.variationTypeId) {
        const vt = v.variation_types.find((x) => x.id === sel.variationTypeId);
        if (vt) total += vt.price ?? 0;
      }
    }

    // Add-ons: additive — base price + selected variation price per
    // placement slot (Lining ₹100 + Full ₹30 = ₹130), matching the backend.
    for (const addon of tree.addons) {
      const sel = addonSelections[addon.id];
      if (!sel?.enabled) continue;
      for (const slot of sel.slots) {
        total += addon.price ?? 0;
        if (slot.variationId) {
          const av = addon.variations.find((x) => x.id === slot.variationId);
          if (av?.price) total += av.price;
        }
      }
    }

    return total;
  }, [tree, componentSelections, multiPicks, multiIds, addonSelections, basePrice]);

  // ── Build the "desired items" array from current selections ───────────
  const desiredItems: DraftItem[] = useMemo(() => {
    if (!tree) return [];
    const items: DraftItem[] = [];

    // Components → variation items (multi items: one per picked area)
    for (const comp of tree.components) {
      const compSels: { variationId: string; variationTypeId: string | null }[] =
        multiIds.has(comp.id)
          ? (multiPicks[comp.id] ?? [])
          : componentSelections[comp.id]
            ? [componentSelections[comp.id]]
            : [];
      for (const sel of compSels) {
      const v = comp.variations.find((x) => x.id === sel.variationId);
      if (!v) continue;
      const vt = sel.variationTypeId
        ? v.variation_types.find((x) => x.id === sel.variationTypeId)
        : null;
      const compLabel = catalogLabel(comp.labels, comp.id);
      const varLabel = catalogLabel(v.labels, v.id);
      const vtLabel = vt ? catalogLabel(vt.labels, vt.id) : null;
      items.push({
        type: "variation",
        garment_style_component_id: comp.id,
        variation_id: v.id,
        variation_type_id: vt?.id ?? null,
        addon_id: null,
        addon_variation_id: null,
        placement: null,
        // ADDITIVE: variation price + selected type price (B2 + C), matching
        // the backend stamper; null only when both levels are unpriced.
        price:
          v.price == null && vt?.price == null
            ? null
            : (v.price ?? 0) + (vt?.price ?? 0),
        label_snapshot: buildLabelSnapshot(compLabel, varLabel, vtLabel),
      });
      }
    }

    // Add-ons → one add_on item per placement slot (only enabled). A slot on
    // a variations add-on emits nothing until its combination is resolved.
    for (const addon of tree.addons) {
      const sel = addonSelections[addon.id];
      if (!sel?.enabled) continue;
      const addonLabel = catalogLabel(addon.labels, addon.id);
      for (const slot of sel.slots) {
        const av = slot.variationId
          ? addon.variations.find((x) => x.id === slot.variationId)
          : null;
        if (addon.variations.length > 0 && !av) continue;
        const avLabel = av ? catalogLabel(av.labels, av.id) : null;
        items.push({
          type: "add_on",
          garment_style_component_id: null,
          variation_id: null,
          variation_type_id: null,
          addon_id: addon.id,
          addon_variation_id: av?.id ?? null,
          placement: slot.placement ? [slot.placement] : null,
          price: (addon.price ?? 0) + (av?.price ?? 0) || null,
          label_snapshot: buildAddonLabel(addonLabel, avLabel, slot.placement),
        });
      }
    }

    return items;
  }, [tree, componentSelections, multiPicks, multiIds, addonSelections]);

  // ── Persist-mode diff: how many row writes a save would perform ────────
  const changeCount = useMemo(() => {
    if (!tree || draftMode) return 0;
    const { remove, create, keep } = diffByKey(
      existingItems,
      desiredItems,
      (it) => rowKey(it, multiIds),
      (d) => rowKey(d, multiIds),
    );
    let n = remove.length + create.length;
    for (const { existing, desired: d } of keep) {
      if (
        existing.variation_id !== d.variation_id ||
        existing.variation_type_id !== d.variation_type_id ||
        existing.addon_variation_id !== d.addon_variation_id ||
        normalizePlacement(existing.placement) !== (d.placement?.[0] ?? null) ||
        snapshotDiffers(existing.label_snapshot, d.label_snapshot)
      ) {
        n++;
      }
    }
    return n;
  }, [tree, draftMode, desiredItems, existingItems, multiIds]);

  // ── An enabled add-on with variations must have a variation chosen on
  //    every slot before save/apply (blocks silently dropping a slot). ────
  const missingChoice = useMemo(() => {
    if (!tree) return false;
    for (const addon of tree.addons) {
      if (addon.variations.length === 0) continue;
      const sel = addonSelections[addon.id];
      if (!sel?.enabled) continue;
      if (sel.slots.some((s) => !s.variationId)) return true;
    }
    return false;
  }, [tree, addonSelections]);

  // ── Handlers ───────────────────────────────────────────────────────────

  function applyVariation(componentId: string, variationId: string) {
    setTouched(true);
    setComponentSelections((prev) => {
      const next = { ...prev };
      const comp = tree?.components.find((c) => c.id === componentId);
      const v = comp?.variations.find((x) => x.id === variationId);
      // Auto-select first variation_type if the variation has any
      const firstTypeId =
        v?.default_type_id ?? v?.variation_types[0]?.id ?? null;
      next[componentId] = {
        componentId,
        variationId,
        variationTypeId: firstTypeId,
      };
      return next;
    });
  }

  function selectVariation(componentId: string, variationId: string) {
    if (readOnly) return;
    // Reference-photo gate: the pick lands only once its photos are in
    // (stashed this session, or already on the saved row).
    const comp = tree?.components.find((c) => c.id === componentId);
    const v = comp?.variations.find((x) => x.id === variationId);
    const firstTypeId =
      v?.default_type_id ?? v?.variation_types[0]?.id ?? null;
    const req = variationPhotoReq(componentId, v, firstTypeId);
    if (
      req &&
      (photoStash[req.key]?.length ?? 0) < req.min &&
      existingImagesFor(existingItems, req.key) < req.min
    ) {
      gateChain([req], () => applyVariation(componentId, variationId));
      return;
    }
    applyVariation(componentId, variationId);
  }

  function applyVariationType(
    componentId: string,
    variationId: string,
    variationTypeId: string,
  ) {
    setTouched(true);
    setComponentSelections((prev) => ({
      ...prev,
      [componentId]: {
        componentId,
        variationId,
        variationTypeId,
      },
    }));
  }

  function selectVariationType(
    componentId: string,
    variationId: string,
    variationTypeId: string,
  ) {
    if (readOnly) return;
    const comp = tree?.components.find((c) => c.id === componentId);
    const v = comp?.variations.find((x) => x.id === variationId);
    const req = variationPhotoReq(componentId, v, variationTypeId);
    if (
      req &&
      (photoStash[req.key]?.length ?? 0) < req.min &&
      existingImagesFor(existingItems, req.key) < req.min
    ) {
      gateChain([req], () =>
        applyVariationType(componentId, variationId, variationTypeId),
      );
      return;
    }
    applyVariationType(componentId, variationId, variationTypeId);
  }

  // ── Multi-mode items: add / remove one area at a time ─────────────────

  /** Tap an area of a multi item: picked → removed (the other areas stay);
   *  unpicked → added with its default exact alteration (photo-gated). */
  function toggleMultiVariation(componentId: string, variationId: string) {
    if (readOnly) return;
    const comp = tree?.components.find((c) => c.id === componentId);
    const v = comp?.variations.find((x) => x.id === variationId);
    const firstTypeId =
      v?.default_type_id ?? v?.variation_types[0]?.id ?? null;
    const apply = () => {
      setTouched(true);
      setMultiPicks((prev) => ({
        ...prev,
        [componentId]: toggleSheetPick(
          prev[componentId] ?? [],
          variationId,
          firstTypeId,
        ),
      }));
    };
    const picked = (multiPicks[componentId] ?? []).some(
      (p) => p.variationId === variationId,
    );
    // Removing an area needs no photos.
    if (!picked) {
      const req = variationPhotoReq(componentId, v, firstTypeId);
      if (
        req &&
        (photoStash[req.key]?.length ?? 0) < req.min &&
        existingImagesFor(existingItems, req.key) < req.min
      ) {
        gateChain([req], apply);
        return;
      }
    }
    apply();
  }

  /** Pick the exact alteration inside one area of a multi item. */
  function selectMultiType(
    componentId: string,
    variationId: string,
    variationTypeId: string,
  ) {
    if (readOnly) return;
    const comp = tree?.components.find((c) => c.id === componentId);
    const v = comp?.variations.find((x) => x.id === variationId);
    const apply = () => {
      setTouched(true);
      setMultiPicks((prev) => ({
        ...prev,
        [componentId]: setSheetPickType(
          prev[componentId] ?? [],
          variationId,
          variationTypeId,
        ),
      }));
    };
    const req = variationPhotoReq(componentId, v, variationTypeId);
    if (
      req &&
      (photoStash[req.key]?.length ?? 0) < req.min &&
      existingImagesFor(existingItems, req.key) < req.min
    ) {
      gateChain([req], apply);
      return;
    }
    apply();
  }

  /** Default variation for a new slot: the add-on default when it is valid
   * at this placement (agnostic or matching), else the first row that is
   * valid there (an unpriced row is a free option, so it qualifies). */
  function defaultVariationFor(addonId: string, placement: string | null): string | null {
    const addon = tree?.addons.find((a) => a.id === addonId);
    if (!addon) return null;
    const valid = (v: CatalogAddonVariation) =>
      v.placement == null || v.placement === placement;
    if (addon.default_variation_id) {
      const def = addon.variations.find((v) => v.id === addon.default_variation_id);
      if (def && valid(def)) return def.id;
    }
    return addon.variations.find(valid)?.id ?? null;
  }

  function applyToggleAddon(addonId: string, enabled: boolean) {
    setTouched(true);
    setAddonSelections((prev) => {
      const sel = prev[addonId];
      if (!sel) return prev;
      let slots = sel.slots;
      // Placement-less add-ons always carry one implicit slot when enabled.
      if (enabled && slots.length === 0) {
        const addon = tree?.addons.find((a) => a.id === addonId);
        if (addon && effectivePlacements(addon).length === 0) {
          slots = [{ placement: null, variationId: defaultVariationFor(addonId, null) }];
        }
      }
      return { ...prev, [addonId]: { ...sel, enabled, slots } };
    });
  }

  function toggleAddon(addonId: string, enabled: boolean) {
    if (readOnly) return;
    if (!enabled) {
      applyToggleAddon(addonId, false);
      return;
    }
    // Enabling must satisfy the requirement of whatever lands: the add-on's
    // own (no-variation add-ons) or the implicit slot's default variation.
    const addon = tree?.addons.find((a) => a.id === addonId);
    if (!addon) {
      applyToggleAddon(addonId, true);
      return;
    }
    const req =
      addon.variations.length === 0
        ? addonPhotoReq(addon, null, null)
        : addonPhotoReq(
            addon,
            defaultVariationFor(addonId, null),
            effectivePlacements(addon)[0] ?? null,
          );
    if (
      req &&
      (photoStash[req.key]?.length ?? 0) < req.min &&
      existingImagesFor(existingItems, req.key) < req.min
    ) {
      gateChain([req], () => applyToggleAddon(addonId, true));
      return;
    }
    applyToggleAddon(addonId, true);
  }

  /** Enable/disable a placement slot (no-op for placement-less add-ons). */
  function applyTogglePlacement(addonId: string, placement: string, on: boolean) {
    setTouched(true);
    setAddonSelections((prev) => {
      const sel = prev[addonId];
      if (!sel) return prev;
      const slots = on
        ? [
            ...sel.slots,
            // New slots start on a default valid at this placement
            // (the add-on default if it applies there).
            {
              placement,
              variationId: defaultVariationFor(addonId, placement),
            },
          ]
        : sel.slots.filter((s) => s.placement !== placement);
      return { ...prev, [addonId]: { ...sel, slots } };
    });
  }

  function applySlotVariation(
    addonId: string,
    placement: string | null,
    variationId: string | null,
  ) {
    setTouched(true);
    setAddonSelections((prev) => {
      const sel = prev[addonId];
      if (!sel) return prev;
      const idx = sel.slots.findIndex((s) => s.placement === placement);
      const slots = [...sel.slots];
      if (idx >= 0) {
        slots[idx] = { ...slots[idx], variationId };
      } else {
        slots.push({ placement, variationId });
      }
      return { ...prev, [addonId]: { ...sel, slots } };
    });
  }

  function togglePlacement(addonId: string, placement: string, on: boolean) {
    if (readOnly) return;
    if (!on) {
      applyTogglePlacement(addonId, placement, false);
      return;
    }
    // The new slot's default variation carries the requirement (av overrides
    // the parent add-on) — capture its photos before the slot exists.
    const addon = tree?.addons.find((a) => a.id === addonId);
    const req = addon
      ? addonPhotoReq(addon, defaultVariationFor(addonId, placement), placement)
      : null;
    if (
      req &&
      (photoStash[req.key]?.length ?? 0) < req.min &&
      existingImagesFor(existingItems, req.key) < req.min
    ) {
      gateChain([req], () => applyTogglePlacement(addonId, placement, true));
      return;
    }
    applyTogglePlacement(addonId, placement, true);
  }

  /** Set the variation of one slot (placement null = the single slot of a
   * placement-less add-on, creating it if needed). */
  function selectSlotVariation(
    addonId: string,
    placement: string | null,
    variationId: string | null,
  ) {
    if (readOnly) return;
    if (variationId === null) {
      applySlotVariation(addonId, placement, null);
      return;
    }
    const addon = tree?.addons.find((a) => a.id === addonId);
    const req = addon ? addonPhotoReq(addon, variationId, placement) : null;
    if (
      req &&
      (photoStash[req.key]?.length ?? 0) < req.min &&
      existingImagesFor(existingItems, req.key) < req.min
    ) {
      gateChain([req], () =>
        applySlotVariation(addonId, placement, variationId),
      );
      return;
    }
    applySlotVariation(addonId, placement, variationId);
  }

  // ── Save: diff against existing items and CRUD ─────────────────────────
  const handleSave = useCallback(async () => {
    if (!tree) return;
    setSaving(true);
    setError(null);
    setSavedCount(null);

    try {
      // Diff against existing items.
      // Match key: one item per single component / per (multi component,
      // area) / per (add-on, placement).
      const existingByKey = new Map<string, GarmentOrderItemRow>();
      for (const it of existingItems) {
        const k = rowKey(it, multiIds);
        if (!existingByKey.has(k)) existingByKey.set(k, it);
      }
      const findExisting = (d: DraftItem) =>
        existingByKey.get(rowKey(d, multiIds));

      const { remove } = diffByKey(
        existingItems,
        desiredItems,
        (it) => rowKey(it, multiIds),
        (d) => rowKey(d, multiIds),
      );

      const updatedItems: GarmentOrderItemRow[] = [];
      const rowOps = persistence ?? adminTablePersistence;

      // 1. Delete items that are no longer desired (a removed area of a
      //    multi item drops only its own row)
      for (const it of remove) {
        await rowOps.deleteRow(it, {
          multi:
            it.type === "variation" &&
            multiIds.has(it.garment_style_component_id ?? ""),
        });
      }

      // 2. Create or update desired items
      for (const d of desiredItems) {
        const existing = findExisting(d);
        // placement is stored as a JSONB array (["Sleeves"]); null where N/A.
        const payload: Record<string, unknown> = {
          garment_order_id: garmentOrderId,
          type: d.type,
          garment_style_component_id: d.garment_style_component_id,
          variation_id: d.variation_id,
          variation_type_id: d.variation_type_id,
          addon_id: d.addon_id,
          addon_variation_id: d.addon_variation_id,
          placement: d.placement,
          label_snapshot: d.label_snapshot,
        };

        if (existing) {
          // Update if anything changed. Price is deliberately absent: the
          // backend rejects direct writes (prices come from the catalog +
          // adjustment rows), so a stored/catalog price delta is not a change
          // we can persist — comparing it would fire a no-op update on every
          // save for admin-created items whose stored snapshot is null.
          const needsUpdate =
            existing.variation_id !== d.variation_id ||
            existing.variation_type_id !== d.variation_type_id ||
            existing.addon_variation_id !== d.addon_variation_id ||
            normalizePlacement(existing.placement) !== (d.placement?.[0] ?? null) ||
            snapshotDiffers(existing.label_snapshot, d.label_snapshot);
          if (needsUpdate) {
            await rowOps.updateRow(existing, payload);
          }
          updatedItems.push({ ...existing, ...payload } as GarmentOrderItemRow);
        } else {
          const created = await rowOps.createRow(payload);
          updatedItems.push(created);
        }
      }

      // Attach stashed reference photos to their rows (core/item_images).
      if (uploadItemPhotos && Object.keys(photoStash).length > 0) {
        for (let ri = 0; ri < updatedItems.length; ri++) {
          const row = updatedItems[ri];
          const files = (photoStash[stashKeyForRow(row)] ?? []).map(
            (p) => p.file,
          );
          if (files.length === 0) continue;
          try {
            const images = await uploadItemPhotos(row, files);
            if (images) {
              updatedItems[ri] = { ...row, images };
            }
          } catch {
            // One failed row must not fail the save — the customer app's
            // pending chips (and the payment gate) cover any miss.
          }
        }
        for (const list of Object.values(photoStash)) {
          for (const p of list) URL.revokeObjectURL(p.url);
        }
        setPhotoStash({});
      }

      setExistingItems(updatedItems);
      setSavedCount(updatedItems.length);
      onSaveComplete?.(updatedItems);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }, [tree, desiredItems, existingItems, garmentOrderId, onSaveComplete, persistence, uploadItemPhotos, photoStash, multiIds]);

  /** Draft mode: hand the parent the desired items + total + stashed
   *  photos (keyed by future-row identity), then close. */
  function applyDraft() {
    if (onDraftPhotos) {
      const out: Record<string, File[]> = {};
      for (const [key, list] of Object.entries(photoStash)) {
        out[key] = list.map((p) => p.file);
      }
      onDraftPhotos(out);
    }
    onDraftChange?.(desiredItems);
    onComputedTotalChange?.(computedTotal);
    onClose();
  }

  if (!open) return null;

  const garmentLabel = tree ? catalogLabel(tree.labels, tree.slug ?? garmentId) : "";

  return (
    <>
      <BottomSheet
        open={true}
        title={title ?? (draftMode ? "Select style" : "Edit selections")}
        onClose={onClose}
      >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-caption text-muted">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-navy border-t-transparent" />
          Loading garment catalog…
        </div>
      ) : error && !tree ? (
        <div className="rounded-card border border-error-border bg-error-bg px-4 py-3 text-caption text-error-text">
          {error}
        </div>
      ) : tree ? (
        <>
        {/* Read-only: every option button inside the catalog area is inert
            (no hover, no cursor, no clicks) — the footer Close button lives
            outside this wrapper so it stays tappable. Scrolling is untouched
            since only the buttons opt out of pointer events. */}
        <div
          className={`space-y-4${
            readOnly
              ? " [&_button]:pointer-events-none [&_button]:cursor-default"
              : ""
          }`}
        >
          {/* Header: garment + live computed total — sticks below the sheet
              header while the selections list scrolls */}
          <div className="sticky -top-1 z-10 -mx-1 bg-chalk-white px-1 pb-2 pt-1">
          <div className="flex items-center justify-between gap-3 rounded-card border border-hairline bg-mist-navy/20 px-3 py-2">
            <div className="min-w-0">
              <p className="text-eyebrow uppercase tracking-wider text-accent-text">
                {garmentLabel}
              </p>
              <p className="text-[11px] text-muted">
                Base {formatPrice(basePrice)} + selections
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted">
                Total
              </p>
              <p className="font-mono text-body font-semibold text-ink-navy">
                {formatPrice(computedTotal)}
              </p>
            </div>
          </div>
          </div>

          {/* Tab bar — manual selections vs AI reference flow */}
          {aiPanel && (
            <div className="flex gap-1 rounded-pill border border-hairline bg-mist-navy/20 p-1">
              <button
                onClick={() => setTab("selections")}
                className={`tap flex-1 rounded-pill px-3 py-1.5 text-caption font-medium transition ${
                  tab === "selections"
                    ? "bg-chalk-white text-ink-navy shadow-card"
                    : "text-muted hover:text-ink-navy"
                }`}
              >
                Manual select
              </button>
              <button
                onClick={() => setTab("reference")}
                className={`tap flex-1 rounded-pill px-3 py-1.5 text-caption font-medium transition ${
                  tab === "reference"
                    ? "bg-chalk-white text-ink-navy shadow-card"
                    : "text-muted hover:text-ink-navy"
                }`}
              >
                Upload reference
              </button>
            </div>
          )}

          {tab === "reference" ? (
            aiPanel
          ) : (
            <>
          {/* ── Components: one card per part, variation pills ────────── */}
          {tree.components.map((comp) => {
            if (multiIds.has(comp.id)) {
              const picks = multiPicks[comp.id] ?? [];
              return (
                <div
                  key={comp.id}
                  className="space-y-2 rounded-card border border-hairline bg-chalk-white px-3 py-3"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-eyebrow uppercase tracking-wider text-accent-text">
                      {catalogLabel(comp.labels, comp.id)}
                    </p>
                    <span className="text-[11px] font-medium text-muted">
                      {picks.length > 0
                        ? `${picks.length} selected · tap to add or remove`
                        : "None selected · tap to add"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {comp.variations.map((v) => {
                      const isActive = picks.some((p) => p.variationId === v.id);
                      return (
                        <button
                          key={v.id}
                          aria-pressed={isActive}
                          onClick={() => toggleMultiVariation(comp.id, v.id)}
                          className={`tap rounded-pill px-3 py-1.5 text-caption font-medium transition ${
                            isActive
                              ? "bg-ink-navy text-chalk-white shadow-card"
                              : "border border-hairline-strong bg-chalk-white text-ink-navy"
                          }`}
                        >
                          {isActive && <span aria-hidden>✓ </span>}
                          {catalogLabel(v.labels, v.id)}
                          {v.price != null && (
                            <span className={isActive ? "opacity-80" : "text-muted"}>
                              {" "}
                              +{formatPrice(v.price)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {comp.variations.length === 0 && (
                      <span className="text-caption text-muted">
                        No alternatives configured.
                      </span>
                    )}
                  </div>

                  {/* One block per picked area: its photos + exact alteration */}
                  {picks.map((p) => {
                    const pv = comp.variations.find((v) => v.id === p.variationId);
                    if (!pv) return null;
                    const key = compStashKey(comp.id, pv.id, p.variationTypeId);
                    return (
                      <div key={pv.id} className="space-y-1">
                        <PhotoPreviewStrip
                          saved={savedImagesFor(existingItems, key)}
                          stashed={photoStash[key] ?? []}
                        />
                        {pv.variation_types.length > 0 && (
                          <>
                            <p className="text-[11px] font-medium text-muted">
                              {catalogLabel(pv.labels, pv.id)} · Type
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {pv.variation_types.map((vt) => {
                                const isActive = p.variationTypeId === vt.id;
                                return (
                                  <button
                                    key={vt.id}
                                    onClick={() =>
                                      selectMultiType(comp.id, pv.id, vt.id)
                                    }
                                    className={`tap rounded-pill px-3 py-1 text-[12px] font-medium transition ${
                                      isActive
                                        ? "bg-ink-navy text-chalk-white shadow-card"
                                        : "border border-hairline-strong bg-chalk-white text-ink-navy"
                                    }`}
                                  >
                                    {catalogLabel(vt.labels, vt.id)}
                                    {vt.price != null && (
                                      <span className={isActive ? "opacity-80" : "text-muted"}>
                                        {" "}
                                        +{formatPrice(vt.price)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            }
            const sel = componentSelections[comp.id];
            const selectedVar = sel
              ? comp.variations.find((v) => v.id === sel.variationId)
              : undefined;
            return (
              <div
                key={comp.id}
                className="space-y-2 rounded-card border border-hairline bg-chalk-white px-3 py-3"
              >
                <p className="text-eyebrow uppercase tracking-wider text-accent-text">
                  {catalogLabel(comp.labels, comp.id)}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {comp.variations.map((v) => {
                    const isActive = sel?.variationId === v.id;
                    return (
                      <button
                        key={v.id}
                        onClick={() => selectVariation(comp.id, v.id)}
                        className={`tap rounded-pill px-3 py-1.5 text-caption font-medium transition ${
                          isActive
                            ? "bg-ink-navy text-chalk-white shadow-card"
                            : "border border-hairline-strong bg-chalk-white text-ink-navy"
                        }`}
                      >
                        {catalogLabel(v.labels, v.id)}
                        {v.price != null && (
                          <span className={isActive ? "opacity-80" : "text-muted"}>
                            {" "}
                            +{formatPrice(v.price)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {comp.variations.length === 0 && (
                    <span className="text-caption text-muted">
                      No alternatives configured.
                    </span>
                  )}
                </div>

                {/* Photos attached to the chosen variation (saved + this
                    session's stash) — small preview under the chips. */}
                {sel && selectedVar && (
                  <PhotoPreviewStrip
                    saved={savedImagesFor(
                      existingItems,
                      compStashKey(comp.id, selectedVar.id, sel.variationTypeId),
                    )}
                    stashed={
                      photoStash[
                        compStashKey(comp.id, selectedVar.id, sel.variationTypeId)
                      ] ?? []
                    }
                  />
                )}

                {/* Sub-type pills for the chosen variation (e.g. Deep → U-shape) */}
                {selectedVar && selectedVar.variation_types.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-muted">Type</p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedVar.variation_types.map((vt) => {
                        const isActive = sel?.variationTypeId === vt.id;
                        return (
                          <button
                            key={vt.id}
                            onClick={() =>
                              selectVariationType(comp.id, selectedVar.id, vt.id)
                            }
                            className={`tap rounded-pill px-3 py-1 text-[12px] font-medium transition ${
                              isActive
                                ? "bg-ink-navy text-chalk-white shadow-card"
                                : "border border-hairline-strong bg-chalk-white text-ink-navy"
                            }`}
                          >
                            {catalogLabel(vt.labels, vt.id)}
                            {vt.price != null && (
                              <span className={isActive ? "opacity-80" : "text-muted"}>
                                {" "}
                                +{formatPrice(vt.price)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* ── Add-ons: cards with add/remove + chips ─────────────────── */}
          {tree.addons.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                Add-ons
              </p>
              {tree.addons.map((addon) => {
                const sel = addonSelections[addon.id];
                const enabled = sel?.enabled ?? false;
                const slots = sel?.slots ?? [];
                // Chips come from the placements variations are actually
                // priced at (the metadata can hold stale values).
                const placements = effectivePlacements(addon);
                const isPlacementBased = placements.length > 0;

                // Resolved price across slots — additive, matching the backend.
                let slotTotal = 0;
                for (const slot of slots) {
                  const av = slot.variationId
                    ? addon.variations.find((x) => x.id === slot.variationId)
                    : null;
                  slotTotal += (addon.price ?? 0) + (av?.price ?? 0);
                }
                const hint =
                  enabled && slots.length > 0
                    ? slotTotal
                    : addon.price ??
                      addon.variations.find((v) => v.price != null)?.price ??
                      null;

                return (
                  <div
                    key={addon.id}
                    className={`space-y-2 rounded-card border px-3 py-3 ${
                      enabled
                        ? "border-hairline bg-chalk-white"
                        : "border-dashed border-hairline-strong bg-chalk-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-caption font-medium text-ink-navy">
                          {catalogLabel(addon.labels, addon.id)}
                        </p>
                        {hint !== null && (
                          <p className="text-[11px] text-muted">
                            + {formatPrice(hint)}
                            {enabled && slots.length > 1 && ` (${slots.length}×)`}
                          </p>
                        )}
                      </div>
                      <button
                        onClick={() => toggleAddon(addon.id, !enabled)}
                        className={`tap shrink-0 rounded-pill px-3 py-1.5 text-caption font-medium transition ${
                          enabled
                            ? "bg-ink-navy text-chalk-white shadow-card"
                            : "border border-hairline-strong bg-chalk-white text-ink-navy"
                        }`}
                      >
                        {enabled ? "✓ Added" : "+ Add"}
                      </button>
                    </div>

                    {enabled && isPlacementBased && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-medium text-muted">
                          Placement
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {placements.map((pl) => {
                            const isActive = slots.some((s) => s.placement === pl);
                            return (
                              <button
                                key={pl}
                                onClick={() => togglePlacement(addon.id, pl, !isActive)}
                                className={`tap rounded-pill px-3 py-1 text-[12px] font-medium capitalize transition ${
                                  isActive
                                    ? "bg-ink-navy text-chalk-white shadow-card"
                                    : "border border-hairline-strong bg-chalk-white text-ink-navy"
                                }`}
                              >
                                {pl}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {enabled &&
                      slots.map((slot, i) => (
                        <div
                          key={slot.placement ?? `slot-${i}`}
                          className={
                            slots.length > 1
                              ? "space-y-1 rounded-card border border-hairline px-2.5 py-2"
                              : "space-y-1"
                          }
                        >
                          {slots.length > 1 && (
                            <p className="text-eyebrow uppercase tracking-wider text-accent-text">
                              {slot.placement}
                            </p>
                          )}
                          <AddonVariationPicker
                            addon={addon}
                            placement={slot.placement}
                            selectedVariationId={slot.variationId}
                            onSelectVariation={(vid) =>
                              selectSlotVariation(addon.id, slot.placement, vid)
                            }
                          />
                          {/* Photos attached to this slot's choice (saved +
                              this session's stash) — under the chips. */}
                          <PhotoPreviewStrip
                            saved={savedImagesFor(
                              existingItems,
                              addonStashKey(
                                addon.id,
                                slot.variationId,
                                slot.placement,
                              ),
                            )}
                            stashed={
                              photoStash[
                                addonStashKey(
                                  addon.id,
                                  slot.variationId,
                                  slot.placement,
                                )
                              ] ?? []
                            }
                          />
                        </div>
                      ))}
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div className="rounded-card border border-error-border bg-error-bg px-4 py-3 text-caption text-error-text">
              {error}
            </div>
          )}

          {savedCount !== null && (
            <div className="rounded-card border border-success-border bg-success-bg px-4 py-3 text-caption text-success-text">
              ✓ Design saved — {savedCount} item{savedCount === 1 ? "" : "s"}. Total
              price refreshes below.
            </div>
          )}
            </>
          )}
        </div>

        {/* ── Footer — pinned to the sheet's bottom edge while the catalog
            scrolls above it (same sticky idiom as the order page CTA bar).
            Outside the space-y-4 wrapper so its margin doesn't leak a
            transparent gap above the border. ───────────────────────────── */}
        {tab !== "reference" && (
          <div className="sticky bottom-0 z-20 -mx-4 -mb-6 flex gap-2 border-t border-hairline bg-chalk-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_16px_-8px_rgba(23,42,72,0.25)]">
            {savedCount !== null ? (
              <button
                onClick={onClose}
                className="tap flex-1 rounded-pill bg-ink-navy px-4 py-3 text-body font-semibold text-chalk-white"
              >
                Done
              </button>
            ) : readOnly ? (
              <button
                onClick={onClose}
                className="tap flex-1 rounded-pill bg-ink-navy px-4 py-3 text-body font-semibold text-chalk-white"
              >
                Close
              </button>
            ) : draftMode ? (
              <>
                <button
                  onClick={onClose}
                  className="tap flex-1 rounded-pill border border-hairline-strong bg-chalk-white px-4 py-3 text-body font-medium text-ink-navy"
                >
                  Cancel
                </button>
                <button
                  onClick={applyDraft}
                  disabled={loading || missingChoice}
                  className="tap flex-[2] rounded-pill bg-tape px-4 py-3 text-body font-semibold text-chalk-white shadow-primary disabled:opacity-50"
                >
                  {missingChoice
                    ? "Choose an option"
                    : draftSaving
                      ? "Saving order…"
                      : (draftApplyLabel ?? "Apply selections")}
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={onClose}
                  disabled={saving}
                  className="tap flex-1 rounded-pill border border-hairline-strong bg-chalk-white px-4 py-3 text-body font-medium text-ink-navy disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || changeCount === 0 || missingChoice}
                  className="tap flex-[2] rounded-pill bg-tape px-4 py-3 text-body font-semibold text-chalk-white shadow-primary disabled:opacity-50"
                >
                  {saving ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-chalk-white border-t-transparent" />
                      Saving…
                    </span>
                  ) : missingChoice ? (
                    "Choose an option"
                  ) : changeCount === 0 ? (
                    "No changes"
                  ) : !touched || existingItems.length === 0 ? (
                    // Either the sheet is pristine (a fresh garment order
                    // seeds catalog defaults that count as pending writes —
                    // not edits the user made), or the garment order has no
                    // saved rows yet, so the save is the initial application
                    // of selections rather than a "change" to saved state.
                    "Save selections"
                  ) : (
                    `Save ${changeCount} change${changeCount === 1 ? "" : "s"}`
                  )}
                </button>
              </>
            )}
          </div>
        )}
        </>
      ) : null}
      </BottomSheet>

      {/* Reference-photo capture gate (core/item_images) — opens the moment
          a photo-required option is tapped. Rendered AFTER the main sheet
          (both are z-50) so it stacks above it and its buttons stay
          clickable. */}
      {photoGate && (
        <PhotoGateSheet
          req={photoGate}
          photos={photoStash[photoGate.key] ?? []}
          onAdd={(files) => stashPhotos(photoGate.key, files, photoGate.max)}
          onRemove={(url) => unstashPhoto(photoGate.key, url)}
          onCancel={() => setPhotoGate(null)}
          onUse={() => {
            const run = photoGate.onUse;
            setPhotoGate(null);
            run();
          }}
        />
      )}
    </>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────

/**
 * Variation picker for a single add-on slot. Matrix add-ons (2+ option axes)
 * render one chip row per axis and resolve the picks to a combination;
 * others render a flat variation chip list. Returns null for flat-price
 * add-ons with no variations (nothing to pick).
 */
function AddonVariationPicker({
  addon,
  placement,
  selectedVariationId,
  onSelectVariation,
}: {
  addon: CatalogAddon;
  /** Slot placement — filters the visible variation pool. */
  placement: string | null;
  selectedVariationId: string | null;
  onSelectVariation: (variationId: string | null) => void;
}) {
  const matrix = useMemo(() => {
    const filtered = deriveAddonAxes(addon.variations, placement);
    // A stale slot placement (metadata drift, legacy rows) can filter the
    // pool to nothing — fall back to every variation so there is always
    // something to pick, like the style-captain sheet does.
    return filtered.pool.length > 0
      ? filtered
      : deriveAddonAxes(addon.variations, undefined);
  }, [addon.variations, placement]);
  const isMatrix = matrix.axes.length >= 2;

  // Partial picks per axis, held locally until every axis has a value and
  // the combination resolves to a variation row.
  const [axisPicks, setAxisPicks] = useState<Record<string, string>>({});

  const selectedAv = selectedVariationId
    ? (matrix.pool.find((v) => v.id === selectedVariationId) ?? null)
    : null;

  // Current per-axis picks: explicit local picks win; else infer from the
  // selected variation row (covers defaults and re-loaded existing items).
  // Must NOT be gated on selectedAv — a partial (unresolved) pick clears the
  // selection to null, and the axes already picked still have to stick so
  // the next chip click can complete the combination.
  const currentPicks: Record<string, string> = {};
  for (const ax of matrix.axes) {
    const val =
      axisPicks[ax] ??
      (selectedAv ? (selectedAv[ax as keyof CatalogAddonVariation] as string | null) : null);
    if (val && matrix.values[ax].includes(val)) currentPicks[ax] = val;
  }

  function pickAxisValue(ax: string, value: string | null) {
    const next = { ...currentPicks };
    if (value === null) delete next[ax];
    else next[ax] = value;
    setAxisPicks(next);
    if (matrix.axes.every((a) => next[a])) {
      const av = matrix.byKey.get(matrix.axes.map((a) => next[a]).join("\u0000")) ?? null;
      onSelectVariation(av ? av.id : null);
    } else {
      onSelectVariation(null);
    }
  }

  // A value is choosable if some variation in this slot's pool matches it
  // and the picks already made on every other axis (an unpriced variation
  // is a free option, so it qualifies). Values that can't complete a real
  // combination are hidden (conditional showing).
  function valueAvailable(ax: string, v: string): boolean {
    return matrix.pool.some((w) => {
      if (w[ax as keyof CatalogAddonVariation] !== v) return false;
      return matrix.axes.every((a) => a === ax || !currentPicks[a] || w[a as keyof CatalogAddonVariation] === currentPicks[a]);
    });
  }

  if (matrix.pool.length === 0) return null;

  if (isMatrix) {
    return (
      <div className="space-y-2">
        {matrix.axes.map((ax) => (
          <div key={ax} className="space-y-1">
            <p className="text-eyebrow uppercase tracking-wider text-accent-text">
              {cap(ax)}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {matrix.values[ax].map((v) =>
                valueAvailable(ax, v) ? (
                  <button
                    key={v}
                    onClick={() => pickAxisValue(ax, currentPicks[ax] === v ? null : v)}
                    className={`tap rounded-pill px-3 py-1 text-[12px] font-medium capitalize transition ${
                      currentPicks[ax] === v
                        ? "bg-ink-navy text-chalk-white shadow-card"
                        : "border border-hairline-strong bg-chalk-white text-ink-navy"
                    }`}
                  >
                    {cap(v)}
                  </button>
                ) : null,
              )}
            </div>
          </div>
        ))}
        <div className="text-[11px] text-muted">
          {selectedAv ? (
            <>
              {matrix.axes.map((a) => cap(currentPicks[a] ?? "")).join(" · ")} —{" "}
              <span className="font-medium text-ink-navy">
                {selectedAv.price != null ? `+${formatPrice(selectedAv.price)}` : "Free"}
              </span>
            </>
          ) : (
            "Pick an option in each row."
          )}
        </div>
      </div>
    );
  }

  // Flat variation list (single axis or none)
  return (
    <div className="space-y-1">
      {matrix.axes.length === 1 && (
        <p className="text-eyebrow uppercase tracking-wider text-accent-text">
          {cap(matrix.axes[0])}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {matrix.pool.map((av) => {
          const avLabel = catalogLabel(av.labels, av.id);
          const avSel = selectedVariationId === av.id;
          return (
            <button
              key={av.id}
              onClick={() => onSelectVariation(avSel ? null : av.id)}
              className={`tap rounded-pill px-3 py-1 text-[12px] font-medium transition ${
                avSel
                  ? "bg-ink-navy text-chalk-white shadow-card"
                  : "border border-hairline-strong bg-chalk-white text-ink-navy"
              }`}
            >
              {avLabel}
              {av.price != null && (
                <span className={avSel ? "opacity-80" : "text-muted"}>
                  {" "}
                  +{formatPrice(av.price)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
