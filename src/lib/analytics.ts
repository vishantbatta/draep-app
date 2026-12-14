/**
 * Analytics stub — emits structured events to console in V0.
 * TODO: wire to a real provider before launch. Spec §12 lists the events.
 */

export type AnalyticsEvent =
  | { event: "landing_cta_tapped"; resumed: boolean }
  | { event: "design_step_viewed"; stepId: string }
  | {
      event: "option_changed";
      categoryId: string;
      from: string | null;
      to: string;
      subOptionId?: string;
    }
  | { event: "addon_toggled"; addOnId: string; enabled: boolean; source: "context" | "addons_screen" | "review_sheet" }
  | { event: "design_completed_default_count"; defaultCount: number }
  | { event: "review_viewed" }
  | { event: "review_row_edited"; rowId: string }
  | { event: "contact_submitted" }
  | { event: "serviceability_failed"; areaResult: string }
  | {
      event: "payment_initiated" | "payment_succeeded" | "payment_failed";
      orderId: string;
      amount: number;
    }
  | { event: "slot_selected"; date: string; window: string }
  | { event: "slot_booked"; job_id: string; captain: string }
  // Visit time held on an unconfirmed order; captain is "unassigned" until
  // the hold is promoted at payment (or admin confirm-slot).
  | { event: "slot_held"; job_id: string; captain: string }
  | { event: "slot_lost_at_checkout"; orderId: string }
  // Design Library funnel (spec §A)
  | { event: "library_card_tapped"; library_id: string }
  | { event: "library_drafted"; library_id: string }
  // Order Now from a library design — PENDING order straight to booking
  | { event: "library_ordered"; library_id: string; order_id: string }
  // Browse filters applied from the library page (count = total selections)
  | { event: "library_filters_applied"; count: number }
  // Virtual try-on funnel
  | { event: "tryon_started"; design_image_url: string }
  | { event: "tryon_succeeded"; design_image_url: string }
  | { event: "tryon_failed"; design_image_url: string }
  | {
      event: "tryon_shared";
      design_image_url: string;
      share_method: "save" | "whatsapp" | "more";
    }
  | { event: "tryon_refined"; instruction: string }
  // MYOD (Make Your Own Draep) funnel
  | {
      event: "myod_opened";
      source:
        | "library"
        | "style"
        | "app_create_tab"
        // Explore redesign variants (review prototypes)
        | "explore_v1_garment_circle"
        | "explore_v2_banner"
        | "explore_v3_garment_tile"
        | "explore_v3_auto_card"
        | "explore_v4_header"
        | "explore_v4_floating_cta";
    }
  | { event: "myod_started"; instruction: string }
  | { event: "myod_succeeded" }
  | { event: "myod_failed"; error?: string }
  | { event: "myod_refined"; instruction: string }
  | { event: "myod_step_advanced"; step: string; mode: "multi" }
  | { event: "myod_generate" }
  | { event: "myod_generated" }
  | { event: "myod_render_succeeded"; views: number }
  | { event: "myod_render_failed" }
  | { event: "myod_render_reused" }
  | { event: "myod_render_regenerate"; has_comment: boolean }
  | { event: "myod_order_cta"; cta: "complete_order" | "order_now" }
  | { event: "myod_order_created"; order_id: string }
  | { event: "myod_order_appended"; order_id: string }
  | { event: "myod_tried_on" }
  // Auto-design ("Share a design with us")
  | { event: "auto_design_opened" }
  | { event: "auto_design_photos_added"; count: number }
  | { event: "auto_design_login_gated" }
  | {
      event: "auto_design_analyzed";
      garment_detected: boolean;
      missing_count: number;
      found_count: number;
      ms: number;
    }
  | { event: "auto_design_fallback_myod"; missing_count: number }
  | { event: "auto_design_failed"; code: string }
  | { event: "auto_design_order_created"; order_id: string; appended?: boolean };

export function track(event: AnalyticsEvent): void {
  if (typeof window === "undefined") return;
  if (process.env.NODE_ENV !== "production") {
    // eslint-disable-next-line no-console
    console.debug("[analytics]", event);
  }
  // TODO: forward to real provider.
}
