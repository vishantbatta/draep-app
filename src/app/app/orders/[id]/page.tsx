"use client";

/**
 * /app/orders/{id} — the customer order detail page.
 *
 * Opened by tapping a dashboard card. Shows the full breakdown of the order
 * and each garment order: every selection and add-on as a crisp label → value
 * row with its price, the additive price summary (same math as the invoice),
 * the payment ledger, and the invoice download — which runs the exact PDF
 * generator the /invoice page uses, fetched from the same public invoice
 * endpoint.
 *
 * Every order ends in a pinned bottom bar whose state follows concrete facts
 * (attached address → visit held or measured → how the booking is confirmed),
 * never the order status, in priority order:
 *   1. nothing attached            → "Select Address" (picker sheet, or the
 *                                     full-page address form when none saved)
 *   2. no slot drafted AND
 *      measurements not completed  → "Select Slot" — Select books the
 *                                     measurement visit (POST /orders/{id}/
 *                                     booking; reschedules via PATCH). A
 *                                     completed visit never re-books — its
 *                                     order goes straight to Confirm.
 *   3. slot held (or measured),   → "Confirm Booking" opens the method sheet
 *                                     (online or Cash on Delivery). Until one
 *                                     lands, the slot is only a draft hold —
 *                                     the card above shows the time and
 *                                     address, never "confirmed".
 *   4. COD confirmed               → prominent confirmation card; the CTA
 *                                     demotes to a secondary "Pay ₹<advance>
 *                                     in Advance" (the fee is waived if
 *                                     captured before delivery)
 *   5. money captured              → prominent confirmation card; the CTA
 *                                     follows the balance: pay-balance when
 *                                     the order grew (underpaid), "Explore
 *                                     More Designs" + refund-at-delivery
 *                                     note when it shrank (overpaid),
 *                                     nothing when settled
 * A delivered order with a balance falls through to a plain pay-balance CTA;
 * a delivered order with nothing left to pay hides the bar entirely. Placed
 * orders also get invoice actions above the bar.
 */

import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";

import { OrderStatusPills, StatusPill } from "@/components/order/OrderStatus";
import { WalkInLoginGate } from "@/components/order/WalkInLoginGate";
import { ScreenShell } from "@/components/layout/ScreenShell";
import { Banner } from "@/components/ui/Banner";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { MonoNumber } from "@/components/ui/MonoNumber";
import {
  ArrowLeft,
  Calendar,
  ChatBubble,
  Check,
  ChevronDown,
  Clock,
  Close,
  HomeVisit,
  MapPin,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Thread,
  Trash,
} from "@/components/ui/icons";
import { ApiError, addressesApi, checkoutApi, ordersApi, promotionsApi } from "@/lib/api";
import * as referralsApi from "@/lib/api/referrals";
import type { WalletOut } from "@/lib/referral";
import { Loader } from "@/components/ui/Loader";
import { useAuthBootstrapped, useAuthStore } from "@/lib/auth-store";
import type { GarmentOrderItemRow } from "@/lib/admin-api";
import { loadCashfree } from "@/lib/cashfree";
import {
  displayOrderNumber,
  formatDate,
  slotVisitLabel,
  visitDateTimeLabel,
} from "@/lib/order-display";
import { formatPrice } from "@/lib/pricing";
import { appliedPromoCodes, pickDroppedForNudge } from "@/lib/promo-ui";
import { strings } from "@/lib/strings";
import { AddressForm } from "@/components/contact/AddressForm";
import { SlotSheet } from "@/components/order/SlotSheet";
import { InspirationGallery } from "@/components/order/InspirationGallery";
import {
  ItemImagesBadge,
  ItemImagesSheet,
  itemImagesState,
} from "@/components/item-images/ItemImagesSheet";
import {
  GarmentSelectionSheet,
  type SelectionRowPersistence,
  type SelectionSeedItem,
} from "@/components/admin/GarmentSelectionSheet";
import type { Booking } from "@/types/booking";
import type {
  ActiveSale,
  Address,
  CustomerOrderDetail,
  OrderDetailAdjustment,
  OrderDetailGarmentOrder,
  OrderDetailItem,
  OrderOut,
  PromoDroppedDecision,
} from "@/types/api";

/* ─── Payment-summary adjustment grouping ─────────────────────────────────── */

/** A render model for one payment-summary discount/fee entry.
 *  Engine rows (coupon/sale) collapse into ONE group per code so the
 *  summary can spell out WHERE each rupee came off; manual/COD rows stay
 *  flat, exactly as before. */
type SummaryAdjItem =
  | { kind: "flat"; label: string; amount: number }
  | {
      kind: "promo";
      /** Stable key for the collapse toggle ("coupon:CODE" / "sale:id"). */
      groupKey: string;
      source: "coupon" | "sale";
      /** Coupon code for the mono chip; sales have none (label instead). */
      code: string | null;
      /** Promo display label, e.g. "Purva Skywood". */
      label: string | null;
      /** Signed group total (discounts negative). */
      amount: number;
      /** One panel per garment the promo touched (null = whole order).
       *  Each carries the garment's subtotal and its matched lines —
       *  item.label null means the whole garment IS the target. */
      targets: {
        garment: string | null;
        items: { label: string | null; amount: number }[];
      }[];
    };

/** Group engine adjustment rows by promotion; everything else stays flat.
 *  Rows carry the engine's target snapshot (detail) and garment link; old
 *  rows without either degrade to the garment name, then the promo label. */
function buildAdjustmentGroups(
  adjustments: OrderDetailAdjustment[],
  garmentLabelById: Map<string, string | null>,
): SummaryAdjItem[] {
  const items: SummaryAdjItem[] = [];
  const groups = new Map<
    string,
    Extract<SummaryAdjItem, { kind: "promo" }>
  >();
  for (const a of adjustments) {
    if (a.source !== "coupon" && a.source !== "sale") {
      items.push({
        kind: "flat",
        label:
          a.label ??
          (a.type === "discount"
            ? "Discount"
            : a.type === "fee"
              ? "Fee"
              : "Adjustment"),
        amount: a.amount,
      });
      continue;
    }
    const key = `${a.source}:${a.source_ref ?? a.label ?? ""}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        kind: "promo",
        groupKey: key,
        source: a.source,
        code: a.source === "coupon" ? (a.source_ref ?? null) : null,
        label: a.label,
        amount: 0,
        targets: [],
      };
      groups.set(key, group);
      items.push(group); // first appearance fixes render order
    }
    group.amount += a.amount;
    const garment = a.garment_order_id
      ? (garmentLabelById.get(a.garment_order_id) ?? a.label ?? null)
      : null;
    const lines = a.detail?.length
      ? a.detail.map((ln) => ({
          label: ln.label ?? null,
          amount: Math.abs(ln.amount),
        }))
      : [{ label: null, amount: Math.abs(a.amount) }];
    // consecutive rows for the same garment (multi target-groups) share
    // one panel so its subtotal stays the garment's real saving
    const last = group.targets[group.targets.length - 1];
    if (last && last.garment === garment) {
      last.items.push(...lines);
    } else {
      group.targets.push({ garment, items: lines });
    }
  }
  return items;
}

/** Garment-order id → display label for the promo sub-lines. Repeated
 *  labels (two blouses in one order) get an occurrence number so
 *  "on Blouse 1 · Sleeve style" / "on Blouse 2 · Sleeve style" stay
 *  unambiguous — display-only, the garment cards keep plain labels. */
function buildGarmentLabelIndex(
  garmentOrders: OrderDetailGarmentOrder[],
): Map<string, string | null> {
  const label = (g: OrderDetailGarmentOrder) => g.garment_label ?? "Garment";
  const totals = new Map<string, number>();
  for (const g of garmentOrders) {
    totals.set(label(g), (totals.get(label(g)) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const out = new Map<string, string | null>();
  for (const g of garmentOrders) {
    const base = label(g);
    if ((totals.get(base) ?? 0) > 1) {
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      out.set(g.id, `${base} ${n}`);
    } else {
      out.set(g.id, base);
    }
  }
  return out;
}

/* ─── Row renderers ───────────────────────────────────────────────────────── */

/** One selection/add-on: label on the left, choice (+ price) on the right.
 *  When the item's catalog option requires reference photos
 *  (core/item_images), a status chip rides along — tapping it opens the
 *  capture sheet. */
function ItemRow({
  item,
  onImages,
}: {
  item: OrderDetailItem;
  onImages?: () => void;
}) {
  const placement = item.placement?.length ? ` · ${item.placement.join(" · ")}` : "";
  // Same fallbacks the admin breakdown uses — a stray unlabeled row still
  // reads, and a label-only row shows its price rather than an empty "—".
  const label = item.label ?? (item.type === "add_on" ? "Add-on" : "Selection");
  const value =
    item.value ?? ((item.price ?? 0) !== 0 ? `+ ${formatPrice(item.price ?? 0)}` : null);
  const images = itemImagesState(null, item, item.images);
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-hairline py-2.5 last:border-b-0">
      <span className="flex-none text-caption text-muted">{label}</span>
      <span className="min-w-0 text-right">
        <span className="block text-body font-medium text-ink-navy">
          {value ?? "—"}
          {placement}
        </span>
        <span className="mt-0.5 flex items-center justify-end gap-2">
          {item.value != null && (item.price ?? 0) !== 0 && (
            <span className="text-caption text-muted">
              + {formatPrice(item.price ?? 0)}
            </span>
          )}
          <ItemImagesBadge state={images} onClick={onImages} />
        </span>
      </span>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  strong = false,
  large = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  large?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${large ? "py-2" : "py-1.5"}`}>
      <span
        className={
          large || strong
            ? "text-body font-medium text-ink-navy"
            : "text-body text-ink/85"
        }
      >
        {label}
      </span>
      {/* The money column reads as one ledger — mono data font for every
          line value; Poppins is reserved for the final large total. */}
      <span
        className={
          large
            ? "font-heading font-semibold text-h2 text-ink-navy"
            : strong
              ? "font-mono text-data font-medium text-ink-navy"
              : "font-mono text-data text-ink-navy"
        }
      >
        {value}
      </span>
    </div>
  );
}

/** One labeled job row in the home-visit card: label left, value right. */
function JobRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="flex-none text-caption text-muted">{label}</span>
      <span className="min-w-0 text-right text-body font-medium text-ink-navy">
        {children}
      </span>
    </div>
  );
}

/* ─── Loading state ──────────────────────────────────────────────────────── */

/** Stagger for the skeleton's entry rise and sheen sweep (globals.css). */
const odDelay = (ms: number): CSSProperties =>
  ({ "--od-delay": `${ms}ms` }) as CSSProperties;

/** One mist-navy slab — the chalk sheen is drawn by .od-block::after. */
function Shimmer({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`od-block rounded-pill ${className}`} />;
}

/**
 * The loading state is the page's own geometry rendered as slabs — back row,
 * header (tape-gradient spinner standing in for the mono order number),
 * status card, visit card, garment breakdown, summary, and the pinned bottom
 * bar — so the real content drops in with zero jump. Each section rises in
 * and catches the sheen one after the next (--od-delay), reading as a single
 * wave down the page. Rendered both while the detail fetch is in flight and
 * as the Suspense fallback, so even a hard load never shows a blank screen.
 */
