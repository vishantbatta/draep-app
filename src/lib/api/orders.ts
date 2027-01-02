/**
 * Orders API — draft lifecycle, selections, add-ons, validation.
 * Mirrors be/app/api/orders.py
 */

import { apiDelete, apiGet, apiPost, apiPut, apiPatch, apiUpload } from "./client";
import type {
  AddGarmentPayload,
  AddGarmentResult,
  CustomerOrderDetail,
  OrderListOut,
  OrderOut,
  OpenOrderListOut,
  ValidateOut,
} from "@/types/api";
import type { OrderDocuments } from "@/lib/gst-documents";

// GET /orders/{order_id}/documents — the customer's own minted tax invoices
// and credit notes (403s for anyone else's order). Empty lists pre-payment,
// so callers render nothing (no empty-card noise for COD customers).
export function getOrderDocuments(
  orderId: string,
  signal?: AbortSignal,
): Promise<OrderDocuments> {
  return apiGet<OrderDocuments>(`/orders/${orderId}/documents`, { signal });
}

// GET /orders/open — the customer's open (pending / awaiting_visit) orders,
// the merge-target list for the add-to-existing choice sheet.
export function listOpenOrders(signal?: AbortSignal): Promise<OpenOrderListOut> {
  return apiGet<OpenOrderListOut>("/orders/open", { signal });
}

// POST /orders/{order_id}/garments — append this garment to an open order;
// it joins that order's booked visit.
export function addGarmentToOrder(
  orderId: string,
  payload: AddGarmentPayload,
): Promise<AddGarmentResult> {
  return apiPost<AddGarmentResult>(`/orders/${orderId}/garments`, payload);
}

// DELETE /orders/{order_id}/garments/{garment_order_id} — remove a garment
// from an editable order; totals resync server-side (over-collection on a
// paid order surfaces as refund-at-delivery).
export function removeGarmentFromOrder(
  orderId: string,
  garmentOrderId: string,
): Promise<void> {
  return apiDelete<void>(
    `/orders/${orderId}/garments/${garmentOrderId}`,
  );
}

// GET /orders — signed-in customer's own orders, newest first
export function listOrders(
  page = 1,
  perPage = 20,
  signal?: AbortSignal,
): Promise<OrderListOut> {
  return apiGet<OrderListOut>("/orders", {
    query: { page, per_page: perPage },
    signal,
  });
}

// GET /orders/{order_id}/detail — full customer breakdown (/app order page)
export function getOrderDetail(
  orderId: string,
  signal?: AbortSignal,
): Promise<CustomerOrderDetail> {
  return apiGet<CustomerOrderDetail>(`/orders/${orderId}/detail`, { signal });
}

// POST /orders
export function createOrder(garmentId: string): Promise<OrderOut> {
  return apiPost<OrderOut>("/orders", { garment_id: garmentId });
}

// GET /orders/{order_id}
export function getOrder(orderId: string): Promise<OrderOut> {
  return apiGet<OrderOut>(`/orders/${orderId}`);
}

// DELETE /orders/{order_id}
export function deleteOrder(orderId: string): Promise<void> {
  return apiDelete<void>(`/orders/${orderId}`);
}

// POST /orders/{order_id}/validate
export function validateOrder(orderId: string): Promise<ValidateOut> {
  return apiPost<ValidateOut>(`/orders/${orderId}/validate`);
}

// PUT /orders/{order_id}/selections/{component_id}?garment_order_id=…
// garmentOrderId targets a specific garment card (the /app order page edit
// flow); omitted = the order's first garment order (review-screen behaviour).
export function updateSelection(
  orderId: string,
  componentId: string,
  variationId: string,
  variationTypeId?: string | null,
  garmentOrderId?: string,
): Promise<OrderOut> {
  return apiPut<OrderOut>(
    `/orders/${orderId}/selections/${componentId}`,
    {
      variation_id: variationId,
      variation_type_id: variationTypeId ?? null,
    },
    { query: { garment_order_id: garmentOrderId } },
  );
}

// DELETE /orders/{order_id}/selections/{component_id}
// variationId (multi-mode items): drop only that area's row, keeping the
// item's other areas. Omitted = reset the whole component (unchanged).
export function resetSelection(
  orderId: string,
  componentId: string,
  garmentOrderId?: string,
  variationId?: string,
): Promise<OrderOut> {
  return apiDelete<OrderOut>(`/orders/${orderId}/selections/${componentId}`, {
    query: { garment_order_id: garmentOrderId, variation_id: variationId },
  });
}

