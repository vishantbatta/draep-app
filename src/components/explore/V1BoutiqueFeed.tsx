"use client";

/**
 * Explore V1 — "The Boutique Feed" (Myntra × Meesho marketplace home).
 *
 * Research basis: Myntra's archived home layout (hero → category banners →
 * named shops → category rail, every tile a pre-filtered destination) and
 * Meesho's one-filterable-feed home, plus the teardown critique that
 * "campaigns hide plain categories" — so the garment circles sit in the
 * first viewport, above the editorial rails.
 *
 * Order: search → garment circles (straight into MYOD per garment) →
 * occasion shop banners (editorial, tap = filter the grid) → celebrity
 * closet rail → the library grid (server-paged, full filter sheets, sticky
 * occasion chips). Search matches the whole loaded library client-side
 * (name / celebrity / occasion) — the grid's server filters keep working
 * alongside it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { ChevronRight, Search, Sparkle, Tune } from "@/components/ui/icons";
import {
  EMPTY_FILTERS,
  FilterSheet,
  countFilters,
  isEmptyFilters,
  type LibraryFilters,
  type QuickFilterSection,
} from "@/components/library/FilterSheet";
import { ListError } from "@/components/library/LibraryDetailParts";
import { garmentLabel } from "@/components/myod/GarmentPicker";
import { libraryApi } from "@/lib/api";
import {
  garmentChips,
  occasionChips,
  occasionGroups,
  useExploreData,
} from "@/components/explore/useExploreData";
import {
  DesignGridCard,
  RailCard,
  SectionHeader,
} from "@/components/explore/shared";
import { strings } from "@/lib/strings";
import { track } from "@/lib/analytics";
import type { LibraryListItemOut } from "@/types/api";

/* ============================================================ */

