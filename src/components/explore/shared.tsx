"use client";

/**
 * Shared building blocks for the Explore redesign variants (V1–V4).
 *
 * Cards mirror the catalogue grammar (Brand Book §6): full-bleed photo on
 * the soft catalogue gradient, solid white body zone, navy text, hairline
 * borders, shadow-card elevation, active-scale press feedback. The rivet
 * dot and section header reuse the library page's motifs.
 */

import type { ReactNode } from "react";

import { Sparkle } from "@/components/ui/icons";
import { formatPrice } from "@/lib/pricing";
import { strings } from "@/lib/strings";
import type { LibraryListItemOut } from "@/types/api";

/* ============================================================ */

/**
 * Rivet dot — the orange tape-end motif (Brand Book §6). Same treatment as
 * the library page's dot: glows on its own halo so it reads on navy and on
 * sand.
 */
export function RivetDot({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block rounded-full bg-draep-orange shadow-[0_0_0_3px_rgba(248,144,16,0.22)] ${className}`}
    />
  );
}

/**
 * Section header — eyebrow + heading + optional sub + tick-divider rail
 * ending in a rivet (§6), matching "The collection" header on the current
 * library page.
 */
export function SectionHeader({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  /** Small trailing control (e.g. a View-all pill) — optional. */
  action?: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <span className="eyebrow">{eyebrow}</span>
          <h2 className="mt-1 font-heading text-h3 font-semibold text-ink-navy">
            {title}
          </h2>
          {sub && <p className="mt-0.5 text-caption text-muted">{sub}</p>}
        </div>
        {action}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="tick-divider flex-1" aria-hidden />
        <RivetDot />
      </div>
    </div>
  );
}

/* ============================================================ */
/*  Grid card — 2-column white card                               */
/* ============================================================ */

/**
 * The 2-column design card used by V1/V2/V3/V4 grids. Portrait image zone
 * (4:5 default; 1:1 for the lookbook's varied rhythm), then a solid white
 * body: eyebrow (celebrity name when credited, else the garment type),
 * title, and the stitched-price pill. No "worn"/"stitch" filler words —
 * the name line carries the garment or celebrity, the price is a number.
 */
export function DesignGridCard({
  item,
  aspect = "4/5",
  showPrice = false,
  onSelect,
}: {
  item: LibraryListItemOut;
  aspect?: "4/5" | "1/1";
  showPrice?: boolean;
  onSelect: () => void;
}) {
  const title = item.labels?.en ?? "Untitled design";
  const eyebrow = item.celebrity_name ?? item.garment_label ?? null;

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-full flex-col overflow-hidden rounded-card border border-hairline bg-chalk-white text-left shadow-card transition-all ease-brand active:scale-[0.99] active:shadow-brand"
    >
      {/* Image zone */}
      <div className="relative w-full overflow-hidden bg-mist-navy">
        {item.hero_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.hero_image_url}
            alt={title}
            loading="lazy"
            className={`relative block w-full object-cover object-top ${
              aspect === "4/5" ? "aspect-[4/5]" : "aspect-square"
            }`}
          />
        ) : (
          <div
            className={`flex ${
              aspect === "4/5" ? "aspect-[4/5]" : "aspect-square"
            } w-full items-center justify-center text-muted`}
            style={{ backgroundImage: "linear-gradient(135deg,#EAF0F8,#FFF6EA)" }}
          >
            <Sparkle size={26} />
          </div>
        )}
      </div>

      {/* Body zone — solid white, navy text */}
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        {eyebrow && (
          <p className="truncate text-[10px] font-medium uppercase tracking-wider text-muted">
            {eyebrow}
          </p>
        )}
        <p className="line-clamp-2 font-heading text-[13px] font-semibold leading-snug text-ink-navy">
          {title}
        </p>
        {showPrice && (
          <span className="mt-auto w-fit rounded-pill bg-warm-sand px-2 py-0.5 text-[11px] font-medium text-ink-navy">
            {formatPrice(item.price)}
          </span>
        )}
      </div>
    </button>
  );
}

/* ============================================================ */
/*  Rail card — horizontal scroll item                            */
/* ============================================================ */

/**
 * Portrait rail card (3:4) for the horizontal snap rails — image-forward,
 * worn-by eyebrow + title below. Fixed width so rails stay rhythmic.
 */
export function RailCard({
  item,
  widthClass = "w-[136px]",
  onSelect,
}: {
  item: LibraryListItemOut;
  widthClass?: string;
  onSelect: () => void;
}) {
  const title = item.labels?.en ?? "Untitled design";
  const wornBy = item.celebrity_name;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex ${widthClass} flex-none flex-col gap-1.5 text-left transition-transform ease-brand active:scale-[0.98]`}
    >
      <div className="relative w-full overflow-hidden rounded-card border border-hairline bg-mist-navy shadow-card">
        {item.hero_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.hero_image_url}
            alt={title}
            loading="lazy"
            className="block aspect-[3/4] w-full object-cover object-top"
          />
        ) : (
          <div
            className="flex aspect-[3/4] w-full items-center justify-center text-muted"
            style={{ backgroundImage: "linear-gradient(135deg,#EAF0F8,#FFF6EA)" }}
          >
            <Sparkle size={24} />
          </div>
        )}
      </div>
      {wornBy && (
        <p className="truncate text-[10px] font-medium uppercase tracking-wider text-muted">
          {wornBy}
        </p>
      )}
      <p className="line-clamp-2 font-heading text-[12.5px] font-semibold leading-snug text-ink-navy">
        {title}
      </p>
    </button>
  );
}

/* ============================================================ */
/*  Filter chip — single-select pill                              */
/* ============================================================ */

/** Single-select occasion chip: filled navy while active, white otherwise. */
export function Chip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-pill border px-3 py-1.5 text-caption font-semibold transition-all ease-brand active:scale-[0.97] ${
        active
          ? "border-ink-navy bg-ink-navy text-chalk-white"
          : "border-hairline-strong bg-chalk-white text-ink-navy active:border-navy-interactive"
      }`}
    >
      {label}
      {typeof count === "number" && !active && (
        <span className="text-[10px] font-medium text-muted">{count}</span>
      )}
      {active && (
        <span className="rounded-pill bg-draep-orange px-1.5 py-px text-[10px] font-semibold text-chalk-white">
          {count ?? "✓"}
        </span>
      )}
    </button>
  );
}

/** Price mini-pill — "₹929 stitch". */
export function PricePill({ price }: { price: number }) {
  return (
    <span className="inline-flex items-center rounded-pill bg-warm-sand px-2 py-0.5 text-[11px] font-medium text-ink-navy">
      {formatPrice(price)}
    </span>
  );
}
