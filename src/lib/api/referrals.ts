/**
 * Refer & Earn API (friend side). Mirrors be/app/api/referrals.py.
 */

import { apiGet, apiPost } from "./client";
import type { ClaimOut, ReferralInvite, ReferralLinkOut, ReferralMeOut, WalletOut } from "@/lib/referral";

/** Public: what the /r/<code> page may show. Bad codes → `{ valid: false }`. */
export function openReferralLink(code: string): Promise<ReferralLinkOut> {
  return apiPost<ReferralLinkOut>(
    `/referrals/link/${encodeURIComponent(code)}`,
    undefined,
    { skipAuth: true },
  );
}

/** The logged-in customer's code, friends and credit. */
export function getMyReferral(): Promise<ReferralMeOut> {
  return apiGet<ReferralMeOut>("/referrals/me");
}

/** Make a fresh single-use invite to share (one per friend). */
export function createReferralInvite(): Promise<ReferralInvite> {
  return apiPost<ReferralInvite>("/referrals/invites", undefined);
}

/** A brand-new account types the invite code it was given. Never throws on a bad code. */
export function claimReferralCode(code: string): Promise<ClaimOut> {
  return apiPost<ClaimOut>("/referrals/claim", { code });
}

/**
 * The checkout's "Use my wallet" switch. `use` true/false turns it on/off for
 * this order; null just re-checks (after a cart or coupon change). The wallet
 * comes off the total like a discount; it leaves the wallet only on placing.
 */
export function orderWallet(orderId: string, use: boolean | null = null): Promise<WalletOut> {
  return apiPost<WalletOut>(`/referrals/wallet/${encodeURIComponent(orderId)}`, { use });
}