export function V1BoutiqueFeed() {
  const router = useRouter();
  const { items, facets, garments, loading, error, retry } = useExploreData();

  /* ── Client-side search over the whole library ─────────────────────── */
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const searchResults: LibraryListItemOut[] = q
    ? items.filter(
        (it) =>
          (it.labels?.en ?? "").toLowerCase().includes(q) ||
          (it.celebrity_name ?? "").toLowerCase().includes(q) ||
          (it.occasions ?? []).some((o) => o.toLowerCase().includes(q)),
      )
    : [];
  const searching = q.length > 0;

  /* ── Derived rails (from the shared full-library fetch) ────────────── */
  const groups = occasionGroups(items);
  const topOccasions = groups.slice(0, 4);
  const gridChips = occasionChips(items, 6);
  const gridGarments = garmentChips(items);
  const celebrityRail = items.filter((it) => it.celebrity_name).slice(0, 10);

  /* ── Grid filters (server-side via /library params) ────────────────── */
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [quickSheet, setQuickSheet] = useState<QuickFilterSection | null>(null);

  const applyFilters = useCallback((f: LibraryFilters) => {
    setFilters(f);
    track({ event: "library_filters_applied", count: countFilters(f) });
  }, []);

  /** "Shop the edit" — a banner jumps the grid to one occasion. */
  const shopOccasion = useCallback(
    (occasion: string) => {
      setFilters((prev) => ({
        ...EMPTY_FILTERS,
        body_type: prev.body_type,
        celebrity: prev.celebrity,
        garment: prev.garment,
        occasion:
          prev.occasion.length === 1 && prev.occasion[0] === occasion
            ? [] // tapping the active shop clears it
            : [occasion],
      }));
      document
        .getElementById("v1-grid")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [],
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-column flex-col bg-warm-sand">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* ── Brand + search header — the home opens on the mark ────── */}
        <div className="flex items-center gap-3 px-4 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="draep"
            className="h-7 w-auto flex-none"
          />
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={strings.explore.feedSearchPlaceholder}
              aria-label={strings.explore.feedSearchPlaceholder}
              className="min-h-[40px] w-full rounded-pill border-[1.5px] border-hairline bg-chalk-white pl-10 pr-16 text-caption text-ink-navy placeholder:text-muted focus:border-navy-interactive focus:outline-none"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-pill px-1 text-caption font-semibold text-navy-interactive transition-opacity ease-brand active:opacity-60"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {searching ? (
          /* ── Search results (whole library, client-side) ─────────── */
          <div className="px-4 pt-4">
            <p role="status" className="text-caption text-muted">
              {searchResults.length > 0
                ? `${searchResults.length} ${
                    searchResults.length === 1 ? "design" : "designs"
                  } for “${query.trim()}”`
                : `Nothing for “${query.trim()}” yet — try an occasion like “wedding”.`}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 pb-6">
              {searchResults.map((it) => (
                <DesignGridCard
                  key={it.id}
                  item={it}
                  onSelect={() => router.push(`/app/explore/${it.id}`)}
                />
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* ── Garment circles — the plain-categories escape hatch ── */}
            {garments.length > 0 && (
              <section className="pt-4" aria-label={strings.explore.feedGarmentsTitle}>
                <h2 className="px-4 font-heading text-h3 font-semibold text-ink-navy">
                  {strings.explore.feedGarmentsTitle}
                </h2>
                <div className="mt-3 flex gap-4 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {garments.map((g) => {
                    const label = garmentLabel(g);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          track({
                            event: "myod_opened",
                            source: "explore_v1_garment_circle",
                          });
                          router.push(
                            `/app/create${g.slug ? `?garment=${encodeURIComponent(g.slug)}` : ""}`,
                          );
                        }}
                        className="group flex w-[72px] flex-none flex-col items-center gap-1.5 transition-transform ease-brand active:scale-95"
                      >
                        <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-[1.5px] border-hairline-strong bg-mist-navy shadow-card transition-all ease-brand group-active:border-navy-interactive">
                          {g.asset_urls?.[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={g.asset_urls[0]}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Sparkle size={20} className="text-muted" />
                          )}
                        </span>
                        <span className="line-clamp-2 h-7 w-full text-center text-[11px] font-semibold leading-tight text-ink-navy">
                          {label}
                        </span>
                        {g.base_price != null && (
                          <span className="text-[10px] text-muted">
                            {strings.explore.fromPrice(g.base_price)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ── Shop the edit — occasion banners (tap = filter) ─────── */}
            {topOccasions.length > 0 && (
              <section className="pt-6" aria-label={strings.explore.feedEditsTitle}>
                <div className="px-4">
                  <span className="eyebrow">{strings.explore.feedEditsTitle}</span>
                  <p className="mt-0.5 text-caption text-muted">
                    {strings.explore.feedEditsSub}
                  </p>
                </div>
                <div className="mt-3 flex gap-3 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {topOccasions.map((g) => {
                    const active =
                      filters.occasion.length === 1 &&
                      filters.occasion[0] === g.occasion;
                    const lead =
                      g.items.find((it) => it.hero_image_url)?.hero_image_url ??
                      null;
                    return (
                      <button
                        key={g.occasion}
                        type="button"
                        aria-pressed={active}
                        onClick={() => shopOccasion(g.occasion)}
                        className={`relative h-[104px] w-[232px] flex-none overflow-hidden rounded-card border text-left shadow-card transition-all ease-brand active:scale-[0.98] active:shadow-brand ${
                          active ? "border-ink-navy" : "border-hairline"
                        }`}
                      >
                        {lead && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={lead}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover object-top"
                          />
                        )}
                        <span
                          aria-hidden
                          className="absolute inset-0"
                          style={{
                            backgroundImage: lead
                              ? "linear-gradient(100deg, rgba(8,48,104,0.92) 0%, rgba(8,48,104,0.55) 52%, rgba(8,48,104,0.08) 100%)"
                              : "var(--tape-gradient)",
                          }}
                        />
                        <span className="relative z-10 flex h-full flex-col justify-between p-3">
                          <span
                            className={`w-fit rounded-pill px-2 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.14em] backdrop-blur-sm ${
                              active
                                ? "bg-draep-orange text-chalk-white"
                                : "bg-chalk-white/15 text-chalk-white"
                            }`}
                          >
                            {g.items.length} designs
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="font-heading text-[17px] font-semibold leading-tight text-chalk-white">
                              {g.occasion}
                            </span>
                            <ChevronRight
                              size={14}
                              className="mt-0.5 text-chalk-white/90"
                            />
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ── Celebrity closet rail ─────────────────────────────────── */}
            {celebrityRail.length > 0 && (
              <section className="pt-6" aria-label={strings.explore.feedClosetTitle}>
                <div className="px-4">
                  <SectionHeader
                    eyebrow={strings.explore.feedClosetTitle}
                    title={strings.explore.feedClosetSub}
                  />
                </div>
                <div className="mt-3 flex gap-3 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {celebrityRail.map((it) => (
                    <RailCard
                      key={it.id}
                      item={it}
                      onSelect={() => router.push(`/app/explore/${it.id}`)}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* ── The library grid — server-paged, full filters ───────── */}
            <V1Grid
              facets={facets}
              filters={filters}
              onApply={applyFilters}
              sheetOpen={sheetOpen}
              onSheetOpen={setSheetOpen}
              quickSheet={quickSheet}
              onQuickSheet={setQuickSheet}
              chipOptions={gridChips}
              garmentOptions={gridGarments}
              error={error}
              onRetry={retry}
              onCard={(id) => router.push(`/app/explore/${id}`)}
            />
          </>
        )}

        <div className="h-6" />
      </div>
    </div>
  );
}

/* ============================================================ */
/*  V1 grid — server-paged library list with the full filter set  */
/* ============================================================ */

/**
 * The paged grid (limit 24 + infinite scroll) driven by LibraryFilters —
 * the same mechanics as the current library browser, so every filter
 * section (occasion, body type, celebrity AND the catalogue-tree style
 * filters) works server-side. Occasion chips live on the sticky bar;
 * body-type / celebrity pills open quick sheets.
 */
function V1Grid({
  facets,
  filters,
  onApply,
  sheetOpen,
  onSheetOpen,
  quickSheet,
  onQuickSheet,
  chipOptions,
  garmentOptions,
  error,
  onRetry,
  onCard,
}: {
  facets: ReturnType<typeof useExploreData>["facets"];
  filters: LibraryFilters;
  onApply: (f: LibraryFilters) => void;
  sheetOpen: boolean;
  onSheetOpen: (open: boolean) => void;
  quickSheet: QuickFilterSection | null;
  onQuickSheet: (s: QuickFilterSection | null) => void;
  chipOptions: { occasion: string; count: number }[];
  garmentOptions: { slug: string; label: string; count: number }[];
  error: string | null;
  onRetry: () => void;
  onCard: (id: string) => void;
}) {
  /* List state — first page refetches when filters change. */
  const [items, setItems] = useState<LibraryListItemOut[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loaderRef = useRef<HTMLDivElement>(null);

  const fetchFirstPage = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const out = await libraryApi.listLibrary({ limit: 24, ...filters });
      setItems(out.items);
      setNextCursor(out.next_cursor);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : strings.style.loadError,
      );
    } finally {
      setListLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void fetchFirstPage();
  }, [fetchFirstPage]);

  const fetchNextPage = useCallback(async () => {
    if (!nextCursor || listLoading || loadingMore) return;
    const cursor = nextCursor;
    setLoadingMore(true);
    try {
      const out = await libraryApi.listLibrary({ limit: 24, cursor, ...filters });
      setItems((prev) => [...prev, ...out.items]);
      setNextCursor(out.next_cursor);
    } catch {
      // Best effort — keep what we have; scrolling retries.
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, listLoading, loadingMore, filters]);

  useEffect(() => {
    const loader = loaderRef.current;
    if (!loader) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void fetchNextPage();
      },
      { rootMargin: "200px" },
    );
    obs.observe(loader);
    return () => obs.disconnect();
  }, [fetchNextPage]);

  const toggleOccasion = useCallback(
    (occasion: string) => {
      const has = filters.occasion.includes(occasion);
      onApply({
        ...filters,
        occasion: has
          ? filters.occasion.filter((o) => o !== occasion)
          : [...filters.occasion, occasion],
      });
    },
    [filters, onApply],
  );

  const toggleGarment = useCallback(
    (slug: string) => {
      const has = filters.garment.includes(slug);
      onApply({
        ...filters,
        garment: has
          ? filters.garment.filter((g) => g !== slug)
          : [...filters.garment, slug],
      });
    },
    [filters, onApply],
  );

  const removeFilter = useCallback(
    (key: keyof LibraryFilters, value: string) => {
      onApply({
        ...filters,
        [key]: filters[key].filter((v) => v !== value),
      });
    },
    [filters, onApply],
  );

  const quickChips: { label: string; section: QuickFilterSection; count: number }[] = [
    {
      label: strings.libraryFilters.bodyTypes,
      section: "body_type",
      count: filters.body_type.length,
    },
    {
      label: strings.libraryFilters.celebrity,
      section: "celebrity",
      count: filters.celebrity.length,
    },
  ];

  return (
    <section id="v1-grid" className="scroll-mt-2 pt-6" aria-label="The library">
      <div className="px-4">
        <SectionHeader
          eyebrow="The collection"
          title={strings.style.libraryHeading}
          sub={strings.style.librarySubheading}
        />
      </div>

      {/* Sticky filter bar — occasion chips + quick pills + All filters */}
      <div className="sticky top-0 z-20 bg-warm-sand/95 px-4 pb-2 pt-3 backdrop-blur-sm">
        <div
          role="group"
          aria-label={strings.libraryFilters.allFilters}
          className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {garmentOptions.map((g) => (
            <button
              key={g.slug}
              type="button"
              aria-pressed={filters.garment.includes(g.slug)}
              onClick={() => toggleGarment(g.slug)}
              className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                filters.garment.includes(g.slug)
                  ? "border-ink-navy bg-ink-navy text-chalk-white"
                  : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
              }`}
            >
              {g.label}
              {!filters.garment.includes(g.slug) && (
                <span className="text-[10px] font-medium text-muted">{g.count}</span>
              )}
            </button>
          ))}
          <span aria-hidden className="mx-0.5 w-px flex-none self-stretch bg-hairline-strong" />
          {chipOptions.map((o) => (
            <button
              key={o.occasion}
              type="button"
              aria-pressed={filters.occasion.includes(o.occasion)}
              onClick={() => toggleOccasion(o.occasion)}
              className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                filters.occasion.includes(o.occasion)
                  ? "border-ink-navy bg-ink-navy text-chalk-white"
                  : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
              }`}
            >
              {o.occasion}
              {!filters.occasion.includes(o.occasion) && (
                <span className="text-[10px] font-medium text-muted">{o.count}</span>
              )}
            </button>
          ))}
          {quickChips.map((c) => (
            <button
              key={c.section}
              type="button"
              aria-pressed={c.count > 0}
              onClick={() => onQuickSheet(c.section)}
              className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                c.count > 0
                  ? "border-ink-navy bg-ink-navy text-chalk-white"
                  : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
              }`}
            >
              {c.label}
              {c.count > 0 && (
                <span className="rounded-pill bg-draep-orange px-1.5 py-px text-[10px] font-semibold text-chalk-white">
                  {c.count}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSheetOpen(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-pill border-2 border-ink-navy bg-warm-sand px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-ink-navy shadow-card transition-all ease-brand active:scale-[0.97] active:shadow-brand"
          >
            <Tune size={14} className="text-draep-orange" />
            {strings.libraryFilters.allFilters}
            {countFilters(filters) > 0 && (
              <span className="rounded-pill bg-draep-orange px-1.5 py-px text-[10px] font-semibold text-chalk-white">
                {countFilters(filters)}
              </span>
            )}
          </button>
        </div>

        {/* Active-filter chips */}
        {!isEmptyFilters(filters) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {[
              ...filters.garment.map((v) => ({
                key: "garment" as const,
                value: v,
                label:
                  garmentOptions.find((g) => g.slug === v)?.label ?? v,
              })),
              ...filters.occasion.map((v) => ({
                key: "occasion" as const,
                value: v,
                label: v,
              })),
              ...filters.body_type.map((v) => ({
                key: "body_type" as const,
                value: v,
                label: v,
              })),
              ...filters.celebrity.map((v) => ({
                key: "celebrity" as const,
                value: v,
                label: v,
              })),
              ...filters.variation.map((v) => ({
                key: "variation" as const,
                value: v,
                label: "Selection",
              })),
              ...filters.variation_type.map((v) => ({
                key: "variation_type" as const,
                value: v,
                label: "Selection",
              })),
              ...filters.addon.map((v) => ({
                key: "addon" as const,
                value: v,
                label: "Add-on",
              })),
              ...filters.addon_variation.map((v) => ({
                key: "addon_variation" as const,
                value: v,
                label: "Add-on",
              })),
            ].map((a) => (
              <button
                key={`${a.key}:${a.value}`}
                type="button"
                onClick={() => removeFilter(a.key, a.value)}
                className="flex items-center gap-1 rounded-pill border border-hairline bg-chalk-white px-2.5 py-1 text-[11px] font-medium text-ink-navy transition-all ease-brand active:scale-95 active:border-navy-interactive"
              >
                <span className="max-w-40 truncate">{a.label}</span>
                <span aria-hidden className="text-muted">
                  ×
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => onApply(EMPTY_FILTERS)}
              className="rounded-pill px-2 py-1 text-[11px] font-semibold text-draep-orange transition-opacity ease-brand active:opacity-60"
            >
              {strings.libraryFilters.clearAll}
            </button>
          </div>
        )}
      </div>

      {/* Grid body */}
      <div className="px-4 pt-3">
        {listLoading && items.length === 0 ? (
          <V1GridSkeleton />
        ) : listError ? (
          <ListError message={listError} onRetry={onRetry} />
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <Sparkle size={22} className="text-muted" />
            <p className="text-body font-heading font-semibold text-ink-navy">
              {strings.libraryFilters.noMatches}
            </p>
            <p className="mt-1 text-caption text-muted">
              {strings.libraryFilters.noMatchesHint}
            </p>
            <button
              type="button"
              onClick={() => onApply(EMPTY_FILTERS)}
              className="rounded-pill border border-hairline-strong bg-chalk-white px-4 py-2 text-caption font-medium text-ink-navy transition-all ease-brand active:scale-[0.97] active:border-navy-interactive"
            >
              {strings.libraryFilters.clearFilters}
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {items.map((it) => (
                <DesignGridCard
                  key={it.id}
                  item={it}
                  showPrice
                  onSelect={() => onCard(it.id)}
                />
              ))}
            </div>
            <div ref={loaderRef} className="h-1" aria-hidden />
            {loadingMore && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2 py-6"
              >
                <div
                  aria-hidden
                  className="h-4 w-4 animate-spin rounded-full border-2 border-tape-silver border-t-draep-orange"
                />
                <span className="text-caption font-medium text-muted">
                  {strings.style.loadingMore}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sheets — full + quick, wired server-side like the library page */}
      <FilterSheet
        open={sheetOpen}
        onClose={() => onSheetOpen(false)}
        facets={facets}
        filters={filters}
        onApply={onApply}
      />
      <FilterSheet
        open={quickSheet !== null}
        onClose={() => onQuickSheet(null)}
        facets={facets}
        filters={filters}
        singleSection={quickSheet}
        onApply={onApply}
      />
    </section>
  );
}

function V1GridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3" aria-busy="true">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-card border border-hairline bg-chalk-white shadow-card"
        >
          <div className="aspect-[4/5] w-full animate-pulse bg-mist-navy" />
          <div className="space-y-2 p-2.5">
            <div className="h-3.5 w-3/4 animate-pulse rounded-pill bg-mist-navy" />
            <div className="h-4 w-1/2 animate-pulse rounded-pill bg-mist-navy" />
          </div>
        </div>
      ))}
    </div>
  );
}
