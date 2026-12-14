"use client";

/**
 * Explore V2 — "The Lookbook" (Nykaa Fashion × Suta editorial page).
 *
 * Research basis: Nykaa Fashion's "Stylists' Picks" editorial story cards
 * and oval-framed seasonal rails, plus Suta's named-edit homepage — the
 * insight being that a boutique sells taste, so the page reads like a
 * magazine: one featured carousel, large "Edit" shop cards, celebrity
 * spotlight stories, THEN the full grid. Filtering is a light single-select
 * occasion chip row (the grid is client-side; the whole library fits in one
 * fetch), keeping the page chrome-free.
 *
 * Order: atelier header → featured carousel (3 celebrity looks) → The Edits
 * (2-up occasion shops) → Worn by icons (spotlight stories) → "Can't find
 * it? Design it." banner → Every design grid.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ChevronRight, Sparkle, Sparkles } from "@/components/ui/icons";
import {
  garmentChips,
  occasionGroups,
  useExploreData,
} from "@/components/explore/useExploreData";
import { RivetDot, SectionHeader } from "@/components/explore/shared";
import { formatPrice } from "@/lib/pricing";
import { strings } from "@/lib/strings";
import { track } from "@/lib/analytics";
import type { LibraryListItemOut } from "@/types/api";

/* ============================================================ */

/** Occasion → edit copy. Data names stay honest; only the label dresses up. */
const EDIT_TITLES: Record<string, string> = {
  Wedding: "The Wedding Edit",
  Festive: "The Festive Edit",
  Party: "The Party Edit",
  Daily: "The Everyday Edit",
  Traditional: "The Heritage Edit",
  Office: "The Work Edit",
};

