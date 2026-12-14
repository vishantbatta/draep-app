"use client";

/**
 * ExplorePlayground — the review harness for the Explore redesign.
 *
 * The Explore tab renders this instead of LibraryBrowser directly. A slim
 * switcher bar offers the current page (untouched) plus the four redesign
 * concepts (V1–V4); each visited variant stays mounted-but-hidden when you
 * flip away, so scroll position, filters and search survive switching —
 * the same keep-alive trick the tab shell uses.
 *
 * Selection persists in localStorage and is mirrored to `?v=` so a review
 * link opens on the intended variant. This bar is a REVIEW ARTIFACT: once
 * a variant ships, delete this component and mount the winner directly.
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { LibraryBrowser } from "@/components/library/LibraryBrowser";
import { V1BoutiqueFeed } from "@/components/explore/V1BoutiqueFeed";
import { V2Lookbook } from "@/components/explore/V2Lookbook";
import { V3Studio } from "@/components/explore/V3Studio";
import { V4DiscoveryBoard } from "@/components/explore/V4DiscoveryBoard";

/* ============================================================ */

type ExploreVariantId = "current" | "v1" | "v2" | "v3" | "v4";

const VARIANTS: {
  id: ExploreVariantId;
  label: string;
  blurb: string;
}[] = [
  {
    id: "current",
    label: "Current",
    blurb: "The page as it ships today — MYOD banner + single-column list.",
  },
  {
    id: "v1",
    label: "V1 · Feed",
    blurb: "Boutique Feed — search, garment circles, occasion shops, celebrity rail, 2-col grid. (Myntra × Meesho)",
  },
  {
    id: "v2",
    label: "V2 · Lookbook",
    blurb: "Editorial lookbook — featured carousel, The Edits, celebrity spotlights. (Nykaa × Suta)",
  },
  {
    id: "v3",
    label: "V3 · Studio",
    blurb: "Creator-first — garment tiles lead straight into design; library supports. (Conversion-first)",
  },
  {
    id: "v4",
    label: "V4 · Board",
    blurb: "Discovery board — image-first 2-col feed with live chips + floating create. (Pinterest × Meesho)",
  },
];

const STORAGE_KEY = "draep.exploreVariant";
const VALID_IDS = new Set(VARIANTS.map((v) => v.id));

function initialVariant(): ExploreVariantId {
  if (typeof window === "undefined") return "v1";
  // ?v= wins (shareable review links), then the stored choice, then V1.
  const param = new URLSearchParams(window.location.search).get("v");
  if (param && VALID_IDS.has(param as ExploreVariantId)) {
    return param as ExploreVariantId;
  }
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored && VALID_IDS.has(stored as ExploreVariantId)) {
    return stored as ExploreVariantId;
  }
  return "v1";
}

export function ExplorePlayground() {
  const [active, setActive] = useState<ExploreVariantId>("v1");
  // Mount-on-first-visit, keep mounted afterwards (hidden) — per-variant
  // scroll/filter state survives flipping, like the tab shell.
  const [visited, setVisited] = useState<ExploreVariantId[]>(() => ["v1"]);

  useEffect(() => {
    const id = initialVariant();
    setActive(id);
    setVisited((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const select = useCallback((id: ExploreVariantId) => {
    setActive(id);
    setVisited((prev) => (prev.includes(id) ? prev : [...prev, id]));
    window.localStorage.setItem(STORAGE_KEY, id);
    // Mirror to the URL (no navigation) so review links carry the variant.
    const url = new URL(window.location.href);
    url.searchParams.set("v", id);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const meta = VARIANTS.find((v) => v.id === active) ?? VARIANTS[1];

  return (
    <div className="flex h-full w-full flex-col bg-chalk-white">
      {/* ── Switcher bar — review artifact ───────────────────────────── */}
      <div className="flex-none border-b border-hairline bg-chalk-white">
        <div
          role="tablist"
          aria-label="Explore design variants"
          className="flex gap-1.5 overflow-x-auto px-3 pt-2.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {VARIANTS.map((v) => {
            const isActive = v.id === active;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => select(v.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-pill px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] transition-all ease-brand active:scale-[0.97] ${
                  isActive
                    ? "bg-ink-navy text-chalk-white shadow-card"
                    : "border border-hairline-strong bg-chalk-white text-muted active:text-ink-navy"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 rounded-full bg-draep-orange"
                  />
                )}
                {v.label}
              </button>
            );
          })}
        </div>
        <p className="px-4 pb-2 pt-1.5 text-[11px] leading-snug text-muted">
          {meta.blurb}
        </p>
      </div>

      {/* ── Variant stage — visited panes stay mounted ───────────────── */}
      <div className="min-h-0 flex-1 overflow-hidden bg-warm-sand">
        {visited.includes("current") && (
          <VariantPane show={active === "current"}>
            <LibraryBrowser />
          </VariantPane>
        )}
        {visited.includes("v1") && (
          <VariantPane show={active === "v1"}>
            <V1BoutiqueFeed />
          </VariantPane>
        )}
        {visited.includes("v2") && (
          <VariantPane show={active === "v2"}>
            <V2Lookbook />
          </VariantPane>
        )}
        {visited.includes("v3") && (
          <VariantPane show={active === "v3"}>
            <V3Studio />
          </VariantPane>
        )}
        {visited.includes("v4") && (
          <VariantPane show={active === "v4"}>
            <V4DiscoveryBoard />
          </VariantPane>
        )}
      </div>
    </div>
  );
}

function VariantPane({ show, children }: { show: boolean; children: ReactNode }) {
  return <div className={`h-full ${show ? "" : "hidden"}`}>{children}</div>;
}
