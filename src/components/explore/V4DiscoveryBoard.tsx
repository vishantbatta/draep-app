"use client";

/**
 * Explore V4 — "The Discovery Board" (Pinterest-style visual feed).
 *
 * Research basis: Pinterest's masonry lessons — 2 columns on mobile,
 * image-first cards, native-ish aspect ratios ("uniform square cropping"
 * is the named failure mode), one action per card, infinite scroll —
 * crossed with Meesho's "the home IS the filterable feed" pattern: chips
 * re-sort one endless stream instead of navigating away. Chrome is minimal
 * by design: a title row with a create button, a sticky chip bar, and a
 * floating tape-gradient "Design your own" pill (the create touchpoint
 * stays one thumb-reach away, like AJIO's floating nav).
 */

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Plus, Sparkle, Sparkles } from "@/components/ui/icons";
import {
  garmentChips,
  occasionChips,
  useExploreData,
} from "@/components/explore/useExploreData";
import { strings } from "@/lib/strings";
import { track } from "@/lib/analytics";
import type { LibraryListItemOut } from "@/types/api";

/* ============================================================ */

export function V4DiscoveryBoard() {
  const router = useRouter();
  const { items, loading, error, retry } = useExploreData();

  /* ── Live-filter chips (single-select, client-side) ────────────────── */
  const [occasion, setOccasion] = useState<string | null>(null);
  const [garment, setGarment] = useState<string | null>(null);
  const chips = useMemo(() => occasionChips(items, 8), [items]);
  const garmentOptions = useMemo(() => garmentChips(items), [items]);
  const boardItems = useMemo(
    () =>
      items.filter(
        (it) =>
          (!occasion || it.occasions?.includes(occasion)) &&
          (!garment || it.garment_slug === garment),
      ),
    [items, occasion, garment],
  );

  const openDetail = useCallback(
    (id: string) => {
      track({ event: "library_card_tapped", library_id: id });
      router.push(`/app/explore/${id}`);
    },
    [router],
  );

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
    <div className="relative mx-auto flex h-full w-full max-w-column flex-col bg-warm-sand">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* ── Header — title + create button ─────────────────────────── */}
        <header className="flex items-start justify-between gap-3 px-4 pt-5">
          <div>
            <h1 className="font-heading text-h1 font-semibold leading-tight text-ink-navy">
              {strings.explore.boardHeadline}
            </h1>
            <p className="mt-0.5 text-caption text-muted">{strings.explore.boardSub}</p>
          </div>
          <Link
            href="/app/create"
            onClick={() => track({ event: "myod_opened", source: "explore_v4_header" })}
            aria-label={strings.myod.bannerCta}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-chalk-white shadow-primary transition-transform ease-brand active:scale-95"
            style={{ backgroundImage: "var(--tape-gradient)" }}
          >
            <Plus size={20} />
          </Link>
        </header>

        {/* ── Sticky chip bar ─────────────────────────────────────────── */}
        <div className="sticky top-0 z-20 bg-warm-sand/95 px-4 pb-2 pt-3 backdrop-blur-sm">
          <div
            role="group"
            aria-label="Filter designs"
            className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {garmentOptions.map((g) => (
              <button
                key={g.slug}
                type="button"
                aria-pressed={garment === g.slug}
                onClick={() => setGarment((prev) => (prev === g.slug ? null : g.slug))}
                className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3.5 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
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
              className={`flex shrink-0 items-center rounded-pill border px-3.5 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                occasion === null
                  ? "border-ink-navy bg-ink-navy text-chalk-white"
                  : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
              }`}
            >
              All
            </button>
            {chips.map((c) => (
              <button
                key={c.occasion}
                type="button"
                aria-pressed={occasion === c.occasion}
                onClick={() => setOccasion((prev) => (prev === c.occasion ? null : c.occasion))}
                className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3.5 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
                  occasion === c.occasion
                    ? "border-ink-navy bg-ink-navy text-chalk-white"
                    : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
                }`}
              >
                {c.occasion}
                <span
                  className={`text-[10px] font-medium ${
                    occasion === c.occasion ? "text-chalk-white/70" : "text-muted"
                  }`}
                >
                  {c.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* ── The board ───────────────────────────────────────────────── */}
        <div className="px-3 pt-2">
          {loading && items.length === 0 ? (
            <div className="grid grid-cols-2 gap-3" aria-busy="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`animate-pulse rounded-2xl bg-mist-navy ${i % 5 === 4 ? "col-span-2 aspect-[16/10]" : "aspect-[4/5]"}`}
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {boardItems.map((it, i) => (
                <V4BoardCard
                  key={it.id}
                  item={it}
                  wide={i % 7 === 6}
                  onSelect={() => openDetail(it.id)}
                />
              ))}
            </div>
          )}
          {boardItems.length === 0 && !loading && (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <Sparkle size={20} className="text-muted" />
              <p className="text-body text-muted">{strings.style.emptyLibrary}</p>
            </div>
          )}
        </div>

        {/* Bottom clearance for the floating CTA */}
        <div className="h-24" />
      </div>

      {/* ── Floating create pill — above the tab bar ──────────────────── */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30">
        <div className="flex justify-center pb-[calc(69px+env(safe-area-inset-bottom)+12px)]">
          <Link
            href="/app/create"
            onClick={() => track({ event: "myod_opened", source: "explore_v4_floating_cta" })}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-pill px-4 py-2.5 text-caption font-semibold text-chalk-white shadow-primary transition-transform ease-brand active:scale-95"
            style={{ backgroundImage: "var(--tape-gradient)" }}
          >
            <Sparkles size={15} />
            {strings.explore.boardFloatingCta}
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ============================================================ */

/**
 * Board card — image-first with a scrim overlay (Pinterest grammar: image +
 * title + one affordance, nothing else). Every Nth card spans both columns
 * for visual rhythm. Natural-crop 4:5 for singles, 16:10 for wide features.
 */
function V4BoardCard({
  item,
  wide,
  onSelect,
}: {
  item: LibraryListItemOut;
  wide: boolean;
  onSelect: () => void;
}) {
  const title = item.labels?.en ?? "Untitled design";
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative overflow-hidden rounded-2xl bg-mist-navy text-left shadow-card transition-all ease-brand active:scale-[0.98] active:shadow-brand ${
        wide ? "col-span-2" : ""
      }`}
    >
      {item.hero_image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.hero_image_url}
          alt={title}
          loading="lazy"
          className={`block w-full object-cover object-top ${wide ? "aspect-[16/10]" : "aspect-[4/5]"}`}
        />
      ) : (
        <span
          className={`flex ${wide ? "aspect-[16/10]" : "aspect-[4/5]"} w-full items-center justify-center text-muted`}
          style={{ backgroundImage: "linear-gradient(135deg,#EAF0F8,#FFF6EA)" }}
        >
          <Sparkle size={26} />
        </span>
      )}

      {/* Scrim + overlay info */}
      <span
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgba(8,48,104,0.0) 55%, rgba(8,48,104,0.85) 100%)",
        }}
      />
      {item.celebrity_name && (
        <span className="absolute left-2.5 top-2.5 rounded-pill bg-chalk-white/90 px-2 py-0.5 text-[10px] font-semibold text-ink-navy backdrop-blur-sm">
          {item.celebrity_name}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5">
        <span className="line-clamp-2 font-heading text-[13px] font-semibold leading-snug text-chalk-white">
          {title}
        </span>
        <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-chalk-white/90 text-ink-navy transition-transform ease-brand active:scale-90">
          <Plus size={13} className="rotate-45" />
        </span>
      </span>
    </button>
  );
}
