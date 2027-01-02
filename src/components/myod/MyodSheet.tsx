"use client";

/**
 * MyodSheet — "Make Your Own Draep", step-by-step configurator.
 *
 * Each step's selections are recorded locally (no sketch round-trip per
 * tap). The final "Generate Blouse" CTA renders the finished blouse as
 * three AI photos, specified entirely by the config text built from the
 * selections.
 */

import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { LoginGateSheet } from "@/components/auth/LoginGateSheet";
import { ExistingOrderChoiceSheet } from "@/components/order/ExistingOrderChoiceSheet";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Close,
  Pencil,
  Plus,
  Sparkles,
} from "@/components/ui/icons";
import { getGarmentTree, listGarments } from "@/lib/api/catalog";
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
import type {
  CustomerOrderDetail,
  OrderDetailItem,
} from "@/types/api";
import { ApiError } from "@/lib/api/client";
import {
  addGarmentToOrder,
  getOrderDetail,
  listOpenOrders,
  uploadItemImages,
} from "@/lib/api/orders";
import {
  collectStepImageUrls,
  prefetchImages,
  scheduleIdle,
} from "@/lib/image-prefetch";
import { useAuthHydrated, useAuthStore } from "@/lib/auth-store";
import {
  clearMyodDraft,
  loadMyodDraft,
  sanitizeMyodSelections,
  saveMyodDraft,
} from "@/lib/myod-draft";
import {
  createMyodOrder,
  renderBlouseSheet,
  type MyodRenderView,
} from "@/lib/api/myod";
import {
  buildDesignSteps,
  buildRenderConfigText,
  computeSelectionPrice,
  describeSelection,
  filterStepsById,
  labelText,
  placementLabel,
  selectionAmount,
  type ComponentSelection,
  type DesignStep,
  type MyodPriceLine,
  type PlacementPick,
  type Selections,
  type StepAxis,
  type StepComponent,
  type StepOption,
} from "@/lib/myod-steps";
import { formatPrice } from "@/lib/pricing";
import {
  componentPicks,
  hasPick,
  isComponentMulti,
  multiDoneLabel,
  multiPickSummary,
  pickTypeId,
  removePick,
  selectionFromPicks,
  setPick,
} from "@/lib/multi-pick";
import { strings } from "@/lib/strings";
import { garmentLabel } from "@/components/myod/GarmentPicker";
import { track } from "@/lib/analytics";
import type { GarmentTreeOut, OpenOrder } from "@/types/api";

type Phase = "loading-tree" | "ready" | "error";

/** Active-step info reported to host headers via onStepChange. */
/** Step info reported to host headers. `description` (the component's
 * catalogue description) and `image` (its catalogue asset) let the host
 * header double as the step banner. */
export type HostedStep = {
  index: number;
  total: number;
  title: string;
  description?: string;
  image?: string;
};

// ── Item reference-photo gate (core/item_images) ──────────────────────────────
//
// The /create wizard is client-state only — item rows don't exist until the
// order is created. Photos are therefore STASHED here per chosen option and
// attached to the matching item rows right after order creation (see
// uploadStashedPhotos). Until the stash meets the option's min_images the
// option CANNOT be selected: picking it opens the capture sheet instead
// (photoGate), and closing it below the minimum leaves the option unselected.

/** Local alias — same shape the shared capture sheet consumes. */
type PhotoRequirement = PhotoGateRequest;


/** ALL photo requirements a would-be selection carries — one per multi-spot
 *  pick, one for a flat option, one for a toggle — so every required choice
 *  gets its own capture sheet (chained), never just the first.
 *  Empty = the choice needs no photos. Sub-type overrides variation (same
 *  precedence as the backend's core/item_images); toggle add-ons carry
 *  their own. */
function requirementsForSelection(
  steps: DesignStep[],
  componentId: string,
  sel: ComponentSelection,
): PhotoRequirement[] {
  let comp: StepComponent | undefined;
  for (const s of steps) {
    comp = s.components.find((c) => c.id === componentId);
    if (comp) break;
  }
  if (!comp) return [];

  const from = (
    option: StepOption | undefined,
    subId: string | undefined,
    placement: string | undefined,
  ): PhotoRequirement | null => {
    const sub = subId
      ? option?.subOptions?.find((s) => s.id === subId)
      : undefined;
    // Leaf (sub-type) numbers win when it defines any; else the option's;
    // else (toggle) the component's own.
    const leafMin = sub?.minImages;
    const leafMax = sub?.maxImages;
    const optMin = option?.minImages;
    const optMax = option?.maxImages;
    const compMin = comp!.minImages;
    const compMax = comp!.maxImages;
    let min: number | null;
    let max: number | null;
    if (leafMin != null || leafMax != null) {
      min = leafMin ?? 0;
      max = leafMax ?? null;
    } else if (optMin != null || optMax != null) {
      min = optMin ?? 0;
      max = optMax ?? null;
    } else if (compMin != null || compMax != null) {
      min = compMin ?? 0;
      max = compMax ?? null;
    } else {
      min = null;
      max = null;
    }
    if (min == null || min < 1) return null;
    return {
      min,
      max,
      note: option?.imageNote ?? null,
      title: option?.label ?? comp!.label,
      // Wizard add-ons (section "Add-ons") become add_on rows — keyed by
      // addon+variation+placement; style components become variation rows.
      key:
        comp.section === "Add-ons"
          ? addonStashKey(
              componentId,
              option?.id === "__toggle__" ? undefined : option?.id,
              placement,
            )
          : compStashKey(componentId, option?.id ?? "", subId),
    };
  };

  // Multi-spot add-on: EVERY picked spot that requires photos gets its own
  // requirement (each spot can be a different photo-required variation).
  if (sel.picks?.length) {
    const out: PhotoRequirement[] = [];
    for (const p of sel.picks) {
      const req = from(
        comp.options.find((o) => o.id === p.variationId),
        p.variationTypeId,
        p.placement,
      );
      if (req) out.push(req);
    }
    return out;
  }
  // Boolean toggle add-on.
  if (sel.variationId === "__toggle_on__") {
    const min = comp.minImages ?? 0;
    if (min < 1) return [];
    return [
      {
        min,
        max: comp.maxImages ?? null,
        note: null,
        title: comp.label,
        key: addonStashKey(componentId, undefined, sel.placement),
      },
    ];
  }
  const req = from(
    comp.options.find((o) => o.id === sel.variationId),
    sel.variationTypeId,
    sel.placement,
  );
  return req ? [req] : [];
}

/** The subset of a selection's requirements whose stash hasn't met min yet. */
function unsatisfiedRequirements(
  steps: DesignStep[],
  componentId: string,
  sel: ComponentSelection,
  stash: Record<string, StashedPhoto[]>,
): PhotoRequirement[] {
  return requirementsForSelection(steps, componentId, sel).filter(
    (r) => (stash[r.key]?.length ?? 0) < r.min,
  );
}