function OrderLoadingSkeleton() {
  return (
    <ScreenShell className="px-4 pt-6">
      <div
        role="status"
        aria-busy="true"
        aria-label={strings.orderDetail.loadingSr}
        className="flex min-h-[calc(100dvh-1.5rem)] flex-col"
      >
        {/* Back + support */}
        <div className="od-rise flex items-center justify-between" style={odDelay(0)}>
          <Shimmer className="h-4 w-24" />
          <Shimmer className="h-9 w-28" />
        </div>

        {/* Header */}
        <header className="od-rise mt-2" style={odDelay(60)}>
          <p className="eyebrow">{strings.orderDetail.title}</p>
          <div className="mt-1 flex items-center gap-3">
            <span aria-hidden className="od-spinner h-9 w-9 flex-none" />
            <Shimmer className="h-8 flex-1" />
          </div>
          <Shimmer className="mt-2 h-3.5 w-28" />
        </header>

        {/* Statuses */}
        <section
          className="od-rise mt-4 rounded-card border border-hairline bg-chalk-white p-4 shadow-card"
          style={odDelay(120)}
        >
          {[0, 1].map((i) => (
            <div key={i} className="mt-3 flex items-center justify-between first:mt-0">
              <Shimmer className="h-3.5 w-24" />
              <Shimmer className="h-6 w-20" />
            </div>
          ))}
        </section>

        {/* Home visit */}
        <section
          className="od-rise mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card"
          style={odDelay(180)}
        >
          <Shimmer className="h-3 w-24" />
          <div className="mt-3 flex items-center gap-2">
            <Shimmer className="h-4 w-4 flex-none" />
            <Shimmer className="h-4 w-2/3" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Shimmer className="h-4 w-4 flex-none" />
            <Shimmer className="h-4 w-1/2" />
          </div>
        </section>

        {/* Garment breakdown */}
        <section
          className="od-rise mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card"
          style={odDelay(240)}
        >
          <div className="flex items-center justify-between">
            <Shimmer className="h-5 w-32" />
            <Shimmer className="h-6 w-16" />
          </div>
          <div className="mt-4 space-y-2.5">
            {["w-3/5", "w-1/2", "w-2/3"].map((w) => (
              <div key={w} className="flex items-center justify-between">
                <Shimmer className={`h-4 ${w}`} />
                <Shimmer className="h-4 w-14" />
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-2 border-t border-hairline pt-3">
            <div className="flex items-center justify-between">
              <Shimmer className="h-3.5 w-16" />
              <Shimmer className="h-3.5 w-12" />
            </div>
            <div className="flex items-center justify-between">
              <Shimmer className="h-4 w-20" />
              <Shimmer className="h-4 w-16" />
            </div>
          </div>
        </section>

        {/* Summary */}
        <section
          className="od-rise mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card"
          style={odDelay(300)}
        >
          <Shimmer className="h-3 w-20" />
          <div className="mt-3 space-y-2">
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center justify-between">
                <Shimmer className="h-3.5 w-28" />
                <Shimmer className="h-3.5 w-14" />
              </div>
            ))}
          </div>
        </section>

        {/* Flexible spacer keeps the bar pinned to the viewport bottom
            while the skeleton is shorter than a screen. */}
        <div aria-hidden className="min-h-5 flex-1" />

        {/* Pinned bottom bar — draft card + CTA */}
        <div
          className="od-rise sticky bottom-0 z-20 -mx-4 -mb-6 border-t border-hairline bg-chalk-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_16px_-8px_rgba(23,42,72,0.25)]"
          style={odDelay(360)}
        >
          <Shimmer className="h-16 rounded-card" />
          <Shimmer className="mt-3 h-12 w-full" />
        </div>
      </div>
    </ScreenShell>
  );
}

/* ============================================================ */

// Preview amount for the pay-choice sheet (mirrors BE
// settings.prepay_discount_rupees); the authoritative discount always comes
// back on the order's source="prepay" adjustment row.
const PREPAY_DISCOUNT_PREVIEW = 50;

export default function OrderDetailPage() {
  // useSearchParams (?placed=1) needs a Suspense boundary during prerender;
  // the same skeleton the loading state uses keeps hard loads from ever
  // flashing a blank screen before the client component mounts.
  return (
    <Suspense fallback={<OrderLoadingSkeleton />}>
      <OrderDetailContent />
    </Suspense>
  );
}

/* ─── Selection editing (same sheet as the admin dashboard) ────────────────── */

/** Map the order-detail display rows to the seed shape the selection sheet
 * reads. Only rows carrying their raw catalog ids can seed; the id fields
 * are omitted on the wire only for exotic rows (custom-input-only). */
function seedSelectionItems(g: OrderDetailGarmentOrder): SelectionSeedItem[] {
  return g.items
    .filter((i) =>
      i.type === "selection" ? i.variation_id != null : i.addon_id != null,
    )
    .map((i) => ({
      type: i.type === "selection" ? "variation" : "add_on",
      garment_style_component_id: i.garment_style_component_id,
      variation_id: i.variation_id,
      variation_type_id: i.variation_type_id,
      addon_id: i.addon_id,
      addon_variation_id: i.addon_variation_id,
      placement: i.placement,
    }));
}

/**
 * Customer-side row writer for the selection sheet — the same three ops the
 * admin table editor performs, routed through the customer selection
 * endpoints (scoped to one garment order of this order). The endpoints
 * return the order envelope rather than the written row, so writeRow
 * synthesizes one for the sheet's internal diff state; the page refetches
 * the full detail right after save, so ids/labels re-derive from the server.
 */
function makeCustomerPersistence(
  orderId: string,
  garmentOrderId: string,
): SelectionRowPersistence {
  const writeRow = async (
    existing: GarmentOrderItemRow | undefined,
    payload: Record<string, unknown>,
  ): Promise<GarmentOrderItemRow> => {
    // The written row's REAL id (needed for item-photo uploads) is resolved
    // from the endpoint's OrderOut — selections/add_on_states carry item_id.
    const resolveId = (res: OrderOut): string | null => {
      if (payload.type === "add_on") {
        const placement =
          ((payload.placement as string[] | null) ?? [])[0] ?? null;
        const st = (res.add_on_states ?? []).find(
          (s) =>
            s.add_on_id === payload.addon_id &&
            (s.placement?.[0] ?? null) === placement,
        );
        return st?.item_id ?? null;
      }
      // A multi-mode item holds one row per area — prefer the row of THIS
      // area, else (single items) the component's row.
      const compSels = (res.selections ?? []).filter(
        (s) => s.component_id === payload.garment_style_component_id,
      );
      const sel =
        compSels.find((s) => s.variation_id === payload.variation_id) ??
        compSels[0];
      return sel?.item_id ?? null;
    };

    let res: OrderOut;
    if (payload.type === "add_on") {
      res = await ordersApi.upsertAddon(
        orderId,
        payload.addon_id as string,
        (payload.addon_variation_id as string | null) ?? null,
        ((payload.placement as string[] | null) ?? [])[0] ?? null,
        garmentOrderId,
      );
    } else {
      res = await ordersApi.updateSelection(
        orderId,
        payload.garment_style_component_id as string,
        payload.variation_id as string,
        (payload.variation_type_id as string | null) ?? null,
        garmentOrderId,
      );
    }
    const id = resolveId(res) ?? existing?.id ?? null;
    return {
      ...(existing ?? {}),
      ...payload,
      ...(id ? { id } : {}),
      garment_order_id: garmentOrderId,
    } as GarmentOrderItemRow;
  };

  return {
    async deleteRow(item, opts) {
      if (item.type === "add_on") {
        await ordersApi.removeAddon(
          orderId,
          item.addon_id ?? "",
          item.placement?.[0] ?? null,
          garmentOrderId,
        );
      } else {
        // The customer API has no "remove component" — DELETE resets the
        // component to its catalog default, the closest safe outcome. (The
        // sheet only emits this op for server rows with no counterpart in
        // the current tree, so it rarely fires.)
        // Multi-mode item: drop ONLY this area's row (the backend keeps
        // the item's other areas and re-seeds nothing).
        await ordersApi.resetSelection(
          orderId,
          item.garment_style_component_id ?? "",
          garmentOrderId,
          opts?.multi ? (item.variation_id ?? undefined) : undefined,
        );
      }
    },
    createRow: (payload) => writeRow(undefined, payload),
    updateRow: (existing, payload) => writeRow(existing, payload),
  };
}

/* ─── Coupons + sales (draft carts) ───────────────────────────────────────── */

/** Reason → friendly nudge; gap/combo reasons interpolate engine payloads. */
function promoNudge(d: PromoDroppedDecision): string {
  const entry = strings.orderDetail.promoReason[d.reason];
  if (typeof entry === "function") {
    if (d.reason === "min_subtotal" && d.gap_amount != null) {
      return entry(formatPrice(d.gap_amount));
    }
    if (d.reason === "missing_requirement" && d.missing_requirement) {
      const mr = d.missing_requirement;
      // resolved names when the engine sent them, raw slugs otherwise
      const names = d.missing_labels?.length
        ? d.missing_labels
        : [
            ...(mr.garment_slugs ?? []),
            ...(mr.component_slugs ?? []),
            ...(mr.variation_slugs ?? []),
            ...(mr.variation_type_slugs ?? []),
            ...(mr.addon_slugs ?? []),
            ...(mr.addon_variation_slugs ?? []),
          ];
      if (names.length) return entry(names.join(" + "));
    }
    return strings.orderDetail.promoGenericError;
  }
  return entry ?? strings.orderDetail.promoGenericError;
}

/** "25% off" / "₹500 off" from a sale's discount fields. */
function saleDiscountLabel(sale: ActiveSale): string | null {
  if (sale.discount_type === "percent" && sale.value != null) return `${sale.value}% off`;
  if (sale.discount_type === "flat" && sale.value != null) return `${formatPrice(sale.value)} off`;
  return null; // price_override — the cart math speaks for itself
}

