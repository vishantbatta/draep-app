/**
 * Admin → Referrals API client. Mirrors be/app/api/admin_referrals.py.
 *
 * Own small fetch (rather than admin-api's private helper) so a settings
 * validation error keeps its per-field messages for the form.
 */

import { getAdminToken } from "./admin-api";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/api/v1";

export class AdminApiError extends Error {
  fields: Record<string, string>;
  status: number;
  constructor(message: string, status: number, fields: Record<string, string> = {}) {
    super(message);
    this.fields = fields;
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAdminToken();
  if (!token) throw new AdminApiError("Please log in to the admin panel again.", 401);
  const res = await fetch(`${API_URL}/admin/referrals${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const err = body?.error;
    throw new AdminApiError(
      err?.message ?? body?.detail?.[0]?.msg ?? `Request failed (${res.status})`,
      res.status,
      err?.details?.fields ?? {},
    );
  }
  return body as T;
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

// ─── settings ────────────────────────────────────────────────────────────────

export interface ReferralSettingsValues {
  enabled: boolean;
  credit_spend_enabled: boolean;
  pilot_phones: string[];
  friend_welcome_credit_rupees: number;
  friend_min_order_rupees: number;
  /** The referrer's reward on the friend's order no. 1, 2, 3 … */
  referrer_rewards_rupees: number[];
  credit_validity_days: number;
  max_rewards_per_year: number;
  link_validity_days: number;
  order_window_days: number;
}

export interface ReferralSettingsOut {
  values: ReferralSettingsValues;
  version_id: string | null;
  changed_by: string | null;
  changed_at: string | null;
  change_note: string | null;
  is_default: boolean;
  created: boolean | null;
}

export interface SettingsVersion {
  version_id: string;
  changed_at: string | null;
  changed_by: string | null;
  change_note: string | null;
  changes: Record<string, [unknown, unknown]> | null;
  values: ReferralSettingsValues;
}

export const getSettings = () => call<ReferralSettingsOut>("/settings");
export const saveSettings = (changes: Partial<ReferralSettingsValues>, note?: string) =>
  call<ReferralSettingsOut>("/settings", { method: "PUT", body: JSON.stringify({ changes, note }) });
export const getSettingsHistory = (limit = 20) =>
  call<{ items: SettingsVersion[] }>(`/settings/history${qs({ limit })}`);

// ─── blocked numbers ─────────────────────────────────────────────────────────

export interface BlockedPhone {
  id: string;
  phone: string | null;
  reason: string | null;
  is_active: boolean | null;
  added_by: string | null;
  created_at: string | null;
  removed_by: string | null;
  removed_at: string | null;
}

export const listBlocked = (includeRemoved = false) =>
  call<{ items: BlockedPhone[] }>(`/blocked-phones${qs({ include_removed: includeRemoved })}`);
export const blockPhone = (phone: string, reason?: string) =>
  call<BlockedPhone>("/blocked-phones", { method: "POST", body: JSON.stringify({ phone, reason }) });
export const unblockPhone = (id: string) =>
  call<BlockedPhone>(`/blocked-phones/${encodeURIComponent(id)}`, { method: "DELETE" });

// ─── referrals + reviews ─────────────────────────────────────────────────────

export interface Person {
  id: string | null;
  name: string | null;
  phone: string | null;
}

export interface AdminReferral {
  id: string;
  code: string | null;
  status: string | null;
  referrer: Person;
  friend: Person;
  qualifying_order_id: string | null;
  order_number: string | null;
  order_fulfillment_status: string | null;
  order_payment_status: string | null;
  attributed_at: string | null;
  order_deadline_at: string | null;
  ordered_at: string | null;
  rewarded_at: string | null;
  reversed_at: string | null;
  expired_at: string | null;
  needs_review: boolean;
  review_reason: string | null;
  review_detail: Record<string, unknown> | null;
  review_decision: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejected_reason: string | null;
  rejected_by: string | null;
  notes: string | null;
  settings_id: string | null;
  offer: {
    friend_welcome_credit_rupees: number;
    friend_min_order_rupees: number;
    referrer_rewards_rupees: number[];
  };
}

export const listReferrals = (f: { status?: string; needs_review?: boolean; q?: string } = {}) =>
  call<{ items: AdminReferral[] }>(`${qs({ ...f, needs_review: f.needs_review ? true : undefined })}`);
export const reviewReferral = (id: string, decision: "approved" | "rejected", note?: string) =>
  call<AdminReferral>(`/${encodeURIComponent(id)}/review`, {
    method: "POST",
    body: JSON.stringify({ decision, note: note || null }),
  });
export const recheckReferral = (id: string) =>
  call<AdminReferral>(`/${encodeURIComponent(id)}/recheck`, { method: "POST" });

// ─── codes ───────────────────────────────────────────────────────────────────

export interface AdminCode {
  id: string;
  code: string | null;
  owner: Person;
  is_active: boolean;
  disabled_reason: string | null;
  disabled_by: string | null;
  disabled_at: string | null;
  click_count: number;
  last_clicked_at: string | null;
  created_at: string | null;
}

export const listCodes = (q?: string) => call<{ items: AdminCode[] }>(`/codes${qs({ q })}`);
export const setCodeActive = (id: string, active: boolean, reason?: string) =>
  call<AdminCode>(`/codes/${encodeURIComponent(id)}/active`, {
    method: "POST",
    body: JSON.stringify({ active, reason: reason || null }),
  });

// ─── credit history ──────────────────────────────────────────────────────────

export interface LedgerEntry {
  id: string;
  created_at: string | null;
  user: Person;
  amount_rupees: number | null;
  kind: string | null;
  reason: string | null;
  referral_id: string | null;
  order_id: string | null;
  related_entry_id: string | null;
  expires_at: string | null;
  created_by: string | null;
  shortfall_rupees: number | null;
  needs_review: boolean;
}

export const listLedger = (phone?: string) =>
  call<{ items: LedgerEntry[]; balance_rupees: number | null }>(`/ledger${qs({ phone })}`);
