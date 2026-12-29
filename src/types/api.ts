/**
 * API types — mirror backend Pydantic schemas (be/app/schemas/*.py).
 * All responses are JSON; errors use the { error: { code, message, details } } envelope.
 */

// ─── Common ───────────────────────────────────────────────────────────────────

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
}

// ─── Auth (be/app/schemas/auth.py) ────────────────────────────────────────────

export interface AnonymousSessionOut {
  session_token: string;
  session_type: "anonymous";
  expires_at: string; // ISO datetime
}

export interface OtpSendOut {
  phone: string;
  country_code: string;
  expires_in_seconds: number;
  next_step: string;
}

export interface UserOut {
  id: string;
  phone: string | null;
  country_code: string | null;
  name: string | null;
  email: string | null;
  gender: string | null;
  is_new_user: boolean;
  created_at?: string | null; // ISO datetime — Stitch Club member since
}

export interface OtpVerifyOut {
  session_token: string;
  session_type: "user";
  user: UserOut;
  active_order_id: string | null;
  expires_at: string;
  /** True when this login linked the user to a referrer (Refer & Earn). */
  referral_applied?: boolean;
}

export interface SessionOut {
  session_type: "anonymous" | "user";
  user: UserOut | null;
  active_order_id: string | null;
}

// ─── Addresses (be/app/schemas/address.py) ────────────────────────────────────

export interface AddressCoordinates {
  lat: number;
  lng: number;
}

export interface Address {
  id: string;
  address_line_1: string | null;
  address_line_2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  coordinates: AddressCoordinates | null;
  created_at?: string | null;
  /** Layer-1 fence verdict, computed fresh by the BE. null = no map pin on
   *  the address, so serviceability is unknown (FE shows nothing). */
  serviceable?: boolean | null;
}

// ─── Catalog (be/app/schemas/catalog.py) ──────────────────────────────────────

export interface VariationTypeOut {
  id: string;
  /** NULL/true = enabled; false = hidden from customer flows (server filters). */
  is_enabled?: boolean | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  asset_urls: string[] | null;
  priority_order: number | null;
  ideal_for: string[] | null;
  not_ideal_for: string[] | null;
  price: number | null;
  is_material_needed: boolean | null;
  /** Reference-photo requirement (be/app/core/item_images.py): picking
   *  this option asks for min..max photos. min null/0 = no requirement. */
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
}

export interface VariationOut {
  id: string;
  /** NULL/true = enabled; false = hidden from customer flows (server filters). */
  is_enabled?: boolean | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  asset_urls: string[] | null;
  priority_order: number | null;
  ideal_for: string[] | null;
  not_ideal_for: string[] | null;
  price: number | null;
  default_type_id: string | null;
  /** 'single' (default) | 'multi' — can several sub-types be picked at once. */
  type_selection_mode?: string | null;
  is_material_needed: boolean | null;
  /** Reference-photo requirement (be/app/core/item_images.py): picking
   *  this option asks for min..max photos. min null/0 = no requirement. */
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
  variation_types: VariationTypeOut[];
}

export interface ComponentOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  asset_urls: string[] | null;
  priority_order: number | null;
  importance: string | null;
  /** 'single' (default) | 'multi' — can several variations be picked at once. */
  selection_mode?: string | null;
  default_variation_id: string | null;
  /** NULL/true = enabled; false = hidden from customer flows (server filters). */
  is_enabled?: boolean | null;
  variations: VariationOut[];
}

export interface AddonVariationOut {
  id: string;
  /** NULL/true = enabled; false = hidden from customer flows (server filters). */
  is_enabled?: boolean | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  asset_urls: string[] | null;
  priority_order: number | null;
  style: string | null;
  shape: string | null;
  size: string | null;
  type: string | null;
  color: string | null;
  /** placement-specific pricing axis; null = applies at every placement */
  placement: string | null;
  price: number | null;
  is_material_needed: boolean | null;
  /** Reference-photo requirement (be/app/core/item_images.py): picking
   *  this option asks for min..max photos. min null/0 = no requirement. */
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
}