/** The top live sale, as a banner above the coupon box. */
function SaleBanner({ sale }: { sale: ActiveSale }) {
  const discount = saleDiscountLabel(sale);
  return (
    <div className="mt-3 flex items-center gap-3 rounded-card border border-orange-fill bg-orange-badge-bg p-3 shadow-card">
      <span className="flex flex-none items-center gap-1 rounded-pill bg-tape px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide text-chalk-white shadow-primary">
        <Sparkles size={11} aria-hidden />
        {strings.orderDetail.saleBadge}
      </span>
      <span className="min-w-0 flex-1 text-body font-medium text-ink-navy">
        {sale.labels?.en ?? strings.orderDetail.saleBadge}
        {discount ? (
          <span className="font-heading font-bold text-accent-text"> · {discount}</span>
        ) : null}
      </span>
      {sale.ends_at ? (
        <span className="flex-none text-caption text-muted">
          {strings.orderDetail.saleEnds(formatDate(sale.ends_at))}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Coupon box — one chip per held code, an always-available input to add
 * more. The backend only holds codes that actually discount (it prunes
 * dead ones on every apply/remove/revalidate), so a chip always means
 * subtracting. An add that doesn't discount is answered with its reason
 * as an error under the input and the code stays drafted right there —
 * never a chip, never a success line; refreshing simply clears it. The
 * error line only ever speaks about the code just typed (bug e), never
 * about a sale that lost the stacking pick.
 */
function PromoCard({
  orderId,
  appliedCodes,
  refresh,
}: {
  orderId: string;
  appliedCodes: string[];
  refresh: () => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // which code a busy in-flight remove is taking (drives the button label)
  const [removing, setRemoving] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [nudge, setNudge] = useState<string | null>(null);
  // why the last ADD failed — red, under the input; the code stays drafted
  const [error, setError] = useState<string | null>(null);

  const add = async (next: string) => {
    if (busy) return;
    const target = next.trim().toUpperCase();
    if (!target) return;
    setBusy(true);
    setNudge(null);
    setError(null);
    try {
      const out = await promotionsApi.applyOrderPromo(orderId, target);
      // a code that doesn't discount is rejected, not held — keep it
      // drafted in the input with the reason as an error underneath
      const mine = pickDroppedForNudge(target, out.dropped);
      // hold every confirmation until the refreshed totals paint — the
      // "applied" line used to land ~5s before the payment summary it
      // describes (2026-09-07)
      await refresh();
      if (mine) {
        setError(strings.orderDetail.promoNotApplicable(target, promoNudge(mine)));
        setJustAdded(null);
      } else {
        setJustAdded(target);
        setCode("");
      }
    } catch {
      setError(strings.orderDetail.promoGenericError);
    } finally {
      setBusy(false);
    }
  };

  const removeOne = async (target: string) => {
    if (busy) return;
    setBusy(true);
    setRemoving(target);
    setNudge(null);
    setError(null);
    try {
      await promotionsApi.removeOrderPromo(orderId, target);
      await refresh();
      setJustAdded(null);
    } catch {
      setNudge(strings.orderDetail.promoGenericError);
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  return (
    <section className="mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
      <p className="eyebrow">{strings.orderDetail.promoTitle}</p>
      {appliedCodes.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {appliedCodes.map((c) => (
            <span
              key={c}
              className="flex min-w-0 items-center gap-1.5 rounded-pill border border-hairline-strong bg-chalk-white py-1.5 pl-3 pr-1.5 font-mono text-data text-ink-navy"
            >
              <Check size={13} className="flex-none text-accent-text" />
              {c}
              <button
                type="button"
                aria-label={strings.orderDetail.promoRemoveCta}
                disabled={busy}
                onClick={() => void removeOne(c)}
                className="-mr-1 flex h-7 w-7 flex-none items-center justify-center rounded-full text-muted transition-all ease-brand hover:bg-hairline hover:text-ink-navy active:scale-90 disabled:opacity-40"
              >
                <Close size={14} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex items-center gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={strings.orderDetail.promoPlaceholder}
          autoCapitalize="characters"
          autoCorrect="off"
          disabled={busy}
          className="min-w-0 flex-1 rounded-pill border border-hairline-strong bg-chalk-white px-3 py-2 font-mono text-data uppercase text-ink outline-none focus:border-accent-text"
        />
        <Button
          variant="secondary"
          disabled={busy || code.trim() === ""}
          onClick={() => void add(code.trim())}
        >
          {busy
            ? removing
              ? strings.orderDetail.promoRemoving
              : strings.orderDetail.promoApplying
            : strings.orderDetail.promoApplyCta}
        </Button>
      </div>
      {busy ? (
        // spans the POST *and* the totals refresh — replaces the
        // confirmation lines so nothing stale shows while totals catch up
        <div className="mt-2">
          <Loader size="sm" label={strings.orderDetail.promoUpdating} />
        </div>
      ) : (
        <>
          {error ? <p className="mt-2 text-caption text-error-text">{error}</p> : null}
          {justAdded ? (
            <p className="mt-2 text-caption text-accent-text">
              {strings.orderDetail.promoApplied(justAdded)}
            </p>
          ) : null}
          {nudge ? <p className="mt-2 text-caption text-muted">{nudge}</p> : null}
        </>
      )}
    </section>
  );
}

/* ─── Draep wallet (Refer & Earn credit) ─────────────────────────────────────
   From the customer's 2nd order the whole wallet can come off the total, as a
   discount ("Draep wallet" row in the summary), so GST is on the reduced
   amount. Money only leaves the wallet when the order is placed. Re-checked
   whenever the total changes (cart or coupon edits) so the amount follows. */

function WalletCard({
  orderId,
  recheckKey,
  refresh,
}: {
  orderId: string;
  recheckKey: string;
  refresh: () => Promise<void>;
}) {
  const [wallet, setWallet] = useState<WalletOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastApplied = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    referralsApi
      .orderWallet(orderId, null)
      .then(async (w) => {
        if (!alive) return;
        setWallet(w);
        const changed = lastApplied.current !== null && lastApplied.current !== w.applied_rupees;
        lastApplied.current = w.applied_rupees;
        if (changed) await refresh();
      })
      .catch(() => {}); // no wallet box is fine — checkout works without it
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check only when the total changes
  }, [orderId, recheckKey]);

  if (!wallet) return null;
  const hidden =
    wallet.reason === "spend_off" ||
    wallet.reason === "order_placed" ||
    (wallet.balance_rupees <= 0 && wallet.applied_rupees <= 0);
  if (hidden) return null;

  const toggle = async (use: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const w = await referralsApi.orderWallet(orderId, use);
      setWallet(w);
      lastApplied.current = w.applied_rupees;
      await refresh();
    } catch {
      setError("Couldn't update your wallet. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const on = wallet.applied_rupees > 0;
  return (
    <section className="mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
      <p className="eyebrow">Draep wallet</p>
      <label className={`mt-2 flex items-center justify-between gap-3 ${wallet.usable ? "" : "opacity-60"}`}>
        <span>
          <span className="block font-semibold text-ink-navy">
            Use my wallet ({formatPrice(wallet.balance_rupees)})
          </span>
          <span className="block text-caption text-muted">
            {on
              ? `${formatPrice(wallet.applied_rupees)} off this order`
              : wallet.usable
                ? "The whole balance comes off this order."
                : wallet.message}
          </span>
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 flex-none"
          checked={on}
          disabled={busy || !wallet.usable}
          onChange={(e) => void toggle(e.target.checked)}
          aria-label="Use my Draep wallet on this order"
        />
      </label>
      {busy ? (
        <div className="mt-2">
          <Loader size="sm" label="Updating your total" />
        </div>
      ) : error ? (
        <p className="mt-2 text-caption text-error-text">{error}</p>
      ) : null}
    </section>
  );
}

function OrderDetailContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  /* ── Walk-in QR landing (WALKIN_V2_PLAN.md §5.8): the captain's QR encodes
     ?wi=1&ph=<10-digit>. A 404 with those params means the current session
     isn't the order's owner — an anonymous visitor gets the inline OTP gate
     instead of the generic "not found" card. */
  const searchParams = useSearchParams();
  const wiPhoneParam = searchParams.get("ph") ?? "";
  const wiPhone =
    searchParams.get("wi") === "1" && /^[6-9]\d{9}$/.test(wiPhoneParam)
      ? wiPhoneParam
      : "";
  const sessionType = useAuthStore((s) => s.sessionType);
  const loggedIn = sessionType === "user";

  const [detail, setDetail] = useState<CustomerOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  // Expanded promo groups in the payment summary (key = source:code).
  // Inverted set: an empty set means every coupon starts COLLAPSED on
  // page load; toggling a row adds it here to reveal its breakdown.
  const [expandedPromos, setExpandedPromos] = useState<Set<string>>(
    () => new Set(),
  );
  // Same pattern for the per-garment discount sections (key = garment
  // order id) — collapsed until the customer asks for the math.
  const [expandedGarments, setExpandedGarments] = useState<Set<string>>(
    () => new Set(),
  );

  /* ── Address + slot finish flow: deliver-to card → Continue → slot sheet,
     then the Pay-to-Book CTA once a visit is booked ────────────────────── */
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [placeError, setPlaceError] = useState<string | null>(null);
  /* ── Item reference photos (core/item_images) — the open capture sheet's
     target {garmentOrderId, item}. Payment CTAs short-circuit onto this
     sheet while any item is still waiting for photos. ── */
  const [imageSheet, setImageSheet] = useState<{
    garmentOrderId: string;
    item: OrderDetailItem;
  } | null>(null);
  const [slotOpen, setSlotOpen] = useState(false);
  const [paying, setPaying] = useState(false);

  /* ── Pay-method choice sheet: online vs Cash on Delivery ──────────────── */
  const [payChoiceOpen, setPayChoiceOpen] = useState(false);
  const [choosingCod, setChoosingCod] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);

  /* ── Address picker + add-address sheets (Change button) ──────────────── */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  // True while a just-attached address is waiting for the (slow) order
  // detail refetch — the deliver-to card shows a skeleton instead of
  // silently keeping the stale "no address" view for seconds.
  const [addressRefreshing, setAddressRefreshing] = useState(false);

  /* ── Garment note editor — the customer's message for the style captain.
     MYOD orders start empty (the design lives in the selection items), so
     this is both the add and the edit path; editable at any order state. */
  const [noteEditingId, setNoteEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  /* ── Selection editing — the same GarmentSelectionSheet the admin
     dashboard uses, persisted through the customer selection endpoints. */
  const [editingGOId, setEditingGOId] = useState<string | null>(null);

  /* ── Garment card collapse — collapsed by default (a compact title row
     with quick edit/remove); expanding reveals the full breakdown. */
  const [expandedGOIds, setExpandedGOIds] = useState<Set<string>>(new Set());
  const toggleGarmentCard = (garmentOrderId: string) => {
    setExpandedGOIds((cur) => {
      const next = new Set(cur);
      if (next.has(garmentOrderId)) next.delete(garmentOrderId);
      else next.add(garmentOrderId);
      return next;
    });
  };

  /* ── Promotions — the coupon box + sale banner live on drafts. The sale
     feed is public and priority-ordered; one banner (the top sale) is
     plenty next to the coupon input. */
  const [topSale, setTopSale] = useState<ActiveSale | null>(null);
  // global kill switch — while promotions are off the coupon input goes too
  const [promosEnabled, setPromosEnabled] = useState(true);

  /* ── Garment removal — allowed while the order is editable (draft through
     the booked visit). Paid orders shrink too: the ledger stays, totals
     resync server-side and an over-collection reads as refund-at-delivery. */
  const [removingGOId, setRemovingGOId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const handleRemoveGarment = async (garmentOrderId: string) => {
    if (removingGOId) return;
    if (!window.confirm(strings.orderDetail.removeGarmentConfirm)) return;
    setRemovingGOId(garmentOrderId);
    setRemoveError(null);
    try {
      await ordersApi.removeGarmentFromOrder(id, garmentOrderId);
      await refreshDetail();
    } catch (err) {
      setRemoveError(
        err instanceof Error && err.message
          ? err.message
          : strings.orderDetail.removeGarmentError,
      );
    } finally {
      setRemovingGOId(null);
    }
  };

  const openNoteEditor = (garmentOrderId: string, currentNote: string | null) => {
    setNoteDraft(currentNote ?? "");
    setNoteError(null);
    setNoteEditingId(garmentOrderId);
  };

  const handleSaveNote = async () => {
    if (noteSaving || noteEditingId == null) return;
    setNoteSaving(true);
    setNoteError(null);
    try {
      await ordersApi.updateOrderNote(id, noteEditingId, noteDraft);
      setNoteEditingId(null);
      await refreshDetail();
    } catch (err) {
      setNoteError(
        err instanceof Error ? err.message : strings.orderDetail.noteError,
      );
    } finally {
      setNoteSaving(false);
    }
  };

  // Saved addresses feed the deliver-to card when the order has none
  // attached. Non-fatal — on failure the card just stays hidden and
  // Continue routes to the add-address page instead.
  useEffect(() => {
    if (!detail) return;
    let cancelled = false;
    addressesApi
      .listAddresses()
      .then((list) => {
        if (!cancelled) setSavedAddresses(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail]);

  /* ── Active sales — one banner next to the coupon box, drafts only (the
     only stage a promo evaluates). Keyed to the order's identity + stage so
     a booked order clears the banner; refreshes that don't change the
     draft stage don't re-fetch. Banner is decorative — failures stay
     silent. */
  /* Live sale banner — fetched while the order is still open for promo
     changes (draft, or pending: library/MYOD orders booked but unpaid, whose
     Pay moment is their checkout). Keyed to the order's identity + stage so
     a paid order clears the banner; refreshes that don't change the stage
     don't re-fetch. Banner is decorative — failures stay silent. */
  const detailId = detail?.id;
  const detailStage = detail?.fulfillment_status;
  useEffect(() => {
    if (detailStage !== "draft" && detailStage !== "pending") {
      setTopSale(null);
      return;
    }
    let cancelled = false;
    promotionsApi
      .listActiveSales()
      .then((out) => {
        if (!cancelled) {
          setTopSale(out.sales[0] ?? null);
          setPromosEnabled(out.promotions_enabled);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detailId, detailStage]);

  // Minted tax documents for this order (invoices + credit notes). Quiet
  // fetch — nothing pre-payment (COD customers see no invoice noise), a
  // chip with the count once documents exist (F5.2).
  const [docCount, setDocCount] = useState(0);
  useEffect(() => {
    if (!detailId) return;
    let cancelled = false;
    ordersApi
      .getOrderDocuments(detailId)
      .then((docs) => {
        if (!cancelled) {
          setDocCount(docs.invoices.length + docs.creditNotes.length);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Re-check whenever money may have moved (payment status flips after a
    // successful pay on this page) so a fresh invoice shows up immediately.
  }, [detailId, detail?.payment_status]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      setDetail(await ordersApi.getOrderDetail(id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(err instanceof Error ? err.message : strings.errors.generic);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Wait for auth bootstrap to settle before the first fetch. Admin-issued
  // login links land here as ?token=… and Providers exchanges that for a
  // session in parallel with this page mounting — fetching earlier fires
  // without (or with an anonymous) Authorization header and fails.
  const bootstrapped = useAuthBootstrapped();

  useEffect(() => {
    if (!bootstrapped) return;
    void load();
  }, [bootstrapped, load]);

  /* ── Walk-in gate follow-through (§5.8): session upgraded via the inline
     OTP gate → strip wi/ph from the URL (no re-trigger on refresh) and
     refetch — the session now owns the order. */
  const handleWalkInVerified = () => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("wi");
      url.searchParams.delete("ph");
      window.history.replaceState(null, "", url.pathname + (url.search || ""));
    }
    setNotFound(false);
    setError(null);
    void load();
  };

  /* ── Background promo revalidation ─────────────────────────────────────
     The detail GET is a pure read (fast paint), so a coupon whose
     conditions changed since the last write (expired, paused, combo unmet
     after a cart edit) would keep showing as applied. Right after the
     first paint we quietly ask the engine to re-check and swap in the
     refreshed detail — never blocking or flickering the load state.
     Once per mount, still-open orders only; failures are ignored (the
     stale view simply persists until the next interaction). */
  const revalidated = useRef(false);
  useEffect(() => {
    if (revalidated.current || !detail) return;
    const status = detail.fulfillment_status;
    if (status !== "draft" && status !== "pending") {
      revalidated.current = true; // closed orders are frozen history
      return;
    }
    revalidated.current = true;
    promotionsApi
      .revalidateOrderPromos(detail.id)
      .then(setDetail)
      .catch(() => {});
  }, [detail]);

  /* ── Loading / error states ──────────────────────────────────────────── */
  if (loading) {
    return <OrderLoadingSkeleton />;
  }

  if (notFound || error || !detail) {
    // Walk-in QR landing (§5.8): a 404 with ?wi=1&ph= and no user session
    // means the customer hasn't logged in yet — the inline OTP gate replaces
    // the generic not-found card.
    if (notFound && wiPhone && !loggedIn) {
      return <WalkInLoginGate phone={wiPhone} onVerified={handleWalkInVerified} />;
    }
    // Logged in as a different number than the order's owner: require_order_
    // access 404s uniformly, so the owner's phone can only come from ph.
    if (notFound && wiPhone && loggedIn) {
      const masked = `••••••${wiPhone.slice(-4)}`;
      return (
        <ScreenShell className="px-4 pt-6">
          <div
            role="alert"
            className="mt-6 rounded-card border border-hairline bg-chalk-white p-6 text-center text-body text-ink shadow-card"
          >
            <p className="font-semibold text-ink-navy">This order belongs to a different phone number</p>
            <p className="mt-2 text-caption text-muted">
              It was started in-store for {masked}. Log out and log in with that
              number to open it.
            </p>
            <div className="mt-4">
              <Link
                href="/app/account"
                className="inline-flex min-h-[44px] items-center text-caption font-semibold text-navy-interactive underline"
              >
                Go to account to switch number
              </Link>
            </div>
          </div>
        </ScreenShell>
      );
    }
    return (
      <ScreenShell className="px-4 pt-6">
        <Link
          href="/app"
          className="inline-flex min-h-[44px] items-center gap-1 text-caption font-semibold text-navy-interactive"
        >
          <ArrowLeft size={16} />
          {strings.orderDetail.back}
        </Link>
        <div
          role="alert"
          className="mt-6 rounded-card border border-hairline bg-chalk-white p-6 text-center text-body text-error-text shadow-card"
        >
          {notFound ? strings.orderDetail.notFound : strings.orderDetail.loadError}
          {!notFound && error ? ` (${error})` : ""}
          <div className="mt-4">
            {!notFound && (
              <Button variant="secondary" onClick={() => void load()}>
                {strings.orderDetail.retry}
              </Button>
            )}
          </div>
        </div>
      </ScreenShell>
    );
  }

  /* ── Detail ──────────────────────────────────────────────────────────── */
  const isDraft = detail.fulfillment_status === "draft";
  // Promo surface mirrors the server gate: coupons/sale nudges live on open
  // orders — drafts, and pending (library/MYOD) orders whose Pay moment is
  // still ahead of them.
  const canPromo = isDraft || detail.fulfillment_status === "pending";
  // Selection editing mirrors the server gate exactly: garments stay
  // editable until the visit concludes. Money no longer locks edits — a
  // paid order that grows re-derives balance_due; one that shrinks
  // over-collects, which the CTA surfaces as refund-at-delivery.
  const selectionsEditable = [
    "draft",
    "pending",
    "awaiting_visit",
    "visit_scheduled",
  ].includes(detail.fulfillment_status ?? "");
  // The slot drives the visit time; orders booked before slots were linked
  // (slot: null) still have it on the measurement job, so fall back there.
  const visit =
    slotVisitLabel(detail.slot) ??
    visitDateTimeLabel(
      (detail.measurement_jobs.find((j) => j.status !== "cancelled") ??
        detail.measurement_jobs[detail.measurement_jobs.length - 1])
        ?.scheduled_at ?? null,
    );
  const contact = detail.contact;
  const addressLine1 =
    typeof contact?.address_line_1 === "string" ? contact.address_line_1 : null;
  const cityLine = [
    typeof contact?.city === "string" ? contact.city : null,
    typeof contact?.pincode === "string" ? contact.pincode : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const orderAdjustments = detail.adjustments.filter((a) => a.amount !== 0);
  // Garment-order id → display label, for the promo sub-lines ("on Blouse").
  const garmentLabelById = buildGarmentLabelIndex(detail.garment_orders);
  // The stored total is already net of the adjustment rows (discounts
  // subtracted, fees added) — adding them back recovers the pre-adjustment
  // top line the payment summary leads with.
  const grossTotal =
    (detail.total_price ?? 0) - orderAdjustments.reduce((sum, a) => sum + a.amount, 0);
  const payments = detail.transactions.filter(
    (t) =>
      (t.type === "payment" && t.status === "captured") ||
      (t.type === "refund" && (t.status === "captured" || t.status === "refunded")),
  );

  /* ── Payment-summary garment sections (discounted orders) ─────────────────
     Each garment reads as: header = its AFTER-discount price, expanded =
     the before-discount price + every discount line that hit it. */
  const hasDiscount = orderAdjustments.some((a) => a.amount < 0);
  const garmentSummaries = detail.garment_orders.map((g) => {
    const pre = (g.base_price ?? 0) + (g.items ?? []).reduce(
      (s, it) => s + (it.price ?? 0),
      0,
    );
    const post = g.total_price ?? pre;
    // every adjustment row scoped to this garment — engine discounts carry
    // per-line detail; the promotion name rides separately so it can be
    // rendered as a tag distinct from the item name. Flat rows (whole-
    // garment / manual) show just the promo tag.
    const lines = orderAdjustments
      .filter((a) => a.garment_order_id === g.id)
      .flatMap((a) =>
        a.detail?.length
          ? a.detail.map((ln) => ({
              promo: a.label ?? null,
              item: ln.label ?? null,
              amount: -Math.abs(ln.amount),
            }))
          : [{ promo: a.label ?? null, item: null, amount: a.amount }],
      );
    return {
      id: g.id,
      label: garmentLabelById.get(g.id) ?? "Garment",
      pre,
      post,
      lines,
    };
  });

  /* ── Deliver-to card: the attached address, else the first saved one ──── */
  const attached = Boolean(addressLine1);
  // The contact payload carries the attached address row's id — the picker
  // marks that row as the current selection.
  const attachedAddressId = typeof contact?.id === "string" ? contact.id : null;
  const savedPick = savedAddresses[0] ?? null;
  const deliverTo = attached
    ? {
        id: null as string | null,
        line1: addressLine1 ?? "",
        line2: typeof contact?.address_line_2 === "string" ? contact.address_line_2 : null,
        cityLine: [
          cityLine,
          typeof contact?.state === "string" ? contact.state : null,
        ]
          .filter(Boolean)
          .join(", "),
      }
    : savedPick?.address_line_1
      ? {
          id: savedPick.id,
          line1: savedPick.address_line_1,
          line2: savedPick.address_line_2,
          cityLine: [savedPick.city, savedPick.state, savedPick.pincode]
            .filter(Boolean)
            .join(", "),
        }
      : null;

  /* ── Booked visit — drives the slot sheet mode and the Pay CTA ───────── */
  // 'draft' is a held (unconfirmed) time — it preselects the sheet in PATCH
  // mode and shows the Pay CTA; the captain is assigned at payment. The
  // day-of statuses (en_route/at_location/otp_pending) and
  // awaiting_approval are still a LIVE visit — the bar must never offer
  // "Select Slot" while the captain is on the way or at the door. Only
  // missed/cancelled fall out of the set (re-pick) and completed is
  // handled by measuredDone below. 'needs_reassignment' is a legacy value.
  const activeJob =
    detail.measurement_jobs.find(
      (j) =>
        j.status === "draft" ||
        j.status === "scheduled" ||
        j.status === "en_route" ||
        j.status === "at_location" ||
        j.status === "otp_pending" ||
        j.status === "in_progress" ||
        j.status === "awaiting_approval" ||
        j.status === "needs_reassignment",
    ) ?? null;
  // A COMPLETED measurement means the visit happened — the order moves on
  // to confirming/paying and never asks for another slot (paidUp keeps
  // working because the lock below reads activeJob?.status as not-draft).
  const measuredDone = detail.measurement_jobs.some(
    (j) => j.status === "completed",
  );
  const hasActiveVisit = activeJob !== null || measuredDone;
  // The sheet only needs the scheduled instant to preselect the day and to
  // know it must PATCH (reschedule) instead of POST.
  const currentBooking: Booking | null =
    activeJob?.scheduled_at != null
      ? {
          job_id: activeJob.id,
          captain_id: null,
          captain_name: activeJob.captain_name,
          scheduled_at: activeJob.scheduled_at,
          status: (activeJob.status ?? "scheduled") as Booking["status"],
        }
      : null;
  const payAmount = detail.balance_due ?? (detail.total_price ?? 0);
  const paidUp = hasActiveVisit && payAmount <= 0;
  // Once the visit is a real booking (payment confirmed — no longer a
  // pre-payment draft hold), the address and slot are locked; changes go
  // through support.
  const bookingLocked =
    hasActiveVisit && (activeJob?.status !== "draft" || paidUp);

  /* ── COD flag + prepay discount ──────────────────────────────────────────── */
  // COD is a zero-amount flag row (source="cod"; legacy ₹50-fee rows keep
  // their amount and still read here). The prepay discount
  // (source="prepay", −₹50) is banked server-side by the first online
  // capture; until then it is offered on every pay CTA while the order is
  // pre-delivery, unpaid enough and no row exists.
  const codAdj = detail.adjustments.find((a) => a.source === "cod") ?? null;
  const codFee = codAdj?.amount ?? 0; // legacy ₹50-era rows only
  const isDelivered = detail.fulfillment_status === "delivered";
  const prepayAdj = detail.adjustments.find((a) => a.source === "prepay") ?? null;
  const discountOffered =
    prepayAdj === null &&
    !isDelivered &&
    (detail.total_price ?? 0) > PREPAY_DISCOUNT_PREVIEW &&
    payAmount > PREPAY_DISCOUNT_PREVIEW
      ? PREPAY_DISCOUNT_PREVIEW
      : 0;
  // Advance CTA: pay the total minus any live legacy fee and the offered
  // prepay discount — the server charges exactly this at /pay init.
  const advanceAmount = Math.max(payAmount - codFee - discountOffered, 0);

  /* ── Item reference photos (core/item_images) — items still waiting for
     photos, in garment order. Pay / COD short-circuit onto the capture
     sheet while this is non-empty (the server gate is the authority). ── */
  const pendingImageItems = detail.garment_orders.flatMap((g) =>
    g.items
      .filter((i) => i.images_pending && i.item_id)
      .map((i) => ({ garmentOrderId: g.id, item: i })),
  );

  /* ── Bottom-bar state machine, priority order ────────────────────────────
     Driven by concrete facts (attached address → visit held or measured →
     how the booking is confirmed), never the order status:
       1 "address"   nothing attached              → Select Address
       2 "slot"      attached, no slot held AND
                     measurements not completed   → Select Slot (a completed
                                                     measurement never re-books)
       3 "confirm"   visit held or measured,
                     nothing paid, no COD choice  → Confirm Booking
       4 "cod"       COD confirmed, nothing paid  → Pay-advance (save pill)
       5 "underpaid" money captured, balance left → Pay balance (save pill
                                                     while the prepay
                                                     discount is on offer)
       6 "overpaid"  captured exceeds the total
                     (the order shrank)           → Explore More Designs +
                                                     refund-at-delivery note
       7 "settled"   captured == total            → confirmed card only
     Garment adds/edits/deletes move the order between these money states
     live — totals resync server-side, balance_due re-derives from the
     ledger. A delivered order with a balance falls through to a plain
     pay-balance CTA; a delivered order with nothing left to pay hides the
     bar entirely. */
  const codChosen = codAdj !== null;
  const advancePaid = detail.paid_amount > 0;
  const barState:
    | "address"
    | "slot"
    | "confirm"
    | "cod"
    | "underpaid"
    | "overpaid"
    | "settled"
    | "balance" =
    !attached
      ? "address"
      : isDelivered
        ? "balance"
        : currentBooking == null && !measuredDone
          ? "slot"
          : advancePaid
            ? payAmount > 0
              ? "underpaid"
              : payAmount < 0
                ? "overpaid"
                : "settled"
            : codChosen
              ? "cod"
              : "confirm";
  // The cards follow the same ladder, strictly: the prominent confirmation
  // card in every money-moved state (COD confirmed or captured > 0) — a
  // slot must exist AND be locked in before anything reads "confirmed".
  // Without a slot it's the draft card with the address only; with an
  // unpaid slot, address + held time.
  const bookingConfirmed =
    barState === "cod" ||
    barState === "underpaid" ||
    barState === "overpaid" ||
    barState === "settled";

  /* ── Pay ₹X to Book — Cashfree drop-in, then the paying page verifies ──── */
  const handlePay = async () => {
    if (paying) return;
    // Reference-photo gate (core/item_images): the server blocks payment
    // while items wait for photos — surface the capture sheet up front
    // instead of letting the request fail.
    if (pendingImageItems.length > 0) {
      setImageSheet(pendingImageItems[0]);
      setPlaceError(
        `${pendingImageItems.length} item${
          pendingImageItems.length !== 1 ? "s" : ""
        } waiting for photos — payment unlocks once they're uploaded.`,
      );
      return;
    }
    setPaying(true);
    setPlaceError(null);
    try {
      // Amount, name and phone are resolved server-side from the order —
      // the client only receives the session to open.
      const init = await checkoutApi.startOrderPayment(id);
      if (!init.payment_session_id) {
        throw new Error(strings.orderDetail.payInitError);
      }
      // Sandbox sessions (test-mode phones) need the SDK in sandbox mode;
      // live sessions need production — the SDK's default is sandbox.
      const cashfree = await loadCashfree(
        init.environment === "TEST" ? "sandbox" : "production",
      );
      try {
        await cashfree.checkout({
          paymentSessionId: init.payment_session_id,
          redirectTarget: "_modal",
        });
      } catch {
        // Modal dismissed or payment failed inside Cashfree — don't assume;
        // the paying page checks the server (and the gateway) before
        // declaring anything.
      }
      router.push(`/app/orders/${id}/paying`);
    } catch (err) {
      setPlaceError(
        err instanceof Error ? err.message : strings.orderDetail.payInitError,
      );
      // slot_taken means the server already released the dead hold —
      // refetch so the CTA ladder flips back to "Select Slot" at once.
      if (err instanceof ApiError && err.code === "slot_taken") {
        await refreshDetail();
      }
      // Photos went missing between render and tap (deleted elsewhere) —
      // refetch so the chips above re-arm, then open the capture sheet.
      if (err instanceof ApiError && err.code === "item_images_pending") {
        await refreshDetail();
        setImageSheet((cur) => cur ?? pendingImageItems[0] ?? null);
      }
    } finally {
      setPaying(false);
    }
  };

  /* ── Cash on Delivery — confirm the booking now, no fee; the server
     confirms the order (draft hold → booked visit) and returns the
     refreshed totals, so the CTA becomes "Pay ₹<advance> in Advance"
     with the prepay-discount save pill ────────────────────────────────── */
  const handleChooseCod = async () => {
    if (choosingCod) return;
    // Same reference-photo gate as Pay — COD books the visit, so photos
    // must be in first (core/item_images).
    if (pendingImageItems.length > 0) {
      setImageSheet(pendingImageItems[0]);
      setPayChoiceOpen(false);
      setPlaceError(
        `${pendingImageItems.length} item${
          pendingImageItems.length !== 1 ? "s" : ""
        } waiting for photos — payment unlocks once they're uploaded.`,
      );
      return;
    }
    setChoosingCod(true);
    setChoiceError(null);
    try {
      await checkoutApi.chooseCodPayment(id);
      setPayChoiceOpen(false);
      await refreshDetail();
    } catch (err) {
      if (err instanceof ApiError && err.code === "slot_taken") {
        // The dead hold is released server-side — drop the sheet, put the
        // message at the CTA (the sheet holding choiceError is closing),
        // and refetch so the ladder flips back to "Select Slot".
        setPayChoiceOpen(false);
        setPlaceError(err.message);
        await refreshDetail();
        return;
      }
      if (err instanceof ApiError && err.code === "item_images_pending") {
        setPayChoiceOpen(false);
        setPlaceError(err.message);
        await refreshDetail();
        setImageSheet((cur) => cur ?? pendingImageItems[0] ?? null);
        return;
      }
      setChoiceError(
        err instanceof Error ? err.message : strings.payChoice.codError,
      );
    } finally {
      setChoosingCod(false);
    }
  };

  /* ── Select Address — saved addresses pick inline from the sheet;
     with none saved, the full-page form saves one AND attaches it ────────── */
  const handleSelectAddress = () => {
    if (savedAddresses.length > 0) {
      setPickerOpen(true);
      return;
    }
    router.push(`/app/orders/${id}/address`);
  };

  /* ── Address picker sheet ──────────────────────────────────────────────── */
  const refreshDetail = async () => {
    try {
      setDetail(await ordersApi.getOrderDetail(id));
    } catch {
      // picker already shows its own error; keep the current detail
    }
  };

  const handlePick = async (addrId: string) => {
    if (pickingId) return;
    if (addrId === attachedAddressId) {
      setPickerOpen(false);
      return;
    }
    setPickingId(addrId);
    setPickError(null);
    try {
      await ordersApi.attachOrderAddress(id, addrId);
      setPickerOpen(false);
      setAddressRefreshing(true);
      await refreshDetail();
    } catch (err) {
      setPickError(err instanceof Error ? err.message : strings.orderDetail.attachError);
    } finally {
      setPickingId(null);
      setAddressRefreshing(false);
    }
  };

  return (
    <ScreenShell className="px-4 pt-6">
      {/* Back + invoice + support */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/app"
          className="inline-flex min-h-[44px] items-center gap-1 text-caption font-semibold text-navy-interactive"
        >
          <ArrowLeft size={16} />
          {strings.orderDetail.back}
        </Link>
        <div className="flex items-center gap-2">
          {!isDraft && (
            <Link
              href={`/invoice/${detail.id}`}
              className="inline-flex min-h-[44px] items-center text-caption font-semibold text-navy-interactive"
            >
              {strings.orderDetail.viewInvoice}
            </Link>
          )}
          <a
            href="https://wa.me/918147497006"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-pill border-[1.5px] border-ink-navy px-3 text-caption font-semibold text-ink-navy transition-all duration-200 ease-brand active:scale-[0.97] active:bg-mist-navy"
          >
            <ChatBubble size={16} />
            {strings.orderDetail.support}
          </a>
        </div>
      </div>

      {/* Header + statuses — one squeezed card: order number and placed
          date share the top line, status pills run on a single line below. */}
      <header className="mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
        <p className="eyebrow">{strings.orderDetail.title}</p>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h1 className="font-heading text-h1 text-ink-navy">
            <MonoNumber>{displayOrderNumber(detail.order_number, detail.id)}</MonoNumber>
          </h1>
          {detail.created_at && (
            <p className="text-caption text-muted">
              Placed {formatDate(detail.created_at)}
            </p>
          )}
        </div>
        <div className="mt-2">
          <OrderStatusPills
            fulfillmentStatus={detail.fulfillment_status}
            paymentStatus={detail.payment_status}
          />
        </div>
        {docCount > 0 && (
          <Link
            href={`/invoice/${detail.id}`}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-pill bg-mist-navy px-3 py-1 text-caption font-medium text-ink-navy transition hover:bg-mist-navy/70"
          >
            🧾 {docCount} tax document{docCount > 1 ? "s" : ""} — invoices &amp; credit notes
            <span aria-hidden>→</span>
          </Link>
        )}
      </header>

      {/* Home visit + address + the style captain's measurement job(s) */}
      {(visit || addressLine1 || detail.measurement_jobs.length > 0) && (
        <section className="mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
          <p className="eyebrow">{strings.orderDetail.visitTitle}</p>
          {visit && (
            <div className="mt-2 flex items-start gap-2">
              <Calendar size={16} className="mt-0.5 text-accent-text" />
              <p className="text-body text-ink">{visit}</p>
            </div>
          )}
          {addressLine1 && (
            <div className="mt-2 flex items-start gap-2">
              <MapPin size={16} className="mt-0.5 text-accent-text" />
              <p className="text-body text-ink">
                {addressLine1}
                {typeof contact?.address_line_2 === "string" &&
                  contact.address_line_2 &&
                  `, ${contact.address_line_2}`}
                {cityLine && (
                  <>
                    <br />
                    <span className="text-caption text-muted">{cityLine}</span>
                  </>
                )}
              </p>
            </div>
          )}
          {detail.measurement_jobs.map((job) => (
            <div key={job.id} className="mt-3 border-t border-hairline pt-1">
              {job.status && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <span className="text-caption text-muted">
                    {strings.orderDetail.visitStatusLabel}
                  </span>
                  <StatusPill status={job.status} kind="fulfillment" />
                </div>
              )}
              <JobRow label={strings.orderDetail.captainLabel}>
                {job.captain_name ?? strings.orderDetail.captainUnassigned}
              </JobRow>
              {job.completed_at && (
                <JobRow label={strings.orderDetail.completedLabel}>
                  {visitDateTimeLabel(job.completed_at)}
                </JobRow>
              )}
              {job.notes && (
                <JobRow label={strings.orderDetail.notesLabel}>{job.notes}</JobRow>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Garment orders — one Zomato-style card. Each garment is a row:
          title, total and actions on the first line with the inspiration
          strip under it; rows are hairline-divided and tapping a title
          expands that row's full breakdown in place. */}
      <section className="mt-3 rounded-card border border-hairline bg-chalk-white shadow-card">
        {detail.garment_orders.map((g, gi) => {
          const selections = g.items.filter((i) => i.type === "selection");
          const addons = g.items.filter((i) => i.type === "add_on");
          const collapsed = !expandedGOIds.has(g.id);
          return (
            <div
              key={g.id}
              className={`p-4${gi > 0 ? " border-t border-hairline" : ""}`}
            >
              <div className="flex items-center justify-between gap-3">
                {/* The title toggles the row; the chevron mirrors the state. */}
                <h2 className="min-w-0">
                  <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={() => toggleGarmentCard(g.id)}
                    className="flex items-center gap-1.5 rounded-pill text-left"
                  >
                    <span className="font-heading text-h3 text-ink-navy">
                      {detail.garment_orders.length > 1 ? `${gi + 1}. ` : ""}
                      {g.garment_label ?? "Garment"}
                    </span>
                    <ChevronDown
                      size={16}
                      className={`flex-none text-muted transition-transform duration-200 ${collapsed ? "" : "rotate-180"}`}
                    />
                  </button>
                </h2>
                <span className="flex flex-none items-center gap-2">
                  {/* Row total ahead of the controls — price-then-actions on
                      the right edge, Zomato-style. */}
                  <span className="font-heading font-semibold text-body text-ink-navy">
                    {formatPrice(g.total_price ?? 0)}
                  </span>
                  {/* Collapsed swaps the production pill for a quick-edit
                      pencil — it opens the selection sheet and re-expands
                      the row; without edit rights the pill stays visible. */}
                  {collapsed && selectionsEditable && g.garment_id && (
                    <button
                      type="button"
                      aria-label={strings.orderDetail.selectionsEditCta}
                      onClick={() => {
                        setExpandedGOIds((cur) => {
                          const next = new Set(cur);
                          next.add(g.id);
                          return next;
                        });
                        setEditingGOId(g.id);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-pill text-muted transition-all ease-brand active:scale-90"
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  {!collapsed && g.status && (
                    <StatusPill status={g.status} kind="fulfillment" />
                  )}
                  {/* Remove — never on the last garment (the order is
                      cancelled instead); paid orders shrink the same way and
                      the CTA re-derives. */}
                  {selectionsEditable && detail.garment_orders.length > 1 && (
                    <button
                      type="button"
                      aria-label={strings.orderDetail.removeGarmentCta}
                      disabled={removingGOId !== null}
                      onClick={() => void handleRemoveGarment(g.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-pill text-muted transition-all ease-brand active:scale-90 disabled:opacity-40"
                    >
                      <Trash size={14} />
                    </button>
                  )}
                </span>
              </div>

              {/* Collapsed keeps the inspiration photos on screen — a compact
                  view-only strip (taps open the fullscreen viewer); the upload
                  surface stays in the expanded view below. */}
              {collapsed && g.assets.length > 0 && (
                <InspirationGallery
                  orderId={detail.id}
                  garmentOrderId={g.id}
                  assets={g.assets}
                  editable={false}
                  compact
                  onUploaded={() => {
                    void refreshDetail();
                  }}
                />
              )}

              {/* Everything else below the header hides while collapsed — the
                  breakdown, note, uploadable inspiration, and per-garment
                  prices. */}
              {!collapsed && (
                <>
                  {selections.length > 0 && (
                    <>
                      <p className="eyebrow mt-4">
                        {strings.orderDetail.selectionsTitle}
                      </p>
                      <div className="mt-1">
                        {selections.map((item, idx) => (
                          <ItemRow
                            key={idx}
                            item={item}
                            onImages={
                              item.images_required && item.item_id
                                ? () =>
                                    setImageSheet({
                                      garmentOrderId: g.id,
                                      item,
                                    })
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    </>
                  )}

                  {addons.length > 0 && (
                    <>
                      <p className="eyebrow mt-4">{strings.orderDetail.addonsTitle}</p>
                      <div className="mt-1">
                        {addons.map((item, idx) => (
                          <ItemRow
                            key={idx}
                            item={item}
                            onImages={
                              item.images_required && item.item_id
                                ? () =>
                                    setImageSheet({
                                      garmentOrderId: g.id,
                                      item,
                                    })
                                : undefined
                            }
                          />
                        ))}
                      </div>
                    </>
                  )}

                  {/* Edit selections — same sheet + flow as the admin dashboard's
                      edit-selections, persisted via the customer endpoints. Only
                      while no money has moved (paid orders are locked). */}
                  {selectionsEditable && g.garment_id && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingGOId((cur) => (cur === g.id ? null : g.id))
                      }
                      className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-card border border-dashed border-hairline-strong px-3 py-2.5 text-caption font-semibold text-navy-interactive transition-all ease-brand active:scale-[0.98] active:bg-mist-navy"
                    >
                      <Pencil size={14} />
                      {editingGOId === g.id
                        ? strings.orderDetail.selectionsCloseCta
                        : strings.orderDetail.selectionsEditCta}
                    </button>
                  )}

                  {/* Customer note — the customer's message for the style
                      captain. Editable at every order state; MYOD orders start
                      empty (the design itself lives in the selection rows). */}
                  {g.user_note ? (
                    <div className="mt-4 flex items-start gap-2 rounded-card bg-warm-sand/70 p-3">
                      <Thread size={16} className="mt-0.5 text-accent-text" />
                      <p className="min-w-0 flex-1 whitespace-pre-line break-words text-body text-ink">
                        <span className="text-caption text-muted">
                          {strings.orderDetail.noteTitle} —{" "}
                        </span>
                        {g.user_note}
                      </p>
                      <button
                        type="button"
                        onClick={() => openNoteEditor(g.id, g.user_note)}
                        className="flex-none rounded-pill px-2 py-1 text-caption font-semibold text-navy-interactive transition-all ease-brand active:scale-95 active:bg-mist-navy"
                      >
                        {strings.orderDetail.noteEditCta}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openNoteEditor(g.id, null)}
                      className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-card border border-dashed border-hairline-strong px-3 py-2.5 text-caption font-semibold text-navy-interactive transition-all ease-brand active:scale-[0.98] active:bg-mist-navy"
                    >
                      <Thread size={14} />
                      {strings.orderDetail.noteAddCta}
                    </button>
                  )}

                  {/* Design inspiration — the images (MYOD renders + uploads) the
                      tailor receives with the design. Uploads allowed while the
                      design is still editable (no money moved). */}
                  <InspirationGallery
                    orderId={detail.id}
                    garmentOrderId={g.id}
                    assets={g.assets}
                    editable={selectionsEditable}
                    onUploaded={() => {
                      void refreshDetail();
                    }}
                  />

                  <div className="mt-4 border-t border-hairline pt-2">
                    <SummaryRow
                      label={strings.orderDetail.basePrice}
                      value={formatPrice(g.base_price ?? 0)}
                    />
                    <SummaryRow
                      label={strings.orderDetail.garmentTotal}
                      value={formatPrice(g.total_price ?? 0)}
                      strong
                    />
                  </div>
                </>
              )}

              {/* The selection editor — identical UX to the admin dashboard
                  (catalog tree, component pills, add-on matrix), saving through
                  the customer selection endpoints instead of the admin tables.
                  Prices never round-trip: totals re-derive server-side and the
                  refetch repaints the row. Rendered outside the collapse guard
                  so the collapsed pencil can still open this overlay. */}
              {selectionsEditable && g.garment_id && (
                <GarmentSelectionSheet
                  open={editingGOId === g.id}
                  garmentId={g.garment_id}
                  garmentOrderId={g.id}
                  uploadItemPhotos={async (row, files) => {
                    // Rows written through the customer endpoints carry their
                    // real id (see makeCustomerPersistence) — upload straight
                    // onto the item, then return the row's fresh images.
                    if (!row.id) {
                      throw new Error("Save the selection first, then add photos.");
                    }
                    const res = await ordersApi.uploadItemImages(
                      detail.id,
                      row.garment_order_id ?? g.id,
                      row.id,
                      files,
                    );
                    if (row.type === "add_on") {
                      const placement =
                        Array.isArray(row.placement)
                          ? (row.placement[0] ?? null)
                          : (row.placement ?? null);
                      return (
                        (res.add_on_states ?? []).find(
                          (s) =>
                            s.add_on_id === row.addon_id &&
                            (s.placement?.[0] ?? null) === placement,
                        )?.images ?? null
                      );
                    }
                    return (
                      (res.selections ?? []).find(
                        (s) =>
                          s.component_id === row.garment_style_component_id,
                      )?.images ?? null
                    );
                  }}
                  fetchSavedItems={async () => {
                    // Fresh saved rows for this garment from the order
                    // detail — photos included, so previews survive
                    // close/reopen of the sheet.
                    const d = await ordersApi.getOrderDetail(detail.id);
                    const go = d.garment_orders.find((x) => x.id === g.id);
                    return (go?.items ?? []).map((it) => ({
                      id: it.item_id ?? "",
                      garment_order_id: g.id,
                      type: it.type === "add_on" ? "add_on" : "variation",
                      garment_style_component_id: it.garment_style_component_id,
                      variation_id: it.variation_id,
                      variation_type_id: it.variation_type_id,
                      addon_id: it.addon_id,
                      addon_variation_id: it.addon_variation_id,
                      placement: it.placement,
                      images: it.images,
                    })) as GarmentOrderItemRow[];
                  }}
                  initialItems={seedSelectionItems(g)}
                  basePrice={g.base_price}
                  persistence={makeCustomerPersistence(detail.id, g.id)}
                  onClose={() => setEditingGOId(null)}
                  onSaveComplete={() => {
                    void refreshDetail();
                  }}
                />
              )}
            </div>
          );
        })}
      </section>

      {removeError && (
        <Banner variant="error" className="mt-3">
          <p className="text-caption">{removeError}</p>
        </Banner>
      )}

      {/* Reference-photo capture sheet (core/item_images) — opened by the
          per-item chips above or short-circuited from Pay / COD. Reads the
          LIVE row from detail (keyed by ids) so uploads/removes repaint
          without re-opening the sheet. */}
      {(() => {
        if (!imageSheet?.item.item_id) return null;
        const liveGO = detail.garment_orders.find(
          (g) => g.id === imageSheet.garmentOrderId,
        );
        const liveItem = liveGO?.items.find(
          (i) => i.item_id === imageSheet.item.item_id,
        );
        if (!liveItem) return null;
        return (
          <ItemImagesSheet
            open
            onClose={() => setImageSheet(null)}
            title={
              [liveItem.label, liveItem.value].filter(Boolean).join(" — ") ||
              "Selected option"
            }
            state={itemImagesState(null, liveItem, liveItem.images)}
            images={liveItem.images ?? []}
            upload={(files) =>
              ordersApi.uploadItemImages(
                detail.id,
                imageSheet.garmentOrderId,
                liveItem.item_id!,
                files,
              )
            }
            remove={(filename) =>
              ordersApi.removeItemImage(
                detail.id,
                imageSheet.garmentOrderId,
                liveItem.item_id!,
                filename,
              )
            }
            onChanged={() => {
              void refreshDetail();
            }}
          />
        );
      })()}

      {/* Coupon + live sale — the promo surface lives on open orders only
          (draft or pending), and disappears entirely while the global
          promotions switch is off; once paid, the applied discount
          already shows in the summary rows. */}
      {canPromo && topSale && <SaleBanner sale={topSale} />}
      {canPromo && promosEnabled && (
        <PromoCard
          orderId={detail.id}
          appliedCodes={appliedPromoCodes(detail.applied_promo_codes, detail.applied_promo_code)}
          refresh={refreshDetail}
        />
      )}
      {canPromo && loggedIn && (
        <WalletCard
          orderId={detail.id}
          recheckKey={`${detail.total_price ?? 0}|${appliedPromoCodes(detail.applied_promo_codes, detail.applied_promo_code).join(",")}`}
          refresh={refreshDetail}
        />
      )}

      {/* Order-level adjustments + payment summary */}
      <section className="mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
        <p className="eyebrow">{strings.orderDetail.summaryTitle}</p>
        <div className="mt-2">
          {/* Order total leads with the pre-adjustment sum; discounts and
              fees follow as signed rows, so the card reads top-down:
              gross − discounts + fees − paid = balance due. Engine rows
              (coupon/sale) group into one entry per promo with a sub-line
              per garment/selection hit. */}
          <SummaryRow
            label={strings.orderDetail.total}
            value={formatPrice(grossTotal)}
            strong
          />
          {buildAdjustmentGroups(orderAdjustments, garmentLabelById).map(
            (item, idx) =>
              item.kind === "flat" ? (
                <SummaryRow
                  key={idx}
                  label={item.label}
                  value={`${item.amount < 0 ? "−" : "+"}${formatPrice(Math.abs(item.amount))}`}
                />
              ) : (
                <div key={idx} className="py-1.5">
                  {/* Header doubles as the expand/collapse toggle — the
                      chevron signals the target breakdown is tucked inside. */}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPromos((prev) => {
                        const next = new Set(prev);
                        if (next.has(item.groupKey)) next.delete(item.groupKey);
                        else next.add(item.groupKey);
                        return next;
                      })
                    }
                    aria-expanded={expandedPromos.has(item.groupKey)}
                    className="flex w-full items-center justify-between gap-3 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {item.code && (
                        <span className="flex-none rounded-pill border border-hairline-strong bg-chalk-white px-2 py-0.5 font-mono text-[11px] tracking-wide text-ink-navy">
                          {item.code}
                        </span>
                      )}
                      <span className="min-w-0 truncate text-body text-ink/85">
                        {item.code
                          ? item.label ?? ""
                          : item.label ?? strings.orderDetail.saleLabelFallback}
                      </span>
                    </span>
                    <span className="flex flex-none items-center gap-1">
                      <span className="font-mono text-data text-ink-navy">
                        {`${item.amount < 0 ? "−" : "+"}${formatPrice(Math.abs(item.amount))}`}
                      </span>
                      <ChevronDown
                        size={14}
                        aria-hidden
                        className={`flex-none text-muted transition-transform duration-200 ${
                          expandedPromos.has(item.groupKey) ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>
                  {/* WHERE it discounted — one warm-sand panel per garment,
                      brand-tape rule on the left: garment + its subtotal,
                      then the matched selection lines beneath. */}
                  {expandedPromos.has(item.groupKey) && (
                    <div className="mt-1.5 space-y-1.5">
                      {item.targets.map((tg, i) => {
                        const subtotal = tg.items.reduce(
                          (s, it) => s + it.amount,
                          0,
                        );
                        const lines = tg.items.filter((it) => it.label);
                        return (
                          <div
                            key={i}
                            className="flex overflow-hidden rounded-card bg-warm-sand/70"
                          >
                            <span aria-hidden className="w-1 flex-none bg-tape" />
                            <div className="min-w-0 flex-1 px-3 py-2">
                              <div className="flex items-baseline justify-between gap-3">
                                <span className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-navy/80">
                                  {tg.garment ??
                                    strings.orderDetail.entireOrderTarget}
                                </span>
                                <span className="flex-none font-mono text-[12px] font-medium tabular-nums text-ink-navy">
                                  −{formatPrice(subtotal)}
                                </span>
                              </div>
                              {lines.length > 0 && (
                                <div className="mt-1 space-y-0.5 border-l border-hairline pl-2.5">
                                  {lines.map((it, j) => (
                                    <div
                                      key={j}
                                      className="flex items-baseline justify-between gap-3"
                                    >
                                      <span className="min-w-0 truncate text-caption text-ink/70">
                                        {it.label}
                                      </span>
                                      <span className="flex-none font-mono text-[12px] tabular-nums text-ink-navy/80">
                                        −{formatPrice(it.amount)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ),
          )}
          {/* Net of every adjustment — the number the customer actually
              pays for the garments, shown before the garment math. */}
          {hasDiscount && (
            <div className="mt-1.5 border-t border-dashed border-hairline pt-2">
              <SummaryRow
                label={strings.orderDetail.totalAfterDiscount}
                value={formatPrice(grossTotal + orderAdjustments.reduce((s, a) => s + a.amount, 0))}
                strong
              />
            </div>
          )}
          {/* Per-garment ledger — header carries the after-discount price;
              expanding reveals the before-discount price and each discount
              line that hit this garment. Undiscounted garments stay flat
              (there is no math to reveal). */}
          {hasDiscount && garmentSummaries.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {garmentSummaries.map((gs) => {
                const expandable = gs.lines.length > 0;
                const open = expandedGarments.has(gs.id);
                const header = (
                  <>
                    <span className="flex min-w-0 items-center gap-2">
                      {expandable && (
                        <span
                          aria-hidden
                          className="h-1.5 w-1.5 flex-none rounded-full bg-tape"
                        />
                      )}
                      <span className="min-w-0 truncate text-[13px] font-medium text-ink-navy">
                        {gs.label}
                      </span>
                    </span>
                    <span className="flex flex-none items-center gap-1">
                      <span className="font-mono text-[12px] font-medium tabular-nums text-ink-navy">
                        {formatPrice(gs.post)}
                      </span>
                      {expandable && (
                        <ChevronDown
                          size={13}
                          aria-hidden
                          className={`flex-none text-muted transition-transform duration-200 ${
                            open ? "rotate-180" : ""
                          }`}
                        />
                      )}
                    </span>
                  </>
                );
                return expandable ? (
                  <div
                    key={gs.id}
                    className="overflow-hidden rounded-card border border-hairline"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGarments((prev) => {
                          const next = new Set(prev);
                          if (next.has(gs.id)) next.delete(gs.id);
                          else next.add(gs.id);
                          return next;
                        })
                      }
                      aria-expanded={open}
                      className="flex w-full items-center justify-between gap-3 bg-chalk-white px-3 py-2 text-left"
                    >
                      {header}
                    </button>
                    {open && (
                      <div className="border-t border-hairline bg-warm-sand/50 px-3 py-2">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-caption text-muted">
                            {strings.orderDetail.priceBeforeDiscount}
                          </span>
                          <span className="flex-none font-mono text-[12px] tabular-nums text-muted">
                            {formatPrice(gs.pre)}
                          </span>
                        </div>
                        {gs.lines.map((ln, i) => (
                          <div
                            key={i}
                            className="mt-0.5 flex items-baseline justify-between gap-3 border-l border-hairline pl-2.5"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {ln.promo && (
                                <span className="flex-none rounded-pill bg-warm-sand px-1.5 py-0.5 text-[10px] font-medium leading-4 text-accent-text">
                                  {ln.promo}
                                </span>
                              )}
                              {ln.item && (
                                <span className="min-w-0 truncate text-caption text-ink/70">
                                  {ln.item}
                                </span>
                              )}
                            </span>
                            <span className="flex-none font-mono text-[12px] tabular-nums text-ink-navy/80">
                              {`${ln.amount < 0 ? "−" : "+"}${formatPrice(Math.abs(ln.amount))}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    key={gs.id}
                    className="flex items-center justify-between gap-3 px-1 py-0.5"
                  >
                    {header}
                  </div>
                );
              })}
            </div>
          )}
          {/* Invoice-style ledger: price build-up and paid rows run as plain
              ledger lines, then a hairline, then the emphasized balance. */}
          <SummaryRow
            label={strings.orderDetail.paid}
            value={formatPrice(detail.paid_amount)}
          />
          <div className="mt-1.5 border-t border-hairline pt-2">
            <SummaryRow
              label={strings.orderDetail.balanceDue}
              value={formatPrice(detail.balance_due)}
              large
            />
          </div>
        </div>
      </section>

      {/* Payment ledger */}
      {payments.length > 0 && (
        <section className="mt-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
          <p className="eyebrow">{strings.orderDetail.paymentsTitle}</p>
          <div className="mt-2">
            {payments.map((t) => {
              const isRefund = t.type === "refund";
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 border-b border-hairline py-2.5 last:border-b-0"
                >
                  <span className="min-w-0">
                    <span className="block text-body font-medium text-ink-navy">
                      {isRefund ? strings.orderDetail.refund : "Payment"}
                    </span>
                    <span className="block text-caption text-muted">
                      {strings.orderDetail.paymentMethod(t.method)}
                      {t.captured_at || t.refunded_at || t.created_at
                        ? ` · ${formatDate(
                            (t.captured_at ?? t.refunded_at ?? t.created_at) as string,
                          )}`
                        : ""}
                    </span>
                  </span>
                  <span className="font-mono text-data text-ink-navy">
                    {isRefund ? "−" : "+"}
                    {formatPrice(t.amount ?? 0)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bottom bar — pinned to the viewport bottom. Its state follows
          concrete facts (attached address → drafted slot → how the booking
          is confirmed), never the order status. Money moved keeps the bar
          up ("Booking confirmed" card) until delivery; only a delivered
          order with nothing left to pay hides it entirely. */}
      {(!isDelivered || payAmount > 0) && (
      <div className="sticky bottom-0 z-20 -mx-4 -mb-6 mt-5 border-t border-hairline bg-chalk-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-6px_16px_-8px_rgba(23,42,72,0.25)]">
        {/* Draft card — address + held time. Before COD is confirmed or the
            advance is paid the slot is only a draft hold: no check, no
            "confirmed" language, just the time and the address. With no slot
            yet it degrades to the address alone. */}
        {(attached || addressRefreshing) && !bookingConfirmed && (
          <div className="rounded-card border border-hairline bg-chalk-white p-4">
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-pill bg-warm-sand text-accent-text"
              >
                <MapPin size={16} />
              </span>
              <div className="min-w-0 flex-1">
                {/* stale content stays visible (dimmed) so the card doesn't jump */}
                <div className={addressRefreshing ? "pointer-events-none opacity-40" : ""}>
                  {attached && (
                    <>
                      <p className="text-body font-medium text-ink-navy">
                        {deliverTo?.line1}
                      </p>
                      {(deliverTo?.line2 || deliverTo?.cityLine) && (
                        <p className="text-caption text-muted">
                          {[deliverTo?.line2, deliverTo?.cityLine].filter(Boolean).join(", ")}
                        </p>
                      )}
                      {currentBooking && (
                        <div className="mt-3 flex items-center gap-2 border-t border-hairline pt-3">
                          <Clock size={14} className="flex-none text-muted" />
                          <p className="text-caption font-medium text-ink-navy">
                            {visitDateTimeLabel(currentBooking.scheduled_at)}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
                {addressRefreshing && (
                  <Loader
                    label={strings.orderDetail.updatingAddress}
                    className={attached ? "mt-2" : ""}
                  />
                )}
              </div>
              {!bookingLocked && !addressRefreshing && (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                    className="flex-none rounded-pill px-2 py-1 text-caption font-semibold text-navy-interactive transition-all ease-brand active:scale-95 active:bg-mist-navy"
                >
                  {strings.orderDetail.changeAddress}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Prominent confirmation card — the hold became a real booking
            (COD confirmed or advance captured): time + address, front and
            centre above the CTA. */}
        {attached && bookingConfirmed && (
          <div className="rounded-card border-[1.5px] border-success/30 bg-success-bg p-4">
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-pill bg-success text-chalk-white"
              >
                <Check size={13} strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold text-ink-navy">
                  {strings.orderDetail.bookingConfirmedTitle}
                </p>
                {currentBooking && (
                  <p className="mt-1 flex items-center gap-1.5 text-caption text-ink/80">
                    <Calendar size={13} className="flex-none text-accent-text" />
                    {visitDateTimeLabel(currentBooking.scheduled_at)}
                  </p>
                )}
                <p className="mt-1 text-caption text-ink/70">
                  {[deliverTo?.line1, deliverTo?.line2, deliverTo?.cityLine]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
            </div>
          </div>
        )}

        {placeError && (
          <Banner variant="error" className="mt-3">
            <p className="text-caption">{placeError}</p>
          </Banner>
        )}

        {/* CTA ladder — one control per state, priority order. */}
        {barState === "address" && (
          <Button
            fullWidth
            className="mt-3"
            onClick={handleSelectAddress}
            loading={addressRefreshing}
            disabled={addressRefreshing}
          >
            {strings.orderDetail.selectAddressCta}
          </Button>
        )}
        {barState === "slot" && (
          <Button fullWidth className="mt-3" onClick={() => setSlotOpen(true)}>
            {strings.orderDetail.selectSlotCta}
          </Button>
        )}
        {barState === "confirm" && (
          <Button fullWidth className="mt-3" onClick={() => setPayChoiceOpen(true)}>
            {strings.orderDetail.confirmBookingCta}
          </Button>
        )}
        {barState === "cod" && (
          <Button
            variant="secondary"
            fullWidth
            className="mt-3 !px-3"
            loading={paying}
            disabled={paying}
            onClick={() => void handlePay()}
          >
            {/* One line — the advance composition is long, so the label
                gets the pill's full width (trim px) and never wraps. */}
            <span className="whitespace-nowrap">
              {strings.orderDetail.payAdvancePrefix}{" "}
              <span aria-hidden className="line-through opacity-50">
                {formatPrice(payAmount)}
              </span>{" "}
              <span className="font-semibold">{formatPrice(advanceAmount)}</span>{" "}
              {strings.orderDetail.payAdvanceSuffix}{" "}
              <span className="ml-1 inline-block rounded-pill bg-ink-navy px-2 py-px text-[10px] font-semibold uppercase tracking-wider text-chalk-white">
                {strings.orderDetail.saveTag(formatPrice(payAmount - advanceAmount))}
              </span>
            </span>
          </Button>
        )}
        {barState === "underpaid" &&
          (discountOffered > 0 || codFee > 0 ? (
            // Prepay discount still on offer (and/or a legacy COD fee live
            // on the balance): the CTA charges the net amount — strike the
            // rest, same composition as the COD confirm.
            <Button
              variant="secondary"
              fullWidth
              className="mt-3 !px-3"
              loading={paying}
              disabled={paying}
              onClick={() => void handlePay()}
            >
              <span className="whitespace-nowrap">
                {strings.orderDetail.payAdvancePrefix}{" "}
                <span aria-hidden className="line-through opacity-50">
                  {formatPrice(payAmount)}
                </span>{" "}
                <span className="font-semibold">{formatPrice(advanceAmount)}</span>{" "}
                {strings.orderDetail.payAdvanceSuffix}{" "}
                <span className="ml-1 inline-block rounded-pill bg-ink-navy px-2 py-px text-[10px] font-semibold uppercase tracking-wider text-chalk-white">
                  {strings.orderDetail.saveTag(formatPrice(payAmount - advanceAmount))}
                </span>
              </span>
            </Button>
          ) : (
            <Button
              fullWidth
              className="mt-3"
              loading={paying}
              disabled={paying}
              onClick={() => void handlePay()}
            >
              {strings.orderDetail.payBalanceCta(formatPrice(payAmount))}
            </Button>
          ))}
        {barState === "overpaid" && (
          <>
            {/* The order shrank below what was captured — the gap is never
                auto-refunded; it reads as refund-at-delivery unless the
                customer fills it with more designs. */}
            <Button
              variant="secondary"
              fullWidth
              className="mt-3"
              onClick={() => router.push("/app/explore")}
            >
              {strings.orderDetail.exploreMoreCta}
            </Button>
            <p className="mt-2 text-center text-caption text-muted">
              {strings.orderDetail.overpaidNote(formatPrice(Math.abs(payAmount)))}
            </p>
          </>
        )}
        {/* barState "settled" renders no CTA — the confirmed card above
            and the Paid summary are the whole story. */}
        {barState === "balance" && (
          <Button
            fullWidth
            className="mt-3"
            loading={paying}
            disabled={paying}
            onClick={() => void handlePay()}
          >
            {strings.orderDetail.payBalanceCta(formatPrice(payAmount))}
          </Button>
        )}

        {!bookingLocked && currentBooking && attached && (
          <button
            type="button"
            onClick={() => setSlotOpen(true)}
            className="mt-2 w-full py-1 text-center text-caption font-semibold text-navy-interactive underline"
          >
            {strings.orderDetail.changeSlot}
          </button>
        )}
      </div>
      )}

      {/* Address picker — Change opens this; rows attach on tap */}
      <BottomSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={strings.orderDetail.addressPageTitle}
      >
        <div className="pb-2">
          {savedAddresses.map((addr) => {
            const selected = addr.id === attachedAddressId;
            const picking = pickingId === addr.id;
            // Outside the fence: shown but not pickable — the verdict is
            // visible up front instead of after a failed attach.
            const unserviceable = addr.serviceable === false;
            return (
              <button
                key={addr.id}
                type="button"
                disabled={pickingId !== null || unserviceable}
                aria-disabled={pickingId !== null || unserviceable}
                onClick={() => void handlePick(addr.id)}
                className={`mt-3 flex w-full items-start gap-3 rounded-card border-[1.5px] p-4 text-left transition ${
                  unserviceable
                    ? "cursor-not-allowed border-hairline bg-mist-navy/20 opacity-55"
                    : selected
                      ? "border-navy-interactive bg-mist-navy/50"
                      : "border-hairline bg-chalk-white active:bg-mist-navy/30"
                }`}
              >
                <span
                  aria-hidden
                  className={`mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-pill ${
                    selected
                      ? "bg-navy-interactive text-chalk-white"
                      : "bg-warm-sand text-accent-text"
                  }`}
                >
                  {selected ? <Check size={16} /> : <MapPin size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-body font-medium text-ink-navy">
                    {addr.address_line_1}
                  </p>
                  {addr.address_line_2 && (
                    <p className="text-caption text-muted">{addr.address_line_2}</p>
                  )}
                  <p className="mt-0.5 text-caption text-muted">
                    {[addr.city, addr.state, addr.pincode].filter(Boolean).join(", ")}
                  </p>
                  {unserviceable && (
                    <p className="mt-1 text-caption font-medium text-accent-text">
                      {strings.serviceability.notServiceableYet}
                    </p>
                  )}
                </div>
                {picking && (
                  <span className="flex-none text-caption text-muted">
                    {strings.orderDetail.selecting}
                  </span>
                )}
              </button>
            );
          })}

          {pickError && (
            <Banner variant="error" className="mt-3">
              <p className="text-caption">{pickError}</p>
            </Banner>
          )}

          {/* Add new address — opens the add sheet stacked above this one */}
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-3 flex w-full items-center gap-3 rounded-card border border-dashed border-hairline-strong bg-chalk-white/70 p-4 text-left transition-all ease-brand active:scale-[0.99] active:bg-mist-navy/40"
          >
            <span
              aria-hidden
              className="flex h-9 w-9 flex-none items-center justify-center rounded-pill bg-mist-navy text-ink-navy"
            >
              <Plus size={16} />
            </span>
            <p className="text-body font-medium text-navy-interactive">
              {strings.orderDetail.addNewAddress}
            </p>
          </button>
        </div>
      </BottomSheet>

      {/* Add address — the same shared form as the account page; saving
          returns to the picker, which now lists the new address */}
      <BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={strings.account.addAddressTitle}
      >
        <AddressForm
          active={addOpen}
          saveAddress={(fields, pin) =>
            addressesApi.createAddress({
              address_line_1: fields.address_line_1,
              address_line_2: fields.address_line_2 || null,
              city: fields.city,
              state: fields.state,
              pincode: fields.pincode,
              coordinates: pin,
            })
          }
          onSaved={(addr) => {
            if (addr) {
              setSavedAddresses((list) => [...list, addr]);
              setAddOpen(false);
            }
          }}
        />
      </BottomSheet>

      {/* Slot picker — Continue (or Change slot) opens this; Select books
          (or reschedules) the measurement visit, then the CTA becomes
          "Continue" once the refreshed detail lands */}
      <SlotSheet
        open={slotOpen}
        onClose={() => setSlotOpen(false)}
        orderId={id}
        currentBooking={currentBooking}
        onBooked={() => {
          setSlotOpen(false);
          void refreshDetail();
        }}
        onAlreadyBooked={() => {
          setSlotOpen(false);
          void refreshDetail();
        }}
      />

      {/* Pay-method choice — Pay opens this on a fresh unpaid order. Online
          banks the ₹50 prepay discount at capture; Cash on Delivery
          confirms the booking right away at no extra cost (the discount
          stays on offer until delivery or until it's banked). */}
      <BottomSheet
        open={payChoiceOpen}
        onClose={() => setPayChoiceOpen(false)}
        title={strings.payChoice.title}
      >
        <div className="pb-2">
          <button
            type="button"
            disabled={choosingCod}
            onClick={() => {
              setPayChoiceOpen(false);
              void handlePay();
            }}
            className="flex w-full items-center gap-3 rounded-card border-[1.5px] border-hairline bg-chalk-white p-4 text-left transition-all ease-brand active:scale-[0.99] active:bg-mist-navy/30 disabled:opacity-50"
          >
            <span
              aria-hidden
              className="flex h-9 w-9 flex-none items-center justify-center rounded-pill bg-warm-sand text-accent-text"
            >
              <ShieldCheck size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-medium text-ink-navy">
                {strings.payChoice.onlineLabel}
              </span>
              <span className="block text-caption text-muted">
                {strings.payChoice.onlineCaption}
              </span>
            </span>
            <span className="flex-none rounded-pill bg-success-bg px-2.5 py-1 text-caption font-semibold text-success-text">
              {strings.payChoice.onlineTag(formatPrice(PREPAY_DISCOUNT_PREVIEW))}
            </span>
          </button>

          <button
            type="button"
            disabled={choosingCod}
            onClick={() => void handleChooseCod()}
            className="mt-3 flex w-full items-center gap-3 rounded-card border-[1.5px] border-hairline bg-chalk-white p-4 text-left transition-all ease-brand active:scale-[0.99] active:bg-mist-navy/30 disabled:opacity-50"
          >
            <span
              aria-hidden
              className="flex h-9 w-9 flex-none items-center justify-center rounded-pill bg-warm-sand text-accent-text"
            >
              <HomeVisit size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-medium text-ink-navy">
                {strings.payChoice.codLabel}
              </span>
              <span className="block text-caption text-muted">
                {strings.payChoice.codCaption}
              </span>
            </span>
            <span className="flex-none rounded-pill bg-warm-sand/80 px-2.5 py-1 text-caption font-semibold text-accent-text">
              {strings.payChoice.codTag}
            </span>
          </button>

          {choiceError && (
            <Banner variant="error" className="mt-3">
              <p className="text-caption">{choiceError}</p>
            </Banner>
          )}
        </div>
      </BottomSheet>

      {/* Garment note editor — add or edit the customer's note for the
          style captain. Saving clears whitespace-only input server-side. */}
      <BottomSheet
        open={noteEditingId !== null}
        onClose={() => setNoteEditingId(null)}
        title={strings.orderDetail.noteSheetTitle}
        footer={
          <Button
            fullWidth
            loading={noteSaving}
            disabled={noteSaving}
            onClick={() => void handleSaveNote()}
          >
            {strings.orderDetail.noteSave}
          </Button>
        }
      >
        <div className="pb-2">
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            rows={5}
            maxLength={2000}
            placeholder={strings.orderDetail.notePlaceholder}
            autoFocus
            className="w-full resize-none rounded-card border border-hairline-strong bg-chalk-white px-3 py-2.5 text-body text-ink-navy placeholder:text-muted focus:border-navy-interactive focus:outline-none"
          />
          <p className="mt-1.5 text-right text-caption text-muted">
            {noteDraft.length}/2000
          </p>
          {noteError && (
            <Banner variant="error" className="mt-2">
              <p className="text-caption">{noteError}</p>
            </Banner>
          )}
        </div>
      </BottomSheet>
    </ScreenShell>
  );
}