export function MyodSheet({
  garmentId,
  footerInset,
  onBackChange,
  onStepChange,
  initialSelections,
  onlyStepIds,
  onStepsComplete,
}: {
  garmentId?: string;
  /**
   * CSS `bottom` value for the fixed step-CTA bar when a host owns the bottom
   * of the screen (e.g. the /app tab bar). Also lifts the root's scroll-room
   * padding. The host's bar is responsible for the safe-area inset, so this
   * bar drops its own in that case.
   */
  footerInset?: string;
  /**
   * Hosts that render their own Back affordance (the /app create tab puts it
   * in the page header) get the current step-back action reported here — a
   * callable while a previous step exists, null otherwise. While set,
   * MyodSheet hides its own in-flow Back pill.
   */
  onBackChange?: (back: (() => void) | null) => void;
  /**
   * Hosts that own the page header (the /app create tab and the standalone
   * /myod page) show the active step there — "Step n / m" eyebrow + step
   * title — instead of static branding. Reported on every step change; null
   * while no step is active (tree loading) or after completion, so the host
   * can fall back to its default header.
   */
  onStepChange?: (step: HostedStep | null) => void;
  /**
   * Hosted gap-filling mode (auto-design): start from these selections
   * INSTEAD of the session draft — a stale hand-built draft for the same
   * garment must not leak into a photo-derived design — and never write the
   * session draft back. Catalog defaults still fill anything absent.
   */
  initialSelections?: Selections;
  /**
   * Hosted gap-filling mode: run the wizard over just these steps (critical
   * step ids are component ids), in catalog order. Pass a memoized array —
   * the step list is derived from it. The extras step is normally left out,
   * so the flow ends on the last listed step (see onStepsComplete).
   */
  onlyStepIds?: readonly string[];
  /**
   * Hosted gap-filling mode: fires with the full selection map once the
   * last step is answered (instead of advancing), or straight after the tree
   * loads when `onlyStepIds` matches nothing. The host takes it from there
   * (auto-design opens its review sheet).
   */
  onStepsComplete?: (selections: Selections) => void;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading-tree");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [tree, setTree] = useState<GarmentTreeOut | null>(null);
  // Garment display name — same label the picker showed. Feeds every
  // garment-specific copy (completion title, render notes, price
  // breakdown) so a kurti design never reads "blouse".
  const garmentName = tree ? garmentLabel(tree) : "";
  // Every step the catalog defines — pricing, the render config and photo
  // requirements always see the whole design. `steps` is what the user
  // walks: the same list, or the host's subset in gap-filling mode.
  const fullSteps = useMemo(() => (tree ? buildDesignSteps(tree) : []), [tree]);
  const steps = useMemo(
    () => filterStepsById(fullSteps, onlyStepIds),
    [fullSteps, onlyStepIds],
  );
  // Hosted gap-filling mode = the host handed us a starting point. Read via
  // refs inside the one-shot tree-load effect so prop identity changes never
  // reload the tree.
  const hosted = initialSelections !== undefined;
  const initialSelectionsRef = useRef(initialSelections);
  const onlyStepIdsRef = useRef(onlyStepIds);
  const onStepsCompleteRef = useRef(onStepsComplete);
  useEffect(() => {
    initialSelectionsRef.current = initialSelections;
    onlyStepIdsRef.current = onlyStepIds;
    onStepsCompleteRef.current = onStepsComplete;
  });

  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [selections, setSelections] = useState<Selections>({});

  // Root of this flow — used to find the scroll container that hosts it
  // (the window on /app/create, a nested overflow body on /myod/{id}).
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Set once the user taps the final "Generate" CTA on the extras step and
  // the image matches their full config — swaps the step list for the
  // completion view.
  const [finished, setFinished] = useState(false);


  // AI product render of the finished blouse — ONE image, a 21:9 sheet with
  // the front, back and side views side by side — kicked off by the Generate
  // CTA. renderCtx keeps the exact inputs so the user can retry a failed
  // render without re-running the whole generate flow — and so a second
  // Generate with an unchanged design reuses the existing render instead of
  // re-calling the model. Regeneration adds a customer comment + the
  // previous sheet as an image reference.
  type RenderCtx = {
    configText: string;
    comment?: string;
    referenceImages?: string[];
  };
  const [renderViews, setRenderViews] = useState<MyodRenderView[]>([]);
  const [renderPhase, setRenderPhase] = useState<
    "idle" | "rendering" | "done" | "error"
  >("idle");
  const [renderCtx, setRenderCtx] = useState<RenderCtx | null>(null);
  // Server-supplied failure reason (quota 503 → "tap Retry in a minute");
  // null → the generic renderFailed line.
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showRegenSheet, setShowRegenSheet] = useState(false);
  // Price-breakdown sheet opened from the running-total bar.
  const [priceSheetOpen, setPriceSheetOpen] = useState(false);
  // Complete Order CTA: creation in flight / failure reason.
  const [ordering, setOrdering] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  // Order Now CTA failure reason (the extras bar's own error line).
  const [orderNowError, setOrderNowError] = useState<string | null>(null);
  // Add-to-existing choice sheet — opened by the order CTAs when the
  // confirm-time open-orders check finds merge targets.
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);

  // ── Login gate on Generate Blouse ──────────────────────────────────
  // Anonymous visitors verify their phone before the AI render fires.
  const sessionType = useAuthStore((s) => s.sessionType);
  const user = useAuthStore((s) => s.user);
  const authHydrated = useAuthHydrated();
  const isLoggedIn = sessionType === "user";
  // Logged in but still owing name/gender — the gate collects these too.
  const profileIncomplete = isLoggedIn && (!user?.name || !user?.gender);
  const [showLoginGate, setShowLoginGate] = useState(false);
  // A gated CTA (preview or order) was tapped while logged out — re-run that
  // specific action after the gate verifies and the profile form completes.
  const [pendingAfterLogin, setPendingAfterLogin] = useState<
    "preview" | "order" | null
  >(null);

  // ── Load the garment tree on mount ──────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setPhase("loading-tree");
      setErrorMsg(null);
      try {
        // The route segment (/myod/<garment_id>) carries the garment's id or
        // slug — try it as an id first, then resolve it as a slug.
        let t: GarmentTreeOut;
        if (garmentId) {
          try {
            t = await getGarmentTree(garmentId);
          } catch (err) {
            const notFound = err instanceof ApiError && err.status === 404;
            if (!notFound) throw err;
            const list = await listGarments();
            const bySlug = (list.items ?? []).find((g) => g.slug === garmentId);
            if (!bySlug) throw err;
            t = await getGarmentTree(bySlug.id);
          }
        } else {
          const list = await listGarments();
          const blouse =
            (list.items ?? []).find((g) => g.slug === "blouse") ??
            (list.items ?? [])[0];
          if (!blouse) throw new Error("No blouse garment found.");
          t = await getGarmentTree(blouse.id);
        }
        if (cancelled) return;
        setTree(t);
        // Prefill the extras rows with what the CATALOG marks as default —
        // never an invented first option. See extrasDefaults().
        const nextSteps = buildDesignSteps(t);
        // Session-draft restore: a refresh brings the design back — saved
        // selections win over catalog defaults, entries whose options an
        // admin deleted since drop out, and a saved render is reused as-is
        // (Generate then reuses it instead of re-billing, because the config
        // text rebuilt from the restored selections matches byte-for-byte).
        // A host-supplied start (gap-filling mode) replaces the draft
        // outright — same sanitizing, no render to restore.
        const hostedStart = initialSelectionsRef.current;
        const saved = hostedStart === undefined ? loadMyodDraft(t.id) : null;
        const restored = hostedStart
          ? sanitizeMyodSelections(hostedStart, nextSteps)
          : saved
            ? sanitizeMyodSelections(saved.selections, nextSteps)
            : {};
        const merged = { ...extrasDefaults(nextSteps), ...restored };
        setSelections(merged);
        if (saved?.renderViews.length) {
          setRenderViews(saved.renderViews);
          setRenderCtx({ configText: buildRenderConfigText(nextSteps, merged) });
          setRenderPhase("done");
        }
        // Warm the browser cache with every step's images in the background
        // (idle-started, 3 at a time) so later steps render fully populated
        // instead of popping in thumbnail by thumbnail.
        scheduleIdle(() => prefetchImages(collectStepImageUrls(nextSteps)));
        setPhase("ready");
        track({ event: "myod_opened", source: "library" });
        // Gap-filling mode with nothing left to ask: hand straight back.
        const walked = filterStepsById(nextSteps, onlyStepIdsRef.current);
        if (onlyStepIdsRef.current && walked.length === 0) {
          onStepsCompleteRef.current?.(merged);
        }
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Couldn't load the design options.",
        );
        setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [garmentId]);

  const activeStep: DesignStep | undefined = steps[activeStepIdx];

  // ── Hosted Back button ─────────────────────────────────────────────
  // Report the step-back action to the host header while a previous step
  // exists (and suppress our own in-flow pill). The effect only fires on
  // availability flips — the reported closure reads no render state.
  const hostedBackAvailable =
    !!onBackChange &&
    !finished &&
    activeStepIdx > 0 &&
    phase !== "loading-tree" &&
    phase !== "error";
  useEffect(() => {
    if (!onBackChange) return;
    onBackChange(
      hostedBackAvailable
        ? () => setActiveStepIdx((i) => Math.max(0, i - 1))
        : null,
    );
  }, [hostedBackAvailable, onBackChange]);

  // ── Hosted step header ─────────────────────────────────────────────
  // Report the active step for the host header. Depends on primitives only
  // (the reported object is rebuilt per render), so it fires on actual step
  // changes. Null once the flow finishes — hosts revert to their branding.
  // The description + component image ride along so the host header can BE
  // the step banner (photo, component name, what it means) instead of a
  // slim title bar.
  const headerStepTitle = activeStep && !finished ? activeStep.title : null;
  useEffect(() => {
    if (!onStepChange) return;
    const solo =
      activeStep && activeStep.components.length === 1
        ? activeStep.components[0]
        : undefined;
    const previewOpt = solo
      ? (solo.options.find((o) => o.id === solo.defaultOptionId) ??
        solo.options[0])
      : undefined;
    onStepChange(
      headerStepTitle === null || !activeStep
        ? null
        : {
            index: activeStepIdx,
            total: steps.length,
            title: headerStepTitle,
            description: solo?.description,
            image: solo?.assetUrl ?? previewOpt?.assetUrl,
          },
    );
  }, [headerStepTitle, activeStep, activeStepIdx, steps.length, onStepChange]);
  // Clear the hosted header if the configurator unmounts (tab closes).
  useEffect(
    () => () => {
      onBackChange?.(null);
      onStepChange?.(null);
    },
    [onBackChange, onStepChange],
  );

  const allComponents = useMemo(
    () => steps.flatMap((s) => s.components),
    [steps],
  );
  // Running total — base price + one additive amount per selection, exactly
  // the rules the created order's breakdown will apply (see myod-steps).
  const priceBreakdown = useMemo(
    () => computeSelectionPrice(fullSteps, selections, tree?.base_price ?? null),
    [fullSteps, selections, tree],
  );

  // ── Config for the final AI render ─────────────────────────────────
  // Critical components resolve to explicit ∪ default; opt-in
  // add-ons appear ONLY when the user actually enabled them. Each line is a
  // sentence — "Component (component description) is Variation — Sub
  // (variation + sub descriptions)" via renderConfigLine — because the
  // render prompt is specified by this text alone: the DB descriptions are
  // the model's entire visual vocabulary.
  const buildRenderConfig = useCallback(
    (sels: Selections) => buildRenderConfigText(fullSteps, sels),
    [fullSteps],
  );

  // ── Option tap ──────────────────────────────────────────────────────
  // Selections are recorded locally only — no sketch round-trip per tap.
  // The final AI render (Generate Blouse) is specified by the config text
  // built from these selections, so nothing needs to be drawn mid-flow.
  const applySelection = useCallback(
    (componentId: string, sel: ComponentSelection | null) => {
      const next = { ...selections };
      if (sel) next[componentId] = sel;
      else delete next[componentId];
      setSelections(next);

      const step = steps[activeStepIdx];
      // Advance only on the choice steps, and only if the user is still on
      // the step this tap was made on — rapid re-taps on the same step
      // advance exactly once, and a late tap never yanks the user forward
      // after they've navigated back. Multi-select components never
      // auto-advance: taps accumulate picks and the price bar's Next button
      // moves the step on explicitly.
      const tappedComp = step?.components.find((c) => c.id === componentId);
      if (!step?.isExtras && tappedComp?.selectionMode !== "multi") {
        const tappedIdx = activeStepIdx;
        // Gap-filling mode ends on its last step: hand the host the full
        // map instead of advancing into nothing.
        if (onStepsComplete && tappedIdx === steps.length - 1) {
          onStepsComplete(next);
        } else {
          setActiveStepIdx((i) =>
            i === tappedIdx ? Math.min(steps.length - 1, i + 1) : i,
          );
        }
      }

      const instruction = sel
        ? step
          ? describeSelection(step, componentId, sel)
          : ""
        : `${step?.components.find((c) => c.id === componentId)?.label ?? "Add-on"} → off`;
      track({ event: "myod_refined", instruction });
    },
    [selections, steps, activeStepIdx, onStepsComplete],
  );

  // ── Reference-photo gate (core/item_images) ──────────────────────────────
  // Selecting an option whose catalog requirement isn't satisfied yet opens
  // the capture sheet INSTEAD of selecting; the pick only lands via the
  // sheet's "Use this option" once the stash meets min. Closing below min
  // leaves the option unselected — the requirement can't be skipped.
  const [photoStash, setPhotoStash] = useState<Record<string, StashedPhoto[]>>({});
  const [photoGate, setPhotoGate] = useState<
    | (PhotoRequirement & {
        /** Applies the gated pick once the minimum is met. */
        onUse: () => void;
      })
    | null
  >(null);

  /** Open capture sheets back-to-back for a list of unsatisfied
   *  requirements; `done` runs only after the LAST one is satisfied. */
  const gateChain = useCallback(
    (reqs: PhotoRequirement[], done: () => void) => {
      if (reqs.length === 0) {
        done();
        return;
      }
      const [head, ...rest] = reqs;
      setPhotoGate({ ...head, onUse: () => gateChain(rest, done) });
    },
    [],
  );

  const handleSelectOption = useCallback(
    (componentId: string, sel: ComponentSelection | null) => {
      if (sel) {
        const reqs = unsatisfiedRequirements(fullSteps, componentId, sel, photoStash);
        if (reqs.length) {
          // NOT selected — capture sheets chain; the pick lands after the
          // last requirement is satisfied.
          gateChain(reqs, () => applySelection(componentId, sel));
          return;
        }
      }
      applySelection(componentId, sel);
    },
    [fullSteps, photoStash, applySelection, gateChain],
  );

  /** Stashed-photo preview URLs for a component's option — prefix-matches
   *  the stash keys so every placement/sub-type variant of the option
   *  aggregates into one strip under its card. */
  const stashedPhotosFor = useCallback(
    (componentId: string, optionId: string): string[] => {
      const out: string[] = [];
      for (const key of [
        `addon:${componentId}:${optionId}:`,
        `comp:${componentId}:${optionId}:`,
      ]) {
        for (const k of Object.keys(photoStash)) {
          if (k.startsWith(key)) {
            for (const ph of photoStash[k]) out.push(ph.url);
          }
        }
      }
      return out;
    },
    [photoStash],
  );

  /** Tap-time guard for the extras picker's local draft: given a would-be
   *  selection, opens the chained capture sheets and returns true when the
   *  pick is being gated (adopt runs after the last sheet). */
  const makePhotoGuard = useCallback(
    (componentId: string) =>
      (
        sel: ComponentSelection,
        adopt: (sel: ComponentSelection) => void,
      ): boolean => {
        const reqs = unsatisfiedRequirements(fullSteps, componentId, sel, photoStash);
        if (reqs.length === 0) return false;
        gateChain(reqs, () => adopt(sel));
        return true;
      },
    [fullSteps, photoStash, gateChain],
  );

  /** EVERY selection still missing photos across the whole design — the
   *  order CTAs chain a capture sheet for each before submitting. */
  const unsatisfiedPhotoReqs = useCallback((): PhotoRequirement[] => {
    const out: PhotoRequirement[] = [];
    for (const [componentId, sel] of Object.entries(selections)) {
      out.push(...unsatisfiedRequirements(fullSteps, componentId, sel, photoStash));
    }
    return out;
  }, [selections, fullSteps, photoStash]);

  /** Add validated files to a stash slot (capped at the requirement max). */
  const stashPhotos = useCallback((key: string, files: File[]) => {
    setPhotoStash((cur) => {
      const cap = photoGate?.max ?? PHOTO_STASH_MAX;
      const existing = cur[key] ?? [];
      const next = [...existing, ...toStashedPhotos(files)].slice(
        0,
        Math.min(cap, PHOTO_STASH_MAX),
      );
      return { ...cur, [key]: next };
    });
  }, [photoGate]);

  /** Drop one stashed photo (by preview URL) and revoke it. */
  const unstashPhoto = useCallback((key: string, url: string) => {
    setPhotoStash((cur) => {
      const next = (cur[key] ?? []).filter((p) => p.url !== url);
      URL.revokeObjectURL(url);
      return { ...cur, [key]: next };
    });
  }, []);

  /** Attach stashed photos to the created order's item rows, then clear the
   *  stash. Best-effort: on any failure the order page's pending chips (and
   *  the payment gate) remain the fallback — the customer can upload there. */
  const uploadStashedPhotos = useCallback(
    async (orderId: string, onlyGarmentOrderId?: string) => {
      if (Object.keys(photoStash).length === 0) return;
      try {
        const detail: CustomerOrderDetail = await getOrderDetail(orderId);
        for (const g of detail.garment_orders) {
          if (onlyGarmentOrderId && g.id !== onlyGarmentOrderId) continue;
          for (const it of g.items) {
            if (!it.item_id) continue;
            const photos = photoStash[stashKeyForRow(it)];
            if (photos?.length) {
              try {
                await uploadItemImages(
                  orderId,
                  g.id,
                  it.item_id,
                  photos.map((p) => p.file),
                );
              } catch {
                // One failed row must not skip the others — the order page's
                // pending chip (and the payment gate) cover any miss.
              }
            }
          }
        }
      } catch {
        // Anonymous session / transient failure — order page covers it.
      } finally {
        for (const list of Object.values(photoStash)) {
          for (const p of list) URL.revokeObjectURL(p.url);
        }
        setPhotoStash({});
      }
    },
    [photoStash],
  );

  const retry = useCallback(() => {
    setErrorMsg(null);
    setPhase("ready");
  }, []);

  // ── Final AI render (one 3-view product sheet) ───────────────────────
  // ONE Gemini call draws the whole sheet — the front, back and side panels
  // in a single 21:9 image — and the stream delivers it as one "sheet"
  // view. The state stays a list so a render already on screen survives a
  // failed refinement.
  const startRender = useCallback(
    (ctx: RenderCtx) => {
      setRenderCtx(ctx);
      setRenderViews([]);
      setRenderError(null);
      setRenderPhase("rendering");
      renderBlouseSheet(
        {
          configText: ctx.configText,
          comment: ctx.comment,
          referenceImages: ctx.referenceImages,
        },
        (view) => setRenderViews((prev) => mergeRenderViews(prev, [view])),
      )
        .then((res) => {
          // Merge (not replace) — the streamed sheet is already on screen;
          // this folds in anything the stream missed.
          setRenderViews((prev) => mergeRenderViews(prev, res.views));
          setRenderPhase(res.views.length ? "done" : "error");
          if (res.views.length)
            track({ event: "myod_render_succeeded", views: res.views.length });
          else track({ event: "myod_render_failed" });
        })
        .catch((err: unknown) => {
          // Surface the server's reason when it sent one (quota 503 tells
          // the user when to tap Retry).
          setRenderError(
            err instanceof ApiError && err.message ? err.message : null,
          );
          setRenderPhase("error");
          track({ event: "myod_render_failed" });
        });
    },
    [],
  );

  // ── Session draft: mirror selections + render into sessionStorage ───
  // A refresh restores the in-progress design (see the tree-load effect);
  // the draft is cleared when Complete Order turns it into a real order.
  useEffect(() => {
    // Hosted gap-filling runs are the host's state, not this garment's draft.
    if (!tree || hosted) return;
    saveMyodDraft({ garmentId: tree.id, selections, renderViews });
  }, [tree, hosted, selections, renderViews]);

  // ── Order creation helpers ─────────────────────────────────────────
  // Both order CTAs ("Order Now" on the extras bar, "Complete Order" on
  // the completion page) share one submit path and one confirm-time check:
  // a logged-in user with open orders is first offered to ADD this design
  // to one of them (one tailor visit for everything) instead of creating
  // yet another order.

  // Latest-invocation refs so the photo gate's "Use this option" can re-run
  // the interrupted submit once the minimum photos are stashed.
  const submitRef = useRef<(() => Promise<void>) | null>(null);
  const addToOrderRef = useRef<((orderId: string) => Promise<void>) | null>(null);

  /** Fresh-create path: pending order → track → clear draft → order page. */
  const submitMyodOrder = useCallback(async () => {
    // Reference-photo gate: every required choice must have its photos
    // before an order can be created from this design — chained per choice.
    const unsat = unsatisfiedPhotoReqs();
    if (unsat.length) {
      gateChain(unsat, () => void submitRef.current?.());
      return;
    }
    if (!tree) return;
    const order = await createMyodOrder({
      garmentId: tree.id,
      selections,
      assets: renderViews.map((v) => v.url),
    });
    track({ event: "myod_order_created", order_id: order.id });
    clearMyodDraft();
    await uploadStashedPhotos(order.id);
    router.push(`/app/orders/${order.id}`);
  }, [tree, selections, renderViews, router, unsatisfiedPhotoReqs, gateChain, uploadStashedPhotos]);

  useEffect(() => {
    submitRef.current = submitMyodOrder;
  }, [submitMyodOrder]);

  /** Confirm-time open-orders check: opens the choice sheet and returns
      true when the user has merge targets. Fail-open by design — anonymous,
      fetch error, or an empty list all return false → straight to a fresh
      create, so this feature can never block ordering. */
  const offerExistingOrders = useCallback(async (): Promise<boolean> => {
    if (!authHydrated || !isLoggedIn) return false;
    try {
      const res = await listOpenOrders();
      if (!res.items.length) return false;
      setOpenOrders(res.items);
      setChoiceOpen(true);
      return true;
    } catch {
      return false;
    }
  }, [authHydrated, isLoggedIn]);

  /** Append this design to the chosen open order, then walk to it — a
      booked visit on that order covers everything in it. The selections
      serialize exactly like createMyodOrder's payload. */
  const handleAddToOrder = useCallback(
    async (orderId: string) => {
      if (addingRef.current || !tree) return;
      // Reference-photo gate — same rule as the fresh-create path,
      // chained per choice.
      const unsat = unsatisfiedPhotoReqs();
      if (unsat.length) {
        gateChain(unsat, () => void addToOrderRef.current?.(orderId));
        return;
      }
      addingRef.current = true;
      setAdding(true);
      setOrderError(null);
      setOrderNowError(null);
      const serialized: Record<
        string,
        {
          variation_id: string;
          variation_type_id?: string;
          placement?: string;
          picks?: {
            variation_id: string;
            variation_type_id?: string;
            placement?: string;
          }[];
        }
      > = {};
      for (const [key, sel] of Object.entries(selections)) {
        serialized[key] = {
          variation_id: sel.variationId,
          ...(sel.variationTypeId
            ? { variation_type_id: sel.variationTypeId }
            : {}),
          ...(sel.placement ? { placement: sel.placement } : {}),
          ...(sel.picks?.length
            ? {
                picks: sel.picks.map((p) => ({
                  variation_id: p.variationId,
                  ...(p.variationTypeId
                    ? { variation_type_id: p.variationTypeId }
                    : {}),
                  ...(p.placement ? { placement: p.placement } : {}),
                })),
              }
            : {}),
        };
      }
      try {
        const res = await addGarmentToOrder(orderId, {
          source: "myod",
          garment_id: tree.id,
          selections: serialized,
          assets: renderViews.map((v) => v.url),
        });
        // Attach the wizard's stashed reference photos to the new garment's
        // item rows before walking to the order page.
        await uploadStashedPhotos(res.order_id, res.garment_order_id);
        track({ event: "myod_order_appended", order_id: res.order_id });
        clearMyodDraft();
        router.push(`/app/orders/${res.order_id}`);
      } catch (err) {
        // Close the choice sheet and surface the failure on whichever
        // order-CTA surface is on screen (completion page or extras bar).
        setChoiceOpen(false);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : strings.existingOrders.addError;
        setOrderError(msg);
        setOrderNowError(msg);
      } finally {
        addingRef.current = false;
        setAdding(false);
      }
    },
    [tree, selections, renderViews, router, unsatisfiedPhotoReqs, gateChain, uploadStashedPhotos],
  );

  useEffect(() => {
    addToOrderRef.current = handleAddToOrder;
  }, [handleAddToOrder]);

  /** The choice sheet's "Create new order" — deliberately skips the
      open-orders check (the user just declined the merge) so it can never
      re-open the sheet (infinite loop). The sheet stays open so busy="create"
      spins until the request resolves; it closes on success (redirect) and
      on failure (the order-CTA error surfaces underneath). */
  const handleCreateNewOrder = useCallback(async () => {
    if (!tree) return;
    setOrdering(true);
    setOrderError(null);
    setOrderNowError(null);
    try {
      await submitMyodOrder();
      setChoiceOpen(false);
    } catch (err) {
      setChoiceOpen(false);
      const msg =
        err instanceof ApiError && err.message
          ? err.message
          : "We couldn't create your order. Please try again.";
      setOrderError(msg);
      setOrderNowError(msg);
      setOrdering(false);
    }
  }, [tree, submitMyodOrder]);

  // ── Complete Order CTA — turn this run into a pending order ────────
  // Sends the wizard selections + rendered photos; the backend stores the
  // renders as the garment order's inspiration images (same field the admin
  // order page reads). Then hands off to the /app order page, where the
  // customer books the visit (address → slot → payment).
  const handleCompleteOrder = useCallback(async () => {
    if (ordering || !tree || !renderCtx || !renderViews.length) return;
    setOrdering(true);
    setOrderError(null);
    track({ event: "myod_order_cta", cta: "complete_order" });
    if (await offerExistingOrders()) {
      setOrdering(false);
      return;
    }
    try {
      await submitMyodOrder();
    } catch (err) {
      setOrderError(
        err instanceof ApiError && err.message
          ? err.message
          : "We couldn't create your order. Please try again.",
      );
      setOrdering(false);
    }
  }, [
    ordering,
    tree,
    renderCtx,
    renderViews,
    offerExistingOrders,
    submitMyodOrder,
  ]);

  // ── Final "Generate Blouse" CTA (extras step) ────────────────────────
  const onExtrasStep = !!steps[activeStepIdx]?.isExtras;
  const showFinalCta = onExtrasStep && !finished;

  const handleGenerate = useCallback(() => {
    // Login gate: anonymous visitors verify their phone before generating;
    // logged-in users owing their name/gender complete the profile in the
    // same sheet. (Not-hydrated-yet passes through — by CTA time the
    // persisted session has long rehydrated; a stale null here would gate a
    // logged-in user.)
    if (authHydrated && (!isLoggedIn || profileIncomplete)) {
      setShowLoginGate(true);
      setPendingAfterLogin("preview");
      return;
    }
    // Swap in the completion view and kick off the single-sheet AI render
    // (one image, front + back + side panels). The render is specified by
    // the config text built from the selections alone — no sketch is drawn
    // at any point in the flow.
    setFinished(true);
    track({ event: "myod_generated" });
    const configText = buildRenderConfig(selections);
    // Reuse the existing renders when nothing behind them changed (covers
    // the keep-editing → Generate-again loop). "rendering" also reuses — a
    // matching render is already in flight; "error" re-renders (there is
    // nothing to show).
    const reusable =
      renderCtx &&
      (renderPhase === "done" || renderPhase === "rendering") &&
      renderCtx.configText === configText;
    if (reusable) {
      track({ event: "myod_render_reused" });
      return;
    }
    track({ event: "myod_generate" });
    startRender({ configText });
  }, [
    selections,
    buildRenderConfig,
    startRender,
    renderCtx,
    renderPhase,
    authHydrated,
    isLoggedIn,
    profileIncomplete,
  ]);

  // ── Order Now CTA — straight to a pending order, preview optional ───
  // Same order call as the completion page's Complete Order, but reachable
  // without rendering first: whatever AI previews exist attach as inspiration
  // images, and none is fine.
  const handleOrderNow = useCallback(async () => {
    if (ordering || !tree) return;
    setOrderNowError(null);
    if (authHydrated && (!isLoggedIn || profileIncomplete)) {
      setShowLoginGate(true);
      setPendingAfterLogin("order");
      return;
    }
    setOrdering(true);
    track({ event: "myod_order_cta", cta: "order_now" });
    if (await offerExistingOrders()) {
      setOrdering(false);
      return;
    }
    try {
      await submitMyodOrder();
    } catch (err) {
      setOrderNowError(
        err instanceof ApiError && err.message
          ? err.message
          : "We couldn't create your order. Please try again.",
      );
      setOrdering(false);
    }
  }, [
    ordering,
    tree,
    offerExistingOrders,
    submitMyodOrder,
    authHydrated,
    isLoggedIn,
    profileIncomplete,
  ]);

  // The gate's verify flips sessionType in the store; this effect re-runs the
  // blocked action on the next render, with a logged-in closure (fresh
  // selections etc.) instead of the stale one from before the sheet opened.
  // The gate's onSuccess fires only after the profile form (if shown) saves,
  // so a complete session is guaranteed by the time this runs.
  useEffect(() => {
    if (!pendingAfterLogin || !isLoggedIn || profileIncomplete) return;
    const which = pendingAfterLogin;
    setPendingAfterLogin(null);
    if (which === "preview") handleGenerate();
    else handleOrderNow();
  }, [pendingAfterLogin, isLoggedIn, profileIncomplete, handleGenerate, handleOrderNow]);

  // Fresh step, fresh scroll: option lists are long and the old step's
  // scroll position would otherwise land the new step mid-list. Reset
  // whichever ancestor actually scrolls. Skipped while this pane is hidden
  // (display:none) so a background generation advancing the step can't
  // hijack the visible page's scroll.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || el.offsetParent == null) return;
    let node: HTMLElement | null = el.parentElement;
    while (node) {
      const { overflowY } = getComputedStyle(node);
      if (
        /(auto|scroll|overlay)/.test(overflowY) &&
        node.scrollHeight > node.clientHeight
      ) {
        node.scrollTo({ top: 0 });
        return;
      }
      node = node.parentElement;
    }
    window.scrollTo({ top: 0 });
  }, [activeStepIdx]);

  // Regenerate from the completion view: same drawings + config, plus the
  // customer's comment and the previous renders as image references.
  const startRegenerate = useCallback(
    (comment: string) => {
      if (!renderCtx || renderPhase === "rendering") return;
      setShowRegenSheet(false);
      track({ event: "myod_render_regenerate", has_comment: !!comment });
      startRender({
        ...renderCtx,
        comment: comment || undefined,
        referenceImages: renderViews.map((v) => v.url),
      });
    },
    [renderCtx, renderPhase, renderViews, startRender],
  );

  const hasNonDefault = Object.keys(selections).length > 0;

  // Slim running-total ticker on the choice steps (the extras step carries
  // its total inside the Generate CTA bar instead).
  const showPriceBar =
    !finished &&
    !!activeStep &&
    !showFinalCta &&
    phase !== "loading-tree" &&
    phase !== "error";

  // Multi-select step: at least one component on it allows several picks.
  // Taps accumulate instead of auto-advancing, so the price bar grows a
  // Next button (bottom right) that moves the step on explicitly.
  const multiStepComponents = (activeStep?.components ?? []).filter(
    (c) => c.selectionMode === "multi",
  );
  const isMultiStep = multiStepComponents.length > 0;
  const multiPending = multiStepComponents.filter((c) => !selections[c.id]);
  const advanceMultiStep = () => {
    const fromIdx = activeStepIdx;
    if (onStepsComplete && fromIdx === steps.length - 1) {
      // Gap-filling mode: the last step hands the host the full map.
      onStepsComplete(selections);
    } else {
      setActiveStepIdx((i) =>
        i === fromIdx ? Math.min(steps.length - 1, i + 1) : i,
      );
    }
    track({ event: "myod_step_advanced", step: activeStep?.id ?? "", mode: "multi" });
  };

  return (
    // pb grows on the extras step so the sticky final CTA never overlaps the
    // last content row (bar ≈ 76px + safe-area inset, plus footerInset when
    // a host bar owns the bottom of the screen). The choice steps reserve a
    // slimmer amount for the price ticker.
    <div
      ref={rootRef}
      className={
        "relative mx-auto flex w-full max-w-column flex-col gap-4 px-4 " +
        (showFinalCta ? "pb-32" : showPriceBar ? "pb-24" : "pb-6")
      }
      style={
        footerInset && (showFinalCta || showPriceBar)
          ? {
              paddingBottom: `calc(${showFinalCta ? 128 : 96}px + (${footerInset}))`,
            }
          : undefined
      }
    >
      {/* Phase swap is a plain conditional (no motion exit/enter):
          exit/enter animations run on requestAnimationFrame, which browsers
          suspend in backgrounded webviews — gating the main UI on them froze
          this flow at the loading screen until the tab was foregrounded. */}
      {phase === "loading-tree" && <LoadingTree key="lt" />}
      {phase === "error" && (
        <ErrorStage
          key="err"
          message={errorMsg ?? "Something went wrong."}
          onRetry={retry}
        />
      )}
      {phase !== "loading-tree" && phase !== "error" && (
        <div className="flex flex-col gap-4">
          {/* Step options — after Generate the completion view takes over the
              full page (rendered at the root below). */}
          {!finished && activeStep && (
            <StepCards
              step={activeStep}
              selections={selections}
              disabled={false}
              generating={false}
              onBack={
                // Hosted (header) Back owns this while onBackChange is set.
                onBackChange
                  ? undefined
                  : activeStepIdx > 0
                    ? () => setActiveStepIdx((i) => Math.max(0, i - 1))
                    : undefined
              }
              onSelect={handleSelectOption}
              photoGuardFor={makePhotoGuard}
              stashedPhotosFor={stashedPhotosFor}
              estimateTotal={(componentId, draft) => {
                // Garment total with this picker's draft in place of its
                // saved choice — same rules as the running total.
                const next = { ...selections };
                if (draft) next[componentId] = draft;
                else delete next[componentId];
                return computeSelectionPrice(
                  fullSteps,
                  next,
                  tree?.base_price ?? null,
                ).total;
              }}
            />
          )}

          {phase === "ready" && errorMsg && (
            <div className="flex items-center justify-between gap-2 rounded-card border border-error-border bg-error-bg px-3 py-2">
              <p className="text-caption text-error-text">{errorMsg}</p>
              <button
                type="button"
                onClick={retry}
                className="shrink-0 rounded-pill border border-error-border bg-chalk-white px-3 py-1 text-[12px] font-semibold text-error-text transition-all active:scale-[0.97]"
              >
                {strings.myod.errorRetry}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Sticky final CTA (extras step) ────────────────────────────────
          Sits above the viewport bottom; the root's pb-32 reserves scroll
          room so it never covers the last extras row. z-40 keeps it under
          the open picker sheets (BottomSheet backdrop is z-50). */}
      {showFinalCta && (
        <div
          className={
            "fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-column border-t border-hairline bg-chalk-white/95 backdrop-blur-sm " +
            (footerInset ? "pb-0" : "pb-[env(safe-area-inset-bottom)]")
          }
          style={footerInset ? { bottom: footerInset } : undefined}
        >
          <div className="w-full px-4">
            {orderNowError && (
              <p
                role="alert"
                className="pt-2 text-caption font-medium text-error-text"
              >
                {orderNowError}
              </p>
            )}
            <div className="flex items-center justify-between gap-3 py-3">
            <button
              type="button"
              onClick={() => setPriceSheetOpen(true)}
              className="flex min-w-0 shrink-0 flex-col gap-0.5 text-left"
            >
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                {strings.myod.estTotal}
              </span>
              <span className="flex items-center gap-1 font-heading text-h3 font-semibold leading-none text-ink-navy">
                {formatPrice(priceBreakdown.total)}
                <ChevronDown size={14} className="rotate-180 text-muted" />
              </span>
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              className="flex h-12 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-pill border border-hairline-strong bg-chalk-white px-2 text-caption font-semibold text-ink-navy transition-all ease-brand active:scale-[0.98] active:border-navy-interactive"
            >
              <Sparkles size={15} className="shrink-0" />
              {strings.myod.aiPreviewCta}
            </button>
            <button
              type="button"
              onClick={handleOrderNow}
              disabled={ordering}
              className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-pill text-caption font-semibold text-chalk-white shadow-brand transition-all ease-brand active:scale-[0.98] disabled:opacity-60"
              style={{ backgroundImage: "var(--tape-gradient)" }}
            >
              {ordering ? (
                <BrandSpinner size={16} />
              ) : (
                strings.myod.orderNowCta
              )}
              {!ordering && <ArrowRight size={18} />}
            </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Slim running-total ticker (choice steps) ─────────────────────
          Same fixed slot the final CTA occupies, so the total stays visible
          as each step adds to it. Tapping it expands the breakdown sheet.
          Multi-select steps grow a Next pill on the right — taps accumulate
          picks instead of auto-advancing, so this button is the explicit
          way forward (disabled until every multi component has ≥1 pick).
          z-40 keeps it under the picker sheets. */}
      {showPriceBar && (
        <div
          className={
            "fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-column border-t border-hairline bg-chalk-white/95 backdrop-blur-sm " +
            (footerInset ? "pb-0" : "pb-[env(safe-area-inset-bottom)]")
          }
          style={footerInset ? { bottom: footerInset } : undefined}
        >
          <div className="flex w-full items-center gap-3">
            <button
              type="button"
              onClick={() => setPriceSheetOpen(true)}
              className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2.5 text-left"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                  {strings.myod.estTotal}
                </span>
                <span className="text-[11px] leading-tight text-muted">
                  {strings.myod.priceTaxNote}
                </span>
              </span>
              <span className="flex items-center gap-1 font-heading text-h3 font-semibold leading-none text-ink-navy">
                {formatPrice(priceBreakdown.total)}
                <ChevronDown size={14} className="rotate-180 text-muted" />
              </span>
            </button>
            {isMultiStep && (
              <button
                type="button"
                onClick={advanceMultiStep}
                disabled={multiPending.length > 0}
                className={
                  "mr-3 flex h-11 flex-none items-center gap-1.5 rounded-pill px-5 text-caption font-semibold text-chalk-white shadow-brand transition-all ease-brand active:scale-[0.98] " +
                  (multiPending.length > 0
                    ? "opacity-40"
                    : "hover:brightness-105")
                }
                style={{ backgroundImage: "var(--tape-gradient)" }}
              >
                {strings.myod.nextCta}
                <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Full-page completion view (after Generate Blouse) ────────────
          Takes over the entire viewport — configurator header included.
          z-40 keeps it under the picker sheets (z-50), none of which can be
          open here. The configurator stays mounted underneath so "Keep
          editing" restores it with all state and scroll intact. */}
      {finished && (
        <>
          <CompletionPage
            garmentName={garmentName}
            views={renderViews}
            phase={renderPhase}
            errorMessage={renderPhase === "error" ? renderError : null}
            total={priceBreakdown.total}
            orderBusy={ordering}
            orderError={orderError}
            onCompleteOrder={handleCompleteOrder}
            onRetry={() => renderCtx && startRender(renderCtx)}
            onKeepEditing={() => setFinished(false)}
            onRegenerate={() => setShowRegenSheet(true)}
          />
          {/* Regenerate sheet — above the completion takeover (z-40), same
              layer as the other picker sheets (z-50). */}
          <RegenerateSheet
            open={showRegenSheet}
            busy={renderPhase === "rendering"}
            previews={renderViews}
            onClose={() => setShowRegenSheet(false)}
            onConfirm={startRegenerate}
          />
        </>
      )}

      {/* Price breakdown — expands from the running-total bar. Same layer
          as the other picker sheets (z-50), above the fixed bars (z-40). */}
      <PriceBreakdownSheet
        open={priceSheetOpen}
        onClose={() => setPriceSheetOpen(false)}
        garmentName={garmentName}
        base={priceBreakdown.base}
        lines={priceBreakdown.lines}
        total={priceBreakdown.total}
      />

      {/* Login gate — opens when a gated CTA is tapped logged-out; the
          verify success closes it and the effect above re-runs whichever
          action was blocked. */}
      <LoginGateSheet
        open={showLoginGate}
        onClose={() => setShowLoginGate(false)}
        onSuccess={() => {
          // pendingAfterLogin was tagged by whichever CTA opened the gate.
          setShowLoginGate(false);
        }}
      />

      {/* Add-to-existing choice — opened by either order CTA when the user
          has open orders; picking one appends this design to it (inheriting
          its booked visit), "Create new order" runs the fresh create. */}
      <ExistingOrderChoiceSheet
        open={choiceOpen}
        onClose={() => setChoiceOpen(false)}
        orders={openOrders}
        busy={adding ? "add" : ordering ? "create" : null}
        onAdd={(id) => void handleAddToOrder(id)}
        onCreateNew={() => void handleCreateNewOrder()}
      />

      {/* Reference-photo capture gate (core/item_images) — opens the moment
          a photo-required option is picked (or an order CTA runs with an
          unsatisfied requirement). The option stays UNSELECTED until the
          stash meets min; closing below min is a plain cancel. */}
      {photoGate && (
        <PhotoGateSheet
          req={photoGate}
          photos={photoStash[photoGate.key] ?? []}
          onAdd={(files) => stashPhotos(photoGate.key, files)}
          onRemove={(url) => unstashPhoto(photoGate.key, url)}
          onCancel={() => setPhotoGate(null)}
          onUse={() => {
            const run = photoGate.onUse;
            setPhotoGate(null);
            run();
          }}
        />
      )}
    </div>
  );
}


// ─── Helpers ─────────────────────────────────────────────────────────────

/**
 * Price tag for an option card: "+ ₹200" when the choice adds to the base
 * price. Free / unpriced options render no tag at all.
 */
function OptionPrice({ price }: { price: number | undefined }) {
  if (!(price ?? 0)) return null;
  return (
    <span className="shrink-0 font-mono text-[11px] font-semibold leading-tight tracking-wide text-accent-text">
      {`+ ${formatPrice(price!)}`}
    </span>
  );
}

/**
 * Bottom sheet opened from the running-total bar — the full additive
 * breakdown behind the estimate: base + one line per priced selection.
 */
function PriceBreakdownSheet({
  open,
  onClose,
  garmentName,
  base,
  lines,
  total,
}: {
  open: boolean;
  onClose: () => void;
  /** Catalog name of the garment — names the base price line. */
  garmentName: string;
  base: number;
  lines: MyodPriceLine[];
  total: number;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title={strings.myod.priceSheetTitle}>
      <div className="flex flex-col gap-3 pb-8 pt-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-body text-ink-navy">
            {strings.myod.priceBaseLine(garmentName || "garment")}
          </span>
          <span className="font-mono text-body font-semibold text-ink-navy">
            {formatPrice(base)}
          </span>
        </div>
        {lines.map((line, i) => (
          <div key={`${line.label}-${i}`} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-body text-ink-navy">{line.label}</span>
            <span className="shrink-0 font-mono text-body font-semibold text-accent-text">
              {`+ ${formatPrice(line.amount)}`}
            </span>
          </div>
        ))}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-hairline pt-3">
          <span className="font-heading text-h3 text-ink-navy">{strings.myod.estTotal}</span>
          <span className="font-heading text-h3 font-semibold text-ink-navy">
            {formatPrice(total)}
          </span>
        </div>
        <p className="text-caption leading-snug text-muted">{strings.myod.priceSheetNote}</p>
      </div>
    </BottomSheet>
  );
}

/**
 * Seed the extras ("Fit, details & add-ons") rows with CATALOG defaults only —
 * nothing arbitrary:
 *  - Fit components (blouse length, shoulder, …) always resolve to their
 *    default_variation_id, exactly like the critical steps do implicitly.
 *  - An add-on is included ONLY when the catalog sets is_default_on — anything
 *    else stays opt-in. A default-on toggle starts ON; a default-on choice
 *    selects its default variation, falling back to the first variation when
 *    admin hasn't named one (being ON requires a concrete pick).
 */
export function extrasDefaults(steps: DesignStep[]): Selections {
  const out: Selections = {};
  for (const step of steps) {
    if (!step.isExtras) continue;
    for (const c of step.components) {
      if (c.section === "Add-ons") {
        if (!c.defaultOn) continue;
        if (c.kind === "toggle" || c.options.length === 0) {
          out[c.id] = { variationId: "__toggle_on__" };
          continue;
        }
        const def = c.defaultOptionId ?? c.options[0]?.id;
        if (!def) continue;
        const opt = c.options.find((o) => o.id === def);
        out[c.id] = {
          variationId: def,
          variationTypeId: opt?.defaultSubOptionId ?? opt?.subOptions?.[0]?.id,
        };
        continue;
      }
      const def = c.defaultOptionId;
      if (!def) continue;
      const opt = c.options.find((o) => o.id === def);
      out[c.id] = {
        variationId: def,
        variationTypeId: opt?.defaultSubOptionId ?? opt?.subOptions?.[0]?.id,
      };
    }
  }
  return out;
}

/* ============================================================ */
/*  AI render gallery (single 3-view sheet)                     */
/* ============================================================ */

// Merge fresh streamed render(s) into the state. The single-sheet render
// streams exactly one entry, but the shape stays a list so a sheet already
// on screen survives a failed refinement.
function mergeRenderViews(
  prev: MyodRenderView[],
  next: MyodRenderView[],
): MyodRenderView[] {
  const by = new Map(prev.map((v) => [v.view, v]));
  for (const v of next) by.set(v.view, v);
  return [...by.values()].filter((v) => v.url);
}

/**
 * Full-page takeover shown once the user taps "Generate Blouse": the
 * finished blouse as ONE wide render — a single 21:9 image showing the
 * front, back and side views side by side; tapping it opens fullscreen.
 * Covers the whole viewport — the configurator stays mounted underneath so
 * "Keep editing" drops straight back into the flow with all state and
 * scroll position intact. While rendering: a branded skeleton. On failure:
 * an inline error with Retry (re-runs the render from the stored inputs —
 * no need to redo the SVG generate pass).
 */
function CompletionPage({
  garmentName,
  views,
  phase,
  errorMessage,
  total,
  orderBusy,
  orderError,
  onCompleteOrder,
  onRetry,
  onKeepEditing,
  onRegenerate,
}: {
  /** Catalog name of the garment being previewed — names every string. */
  garmentName: string;
  views: MyodRenderView[];
  phase: "idle" | "rendering" | "done" | "error";
  /** Server-supplied reason (e.g. quota 503) — shown instead of the generic line. */
  errorMessage?: string | null;
  /** Running total carried from the wizard (base + selections). */
  total: number;
  /** Complete Order: creation in flight (spinner) / failure reason. */
  orderBusy?: boolean;
  orderError?: string | null;
  onCompleteOrder: () => void;
  onRetry: () => void;
  onKeepEditing: () => void;
  onRegenerate: () => void;
}) {
  // Fullscreen viewer for the sheet.
  const [lightbox, setLightbox] = useState(false);
  const sheet = views.find((v) => v.url) ?? null;
  const busy = phase === "rendering";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="fixed inset-x-0 inset-y-0 z-40 mx-auto w-full max-w-column flex flex-col bg-warm-sand">
      {/* Slim navy header, same shape as the /myod page header */}
      <header className="relative flex flex-none flex-col justify-end overflow-hidden bg-ink-navy text-chalk-white">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full opacity-20 blur-md"
          style={{ background: "var(--tape-gradient)" }}
        />
        <div className="relative z-10 flex items-center gap-3 px-4 py-2.5">
          {/* Keep editing — top-left circular arrow, same position/shape as
              the back button on the other /app pages. Drops back into the
              configurator with all state and scroll intact. */}
          <button
            type="button"
            onClick={onKeepEditing}
            aria-label="Keep editing"
            className="flex h-11 w-11 flex-none items-center justify-center rounded-pill text-chalk-white transition-all ease-brand hover:bg-white/10 active:scale-95 active:bg-white/20"
          >
            <ArrowLeft size={18} />
          </button>
          <span
            aria-hidden
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-chalk-white shadow-[0_1px_2px_rgba(208,96,16,0.3)]"
            style={{ backgroundImage: "var(--tape-gradient)" }}
          >
            <Check size={20} />
          </span>
          <div className="min-w-0">
            <span className="font-mono text-eyebrow font-medium uppercase tracking-[0.18em] text-chalk-white/80">
              MYOD
            </span>
            <h1 className="truncate font-heading text-h3 font-semibold leading-tight text-chalk-white">
              {strings.myod.finalTitle(garmentName || "garment")}
            </h1>
          </div>
        </div>
        {/* Tape-gradient seam (Brand Book §6) */}
        <div
          aria-hidden
          className="lp-tape-strip absolute inset-x-0 bottom-0 z-10"
        />
      </header>

      {/* The render — one wide sheet with all three views, so the layout
          never jumps: it flexes to fill the space between the header and
          the bottom bar, tap opens it fullscreen. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex min-h-0 w-full flex-1 flex-col gap-3 px-4 pb-6 pt-4">
          <p className="text-center text-caption leading-snug text-muted">
            {strings.myod.renderViewsCaption(garmentName || "garment")}
          </p>
          {/* The AI render is a visual estimate — the stitched garment
              follows the recorded selections, not the image itself. */}
          <div className="flex w-full items-start gap-2 rounded-card border border-warning-border bg-warning-bg px-3 py-2 text-left">
            <Sparkles size={14} className="mt-0.5 flex-none text-warning" />
            <p className="text-caption leading-snug text-warning-text">
              {strings.myod.finalIndicativeNote(garmentName || "garment")}
            </p>
          </div>
          {phase === "error" ? (
            <div className="flex w-full items-center justify-between gap-2 rounded-card border border-error-border bg-error-bg px-3 py-2 text-left">
              <p className="text-caption text-error-text">
                {errorMessage || strings.myod.renderFailed}
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="shrink-0 rounded-pill border border-error-border bg-chalk-white px-3 py-1 text-[12px] font-semibold text-error-text transition-all active:scale-[0.97]"
              >
                {strings.myod.renderRetry}
              </button>
            </div>
          ) : (
            <div className="flex min-h-[160px] flex-1 items-center justify-center">
              <div
                className="relative aspect-[21/9] w-full touch-pan-y select-none overflow-hidden rounded-card bg-mist-navy shadow-card"
                role={sheet ? undefined : "status"}
              >
                {sheet ? (
                  <button
                    type="button"
                    onClick={() => setLightbox(true)}
                    aria-label="Open the render full size"
                    className="absolute inset-0 h-full w-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sheet.url}
                      alt={`Front, back and side views of the ${garmentName || "garment"}`}
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  </button>
                ) : phase === "done" ? (
                  // The render finished but no sheet landed — offer a retry.
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4">
                    <span className="text-center text-caption font-medium text-muted">
                      {strings.myod.renderMissed}
                    </span>
                    <button
                      type="button"
                      onClick={onRetry}
                      disabled={busy}
                      className="rounded-pill border border-hairline-strong bg-chalk-white px-4 py-1.5 text-[12px] font-semibold text-ink-navy transition-all active:scale-[0.97] disabled:opacity-60"
                    >
                      {strings.myod.renderRetry}
                    </button>
                  </div>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2">
                    <BrandSpinner size={22} />
                    <span className="text-caption text-muted">
                      {strings.myod.renderLoading(garmentName || "garment")}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sticky order actions — Complete Order creates the pending order
          (selections + render as inspiration images) and hands off to the
          /app order page for booking; Regenerate opens the refinement sheet
          (comment + previous sheet fed back to the model). */}
      <div className="flex-none border-t border-hairline bg-chalk-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm">
        <div className="flex w-full flex-col gap-2 px-4 py-3">
          {orderError && (
            <p className="rounded-card border border-error-border bg-error-bg px-3 py-2 text-caption text-error-text">
              {orderError}
            </p>
          )}
          <div className="flex items-baseline justify-between px-1">
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
              {strings.myod.estTotal}
            </span>
            <span className="font-heading text-h3 font-semibold leading-none text-ink-navy">
              {formatPrice(total)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRegenerate}
              disabled={busy || orderBusy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-pill border border-hairline-strong bg-chalk-white px-2 text-caption font-semibold text-ink-navy transition-all ease-brand active:scale-[0.98] active:border-navy-interactive disabled:opacity-60"
            >
              {busy ? <BrandSpinner size={16} /> : <Sparkles size={16} />}
              {strings.myod.regenerate}
            </button>
            <button
              type="button"
              onClick={onCompleteOrder}
              disabled={orderBusy || busy || views.length === 0}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-pill px-2 text-caption font-semibold text-chalk-white shadow-brand transition-all ease-brand active:scale-[0.98] disabled:opacity-60"
              style={{ backgroundImage: "var(--tape-gradient)" }}
            >
              {orderBusy && <BrandSpinner size={16} />}
              {orderBusy ? "Creating order…" : strings.myod.completeOrder}
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen render viewer */}
      {lightbox && sheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Render, full size"
          className="fixed inset-0 z-50 flex flex-col bg-ink-navy"
        >
          <div className="flex flex-none items-center justify-end px-4 py-3">
            <button
              type="button"
              onClick={() => setLightbox(false)}
              aria-label="Close full size view"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-chalk-white transition-all ease-brand active:scale-95 active:bg-white/20"
            >
              <Close size={18} />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={sheet.url}
              alt={`Front, back and side views of the ${garmentName || "garment"}, full size`}
              className="max-h-full max-w-full rounded-card object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Regenerate sheet — the completion view's "Regenerate" flow. Collects an
 * optional comment, shows the renders being refined, and re-runs the render
 * with the previous images + comment fed back to the model as references.
 */
function RegenerateSheet({
  open,
  busy,
  previews,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  previews: MyodRenderView[];
  onClose: () => void;
  onConfirm: (comment: string) => void;
}) {
  const [comment, setComment] = useState("");
  // Start fresh each time the sheet opens.
  useEffect(() => {
    if (open) setComment("");
  }, [open]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={strings.myod.regenTitle}
      footer={
        <button
          type="button"
          disabled={busy}
          onClick={() => onConfirm(comment.trim())}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-pill text-body font-semibold text-chalk-white shadow-brand transition-all ease-brand active:scale-[0.98] disabled:opacity-60"
          style={{ backgroundImage: "var(--tape-gradient)" }}
        >
          {busy ? <BrandSpinner size={18} /> : <Sparkles size={18} />}
          {strings.myod.regenCta}
        </button>
      }
    >
      <div className="flex flex-col gap-3 pb-4">
        {previews.length > 0 && (
          <div className="flex flex-col gap-2">
            {previews.map((v) => (
              <div
                key={v.view}
                className="relative aspect-[21/9] overflow-hidden rounded-card bg-mist-navy"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={v.url}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
            ))}
          </div>
        )}
        <p className="text-caption leading-snug text-muted">
          {strings.myod.regenBody}
        </p>
        {/* Regen redraws photos only — the design itself is locked here;
            the editing flow (Keep editing) is where selections change. */}
        <div className="flex items-start gap-2 rounded-card border border-hairline-strong bg-warm-sand px-3 py-2.5">
          <Pencil size={14} className="mt-0.5 flex-none text-ink-navy" />
          <p className="text-caption leading-snug text-ink">
            {strings.myod.regenNote}
          </p>
        </div>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder={strings.myod.regenPlaceholder}
          className="w-full resize-none rounded-card border border-hairline-strong bg-chalk-white px-3 py-2.5 text-body text-ink-navy placeholder:text-muted focus:border-navy-interactive focus:outline-none"
        />
      </div>
    </BottomSheet>
  );
}

/* ============================================================ */
/*  Step option cards (same as before)                         */
/* ============================================================ */

// Also mounted by the style-captain walk-in configurator — same step-by-step
// photo cards, different save machinery behind them.
export function StepCards({
  step,
  selections,
  disabled,
  generating,
  onBack,
  onSelect,
  photoGuardFor,
  stashedPhotosFor,
  estimateTotal,
}: {
  step: DesignStep;
  selections: Selections;
  disabled: boolean;
  generating: boolean;
  onBack?: () => void;
  /** Garment total if a picker's draft were confirmed (live estimate in
   *  multi pickers' footers). */
  estimateTotal?: (
    componentId: string,
    draft: ComponentSelection | null,
  ) => number;
  onSelect: (componentId: string, sel: ComponentSelection | null) => void;
  /** Tap-time reference-photo guard for pickers that hold a local draft
   *  (extras). Returns true when a gate took over; `adopt` is invoked by the
   *  gate once photos are satisfied. */
  photoGuardFor?: (
    componentId: string,
  ) => (
    sel: ComponentSelection,
    adopt: (sel: ComponentSelection) => void,
  ) => boolean;
  /** Stashed reference-photo preview URLs for a component's option —
   *  rendered as small thumbnails under the option card. */
  stashedPhotosFor?: (componentId: string, optionId: string) => string[];
}) {
  return (
    <div>
      {/* Step title/counter/eyebrow live in the host header (onStepChange);
          only the standalone page's in-flow Back pill remains here. */}
      {onBack && (
        <div className="mb-3 px-1">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 rounded-pill border border-hairline bg-chalk-white px-2.5 py-1 text-caption font-medium text-navy-interactive shadow-card transition-all ease-brand active:scale-[0.97] active:border-navy-interactive"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
        </div>
      )}

      {step.isExtras ? (
        <ExtrasList
          step={step}
          selections={selections}
          disabled={disabled}
          generating={generating}
          onSelect={onSelect}
          photoGuardFor={photoGuardFor}
          stashedPhotosFor={stashedPhotosFor}
          estimateTotal={estimateTotal}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {step.components.map((comp) => (
            <ComponentCards
              key={comp.id}
              component={comp}
              showLabel={step.components.length > 1}
              selection={selections[comp.id]}
              disabled={disabled}
              generating={generating}
              onSelect={(sel) => onSelect(comp.id, sel)}
              stashedPhotosFor={
                stashedPhotosFor
                  ? (optionId: string) => stashedPhotosFor(comp.id, optionId)
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

// (ExtrasList, ComponentCards, ToggleCard, ChoiceCard — same as the existing
//  implementations. Importing them here would bloat the file; keeping inline.)

function ExtrasList({
  step,
  selections,
  disabled,
  generating,
  onSelect,
  photoGuardFor,
  stashedPhotosFor,
  estimateTotal,
}: {
  step: DesignStep;
  selections: Selections;
  disabled: boolean;
  generating: boolean;
  /** Garment total if a picker's draft were confirmed (live estimate in
   *  multi pickers' footers). */
  estimateTotal?: (
    componentId: string,
    draft: ComponentSelection | null,
  ) => number;
  onSelect: (componentId: string, sel: ComponentSelection | null) => void;
  photoGuardFor?: (
    componentId: string,
  ) => (
    sel: ComponentSelection,
    adopt: (sel: ComponentSelection) => void,
  ) => boolean;
  /** Stashed reference-photo preview URLs for a component's option —
   *  rendered as small thumbnails under the option card. */
  stashedPhotosFor?: (componentId: string, optionId: string) => string[];
}) {
  // Which component's picker sheet is open (null = closed).
  const [openCompId, setOpenCompId] = useState<string | null>(null);

  // Group by section, preserving order of first appearance.
  const sections: { name: string; components: StepComponent[] }[] = [];
  for (const comp of step.components) {
    const name = comp.section ?? "Details";
    const existing = sections.find((s) => s.name === name);
    if (existing) existing.components.push(comp);
    else sections.push({ name, components: [comp] });
  }

  const openComp = step.components.find((c) => c.id === openCompId) ?? null;

  return (
    <>
      <div className="flex flex-col gap-6">
        {sections.map((sec) => (
          <section key={sec.name} className="flex flex-col gap-2.5">
            <ExtrasSectionHeader name={sec.name} />
            {sec.components.map((comp) => (
              <ExtrasRow
                key={comp.id}
                component={comp}
                selection={selections[comp.id]}
                disabled={disabled}
                onOpen={() => setOpenCompId(comp.id)}
                onClear={(e) => {
                  e.stopPropagation();
                  onSelect(comp.id, null);
                }}
              />
            ))}
          </section>
        ))}
      </div>

      <BottomSheet
        open={!!openComp}
        onClose={() => setOpenCompId(null)}
        title={openComp?.label ?? ""}
      >
        {openComp && (
          <ExtrasPicker
            key={openComp.id}
            component={openComp}
            initialSelection={selections[openComp.id]}
            disabled={disabled}
            generating={generating}
            photoGuard={photoGuardFor?.(openComp.id)}
            stashedPhotosFor={
              stashedPhotosFor
                ? (optionId: string) => stashedPhotosFor(openComp.id, optionId)
                : undefined
            }
            estimateTotal={
              estimateTotal
                ? (draft) => estimateTotal(openComp.id, draft)
                : undefined
            }
            onConfirm={(sel) => {
              onSelect(openComp.id, sel);
              setOpenCompId(null);
            }}
          />
        )}
      </BottomSheet>
    </>
  );
}

// Branded section header: rivet dot + mono eyebrow + tick divider (Brand Book §6/§8).
function ExtrasSectionHeader({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden
        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-draep-orange shadow-[0_0_0_2px_rgba(248,144,16,0.22)]"
      />
      <span className="font-mono text-eyebrow font-medium uppercase tracking-[0.18em] text-accent-text">
        {name}
      </span>
      <span className="tick-divider flex-1" aria-hidden />
    </div>
  );
}

/**
 * A single opt-in row on the extras page. Shows a thumbnail of the current
 * selection (if any), the label, the chosen value, and a chevron. Tapping the
 * whole row opens the bottom-sheet picker. Tapping the small ✕ clears it.
 *
 * Every row is opt-in: nothing shows a "selected" state unless the user has
 * actively chosen it (defaults seeded into selections are hidden by the caller
 * — see MyodSheet which only treats explicit selections as set).
 */
function ExtrasRow({
  component,
  selection,
  disabled,
  onOpen,
  onClear,
}: {
  component: StepComponent;
  selection: ComponentSelection | undefined;
  disabled: boolean;
  onOpen: () => void;
  onClear: (e: React.MouseEvent) => void;
}) {
  const isSet = !!selection;
  const chosenOpt = component.options.find(
    (o) => o.id === selection?.variationId,
  );
  const chosenSub = chosenOpt?.subOptions?.find(
    (s) => s.id === selection?.variationTypeId,
  );
  // Show a preview image even when unset: the chosen option's asset if set,
  // otherwise the first option's asset, otherwise the component/add-on's own
  // asset — bool add-ons have no options, so their image lives there.
  const thumbUrl =
    chosenOpt?.assetUrl ?? component.options[0]?.assetUrl ?? component.assetUrl;
  // Multi-spot add-on: name every spot's combination, "first +N more".
  const pickOpts = (selection?.picks ?? [])
    .map((p) => component.options.find((o) => o.id === p.variationId))
    .filter(Boolean) as StepOption[];
  // Multi-area item (Jeans alteration → Length + Waist): name every area.
  const multiText = isComponentMulti(component)
    ? multiPickSummary(component, selection)
    : pickOpts.length > 1
      ? `${pickOpts[0].label} +${pickOpts.length - 1} more`
      : (pickOpts[0]?.label ?? "");
  const valueText = !isSet
    ? "Optional"
    : component.kind === "toggle"
      ? "On"
      : pickOpts.length > 0
        ? multiText
        : chosenOpt
          ? chosenSub
            ? `${chosenOpt.label} · ${chosenSub.label}`
            : chosenOpt.label
          : "Optional";
  // Placement suffix only when the value text doesn't already end with it
  // (Piping's variation labels ARE placements — "Front · Front" is noise).
  const placeText =
    selection?.placement &&
    !valueText
      .toLowerCase()
      .endsWith(placementLabel(selection.placement).toLowerCase())
      ? placementLabel(selection.placement)
      : null;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onOpen}
      className={
        "group flex w-full items-center gap-3 rounded-card border bg-chalk-white p-2.5 text-left shadow-card transition-all ease-brand active:scale-[0.99] disabled:opacity-50 " +
        (isSet
          ? "border-accent-text/40"
          : "border-hairline active:border-navy-interactive active:shadow-brand")
      }
    >
      {/* Thumbnail / placeholder */}
      <div className="relative aspect-square w-12 shrink-0 overflow-hidden rounded-card bg-mist-navy">
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            {component.kind === "toggle" ? (
              <Plus size={18} className="text-navy-interactive/40" />
            ) : (
              <span className="font-heading text-h3 font-bold text-navy-interactive/25">
                {component.label.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Label + value */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold leading-tight text-ink-navy">
          {component.label}
          {/* Reference-photo requirement (core/item_images) on the chosen
              option (or the toggle add-on itself) — visible before payment. */}
          {((chosenOpt?.minImages ?? component.minImages ?? 0) > 0) && (
            <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-amber-800 ring-1 ring-amber-300">
              📷 {chosenOpt?.minImages ?? component.minImages}
            </span>
          )}
        </span>
        <span
          className={
            "truncate text-caption leading-snug " +
            (isSet ? "text-accent-text" : "text-muted")
          }
        >
          {valueText}
          {placeText ? ` · ${placeText}` : ""}
        </span>
      </div>

      {/* Clear (only when set) */}
      {isSet && (
        <span
          role="button"
          tabIndex={0}
          onClick={onClear}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onClear(e as unknown as React.MouseEvent);
            }
          }}
          aria-label={`Clear ${component.label}`}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted transition-all ease-brand active:scale-90 active:bg-mist-navy active:text-ink-navy"
        >
          <Close size={14} />
        </span>
      )}

      {/* What this selection adds to the total (omitted when it adds nothing) */}
      {isSet && selectionAmount(component, selection) > 0 && (
        <span className="shrink-0 font-mono text-caption font-semibold leading-tight text-accent-text">
          + {formatPrice(selectionAmount(component, selection))}
        </span>
      )}

      <ChevronRight
        size={18}
        className={
          "shrink-0 transition-transform " +
          (isSet ? "text-accent-text" : "text-muted")
        }
      />
    </button>
  );
}

/**
 * Rotating loader used in card corners while the AI renders a selection.
 * Framer-driven rotation with a tapered tape-colored arc — reads clearly as
 * a spinner at small sizes and keeps spinning even under CSS motion overrides.
 */
function BrandSpinner({ size = 16 }: { size?: number }) {
  return (
    <motion.span
      aria-hidden
      className="myod-brand-spinner inline-block rounded-full"
      style={{
        width: size,
        height: size,
        background:
          "conic-gradient(from 0deg, rgba(248,144,16,0) 0deg, #F89010 230deg, #D06010 360deg)",
        WebkitMask:
          "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px))",
        mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px))",
      }}
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, ease: "linear", duration: 0.7 }}
    />
  );
}

/**
 * Variation-type picker (variation_types — e.g. Strappy → Broad /
 * Thin-round). Opens as its own bottom sheet above whatever picker is
 * currently open (it renders fixed at the same z-50, later in the DOM, so
 * it stacks on top) and lays the types out as a 2-column grid of image
 * cards — photo, label, short description — mirroring the variation cards
 * it drills into. Picking a type fires onPick and the sheet closes;
 * dismissing picks nothing.
 */
function TypeSheet({
  variationLabel,
  subs,
  selectedId,
  disabled,
  onPick,
  onClose,
}: {
  variationLabel: string;
  subs: NonNullable<StepOption["subOptions"]>;
  selectedId: string | undefined;
  disabled?: boolean;
  onPick: (subId: string) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet open onClose={onClose} title={`Choose ${variationLabel} type`}>
      <div className="grid grid-cols-2 gap-2 pb-4">
        {subs.map((sub) => {
          const selected = sub.id === selectedId;
          return (
            <button
              key={sub.id}
              type="button"
              disabled={disabled}
              onClick={() => onPick(sub.id)}
              className={
                "group/sub flex flex-col overflow-hidden rounded-card border text-left transition-all ease-brand active:scale-[0.98] disabled:opacity-50 " +
                (selected
                  ? "border-accent-text bg-chalk-white shadow-card"
                  : "border-hairline bg-chalk-white active:border-navy-interactive")
              }
            >
              <div className="relative aspect-square w-full bg-mist-navy">
                {sub.assetUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sub.assetUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <span className="font-heading text-h2 font-bold text-navy-interactive/25">
                      {sub.label.charAt(0).toUpperCase()}
                    </span>
                  </div>
                )}
                {selected && (
                  <span
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-chalk-white shadow-[0_1px_2px_rgba(208,96,16,0.3)]"
                    style={{ backgroundImage: "var(--tape-gradient)" }}
                  >
                    <Check size={12} />
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-0.5 px-2 py-1.5">
                <span className="flex items-baseline justify-between gap-1.5 text-caption font-semibold leading-tight text-ink-navy">
                  <span className="min-w-0 truncate">{sub.label}</span>
                  <OptionPrice price={sub.price} />
                </span>
                {sub.description && (
                  <span className="line-clamp-2 text-[11px] leading-snug text-muted">
                    {sub.description}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}

/**
 * One value card in the axis wizard's 2-column grid: an image previewing the
 * variation the picks so far + this value resolve to, falling back to the
 * add-on's own asset while the catalog has no per-variation images (monogram
 * only if even that is missing), and a label. The selection indicator follows
 * the axis semantics: multi (placement) → check badge on picked values;
 * single-select axes → radio ring, shown on every card. No resolving
 * variation → the card disables (combination doesn't exist).
 */
function AxisValueCard({
  value,
  option,
  selected,
  sub,
  disabled,
  multi,
  fallbackUrl,
  onClick,
}: {
  value: string;
  option: StepOption | undefined;
  selected: boolean;
  /** Secondary line under the name — e.g. a configured spot's combo. */
  sub?: string;
  disabled?: boolean;
  multi?: boolean;
  fallbackUrl?: string;
  onClick: () => void;
}) {
  const img = option?.assetUrl ?? fallbackUrl;
  return (
    <button
      type="button"
      disabled={disabled || !option}
      onClick={onClick}
      className={
        "group/axis flex flex-col overflow-hidden rounded-card border text-left transition-all ease-brand active:scale-[0.98] disabled:opacity-40 " +
        (selected
          ? "border-accent-text bg-chalk-white shadow-card"
          : "border-hairline bg-chalk-white active:border-navy-interactive")
      }
    >
      <div className="relative h-28 w-full bg-mist-navy">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <span className="font-heading text-h2 font-bold text-navy-interactive/25">
              {value.charAt(0).toUpperCase()}
            </span>
          </div>
        )}
        {multi ? (
          selected && (
            <span
              className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-chalk-white shadow-[0_1px_2px_rgba(208,96,16,0.3)]"
              style={{ backgroundImage: "var(--tape-gradient)" }}
            >
              <Check size={12} />
            </span>
          )
        ) : (
          <span
            className={
              "absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 bg-chalk-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.15)] " +
              (selected ? "border-accent-text" : "border-navy-interactive/30")
            }
          >
            {selected && (
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundImage: "var(--tape-gradient)" }}
              />
            )}
          </span>
        )}
      </div>
      <div className="px-2 py-1.5">
        <span className="flex items-baseline justify-between gap-1.5 text-caption font-semibold leading-tight text-ink-navy">
          <span className="min-w-0 truncate">
            {value.charAt(0).toUpperCase() + value.slice(1)}
          </span>
          <OptionPrice price={option?.price} />
        </span>
        {sub && (
          <span className="mt-0.5 block truncate text-[10px] font-medium leading-tight text-muted">
            {sub}
          </span>
        )}
      </div>
    </button>
  );
}

/**
 * A stacked step sheet of the add-on axis wizard (ExtrasPicker): every axis
 * after the first — e.g. Shape, then Size — gets its own sheet with a preview
 * of what the picks so far resolve to and a 2-column grid of that axis's
 * value cards. Tapping a value reports to onPick (the picker advances to the
 * next axis or, on the last axis, finishes the run); ✕ goes back one step.
 * When supplied, `onRemove` (per-spot runs' first sheet) drops the placement
 * being configured and returns to the placement view.
 */
function AxisStepSheet({
  axisLabel,
  stepNumber,
  stepCount,
  cards,
  previewOption,
  caption,
  disabled,
  fallbackUrl,
  onPick,
  onBack,
  onRemove,
}: {
  axisLabel: string;
  stepNumber: number;
  stepCount: number;
  cards: { value: string; selected: boolean; option: StepOption | undefined }[];
  previewOption: StepOption | undefined;
  caption: string;
  disabled?: boolean;
  fallbackUrl?: string;
  onPick: (value: string) => void;
  onBack: () => void;
  onRemove?: () => void;
}) {
  return (
    <BottomSheet open onClose={onBack} title={axisLabel}>
      <div className="flex flex-col gap-4 pb-2">
        <span className="eyebrow">
          Step {stepNumber} of {stepCount}
        </span>
        <div className="flex flex-col items-center gap-1.5">
          <div className="relative flex aspect-[4/3] w-full max-w-[200px] items-center justify-center overflow-hidden rounded-card bg-mist-navy">
            {(previewOption?.assetUrl ?? fallbackUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewOption?.assetUrl ?? fallbackUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-heading text-h1 font-bold text-navy-interactive/25">
                {(previewOption?.label ?? axisLabel).charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <span className="text-caption font-medium text-muted">{caption}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {cards.map((c) => (
            <AxisValueCard
              key={c.value}
              value={c.value}
              option={c.option}
              selected={c.selected}
              disabled={disabled}
              fallbackUrl={fallbackUrl}
              onClick={() => onPick(c.value)}
            />
          ))}
        </div>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            disabled={disabled}
            className="self-center pt-1 text-caption font-medium text-accent-text underline underline-offset-2 disabled:opacity-50"
          >
            Remove this placement
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

/**
 * The picker that lives inside the bottom sheet. Holds a LOCAL draft of the
 * selection (variation + sub-type + placement) so the user can set multiple
 * axes before committing. Modes by component shape: bool add-ons (enable +
 * place), axis-wizard add-ons (varying across 2+ axes — a step-by-step sheet
 * per axis in the order Where → Style → Type → Shape → Size → Color, only
 * the axes that actually vary; with a Where axis it's a loop — tapping a
 * placement immediately opens that spot's OWN run of the remaining axes
 * until Save commits one pick per configured spot; without one the axes
 * share a single run whose last tap commits), placement-flat add-ons (every
 * option IS a spot — cards toggle multi-select, one pick per spot), and
 * everything else (image card per variation, with a type sheet for typed
 * ones).
 * Nothing is applied to the live design until the wizard/Confirm commits —
 * `onConfirm` fires once and the sheet closes.
 */
function ExtrasPicker({
  component,
  initialSelection,
  disabled,
  generating,
  photoGuard,
  stashedPhotosFor,
  estimateTotal,
  onConfirm,
}: {
  component: StepComponent;
  initialSelection: ComponentSelection | undefined;
  disabled: boolean;
  generating?: boolean;
  /** Garment total if this draft were confirmed (multi pickers show it
   *  live in the footer as "Estimated total"). */
  estimateTotal?: (draft: ComponentSelection | null) => number;
  /** Stashed reference-photo preview URLs for an option of this add-on. */
  stashedPhotosFor?: (optionId: string) => string[];
  /** Tap-time reference-photo gate (core/item_images): return true when the
   *  pick is being gated — `adopt` then runs after photos are satisfied. */
  photoGuard?: (
    sel: ComponentSelection,
    adopt: (sel: ComponentSelection) => void,
  ) => boolean;
  onConfirm: (sel: ComponentSelection | null) => void;
}) {
  // Draft state — seeded from the current selection, else the catalog default
  // (is_default_on + default variation). Mirrors extrasDefaults: a toggle
  // starts ON only when default-on; a choice starts pre-highlighted on its
  // default variation (first variation for a default-on add-on without one);
  // anything else starts unset.
  const isToggle =
    component.kind === "toggle" || component.options.length === 0;
  const hasPlacement =
    !!component.placements && component.placements.length > 0;

  // Variation axes drive the axis wizard: add-ons varying across 2+ axes
  // (with or without a leading Where axis) step through one sheet per axis.
  // Placement-only add-ons (Piping, Lace Border — each variation IS a spot
  // with nothing else to pick) fall through to the plain card list, as does
  // anything varying across 0–1 axes.
  const allAxes = component.kind !== "toggle" ? (component.axes ?? []) : [];
  const whereAxis = allAxes[0]?.key === "where" ? allAxes[0] : undefined;
  const spotValues = whereAxis
    ? whereAxis.values
    : (component.placements ?? []);
  const whereOf = (opt: StepOption | undefined): string | undefined => {
    if (!opt) return undefined;
    return (
      opt.axisValues?.where ??
      spotValues.find((w) => w.toLowerCase() === opt.label.toLowerCase()) ??
      (component.options.length === 1 ? spotValues[0] : undefined)
    );
  };
  const defaultOpt =
    component.options.find((o) => o.id === component.defaultOptionId) ??
    (component.defaultOn ? component.options[0] : undefined);

  // Placement-flat add-on (e.g. Piping, Lace Border): every option card IS a
  // spot and nothing else varies. The card list runs as toggleable
  // multi-select — one add-on can sit on several spots at once (one pick per
  // spot, priced per spot, like the axis wizard's Where step).
  const placementFlat =
    !isToggle &&
    allAxes.length < 2 &&
    component.options.length > 1 &&
    component.options.every((o) =>
      (component.placements ?? []).some(
        (p) => p.toLowerCase() === o.label.toLowerCase(),
      ),
    );

  // Multi-area choice component (selection_mode = multi, e.g. "Jeans
  // alteration" → Length + Waist): tapping an area adds it, tapping again
  // removes it; one exact alteration per area. Placement / axis / toggle
  // add-ons keep their own flows; single components are unchanged.
  const componentMulti = !placementFlat && isComponentMulti(component);

  const [draft, setDraft] = useState<ComponentSelection | null>(() => {
    // Multi: start from the saved picks only — never pre-pick a default.
    if (componentMulti) return selectionFromPicks(componentPicks(initialSelection));
    const base = initialSelection
      ? { ...initialSelection }
      : isToggle
        ? component.defaultOn
          ? hasPlacement
            ? {
                variationId: "__toggle_on__",
                placement: component.placements![0],
              }
            : { variationId: "__toggle_on__" }
          : null
        : defaultOpt
          ? {
              variationId: defaultOpt.id,
              variationTypeId: defaultOpt.defaultSubOptionId,
              ...(hasPlacement ? { placement: component.placements![0] } : {}),
            }
          : null;
    // Placement-flat: normalize a single-spot draft into a one-pick draft so
    // the card list can toggle spots uniformly through `picks`.
    if (!placementFlat || !base || base.picks?.length) return base;
    const spot = (component.placements ?? []).find(
      (p) =>
        p.toLowerCase() === (base.placement ?? "").toLowerCase() ||
        p.toLowerCase() ===
          (component.options.find((o) => o.id === base.variationId)?.label ??
            "").toLowerCase(),
    );
    return spot
      ? {
          variationId: base.variationId,
          picks: [{ variationId: base.variationId, placement: spot }],
        }
      : base;
  });

  // Variation whose type sheet is open (null = closed). Picking a type
  // writes it into the draft; dismissing keeps the draft untouched.
  const [typeOpt, setTypeOpt] = useState<StepOption | null>(null);

  // Axis-wizard step the picker is on (0 = this sheet's own content). Steps
  // ≥ 1 render as stacked sheets above, one axis each; ✕ on a step sheet
  // goes back one step.
  const [wizStep, setWizStep] = useState(0);

  // Per-axis picks for axis-wizard add-ons, seeded from the current
  // selection or the catalog default variation — not the first variation.
  const [axisSel, setAxisSel] = useState<Record<string, string>>(() => {
    const seed = component.options.find(
      (o) =>
        o.id === (initialSelection?.variationId ?? component.defaultOptionId),
    );
    return { ...(seed?.axisValues ?? {}) };
  });

  // Active placements for add-ons with a Where axis. Each selected spot gets
  // its OWN combination of the remaining axes (Front can be Round · Small
  // while Back is Drop · Medium). Seeded from the selection's picks, else its
  // single spot, else the catalog default's spot.
  const [spots, setSpots] = useState<string[]>(() => {
    if (!whereAxis) return [];
    if (initialSelection?.picks?.length)
      return initialSelection.picks
        .map((p) => p.placement)
        .filter((p): p is string => Boolean(p));
    const seedOpt = component.options.find(
      (o) =>
        o.id === (initialSelection?.variationId ?? component.defaultOptionId),
    );
    const w = whereOf(seedOpt);
    return w ? [w] : [];
  });

  // Per-spot axis selections for the Where-axis wizard: spot → {axisKey:
  // value}. A spot's run through the remaining axis sheets writes here; a
  // Save commits one pick per spot with a COMPLETE combo, each resolving to
  // that spot's own variation. Seeded from the current selection's picks.
  const [spotCombos, setSpotCombos] = useState<
    Record<string, Record<string, string>>
  >(() => {
    if (!whereAxis) return {};
    const rest = allAxes.slice(1);
    const seed: Record<string, Record<string, string>> = {};
    for (const p of initialSelection?.picks ?? []) {
      if (!p.placement) continue; // component picks carry no spot
      const o = component.options.find((op) => op.id === p.variationId);
      if (!o || whereOf(o) !== p.placement) continue;
      const combo: Record<string, string> = {};
      for (const a of rest) {
        const v = o.axisValues?.[a.key];
        if (v !== undefined) combo[a.key] = v;
      }
      seed[p.placement] = combo;
    }
    return seed;
  });

  // The spot whose axis sheets are open (Where-axis wizard). While set,
  // wizStep 1..restAxes.length indexes into restAxes for THIS spot; ✕ on the
  // first sheet returns to the placement view (any partial combo is kept for
  // the resume, but only complete combos are saved).
  const [configSpot, setConfigSpot] = useState<string | null>(null);

  // For toggle add-ons there are no option cards — the add-on's own asset
  // (when it has one) + enable/disable + place.
  if (isToggle) {
    const on = !!draft;
    const keepPlacement = draft?.placement ?? component.placements?.[0];
    return (
      <>
        <div className="flex flex-col gap-3 py-2">
          {component.assetUrl && (
            // Frame hugs the image (capped height, natural width, centered) —
            // addon assets are square, and a full-width cover strip crops them
            // to a sliver. Same treatment as the picker previews below.
            <div className="flex w-full justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={component.assetUrl}
                alt=""
                className="max-h-56 w-auto max-w-full rounded-card object-contain"
              />
            </div>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (on) {
                setDraft(null);
                return;
              }
              // Reference-photo gate fires the moment the add-on is enabled.
              const sel: ComponentSelection = {
                variationId: "__toggle_on__",
                placement: keepPlacement,
              };
              if (photoGuard?.(sel, (s) => setDraft(s))) return;
              setDraft(sel);
            }}
            className={
              "flex items-center justify-between gap-3 rounded-card border bg-chalk-white p-3 text-left shadow-card transition-all ease-brand active:scale-[0.99] disabled:opacity-50 " +
              (on ? "border-accent-text/40" : "border-hairline")
            }
          >
            <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2 text-body font-semibold text-ink-navy">
              <span className="min-w-0">
                {on ? "Enabled" : `Enable ${component.label}`}
              </span>
              <OptionPrice price={component.price} />
            </span>
            <span
              aria-hidden
              className="relative h-6 w-11 shrink-0 rounded-pill transition-colors ease-brand"
              style={
                on
                  ? { backgroundImage: "var(--tape-gradient)" }
                  : { backgroundColor: "var(--tape-silver)" }
              }
            >
              <span
                className={
                  "absolute top-0.5 h-5 w-5 rounded-full bg-chalk-white shadow transition-all ease-brand " +
                  (on ? "left-[22px]" : "left-0.5")
                }
              />
            </span>
          </button>
          {component.description && (
            <p className="px-1 text-caption leading-snug text-muted">
              {component.description}
            </p>
          )}
        </div>
        <PickerFooter
          canConfirm
          onConfirm={() => {
            // Airtight Done: a default-seeded draft can carry a photo
            // requirement nobody tapped — gate before committing.
            if (!draft) {
              onConfirm(null);
              return;
            }
            if (photoGuard?.(draft, (s) => onConfirm(s))) return;
            onConfirm(draft);
          }}
          confirmLabel={on ? strings.myod.done : "Skip"}
          placementProps={
            on && hasPlacement
              ? {
                  placements: component.placements!,
                  value: draft?.placement,
                  onSelect: (p: string) =>
                    setDraft((d) =>
                      d
                        ? { ...d, placement: p }
                        : { variationId: "__toggle_on__", placement: p },
                    ),
                  disabled,
                }
              : undefined
          }
        />
      </>
    );
  }

  // Axis wizard — any add-on varying across 2+ axes, with or without a
  // placement: a step-by-step sheet per axis in the order Where → Style →
  // Type → Shape → Size → Color, only the axes that actually vary. Step 0
  // renders in this sheet; each later axis opens its own sheet above.
  // With a Where axis it's a LOOP, not a batch: tapping a placement
  // immediately opens that spot's OWN run of the remaining axes (Front can be
  // Round · Small while Back is Drop · Medium); the run ends back at the
  // placement view, where Save commits one pick per configured spot. Without
  // one, the axes share a single run whose last tap commits.
  if (allAxes.length >= 2) {
    const hostAxis = allAxes[0];
    const whereStep = hostAxis.key === "where";
    const restAxes = whereAxis ? allAxes.slice(1) : allAxes;
    const stepAxis = whereAxis
      ? (restAxes[wizStep - 1] ?? hostAxis)
      : (allAxes[wizStep] ?? hostAxis);
    const capitalize = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
    const comboOf = (spot: string | null | undefined): Record<string, string> =>
      (spot && spotCombos[spot]) || {};
    const comboSummary = (combo: Record<string, string>) =>
      restAxes
        .map((a) => combo[a.key])
        .filter(Boolean)
        .map(capitalize)
        .join(" · ");
    const comboComplete = (spot: string) =>
      restAxes.every((a) => spotCombos[spot]?.[a.key] !== undefined);
    const configuredSpots = spots.filter(comboComplete);
    // The combo the open sheets constrain by: the configured spot's own picks,
    // or the shared single run when there's no Where axis. Axes not picked
    // yet don't constrain; `override` trials a value for one axis.
    const activeCombo = whereAxis ? comboOf(configSpot) : axisSel;
    const matchesCombo = (
      o: StepOption,
      combo: Record<string, string>,
      override?: [string, string],
    ) =>
      restAxes.every((a) => {
        const v = override?.[0] === a.key ? override[1] : combo[a.key];
        return v === undefined || o.axisValues?.[a.key] === v;
      });
    const matchesPartial = (o: StepOption, override?: [string, string]) =>
      matchesCombo(o, activeCombo, override);
    const atSpots = (o: StepOption) =>
      !whereAxis ||
      (configSpot
        ? whereOf(o) === configSpot
        : spots.some((w) => whereOf(o) === w));
    const cardsFor = (
      axis: StepAxis,
    ): { value: string; option: StepOption | undefined }[] =>
      axis.key === "where"
        ? axis.values.map((val) => ({
            value: val,
            option: component.options.find(
              (o) => whereOf(o) === val && matchesCombo(o, comboOf(val)),
            ),
          }))
        : axis.values.map((val) => ({
            value: val,
            option: component.options.find(
              (o) => matchesPartial(o, [axis.key, val]) && atSpots(o),
            ),
          }));
    const previewOpt = component.options.find(
      (o) => matchesPartial(o) && atSpots(o),
    );
    const partialSummary = whereAxis
      ? [
          configSpot
            ? capitalize(configSpot)
            : spots.length
              ? spots.map(capitalize).join(" + ")
              : "",
          configSpot ? comboSummary(comboOf(configSpot)) : "",
        ]
          .filter(Boolean)
          .join(" — ")
      : restAxes
          .map((a) => axisSel[a.key])
          .filter(Boolean)
          .map(capitalize)
          .join(" · ");
    // Start (or re-open) a spot's own run of the remaining axis sheets —
    // adds the spot to the selection if it's new.
    const openSpotConfig = (spot: string) => {
      setSpots((prev) => (prev.includes(spot) ? prev : [...prev, spot]));
      setConfigSpot(spot);
      setWizStep(1);
    };
    // Commit one pick per spot with a complete combo — each resolves to that
    // spot's own variation, so spots can carry different shapes/sizes.
    const commitSpots = () => {
      const picks: PlacementPick[] = [];
      for (const spot of configuredSpots) {
        const combo = spotCombos[spot];
        const o = component.options.find(
          (opt) =>
            whereOf(opt) === spot &&
            restAxes.every((a) => opt.axisValues?.[a.key] === combo[a.key]),
        );
        if (o) picks.push({ variationId: o.id, placement: spot });
      }
      if (!picks.length) return;
      const sel: ComponentSelection = {
        variationId: picks[0].variationId,
        picks,
      };
      // Every photo-required spot gets its own chained capture sheet before
      // the commit lands.
      if (photoGuard?.(sel, (s) => onConfirm(s))) return;
      onConfirm(sel);
    };
    // Drop a spot (and its combo) from the selection entirely.
    const removeSpot = (spot: string) => {
      setSpots((prev) => prev.filter((v) => v !== spot));
      setSpotCombos((prev) => {
        const next = { ...prev };
        delete next[spot];
        return next;
      });
      setConfigSpot(null);
      setWizStep(0);
    };
    const pickValue = (axis: StepAxis, value: string) => {
      if (whereAxis) {
        // Spot run: write into this spot's combo; the last axis lands back on
        // the placement view (Save / configure another spot).
        const spot = configSpot;
        if (!spot) return;
        setSpotCombos((prev) => ({
          ...prev,
          [spot]: { ...prev[spot], [axis.key]: value },
        }));
        if (wizStep >= restAxes.length) {
          setConfigSpot(null);
          setWizStep(0);
        } else {
          setWizStep(wizStep + 1);
        }
        return;
      }
      // Shared single run (no Where axis): the last tap commits — through
      // the photo gate when the resolved combination requires photos.
      const next = { ...axisSel, [axis.key]: value };
      setAxisSel(next);
      if (wizStep >= allAxes.length - 1) {
        const o = component.options.find((opt) =>
          allAxes.every((a) => opt.axisValues?.[a.key] === next[a.key]),
        );
        if (!o) return;
        const sel: ComponentSelection = { ...draft, variationId: o.id };
        if (photoGuard?.(sel, (s) => onConfirm(s))) return;
        onConfirm(sel);
      } else {
        setWizStep(wizStep + 1);
      }
    };
    return (
      <>
        <div className="flex flex-col gap-4 py-2">
          {(previewOpt?.assetUrl ?? component.assetUrl) && (
            <div className="flex w-full justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewOpt?.assetUrl ?? component.assetUrl}
                alt=""
                className="max-h-32 w-auto max-w-full rounded-card object-contain"
              />
            </div>
          )}
          {component.description && (
            <p className="px-1 text-caption leading-snug text-muted">
              {component.description}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <span className="eyebrow px-1">{hostAxis.label}</span>
            <div className="grid grid-cols-2 gap-2">
              {cardsFor(hostAxis).map(({ value, option }) => (
                <AxisValueCard
                  key={value}
                  value={value}
                  option={option}
                  selected={
                    whereStep
                      ? spots.includes(value)
                      : axisSel[hostAxis.key] === value
                  }
                  sub={
                    whereStep && comboComplete(value)
                      ? comboSummary(comboOf(value))
                      : undefined
                  }
                  disabled={disabled}
                  multi={whereStep}
                  fallbackUrl={component.assetUrl}
                  onClick={() => {
                    if (!whereStep) {
                      pickValue(hostAxis, value);
                      return;
                    }
                    // Loop, not a batch: tapping a placement immediately opens
                    // that spot's own axis run — adding it if new, editing if
                    // already configured.
                    openSpotConfig(value);
                  }}
                />
              ))}
            </div>
          </div>
        </div>
        {whereStep ? (
          <PickerFooter
            canConfirm={configuredSpots.length > 0}
            onConfirm={commitSpots}
            confirmLabel="Save"
          />
        ) : null}
        {wizStep >= 1 ? (
          <AxisStepSheet
            key={`${configSpot ?? "shared"}-${stepAxis.key}`}
            axisLabel={stepAxis.label}
            stepNumber={whereAxis ? wizStep : wizStep + 1}
            stepCount={whereAxis ? restAxes.length : allAxes.length}
            cards={cardsFor(stepAxis).map((c) => ({
              ...c,
              selected: activeCombo[stepAxis.key] === c.value,
            }))}
            previewOption={previewOpt}
            caption={partialSummary}
            disabled={disabled}
            fallbackUrl={component.assetUrl}
            onPick={(v) => pickValue(stepAxis, v)}
            onBack={() => {
              if (wizStep > 1) setWizStep(wizStep - 1);
              else {
                // ✕ on a spot's first sheet: back to the placement view
                // (a partial combo is kept but only completes on a full run).
                setConfigSpot(null);
                setWizStep(0);
              }
            }}
            onRemove={
              whereAxis && configSpot && wizStep === 1
                ? () => removeSpot(configSpot)
                : undefined
            }
          />
        ) : null}
      </>
    );
  }

  // Choice component (no placement, ≤1 varying axis): one image card per
  // variation + a type bottom-sheet for variations with types — the
  // Latkan-style list.
  const selectedId = draft?.variationId;
  // Multi: Done is always available — zero picks clears the item.
  const canConfirm = componentMulti || !!draft;
  const multiCount = componentMulti ? componentPicks(draft).length : 0;

  return (
    <>
      <div className="flex flex-col gap-2.5 py-2">
        {component.options.map((opt) => {
          const selected = placementFlat
            ? !!draft?.picks?.some((p) => p.variationId === opt.id)
            : componentMulti
              ? hasPick(draft, opt.id)
              : opt.id === selectedId;
          const chosenSub = opt.subOptions?.find(
            (s) =>
              s.id ===
              (componentMulti ? pickTypeId(draft, opt.id) : draft?.variationTypeId),
          );
          return (
            <div
              key={opt.id}
              className={
                "group relative flex w-full flex-row items-stretch overflow-hidden rounded-card border text-left transition-all ease-brand disabled:opacity-50 " +
                (selected
                  ? "border-accent-text bg-chalk-white shadow-card"
                  : "border-hairline bg-chalk-white shadow-card active:border-navy-interactive active:shadow-brand")
              }
            >
              {/* Tick on the picture's corner (left), never over the price. */}
              {selected && (
                <span aria-hidden className="absolute left-2 top-2 z-10">
                  {generating ? (
                    <BrandSpinner size={18} />
                  ) : (
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full text-chalk-white shadow-[0_1px_2px_rgba(208,96,16,0.3)]"
                      style={{ backgroundImage: "var(--tape-gradient)" }}
                    >
                      <Check size={12} />
                    </span>
                  )}
                </span>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  // Placement-flat: cards are spots — tapping toggles the
                  // spot in/out (multi-select; Confirm commits all picked
                  // spots, priced per spot).
                  if (placementFlat) {
                    const already = (draft?.picks ?? []).some(
                      (p) => p.variationId === opt.id,
                    );
                    if (already) {
                      // Removing a spot needs no photos.
                      setDraft((d) => {
                        const picks = (d?.picks ?? []).filter(
                          (p) => p.variationId !== opt.id,
                        );
                        return picks.length
                          ? { variationId: picks[0].variationId, picks }
                          : null;
                      });
                      return;
                    }
                    const spot = whereOf(opt) ?? opt.label;
                    const pick: PlacementPick = {
                      variationId: opt.id,
                      placement: spot,
                    };
                    const sel: ComponentSelection = {
                      variationId: opt.id,
                      picks: [...(draft?.picks ?? []), pick],
                    };
                    // Photo gate per newly-added spot (chained if the option
                    // itself carries a requirement); adopt appends the pick.
                    if (
                      photoGuard?.(sel, (s) =>
                        setDraft(s.picks?.length ? s : { variationId: opt.id }),
                      )
                    ) {
                      return;
                    }
                    setDraft(sel);
                    return;
                  }
                  // Multi-area: a picked area comes out on tap (the others
                  // stay); an unpicked one goes in — through its type
                  // sheet when it has exact alterations.
                  if (componentMulti) {
                    if (hasPick(draft, opt.id)) {
                      // Removing an area needs no photos.
                      setDraft((d) => removePick(d, opt.id));
                      return;
                    }
                    if (opt.subOptions?.length) {
                      setTypeOpt(opt);
                      return;
                    }
                    const sel = setPick(draft, opt.id);
                    if (photoGuard?.(sel, (s) => setDraft(s))) return;
                    setDraft(sel);
                    return;
                  }
                  // Variations with types (e.g. Shoulder → Strappy) drill
                  // into a type bottom-sheet instead of selecting outright.
                  if (opt.subOptions?.length) {
                    setTypeOpt(opt);
                    return;
                  }
                  const sel: ComponentSelection = {
                    variationId: opt.id,
                    // Placement-bearing flat add-ons (Piping): each card IS
                    // a placement, so sync it; others keep the seeded one.
                    placement:
                      component.placements?.find(
                        (p) => p.toLowerCase() === opt.label.toLowerCase(),
                      ) ?? draft?.placement,
                  };
                  // Reference-photo gate fires the moment the option is
                  // tapped — the card only adopts once photos are in.
                  if (photoGuard?.(sel, (s) => setDraft(s))) return;
                  setDraft(sel);
                }}
                className="flex w-full flex-row items-stretch text-left active:scale-[0.99]"
              >
                {/* Reference image — left */}
                <div className="relative aspect-square w-24 shrink-0 overflow-hidden bg-mist-navy">
                  {opt.assetUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={opt.assetUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="font-heading text-h2 font-bold text-navy-interactive/25">
                        {opt.label.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>
                {/* Label + description — right */}
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-3 py-2">
                  <span className="flex items-baseline justify-between gap-2 text-body font-semibold leading-tight text-ink-navy">
                    <span className="min-w-0">
                      {opt.label}
                      {(opt.minImages ?? 0) > 0 && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-amber-800 ring-1 ring-amber-300">
                          📷 {opt.minImages}
                        </span>
                      )}
                    </span>
                    <OptionPrice price={opt.price} />
                  </span>
                  {opt.description && (
                    <span className="line-clamp-3 text-caption leading-snug text-muted">
                      {opt.description}
                    </span>
                  )}
                  {selected && chosenSub && (
                    <span className="text-[11px] font-medium leading-snug text-accent-text">
                      Type: {chosenSub.label}
                      {chosenSub.price
                        ? ` · + ${formatPrice(chosenSub.price)}`
                        : ""}
                    </span>
                  )}
                  {stashedPhotosFor?.(opt.id).length ? (
                    <span className="mt-1 flex gap-1">
                      {stashedPhotosFor!(opt.id).map((u) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={u}
                          src={u}
                          alt=""
                          className="h-8 w-8 rounded-md object-cover ring-1 ring-accent-text/40"
                        />
                      ))}
                    </span>
                  ) : null}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {/* Type picker — a sheet stacked above this one */}
      {typeOpt?.subOptions?.length ? (
        <TypeSheet
          variationLabel={typeOpt.label}
          subs={typeOpt.subOptions}
          selectedId={
            componentMulti
              ? pickTypeId(draft, typeOpt.id)
              : draft?.variationTypeId
          }
          disabled={disabled}
          onClose={() => setTypeOpt(null)}
          onPick={(subId) => {
            if (componentMulti) {
              // Adds the area with this exact alteration (or swaps the
              // area's alteration) — the other areas stay.
              const sel = setPick(draft, typeOpt.id, subId);
              if (photoGuard?.(sel, (s) => setDraft(s))) {
                setTypeOpt(null);
                return;
              }
              setDraft(sel);
              setTypeOpt(null);
              return;
            }
            const sel: ComponentSelection = {
              variationId: typeOpt.id,
              variationTypeId: subId,
              placement:
                component.placements?.find(
                  (p) => p.toLowerCase() === typeOpt.label.toLowerCase(),
                ) ?? draft?.placement,
            };
            // The sub-type may carry its own requirement (leaf overrides
            // variation) — gate at pick, adopt the typed draft on Use.
            if (photoGuard?.(sel, (s) => setDraft(s))) {
              setTypeOpt(null);
              return;
            }
            setDraft(sel);
            setTypeOpt(null);
          }}
        />
      ) : null}
      <PickerFooter
        canConfirm={canConfirm}
        onConfirm={() => {
            // Airtight Done: a default-seeded draft can carry a photo
            // requirement nobody tapped — gate before committing.
            if (!draft) {
              onConfirm(null);
              return;
            }
            if (photoGuard?.(draft, (s) => onConfirm(s))) return;
            onConfirm(draft);
          }}
        confirmLabel={multiDoneLabel(strings.myod.done, multiCount, componentMulti)}
        estimate={
          componentMulti && estimateTotal ? estimateTotal(draft) : undefined
        }
      />
    </>
  );
}

/**
 * Sticky footer shared by all pickers: optional "Place on" segmented control +
 * a tape-gradient Confirm button. Renders outside the scroll area so it stays
 * visible while the user browses options.
 */
function PickerFooter({
  canConfirm,
  onConfirm,
  confirmLabel,
  estimate,
  placementProps,
}: {
  canConfirm: boolean;
  onConfirm: () => void;
  confirmLabel: string;
  /** Optional live "Estimated total" shown beside the confirm button. */
  estimate?: number;
  placementProps?: {
    placements: string[];
    value?: string;
    onSelect: (p: string) => void;
    disabled: boolean;
  };
}) {
  return (
    // Sticky inside the sheet's scroll area so it stays visible while the user
    // browses option cards above. Mimics the BottomSheet footer slot styling.
    <div className="sticky bottom-0 -mx-4 mt-2 border-t border-hairline bg-chalk-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
      {placementProps && (
        <div className="flex flex-wrap items-center gap-1.5 pb-3">
          <span className="self-center font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
            Place on
          </span>
          {placementProps.placements.map((p) => {
            const sel = placementProps.value === p;
            return (
              <button
                key={p}
                type="button"
                disabled={placementProps.disabled}
                onClick={() => placementProps.onSelect(p)}
                className={
                  "rounded-pill border px-2.5 py-1 text-caption leading-tight transition-all ease-brand active:scale-[0.97] disabled:opacity-50 " +
                  (sel
                    ? "border-transparent bg-tape text-chalk-white"
                    : "border-hairline-strong bg-chalk-white text-ink active:border-navy-interactive")
                }
                style={
                  sel ? { backgroundImage: "var(--tape-gradient)" } : undefined
                }
              >
                {placementLabel(p)}
              </button>
            );
          })}
        </div>
      )}
      <div
        className={
          "flex items-center gap-3 " +
          (estimate != null ? "justify-between" : "justify-end")
        }
      >
        {estimate != null && (
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              Estimated total
            </span>
            <span className="text-body font-semibold text-ink-navy">
              {formatPrice(estimate)}
            </span>
          </span>
        )}
        <button
          type="button"
          onClick={onConfirm}
          disabled={!canConfirm}
          className="rounded-pill bg-tape px-5 py-2.5 text-body font-semibold text-chalk-white shadow-primary transition-all ease-brand active:scale-[0.98] disabled:opacity-50"
          style={{ backgroundImage: "var(--tape-gradient)" }}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

function ToggleCard({
  component,
  showLabel,
  selection,
  disabled,
  onSelect,
}: {
  component: {
    id: string;
    label: string;
    kind?: "choice" | "toggle";
    price?: number;
  };
  showLabel: boolean;
  selection: ComponentSelection | undefined;
  disabled: boolean;
  onSelect: (sel: ComponentSelection | null) => void;
}) {
  const on = !!selection && selection.variationId === "__toggle_on__";
  return (
    <div>
      {showLabel && (
        <p className="mb-1.5 px-1 font-mono text-eyebrow font-medium uppercase tracking-[0.18em] text-muted">
          {component.label}
        </p>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onSelect(on ? null : { variationId: "__toggle_on__" })}
        className="flex w-full items-center justify-between gap-2 rounded-card border border-hairline bg-chalk-white px-3 py-2.5 text-left shadow-card transition-all ease-brand active:scale-[0.99] disabled:opacity-50"
      >
        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
          <span className="text-caption font-medium text-ink-navy">
            {component.label}
          </span>
          <OptionPrice price={component.price} />
        </span>
        <span
          aria-hidden
          className={
            "relative h-5 w-9 shrink-0 rounded-pill transition-colors " +
            (on ? "bg-tape" : "bg-tape-silver")
          }
          style={on ? { backgroundImage: "var(--tape-gradient)" } : undefined}
        >
          <span
            className={
              "absolute top-0.5 h-4 w-4 rounded-full bg-chalk-white shadow transition-all " +
              (on ? "left-[18px]" : "left-0.5")
            }
          />
        </span>
      </button>
    </div>
  );
}

function ComponentCards({
  component,
  showLabel,
  selection,
  disabled,
  generating,
  onSelect,
  stashedPhotosFor,
}: {
  component: {
    id: string;
    label: string;
    options: StepOption[];
    kind?: "choice" | "toggle";
    price?: number;
    selectionMode?: "single" | "multi";
  };
  /** Stashed reference-photo preview URLs for an option of this component. */
  stashedPhotosFor?: (optionId: string) => string[];
  showLabel: boolean;
  selection: ComponentSelection | undefined;
  disabled: boolean;
  generating?: boolean;
  onSelect: (sel: ComponentSelection | null) => void;
}) {
  const multi = component.selectionMode === "multi";
  // Multi: one entry per picked variation (seeded from a legacy single
  // selection when the picks array isn't populated yet).
  const picks: PlacementPick[] = selection?.picks?.length
    ? selection.picks
    : selection && selection.variationId !== "__off__"
      ? [
          {
            variationId: selection.variationId,
            variationTypeId: selection.variationTypeId,
          },
        ]
      : [];
  const selectedId = selection?.variationId;
  // Variation whose type sheet is open (null = closed). Tapping a variation
  // with types opens the sheet instead of selecting outright.
  const [typeOpt, setTypeOpt] = useState<StepOption | null>(null);

  /** Toggle one (variation[, type]) pick for a multi component. */
  const togglePick = (pick: PlacementPick) => {
    const idx = picks.findIndex(
      (p) =>
        p.variationId === pick.variationId &&
        (p.variationTypeId ?? null) === (pick.variationTypeId ?? null),
    );
    const next =
      idx >= 0
        ? picks.filter((_, i) => i !== idx)
        : [...picks, pick];
    if (!next.length) {
      onSelect(null);
      return;
    }
    // variationId mirrors the first pick so single-selection consumers
    // (render config, SVG state, summary) keep working.
    onSelect({
      variationId: next[0].variationId,
      variationTypeId: next[0].variationTypeId,
      picks: next,
    });
  };

  if (component.kind === "toggle") {
    return (
      <ToggleCard
        component={component}
        showLabel={showLabel}
        selection={selection}
        disabled={disabled}
        onSelect={onSelect as (sel: ComponentSelection | null) => void}
      />
    );
  }
  return (
    <div>
      {showLabel && (
        <p className="mb-1.5 px-1 font-mono text-eyebrow font-medium uppercase tracking-[0.18em] text-muted">
          {component.label}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {component.options.map((opt) => {
          const selected = multi
            ? picks.some((p) => p.variationId === opt.id)
            : opt.id === selectedId;
          // Chosen type(s), shown on the card once selected (Hook → Front hook).
          const chosenSubs = opt.subOptions?.filter((s) => {
            if (multi) {
              return picks.some(
                (p) =>
                  p.variationId === opt.id && p.variationTypeId === s.id,
              );
            }
            return s.id === selection?.variationTypeId;
          });
          return (
            <div
              key={opt.id}
              className={
                "group relative flex w-full flex-row items-stretch overflow-hidden rounded-card border text-left transition-all ease-brand disabled:opacity-50 " +
                (selected
                  ? "border-accent-text bg-chalk-white shadow-card"
                  : "border-hairline bg-chalk-white shadow-card active:border-navy-interactive active:shadow-brand")
              }
            >
              {/* Tick on the picture's corner (left), never over the price. */}
              {selected && (
                <span aria-hidden className="absolute left-2 top-2 z-10">
                  {generating ? (
                    <BrandSpinner size={16} />
                  ) : (
                    <span className="block h-2 w-2 rounded-full bg-draep-orange shadow-[0_0_0_2px_rgba(248,144,16,0.22)]" />
                  )}
                </span>
              )}

              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (multi) {
                    // Already-picked variations toggle straight off (their
                    // type, if any, goes with them); un-picked ones with
                    // types open the sheet first.
                    if (picks.some((p) => p.variationId === opt.id)) {
                      const removed = picks.filter(
                        (p) => p.variationId !== opt.id,
                      );
                      if (!removed.length) {
                        onSelect(null);
                        return;
                      }
                      onSelect({
                        variationId: removed[0].variationId,
                        variationTypeId: removed[0].variationTypeId,
                        picks: removed,
                      });
                      return;
                    }
                    if (opt.subOptions?.length) {
                      setTypeOpt(opt);
                      return;
                    }
                    togglePick({ variationId: opt.id });
                    return;
                  }
                  // Variations with types (e.g. Tying mechanism → Hook) open
                  // the type bottom-sheet instead of selecting outright.
                  if (opt.subOptions?.length) {
                    setTypeOpt(opt);
                    return;
                  }
                  onSelect({ variationId: opt.id });
                }}
                className="flex w-full flex-row items-stretch text-left active:scale-[0.99]"
              >
                {/* Reference image — left */}
                <div className="relative aspect-square w-20 shrink-0 overflow-hidden bg-mist-navy">
                  {opt.assetUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={opt.assetUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="font-heading text-h2 font-bold text-navy-interactive/25">
                        {opt.label.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                {/* Label + description — right */}
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-3 py-2">
                  <span className="flex items-baseline justify-between gap-2 text-body font-semibold leading-tight text-ink-navy">
                    <span className="min-w-0">
                      {opt.label}
                      {(opt.minImages ?? 0) > 0 && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-amber-800 ring-1 ring-amber-300">
                          📷 {opt.minImages}
                        </span>
                      )}
                    </span>
                    <OptionPrice price={opt.price} />
                  </span>
                  {opt.description && (
                    <span className="line-clamp-3 text-caption leading-snug text-muted">
                      {opt.description}
                    </span>
                  )}
                  {selected && chosenSubs && chosenSubs.length > 0 && (
                    <span className="text-[11px] font-medium leading-snug text-accent-text">
                      Type:{" "}
                      {chosenSubs
                        .map(
                          (s) =>
                            `${s.label}${s.price ? ` · + ${formatPrice(s.price)}` : ""}`,
                        )
                        .join(", ")}
                    </span>
                  )}
                  {stashedPhotosFor?.(opt.id).length ? (
                    <span className="mt-1 flex gap-1">
                      {stashedPhotosFor!(opt.id).map((u) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={u}
                          src={u}
                          alt=""
                          className="h-8 w-8 rounded-md object-cover ring-1 ring-accent-text/40"
                        />
                      ))}
                    </span>
                  ) : null}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {/* Type picker bottom-sheet */}
      {typeOpt?.subOptions?.length ? (
        <TypeSheet
          variationLabel={typeOpt.label}
          subs={typeOpt.subOptions}
          selectedId={
            multi
              ? picks.find((p) => p.variationId === typeOpt.id)
                  ?.variationTypeId
              : selectedId === typeOpt.id
                ? selection?.variationTypeId
                : undefined
          }
          disabled={disabled}
          onClose={() => setTypeOpt(null)}
          onPick={(subId) => {
            if (multi) {
              togglePick({
                variationId: typeOpt.id,
                variationTypeId: subId,
              });
            } else {
              onSelect({
                variationId: typeOpt.id,
                variationTypeId: subId,
              });
            }
            setTypeOpt(null);
          }}
        />
      ) : null}
    </div>
  );
}
function LoadingTree() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="flex h-[40vh] flex-col items-center justify-center gap-3 text-muted"
    >
      <motion.div
        className="h-10 w-10 rounded-full border-2 border-navy-interactive/30 border-t-navy-interactive"
        animate={{ rotate: 360 }}
        transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
      />
      <p className="text-caption">{strings.myod.loadingTree}</p>
    </motion.div>
  );
}

function ErrorStage({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col items-center gap-3 px-6 py-10 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-error-bg text-error-text">
        <Close size={22} />
      </div>
      <p className="font-heading text-h3 font-semibold text-ink-navy">
        {strings.myod.errorTitle}
      </p>
      <p className="text-body text-muted">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-1 rounded-pill bg-tape px-5 py-2.5 text-body font-semibold text-chalk-white shadow-primary transition-all ease-brand active:scale-[0.98]"
        style={{ backgroundImage: "var(--tape-gradient)" }}
      >
        {strings.myod.errorRetry}
      </button>
    </motion.div>
  );
}

export { labelText };