export interface AddonOut {
  id: string;
  /** NULL/true = enabled; false = hidden from customer flows (server filters). */
  is_enabled?: boolean | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  asset_urls: string[] | null;
  priority_order: number | null;
  type: string | null;
  garment_style_component_ids: string[] | null;
  placements: string[] | null;
  is_default_on: boolean | null;
  default_variation_id: string | null;
  price: number | null;
  is_material_needed: boolean | null;
  /** Reference-photo requirement (be/app/core/item_images.py): picking
   *  this option asks for min..max photos. min null/0 = no requirement. */
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
  variations: AddonVariationOut[];
}

export interface GarmentTreeOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  asset_urls: string[] | null;
  gender: string | null;
  base_price: number | null;
  /** NULL/true = enabled; disabled garments are hidden from customer lists. */
  is_enabled?: boolean | null;
  components: ComponentOut[];
  addons: AddonOut[];
}

export interface GarmentListItem {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  descriptions?: Record<string, string> | null;
  asset_urls: string[] | null;
  gender: string | null;
  base_price: number | null;
  /** NULL/true = enabled; disabled garments are hidden from customer lists. */
  is_enabled?: boolean | null;
}

export interface GarmentListOut {
  items: GarmentListItem[];
}

// ─── Order (be/app/schemas/order.py) ──────────────────────────────────────────

export interface PriceLineOut {
  label: Record<string, string>;
  amount: number;
}

export interface PriceBreakdownOut {
  base_price: number;
  lines: PriceLineOut[];
  total: number;
}

export interface SelectionOut {
  component_id: string;
  variation_id: string | null;
  variation_type_id: string | null;
  label: Record<string, string> | null;
  price: number | null;
  /**
   * Provenance (Design Library spec C4):
   *   - `library_default`  copied from a library design via /library/:id/draft-order
   *   - `user_modified`    user changed this row via review-screen PUT/PATCH/DELETE
   *   - `custom`           added by the from-scratch configurator (default)
   */
  source: "library_default" | "user_modified" | "custom" | null;
  /** Reference photos captured for THIS item (core/item_images). */
  item_id?: string | null;
  images?: string[];
  images_required?: boolean;
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
  images_pending?: boolean;
}


export interface AddOnStateOut {
  add_on_id: string;
  add_on_variation_id: string | null;
  /**
   * Placement is now always a JSONB array on the wire (Design Library spec F7).
   * Backend normalizes single-string inputs to a 1-element array; older code
   * that passes a scalar string still works through the PUT endpoint.
   * NULL only when placement doesn't apply (Piping, Boning, Breast cups, etc.).
   */
  placement: string[] | null;
  label: Record<string, string> | null;
  price: number | null;
  source: "library_default" | "user_modified" | "custom" | null;
  item_id?: string | null;
  /** Reference photos captured for THIS item (core/item_images). */
  images?: string[];
  images_required?: boolean;
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
  images_pending?: boolean;
}

