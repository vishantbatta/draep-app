"use client";

/**
 * Shared data layer for the Explore redesign variants (V1–V4).
 *
 * The whole library is small (~100 designs), so the hook pages through
 * `/library` ONCE and derives everything the variants need — occasion
 * rails, celebrity spotlights, the browse grid — client-side. Chips and
 * rails then re-filter the already-loaded array instantly, with no extra
 * API traffic per tap.
 *
 * A module-level cache means all four variants (and the switcher's
 * mount-on-visit hosting) share one fetch; a variant switching in renders
 * from cache with zero loading state.
 */

import { useCallback, useEffect, useState } from "react";

import { libraryApi } from "@/lib/api";
import { listGarments } from "@/lib/api/catalog";
import { strings } from "@/lib/strings";
import type {
  GarmentListItem,
  LibraryFacetsOut,
  LibraryListItemOut,
} from "@/types/api";

export interface ExploreData {
  items: LibraryListItemOut[];
  facets: LibraryFacetsOut | null;
  garments: GarmentListItem[];
  /** True only on the very first load with nothing cached. */
  loading: boolean;
  error: string | null;
  retry: () => void;
}

interface ExploreCache {
  items: LibraryListItemOut[];
  facets: LibraryFacetsOut | null;
  garments: GarmentListItem[];
}

let cache: ExploreCache | null = null;
let inflight: Promise<ExploreCache> | null = null;

/** Page through /library following the cursor (caps at 5 pages / 500). */
async function fetchAllItems(): Promise<LibraryListItemOut[]> {
  const all: LibraryListItemOut[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 5; page += 1) {
    const out = await libraryApi.listLibrary({
      limit: 100,
      ...(cursor ? { cursor } : {}),
    });
    all.push(...out.items);
    cursor = out.next_cursor;
    if (!cursor || out.items.length === 0) break;
  }
  return all;
}

async function loadExplore(): Promise<ExploreCache> {
  if (inflight) return inflight;
  inflight = (async () => {
    // The list is the only required call; facets (filter values) and the
    // garment catalogue (V1/V3 circles) are enrichments — a failure there
    // degrades the variants instead of blocking the page.
    const [items, facets, garments] = await Promise.all([
      fetchAllItems(),
      libraryApi.getLibraryFacets().catch(() => null),
      listGarments()
        .then((out) => out.items ?? [])
        .catch(() => [] as GarmentListItem[]),
    ]);
    cache = { items, facets, garments };
    return cache;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

export function useExploreData(): ExploreData {
  const [data, setData] = useState<ExploreCache | null>(cache);
  const [loading, setLoading] = useState(cache === null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(cache === null);
    setError(null);
    try {
      const out = await loadExplore();
      setData(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : strings.style.loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!cache) void load();
  }, [load]);

  const retry = useCallback(() => void load(), [load]);

  return {
    items: data?.items ?? [],
    facets: data?.facets ?? null,
    garments: data?.garments ?? [],
    loading,
    error,
    retry,
  };
}

/* ── Derived selectors ──────────────────────────────────────────────── */

/** items grouped by occasion, sorted by group size (biggest rail first). */
export function occasionGroups(
  items: LibraryListItemOut[],
): { occasion: string; items: LibraryListItemOut[] }[] {
  const map = new Map<string, LibraryListItemOut[]>();
  for (const it of items) {
    for (const o of it.occasions ?? []) {
      const list = map.get(o);
      if (list) list.push(it);
      else map.set(o, [it]);
    }
  }
  return [...map.entries()]
    .map(([occasion, list]) => ({ occasion, items: list }))
    .sort((a, b) => b.items.length - a.items.length);
}

/** Distinct occasions of the loaded library, biggest first, capped. */
export function occasionChips(
  items: LibraryListItemOut[],
  cap = 8,
): { occasion: string; count: number }[] {
  return occasionGroups(items)
    .slice(0, cap)
    .map((g) => ({ occasion: g.occasion, count: g.items.length }));
}

/** Designs attributed to a celebrity (any), first occurrence order. */
export function celebrityItems(items: LibraryListItemOut[]): LibraryListItemOut[] {
  return items.filter((it) => Boolean(it.celebrity_name));
}

/** Non-celebrity ("classic") designs. */
export function classicItems(items: LibraryListItemOut[]): LibraryListItemOut[] {
  return items.filter((it) => !it.celebrity_name);
}

/**
 * Garment chips for the browse grids — slug + display label + count of
 * published designs, biggest first. Labels come from the items themselves
 * (the API carries garment_label per card), so no extra lookups.
 */
export function garmentChips(
  items: LibraryListItemOut[],
): { slug: string; label: string; count: number }[] {
  const map = new Map<string, { label: string; count: number }>();
  for (const it of items) {
    if (!it.garment_slug) continue;
    const entry = map.get(it.garment_slug);
    if (entry) entry.count += 1;
    else map.set(it.garment_slug, { label: it.garment_label ?? it.garment_slug, count: 1 });
  }
  return [...map.entries()]
    .map(([slug, v]) => ({ slug, label: v.label, count: v.count }))
    .sort((a, b) => b.count - a.count);
}

/** A representative design for an occasion — the group's first with a photo. */
export function occasionLeadImage(
  groups: { occasion: string; items: LibraryListItemOut[] }[],
  occasion: string,
): string | null {
  const group = groups.find((g) => g.occasion === occasion);
  return group?.items.find((it) => it.hero_image_url)?.hero_image_url ?? null;
}