export function V2Lookbook() {
  const router = useRouter();
  const { items, loading, error, retry } = useExploreData();

  /* ── Derived editorial content ─────────────────────────────────────── */
  const groups = useMemo(() => occasionGroups(items), [items]);

  /** Featured carousel: the first look of three different celebrities. */
  const featured = useMemo(() => {
    const seen = new Set<string>();
    const picks: LibraryListItemOut[] = [];
    for (const it of items) {
      if (!it.celebrity_name || !it.hero_image_url) continue;
      if (seen.has(it.celebrity_name)) continue;
      seen.add(it.celebrity_name);
      picks.push(it);
      if (picks.length === 3) break;
    }
    return picks;
  }, [items]);

  /** Spotlight stories: first (most famous_for-ish) look per celebrity. */
  const spotlights = useMemo(() => {
    const seen = new Set<string>();
    const picks: LibraryListItemOut[] = [];
    for (const it of items) {
      if (!it.celebrity_name || !it.famous_for?.en) continue;
      if (seen.has(it.celebrity_name)) continue;
      seen.add(it.celebrity_name);
      picks.push(it);
      if (picks.length === 8) break;
    }
    return picks;
  }, [items]);

  const edits = useMemo(() => groups.slice(0, 4), [groups]);

  /* ── Grid filter — one garment + one occasion, chip-toggled ────────── */
  const [occasion, setOccasion] = useState<string | null>(null);
  const [garment, setGarment] = useState<string | null>(null);
  const garmentOptions = useMemo(() => garmentChips(items), [items]);
  const gridItems = useMemo(
    () =>
      items.filter(
        (it) =>
          (!occasion || it.occasions?.includes(occasion)) &&
          (!garment || it.garment_slug === garment),
      ),
    [items, occasion, garment],
  );

  const openDetail = useCallback(
    (id: string) => router.push(`/app/explore/${id}`),
    [router],
  );

  const jumpToOccasion = useCallback((o: string) => {
    setOccasion((prev) => (prev === o ? null : o));
    document
      .getElementById("v2-grid")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  /* ── States ─────────────────────────────────────────────────────────── */
  if (error) {
    return (
      <div className="mx-auto flex h-full w-full max-w-column flex-col bg-warm-sand">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <Sparkle size={22} className="text-muted" />
          <p className="text-body text-muted">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="rounded-pill border border-hairline-strong bg-chalk-white px-4 py-2 text-caption font-medium text-ink-navy transition-all ease-brand active:scale-[0.97] active:border-navy-interactive"
          >
            {strings.dashboard.retry}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-column flex-col bg-warm-sand">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* ── Atelier header ─────────────────────────────────────────── */}
        <header className="px-4 pt-6">
          <span className="eyebrow">{strings.explore.lookbookEyebrow}</span>
          <h1 className="mt-1 font-heading text-h1 font-semibold leading-tight text-ink-navy">
            {strings.explore.lookbookHeadline}
          </h1>
          <p className="mt-1 text-caption text-muted">{strings.explore.lookbookSub}</p>
          <div className="mt-3 flex items-center gap-2">
            <span className="tick-divider flex-1" aria-hidden />
            <RivetDot />
          </div>
        </header>

        {loading && items.length === 0 ? (
          <V2Skeleton />
        ) : (
          <>
            {/* ── Featured carousel — full-bleed slides ─────────────────── */}
            {featured.length > 0 && (
              <section className="mt-4" aria-label="Featured looks">
                <V2Carousel items={featured} onSelect={openDetail} />
              </section>
            )}

            {/* ── The Edits — 2-up occasion shops ───────────────────────── */}
            {edits.length > 0 && (
              <section className="px-4 pt-7" aria-label={strings.explore.lookbookEditsTitle}>
                <SectionHeader
                  eyebrow={strings.explore.lookbookEditsTitle}
                  title="Curated for where you're headed"
                />
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {edits.map((g) => {
                    const lead =
                      g.items.find((it) => it.hero_image_url)?.hero_image_url ?? null;
                    return (
                      <button
                        key={g.occasion}
                        type="button"
                        onClick={() => jumpToOccasion(g.occasion)}
                        className="group relative aspect-[4/5] overflow-hidden rounded-card border border-hairline text-left shadow-card transition-all ease-brand active:scale-[0.98] active:shadow-brand"
                      >
                        {lead ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={lead}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover object-top"
                          />
                        ) : (
                          <span
                            aria-hidden
                            className="absolute inset-0"
                            style={{ backgroundImage: "var(--tape-gradient)" }}
                          />
                        )}
                        <span
                          aria-hidden
                          className="absolute inset-0"
                          style={{
                            backgroundImage:
                              "linear-gradient(180deg, rgba(8,48,104,0.0) 35%, rgba(8,48,104,0.9) 100%)",
                          }}
                        />
                        <span className="relative z-10 flex h-full flex-col justify-between p-3">
                          <span className="w-fit rounded-pill bg-chalk-white/15 px-2 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-chalk-white backdrop-blur-sm">
                            {g.items.length} designs
                          </span>
                          <span>
                            <span className="block font-heading text-[15px] font-semibold leading-snug text-chalk-white">
                              {EDIT_TITLES[g.occasion] ?? `${g.occasion} Edit`}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-chalk-white/85">
                              Shop the edit
                              <ChevronRight size={11} className="mt-px" />
                            </span>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ── Worn by icons — spotlight stories ─────────────────────── */}
            {spotlights.length > 0 && (
              <section className="pt-7" aria-label={strings.explore.lookbookSpotlightTitle}>
                <div className="px-4">
                  <SectionHeader
                    eyebrow={strings.explore.lookbookSpotlightTitle}
                    title={strings.explore.lookbookSpotlightSub}
                  />
                </div>
                <div className="mt-3 flex flex-col gap-3 px-4">
                  {spotlights.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => openDetail(it.id)}
                      className="flex w-full items-center gap-3.5 overflow-hidden rounded-card border border-hairline bg-chalk-white p-3 text-left shadow-card transition-all ease-brand active:scale-[0.99] active:shadow-brand"
                    >
                      <span className="relative h-24 w-24 flex-none overflow-hidden rounded-card bg-mist-navy">
                        {it.hero_image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={it.hero_image_url}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover object-top"
                          />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex items-center gap-1.5">
                          <Sparkle size={12} className="shrink-0 text-draep-orange" />
                          <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
                            Worn by
                          </span>
                          <span className="truncate font-heading text-[14px] font-semibold text-ink-navy">
                            {it.celebrity_name}
                          </span>
                        </span>
                        <span className="line-clamp-2 text-[12px] leading-snug text-muted">
                          {it.famous_for?.en ?? it.labels?.en}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-navy-interactive">
                          Recreate this look
                          <ChevronRight size={11} className="mt-px" />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* ── Can't find it? Design it. — the create touchpoint ────── */}
            <div className="px-4 pt-7">
              <Link
                href="/app/create"
                onClick={() => track({ event: "myod_opened", source: "explore_v2_banner" })}
                className="group relative block overflow-hidden rounded-card bg-ink-navy p-4 text-left shadow-card transition-all ease-brand active:scale-[0.99] active:shadow-brand"
              >
                <Sparkles
                  size={44}
                  className="absolute -right-2 -top-2 text-draep-orange opacity-50"
                />
                <p className="font-heading text-h3 font-semibold leading-snug text-chalk-white">
                  {strings.explore.lookbookCtaTitle}
                </p>
                <p className="mt-1 max-w-[32ch] text-caption leading-snug text-chalk-white/85">
                  {strings.explore.lookbookCtaBody}
                </p>
                <span
                  className="mt-3 inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-caption font-semibold text-chalk-white shadow-primary"
                  style={{ backgroundImage: "var(--tape-gradient)" }}
                >
                  {strings.explore.lookbookCtaButton}
                  <ChevronRight size={14} className="transition-transform duration-200 ease-brand group-active:translate-x-0.5" />
                </span>
              </Link>
            </div>

            {/* ── Every design — the full grid ──────────────────────────── */}
            <section id="v2-grid" className="scroll-mt-2 px-4 pt-7" aria-label={strings.explore.lookbookGridTitle}>
              <SectionHeader
                eyebrow={strings.explore.lookbookGridTitle}
                title={
                  [
                    garmentOptions.find((g) => g.slug === garment)?.label,
                    occasion,
                  ]
                    .filter(Boolean)
                    .join(" · ") || `${items.length} designs in the library`
                }
              />
              {/* Light single-select garment + occasion chips */}
              <div className="mt-3 flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {garmentOptions.map((g) => (
                  <button
                    key={g.slug}
                    type="button"
                    aria-pressed={garment === g.slug}
                    onClick={() =>
                      setGarment((prev) => (prev === g.slug ? null : g.slug))
                    }
                    className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                      garment === g.slug
                        ? "border-ink-navy bg-ink-navy text-chalk-white"
                        : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
                    }`}
                  >
                    {g.label}
                    <span
                      className={`text-[10px] font-medium ${
                        garment === g.slug ? "text-chalk-white/70" : "text-muted"
                      }`}
                    >
                      {g.count}
                    </span>
                  </button>
                ))}
                <span
                  aria-hidden
                  className="mx-0.5 w-px flex-none self-stretch bg-hairline-strong"
                />
                <button
                  type="button"
                  aria-pressed={occasion === null}
                  onClick={() => setOccasion(null)}
                  className={`flex shrink-0 items-center rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                    occasion === null
                      ? "border-ink-navy bg-ink-navy text-chalk-white"
                      : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
                  }`}
                >
                  All
                </button>
                {groups.slice(0, 7).map((g) => (
                  <button
                    key={g.occasion}
                    type="button"
                    aria-pressed={occasion === g.occasion}
                    onClick={() => setOccasion((prev) => (prev === g.occasion ? null : g.occasion))}
                    className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                      occasion === g.occasion
                        ? "border-ink-navy bg-ink-navy text-chalk-white"
                        : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
                    }`}
                  >
                    {g.occasion}
                    <span
                      className={`text-[10px] font-medium ${
                        occasion === g.occasion ? "text-chalk-white/70" : "text-muted"
                      }`}
                    >
                      {g.items.length}
                    </span>
                  </button>
                ))}
              </div>

              {/* Varied-rhythm grid: alternating portrait / square cards */}
              <div className="mt-4 grid grid-cols-2 gap-3">
                {gridItems.map((it, i) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => openDetail(it.id)}
                    className="group flex w-full flex-col overflow-hidden rounded-card border border-hairline bg-chalk-white text-left shadow-card transition-all ease-brand active:scale-[0.99] active:shadow-brand"
                  >
                    <span className="relative block w-full overflow-hidden bg-mist-navy">
                      {it.hero_image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={it.hero_image_url}
                          alt={it.labels?.en ?? "Design"}
                          loading="lazy"
                          className={`relative block w-full object-cover object-top ${
                            i % 5 === 4 ? "aspect-square" : "aspect-[4/5]"
                          }`}
                        />
                      ) : (
                        <span
                          className={`flex ${i % 5 === 4 ? "aspect-square" : "aspect-[4/5]"} w-full items-center justify-center text-muted`}
                          style={{ backgroundImage: "linear-gradient(135deg,#EAF0F8,#FFF6EA)" }}
                        >
                          <Sparkle size={24} />
                        </span>
                      )}
                    </span>
                    <span className="flex flex-1 flex-col gap-1 p-2.5">
                      {(it.celebrity_name ?? it.garment_label) && (
                        <span className="truncate text-[10px] font-medium uppercase tracking-wider text-muted">
                          {it.celebrity_name ?? it.garment_label}
                        </span>
                      )}
                      <span className="line-clamp-2 font-heading text-[13px] font-semibold leading-snug text-ink-navy">
                        {it.labels?.en ?? "Untitled design"}
                      </span>
                      <span className="mt-auto w-fit rounded-pill bg-warm-sand px-2 py-0.5 text-[11px] font-medium text-ink-navy">
                        {formatPrice(it.price)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {gridItems.length === 0 && (
                <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                  <Sparkle size={20} className="text-muted" />
                  <p className="text-body text-muted">{strings.style.emptyLibrary}</p>
                </div>
              )}
            </section>
          </>
        )}

        <div className="h-6" />
      </div>
    </div>
  );
}

/* ============================================================ */
/*  Featured carousel — scroll-snap slides + dots                 */
/* ============================================================ */

function V2Carousel({
  items,
  onSelect,
}: {
  items: LibraryListItemOut[];
  onSelect: (id: string) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const handleScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const slide = el.clientWidth;
    setIndex(Math.min(items.length - 1, Math.round(el.scrollLeft / slide)));
  }, [items.length]);

  return (
    <div className="relative">
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => onSelect(it.id)}
            className="relative aspect-[4/3] w-full flex-none snap-center overflow-hidden text-left"
          >
            {it.hero_image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={it.hero_image_url}
                alt={it.labels?.en ?? "Featured design"}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <span
              aria-hidden
              className="absolute inset-0"
              style={{
                backgroundImage:
                  "linear-gradient(180deg, rgba(8,48,104,0.06) 30%, rgba(8,48,104,0.92) 100%)",
              }}
            />
            <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4">
              <span className="flex items-center gap-1.5">
                <RivetDot className="!h-1.5 !w-1.5" />
                <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-chalk-white/90">
                  Worn by {it.celebrity_name}
                </span>
              </span>
              <span className="font-heading text-h2 font-semibold leading-snug text-chalk-white">
                {it.labels?.en ?? "Untitled design"}
              </span>
              <span className="flex items-center gap-1 text-[12px] font-semibold text-chalk-white/90">
                View design
                <ChevronRight size={12} className="mt-px" />
              </span>
            </span>
          </button>
        ))}
      </div>
      {/* Dots */}
      {items.length > 1 && (
        <div className="absolute inset-x-0 top-3 flex justify-center gap-1.5">
          {items.map((_, i) => (
            <span
              key={i}
              aria-hidden
              className={`h-1.5 rounded-full transition-all duration-200 ease-brand ${
                i === index ? "w-4 bg-chalk-white" : "w-1.5 bg-chalk-white/50"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================ */

function V2Skeleton() {
  return (
    <div className="space-y-4 px-4 pt-4" aria-busy="true">
      <div className="aspect-[4/3] w-full animate-pulse rounded-card bg-mist-navy" />
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-card bg-mist-navy/60" />
        ))}
      </div>
    </div>
  );
}
