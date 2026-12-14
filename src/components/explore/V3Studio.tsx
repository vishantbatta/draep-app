"use client";

/**
 * Explore V3 — "The Studio" (creator-first: conversion leads, discovery
 * supports).
 *
 * Research basis: Tata CLiQ's critique as "bland — banner-heavy, no story"
 * flipped positive: instead of burying the create flow behind a tab like a
 * marketplace buries its listings, THIS variant treats the making as the
 * product. Garment tiles with starting prices lead (the "what do you want
 * to make today?" question), the AI auto-design entry sits mid-page (Tata
 * CLiQ's TARA / Pinterest visual-search pattern: "describe or show, don't
 * hunt"), and the design library becomes the supporting rail with instant
 * single-select occasion chips.
 */

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { ChevronRight, Sparkle, Sparkles } from "@/components/ui/icons";
import { garmentLabel } from "@/components/myod/GarmentPicker";
import {
  garmentChips,
  occasionChips,
  useExploreData,
} from "@/components/explore/useExploreData";
import { DesignGridCard } from "@/components/explore/shared";
import { strings } from "@/lib/strings";
import { track } from "@/lib/analytics";

/* ============================================================ */

export function V3Studio() {
  const router = useRouter();
  const { items, garments, loading, error, retry } = useExploreData();

  /* ── Grid filter — single-select garment + occasion chips (client-side) ── */
  const [occasion, setOccasion] = useState<string | null>(null);
  const [garment, setGarment] = useState<string | null>(null);
  const chips = useMemo(() => occasionChips(items, 7), [items]);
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

  const openGarment = useCallback((slug: string | null) => {
    track({ event: "myod_opened", source: "explore_v3_garment_tile" });
    router.push(`/app/create${slug ? `?garment=${encodeURIComponent(slug)}` : ""}`);
  }, [router]);

  const openAuto = useCallback(() => {
    track({ event: "myod_opened", source: "explore_v3_auto_card" });
    router.push("/app/create?mode=auto");
  }, [router]);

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
        {/* ── Studio header ──────────────────────────────────────────── */}
        <header className="px-4 pt-6">
          <span className="eyebrow">{strings.explore.studioEyebrow}</span>
          <h1 className="mt-1 font-heading text-h1 font-semibold leading-tight text-ink-navy">
            {strings.explore.studioHeadline}
          </h1>
          <div className="mt-3 flex items-center gap-2">
            <span className="tick-divider flex-1" aria-hidden />
            <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-draep-orange shadow-[0_0_0_3px_rgba(248,144,16,0.22)]" />
          </div>
        </header>

        {loading && garments.length === 0 ? (
          <V3Skeleton />
        ) : (
          <>
            {/* ── Garment tiles — the create funnel, one tap deep ──────── */}
            <section className="px-4 pt-4" aria-label="Pick a garment">
              <div className="grid grid-cols-2 gap-3">
                {garments.map((g, i) => {
                  const label = garmentLabel(g);
                  const wide = i === garments.length - 1 && garments.length % 2 === 1;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => openGarment(g.slug)}
                      className={`group flex flex-col overflow-hidden rounded-card border border-hairline bg-chalk-white text-left shadow-card transition-all ease-brand active:scale-[0.99] active:shadow-brand ${
                        wide ? "col-span-2" : ""
                      }`}
                    >
                      <span className="relative block w-full overflow-hidden bg-mist-navy">
                        {g.asset_urls?.[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={g.asset_urls[0]}
                            alt={label}
                            loading="lazy"
                            className={`block w-full object-cover object-top ${
                              wide ? "aspect-[16/9]" : "aspect-[4/3]"
                            }`}
                          />
                        ) : (
                          <span
                            className={`flex ${wide ? "aspect-[16/9]" : "aspect-[4/3]"} w-full items-center justify-center text-muted`}
                            style={{ backgroundImage: "linear-gradient(135deg,#EAF0F8,#FFF6EA)" }}
                          >
                            <Sparkles size={24} />
                          </span>
                        )}
                        {/* tape corner ribbon — the "make this" cue */}
                        <span
                          aria-hidden
                          className="absolute right-0 top-0 h-8 w-8"
                          style={{
                            backgroundImage: "var(--tape-gradient)",
                            clipPath: "polygon(100% 0, 0 0, 100% 100%)",
                          }}
                        />
                      </span>
                      <span className="flex flex-col gap-0.5 p-3">
                        <span className="font-heading text-[15px] font-semibold leading-snug text-ink-navy">
                          {label}
                        </span>
                        {g.base_price != null && (
                          <span className="text-[11px] font-medium text-muted">
                            {strings.explore.fromPrice(g.base_price)}
                          </span>
                        )}
                        <span className="mt-1.5 flex w-fit items-center gap-1 rounded-pill bg-ink-navy px-2.5 py-1 text-[11px] font-semibold text-chalk-white">
                          Design
                          <ChevronRight size={11} className="mt-px transition-transform duration-200 ease-brand group-active:translate-x-0.5" />
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* ── Auto-design entry — "show us, we'll read it" ─────────── */}
            <section className="px-4 pt-4">
              <button
                type="button"
                onClick={openAuto}
                className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-card border border-hairline bg-chalk-white p-3.5 text-left shadow-card transition-all ease-brand active:scale-[0.99] active:shadow-brand"
              >
                <span
                  aria-hidden
                  className="flex h-12 w-12 flex-none items-center justify-center rounded-card text-chalk-white shadow-card"
                  style={{ backgroundImage: "var(--tape-gradient)" }}
                >
                  <Sparkles size={22} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className="font-heading text-[15px] font-semibold text-ink-navy">
                      {strings.explore.studioAutoTitle}
                    </span>
                    <span className="rounded-pill bg-orange-badge-bg px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-text">
                      {strings.explore.studioAutoBadge}
                    </span>
                  </span>
                  <span className="text-[12.5px] leading-snug text-muted">
                    {strings.explore.studioAutoBody}
                  </span>
                </span>
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-warm-sand text-ink-navy transition-transform ease-brand active:scale-90">
                  <ChevronRight size={14} />
                </span>
              </button>
            </section>

            {/* ── Divider ───────────────────────────────────────────────── */}
            <div
              role="separator"
              aria-label={strings.explore.studioLibraryTitle}
              className="mt-6 flex items-center gap-3 px-4"
            >
              <span aria-hidden className="mt-px flex-1 border-t border-dotted border-tape-silver" />
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
                {strings.explore.studioLibraryTitle}
              </span>
              <span aria-hidden className="mt-px flex-1 border-t border-dotted border-tape-silver" />
            </div>

            {/* ── Library grid — instant occasion chips ─────────────────── */}
            <section className="px-4 pt-4" aria-label={strings.style.libraryHeading}>
              <div className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                {chips.map((c) => (
                  <button
                    key={c.occasion}
                    type="button"
                    aria-pressed={occasion === c.occasion}
                    onClick={() => setOccasion((prev) => (prev === c.occasion ? null : c.occasion))}
                    className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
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

              <div className="mt-4 grid grid-cols-2 gap-3">
                {gridItems.map((it) => (
                  <DesignGridCard
                    key={it.id}
                    item={it}
                    showPrice
                    onSelect={() => router.push(`/app/explore/${it.id}`)}
                  />
                ))}
              </div>

              {gridItems.length === 0 && !loading && (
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

function V3Skeleton() {
  return (
    <div className="px-4 pt-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-card border border-hairline bg-chalk-white shadow-card">
            <div className="aspect-[4/3] w-full animate-pulse bg-mist-navy" />
            <div className="space-y-2 p-3">
              <div className="h-4 w-2/3 animate-pulse rounded-pill bg-mist-navy" />
              <div className="h-3 w-1/3 animate-pulse rounded-pill bg-mist-navy" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