export interface OrderOut {
  id: string;
  garment_id: string | null;
  /** Set when this order was drafted from a library design. */
  library_id: string | null;
  payment_status: string | null;
  fulfillment_status: string | null;
  selections: SelectionOut[];
  add_on_states: AddOnStateOut[];
  price_breakdown: PriceBreakdownOut | null;
  contact: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface OrderListItem {
  id: string;
  order_number: string | null;
  /** First garment order's garment — powers "re-order" on the dashboard. */
  garment_id: string | null;
  library_id: string | null;
  /** English labels of every garment in the order, in sequence. */
  garments: string[];
  payment_status: string | null;
  fulfillment_status: string | null;
  total_price: number | null;
  slot: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface OrderListOut {
  items: OrderListItem[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

/** One open order — a merge target in the add-to-existing choice sheet. */
export interface OpenOrder {
  id: string;
  order_number: string | null;
  garments: string[];
  payment_status: string | null;
  fulfillment_status: string | null;
  total_price: number | null;
  slot: Record<string, unknown> | null;
  created_at: string | null;
}

export interface OpenOrderListOut {
  items: OpenOrder[];
}

/**
 * One row of the review sheet's final selection set, sent WITH a library
 * append/order so the backend folds the seeded garment to exactly this set
 * in-request — one round trip instead of N sequential selection calls.
 * Structurally satisfied by the review sheet's DraftItem.
 */
export interface AppendDesiredItem {
  type: "variation" | "add_on";
  garment_style_component_id?: string | null;
  variation_id?: string | null;
  variation_type_id?: string | null;
  addon_id?: string | null;
  addon_variation_id?: string | null;
  placement?: string[] | null;
}

/** Append-one-garment payloads — mirror of the two creation paths. */
export type AddGarmentPayload =
  | { source: "library"; library_id: string; items?: AppendDesiredItem[] }
  | {
      source: "myod";
      garment_id?: string | null;
      selections: Record<
        string,
        {
          variation_id: string;
          variation_type_id?: string;
          placement?: string;
          picks?: { variation_id: string; variation_type_id?: string; placement?: string }[];
        }
      >;
      assets: string[];
    };

export interface AddGarmentResult {
  order_id: string;
  garment_order_id: string;
  total_price: number | null;
}

/** One resolved selection/add-on row on the order detail page. */
export interface OrderDetailItem {
  type: "selection" | "add_on" | null;
  /** Component / add-on name, e.g. "Sleeve style". */
  label: string | null;
  /** Chosen variation / variant, e.g. "Regular short". */
  value: string | null;
  placement: string[] | null;
  price: number | null;
  custom_input: Record<string, unknown> | null;
  source: string | null;
  /** Raw ids — seed the order page's selection editor (GarmentSelectionSheet). */
  item_id: string | null;
  garment_style_component_id: string | null;
  variation_id: string | null;
  variation_type_id: string | null;
  addon_id: string | null;
  addon_variation_id: string | null;
  /** Reference photos captured for THIS item (core/item_images). */
  images?: string[];
  images_required?: boolean;
  min_images?: number | null;
  max_images?: number | null;
  image_note?: Record<string, string> | null;
  images_pending?: boolean;
}

export interface OrderDetailGarmentOrder {
  id: string;
  garment_id: string | null;
  garment_label: string | null;
  library_id: string | null;
  status: string | null;
  user_note: string | null;
  base_price: number | null;
  /** Additive total: base + priced items + scoped adjustments (invoice math). */
  total_price: number | null;
  items: OrderDetailItem[];
  /** Design-inspiration image URLs (assets_shared) — MYOD renders and
   * customer uploads; sent to the tailor with the design. */
  assets: string[];
}

/** One matched target line inside a garment — the engine's snapshot of
 *  WHAT a coupon/sale discount hit ("Sleeve · Sleeveless"). Amounts are
 *  positive magnitudes; the parent row carries the sign. */
export interface OrderDetailAdjustmentLine {
  label: string | null;
  amount: number;
}

export interface OrderDetailAdjustment {
  label: string | null;
  type: string | null; // discount | fee
  amount: number;
  /** Provenance: manual (admin) | cod (booking-advance fee) | coupon | sale */
  source: string | null;
  /** Coupon code / sale promo id — the promo-group key in the summary. */
  source_ref?: string | null;
  /** NULL => whole-order scope; set => this row discounts that garment. */
  garment_order_id?: string | null;
  /** Matched lines inside the garment (engine-authored rows only). */
  detail?: OrderDetailAdjustmentLine[] | null;
}

// ─── Promotions (be/app/services/promotions.py) ──────────────────────────────

/** A discount the engine applied to the draft (coupon and/or sale). */
export interface PromoAppliedDecision {
  kind: string | null; // coupon | sale
  code: string | null;
  label: Record<string, string> | null;
  discount_amount: number;
}

/** Why a promotion did NOT apply — always a result, never an HTTP error. */
export interface PromoDroppedDecision {
  reason: string;
  code: string | null;
  label: Record<string, string> | null;
  /** min_subtotal gap in rupees ("add ₹X more"). */
  gap_amount: number | null;
  /** First unsatisfied combo group (any tier: garment / component /
   * variation / variation-type / add-on slugs + min_qty). */
  missing_requirement: {
    garment_slugs?: string[];
    component_slugs?: string[];
    variation_slugs?: string[];
    variation_type_slugs?: string[];
    addon_slugs?: string[];
    addon_variation_slugs?: string[];
    min_qty?: number;
  } | null;
  /** Display names for the missing group, tier order — the nudge shows
   * "Blouse" instead of the raw slug ("garment_0d202ad2"). */
  missing_labels?: string[] | null;
}

/** POST /orders/{id}/promo response. */
export interface PromoApplyOut {
  applied_code: string | null;
  /** Every held code, apply-order (applied_code = first entry). */
  applied_codes: string[];
  applied: PromoAppliedDecision[];
  dropped: PromoDroppedDecision[];
  total_amount: number | null;
}

/** One live sale from the public GET /promotions/active-sales feed. */
export interface ActiveSale {
  id: string;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  discount_type: string | null; // percent | flat | price_override
  value: number | null; // percent points, or rupees
  min_subtotal: number | null; // rupees
  scope: Record<string, unknown> | null;
  ends_at: string | null;
}

export interface ActiveSalesOut {
  sales: ActiveSale[];
  /** Global kill switch — false hides the whole promo surface (banner + coupon input). */
  promotions_enabled: boolean;
}

export interface OrderTransaction {
  id: string;
  type: string | null; // payment | refund
  amount: number | null;
  status: string | null;
  provider: string | null;
  method: string | null;
  captured_at: string | null;
  refunded_at: string | null;
  created_at: string | null;
}

/** One style-captain measurement visit tied to the order. */
export interface OrderMeasurementJob {
  id: string;
  status: string | null; // draft | scheduled | in_progress | completed | cancelled | needs_reassignment
  scheduled_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  notes: string | null;
  captain_name: string | null;
}

export interface CustomerOrderDetail {
  id: string;
  order_number: string | null;
  payment_status: string | null;
  fulfillment_status: string | null;
  total_price: number | null;
  paid_amount: number;
  balance_due: number;
  slot: Record<string, unknown> | null;
  contact: Record<string, unknown> | null;
  measurement_jobs: OrderMeasurementJob[];
  created_at: string | null;
  updated_at: string | null;
  /** Coupon codes applied on the open order (applied_promo_code = first
   *  entry; absent on pre-multi-coupon payloads — fall back to the single
   *  column). The discount itself is adjustment rows. */
  applied_promo_code: string | null;
  applied_promo_codes?: string[] | null;
  garment_orders: OrderDetailGarmentOrder[];
  adjustments: OrderDetailAdjustment[];
  transactions: OrderTransaction[];
}

export interface ValidationIssue {
  code: string;
  message: string;
  component_id: string | null;
}

export interface ValidateOut {
  valid: boolean;
  issues: ValidationIssue[];
}

// ─── Checkout (be/app/schemas/order.py — checkout section) ────────────────────

export interface CashfreeOut {
  order_id: string | null;
  order_amount: number | null;
  order_currency: string;
  payment_session_id: string | null;
  environment: string;
}

export interface CheckoutOut {
  order_id: string;
  order_number: string | null;
  payment_status: string | null;
  fulfillment_status: string | null;
  total_price: number | null;
  amount_due_now: number | null;
  amount_balance_on_delivery: number | null;
  cashfree: CashfreeOut | null;
}

export interface CheckoutVerifyOut {
  order_id: string;
  payment_status: string | null;
  fulfillment_status: string | null;
  balance_due: number | null;
}

export interface OrderStatusOut {
  payment_status: string | null;
  fulfillment_status: string | null;
  balance_due: number | null;
}

/** POST /orders/{id}/pay — Cashfree session for the order-page balance. */
export interface PayInitOut {
  transaction_id: string;
  cf_order_id: string;
  payment_session_id: string | null;
  amount: number;
  environment: string | null;
}

/** POST /orders/{id}/pay-method — response for the COD choice. */
export interface PayMethodOut {
  payment_status: string | null;
  fulfillment_status: string | null;
  total_price: number | null;
  balance_due: number | null;
  /** Legacy ₹50-era field — 0 for every new COD row (flag only). */
  cod_fee: number;
  /** Prepay reward still on offer (rupees); 0 once banked/past delivery. */
  prepay_discount: number;
  advance_amount: number;
}

// ─── Pricing (be/app/schemas/pricing.py) ──────────────────────────────────────

export interface PricingSelectionIn {
  component_id: string;
  variation_id: string;
  variation_type_id?: string | null;
}

export interface PricingAddonIn {
  add_on_id: string;
  add_on_variation_id?: string | null;
  placement?: string | null;
}

export interface PricingComputeIn {
  garment_id: string;
  selections: PricingSelectionIn[];
  add_on_states: PricingAddonIn[];
}

// ─── Service Area (be/app/schemas/service_area.py) ────────────────────────────

export interface PolygonCorner {
  lat: number;
  lng: number;
}

export interface ServiceAreaShapeOut {
  polygon: PolygonCorner[];
  label: Record<string, string>;
}

export interface ServiceAreaCheckOut {
  serviceable: boolean;
  city: string | null;
  reason: string | null;
}

// ─── Request bodies ───────────────────────────────────────────────────────────

export interface ContactUpdateIn {
  name?: string;
  email?: string;
  address_line_1: string;
  address_line_2?: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
}

export interface CheckoutIn {
  advance_policy: "advance_only" | "full";
}

export interface CheckoutVerifyIn {
  cashfree_order_id: string;
  cashfree_payment_id: string;
  cashfree_signature: string;
}

// ─── Design Library (be/app/schemas/design_library.py) ────────────────────────

/** A localized label wrapper — same shape the BE uses for component/addon labels. */
export interface LabelOut {
  id: string;
  label: Record<string, string> | null;
}

/** One card in the browse grid (GET /library). */
export interface LibraryListItemOut {
  id: string;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  category: string | null;
  celebrity_name: string | null;
  famous_for: Record<string, string> | null;
  occasions: string[] | null;
  ideal_body_types: string[] | null;
  hero_image_url: string | null;
  /** Which garment this design is for — the browse grid mixes garments. */
  garment_id: string | null;
  garment_slug: string | null;
  garment_label: string | null;
  /** As-configured price (live). Not a "from" — honest total. */
  price: number;
}

export interface LibraryListOut {
  items: LibraryListItemOut[];
  next_cursor: string | null;
}

/** Flat self-describing item, same shape for library and order review. */
export interface ResolvedItemOut {
  item_id: string;
  type: "variation" | "add_on";
  component: LabelOut | null;
  variation: LabelOut | null;
  variation_type: LabelOut | null;
  add_on: LabelOut | null;
  add_on_variation: LabelOut | null;
  placement: string[];
  price: number | null;
  /** Only present for order-review items; absent on library-detail items. */
  source: "library_default" | "user_modified" | "custom" | null;
}

/** Full design detail (GET /library/:id). */
export interface LibraryDetailOut {
  id: string;
  garment_id: string | null;
  labels: Record<string, string> | null;
  descriptions: Record<string, string> | null;
  category: string | null;
  celebrity_name: string | null;
  famous_for: Record<string, string> | null;
  reference_url: string | null;
  occasions: string[] | null;
  ideal_body_types: string[] | null;
  styling_notes: Record<string, string> | null;
  hero_image_url: string | null;
  front_image_url: string | null;
  back_image_url: string | null;
  side_image_url: string | null;
  items: ResolvedItemOut[];
  price: number;
}

/** Returned by POST /library/:id/draft-order. */
export interface DraftFromLibraryOut {
  order_id: string;
  library_id: string;
  /** Full serialized draft order — same shape as OrderOut, so the FE can
   *  reuse its existing reconcile logic verbatim. */
  order: OrderOut;
}

/** Query params for GET /library. */
export interface LibraryListParams {
  occasion?: string[];
  category?: string[];
  celebrity?: string[];
  body_type?: string[];
  /** Catalogue variation ids (grouped by component server-side). */
  variation?: string[];
  variation_type?: string[];
  addon?: string[];
  addon_variation?: string[];
  /** Garment slugs — narrow the browse grid to specific garments. */
  garment?: string[];
  limit?: number;
  cursor?: string;
}

// ─── Browse facets (GET /library/facets) ─────────────────────────────────────

/** One filterable value + how many published designs carry it. */
export interface FacetCountOut {
  value: string;
  count: number;
}

/** Catalogue picker tree — components → variations → types (admin picker shape). */
export interface PickerVariationTypeOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  price: number | null;
}

export interface PickerVariationOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  price: number | null;
  types: PickerVariationTypeOut[];
}

export interface PickerComponentOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  importance: string | null;
  variations: PickerVariationOut[];
}

export interface PickerAddonVariationOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  price: number | null;
}

export interface PickerAddonOut {
  id: string;
  slug: string | null;
  labels: Record<string, string> | null;
  placements: string[] | null;
  type: string | null;
  variations: PickerAddonVariationOut[];
}

export interface PickerTreeOut {
  components: PickerComponentOut[];
  addons: PickerAddonOut[];
}

/** Everything the browse filter UI needs (GET /library/facets). */
export interface LibraryFacetsOut {
  occasions: FacetCountOut[];
  body_types: FacetCountOut[];
  celebrities: FacetCountOut[];
  /** Garments with published designs (value = slug) — the chip row. */
  garments: FacetCountOut[];
  catalog: PickerTreeOut;
}