// PUT /orders/{order_id}/add-ons/{add_on_id}
export function upsertAddon(
  orderId: string,
  addOnId: string,
  addOnVariationId?: string | null,
  placement?: string | null,
  garmentOrderId?: string,
): Promise<OrderOut> {
  return apiPut<OrderOut>(
    `/orders/${orderId}/add-ons/${addOnId}`,
    {
      add_on_variation_id: addOnVariationId ?? null,
      placement: placement ?? null,
    },
    { query: { garment_order_id: garmentOrderId } },
  );
}

// PATCH /orders/{order_id}/add-ons/{add_on_id}
export function patchAddon(
  orderId: string,
  addOnId: string,
  addOnVariationId?: string | null,
  placement?: string | null,
  garmentOrderId?: string,
): Promise<OrderOut> {
  return apiPatch<OrderOut>(
    `/orders/${orderId}/add-ons/${addOnId}`,
    {
      add_on_variation_id: addOnVariationId ?? null,
      placement: placement ?? null,
    },
    { query: { garment_order_id: garmentOrderId } },
  );
}

// DELETE /orders/{order_id}/add-ons/{add_on_id}?placement=…
export function removeAddon(
  orderId: string,
  addOnId: string,
  placement?: string | null,
  garmentOrderId?: string,
): Promise<OrderOut> {
  return apiDelete<OrderOut>(`/orders/${orderId}/add-ons/${addOnId}`, {
    query: { placement: placement ?? undefined, garment_order_id: garmentOrderId },
  });
}

// PUT /orders/{order_id}/garments/{garment_order_id}/note — set or clear the
// customer's note on one garment order (the note editor on the /app order
// page; editable at every order state). Empty/whitespace clears the note.
export function updateOrderNote(
  orderId: string,
  garmentOrderId: string,
  note: string | null,
): Promise<OrderOut> {
  return apiPut<OrderOut>(
    `/orders/${orderId}/garments/${garmentOrderId}/note`,
    { note: note ?? null },
  );
}

// POST /orders/{order_id}/garments/{garment_order_id}/inspiration — upload
// design-inspiration photos (multipart). URLs land on assets_shared — the
// images the order page, PDF and tailor receive. Gated like selection
// editing: 409 once money has moved.
export function uploadInspiration(
  orderId: string,
  garmentOrderId: string,
  files: File[],
): Promise<OrderOut> {
  const formData = new FormData();
  for (const file of files) formData.append("images", file);
  return apiUpload<OrderOut>(
    `/orders/${orderId}/garments/${garmentOrderId}/inspiration`,
    formData,
  );
}

// POST /orders/{order_id}/garments/{go_id}/items/{item_id}/images — upload
// reference photos for ONE garment_orders_item whose catalog option carries
// a min_images requirement (core/item_images). Append semantics: existing
// photos stay; the combined count may never exceed the option's max_images.
export function uploadItemImages(
  orderId: string,
  garmentOrderId: string,
  itemId: string,
  files: File[],
): Promise<OrderOut> {
  const formData = new FormData();
  for (const file of files) formData.append("images", file);
  return apiUpload<OrderOut>(
    `/orders/${orderId}/garments/${garmentOrderId}/items/${itemId}/images`,
    formData,
  );
}

// DELETE /orders/{order_id}/garments/{go_id}/items/{item_id}/images/{filename}
// — remove ONE reference photo (re-take flow). Dropping below the minimum is
// allowed; the item flips back to "waiting for photos" and payment re-blocks.
export function removeItemImage(
  orderId: string,
  garmentOrderId: string,
  itemId: string,
  filename: string,
): Promise<OrderOut> {
  return apiDelete<OrderOut>(
    `/orders/${orderId}/garments/${garmentOrderId}/items/${itemId}/images/${encodeURIComponent(filename)}`,
  );
}

// PUT /orders/{order_id}/address — attach an existing saved address to the
// draft order (same address_id set the admin dashboard performs; no new
// address row is created).
export function attachOrderAddress(
  orderId: string,
  addressId: string,
): Promise<OrderOut> {
  return apiPut<OrderOut>(`/orders/${orderId}/address`, {
    address_id: addressId,
  });
}
