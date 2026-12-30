/**
 * Refer & Earn — the friend's side of a /r/<code> invite link.
 *
 * The /r/<code> page asks the backend about the code
 * (POST /referrals/link/<code>, no login needed). A valid code returns the
 * referrer's FIRST NAME, the offer and a signed `referral_token` that
 * expires after the admin-set link validity. We keep that token on this
 * device while the friend designs without logging in, send it with
 * whichever OTP login path runs (auth-store verifyOtp / verifyOtpWidget),
 * then clear it after a successful login or once it expires.
 *
 * Everything here is best-effort: storage that is missing, full or holds
 * junk just means "no invite" — it can never break login or the booking
 * flow. The backend independently re-checks the token (signature, expiry,
 * eligibility), so nothing stored here is trusted.
 */

export const REFERRAL_STORAGE_KEY = "draep_referral";

/** Mirrors be/app/schemas/referral.py ReferralOfferOut. */
export interface ReferralOffer {
  /** Wallet credit the friend gets on sign-up (usable from their 2nd order). */
  friend_welcome_credit_rupees: number;
  /** The friend's first order must be at least this for the referrer's reward. */
  friend_min_order_rupees: number;
  /** The referrer's reward on the friend's order no. 1, 2, 3 … once delivered + paid. */
  referrer_rewards_rupees: number[];
}

/** Mirrors be/app/schemas/referral.py ReferralLinkOut. */
export interface ReferralLinkOut {
  valid: boolean;
  code: string | null;
  referrer_first_name: string | null;
  offer: ReferralOffer | null;
  referral_token: string | null;
  expires_at: string | null;
}

export interface StoredReferral {
  token: string;
  code: string;
  firstName: string | null;
  offer: ReferralOffer | null;
  /** epoch ms */
  expiresAt: number;
}

/** The subset of the Web Storage API we use — injectable for tests. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // e.g. storage disabled in private mode
  }
}

function isStored(v: unknown): v is StoredReferral {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.token === "string" &&
    r.token.length > 0 &&
    typeof r.code === "string" &&
    typeof r.expiresAt === "number" &&
    Number.isFinite(r.expiresAt)
  );
}

/** Remember a valid invite. Ignores invalid / incomplete link responses. */
export function saveReferral(
  link: ReferralLinkOut,
  storage: KeyValueStorage | null = defaultStorage(),
): StoredReferral | null {
  if (!storage || !link.valid || !link.referral_token || !link.code || !link.expires_at) {
    return null;
  }
  const expiresAt = new Date(link.expires_at).getTime();
  if (!Number.isFinite(expiresAt)) return null;
  const stored: StoredReferral = {
    token: link.referral_token,
    code: link.code,
    firstName: link.referrer_first_name,
    offer: link.offer,
    expiresAt,
  };
  try {
    storage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    return null; // quota / disabled storage — no invite, nothing breaks
  }
  return stored;
}

export function clearReferral(storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** The stored invite if still in date; an expired or corrupt one is removed. */
export function loadReferral(
  now: number = Date.now(),
  storage: KeyValueStorage | null = defaultStorage(),
): StoredReferral | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(REFERRAL_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    clearReferral(storage);
    return null;
  }
  if (!isStored(parsed) || parsed.expiresAt <= now) {
    clearReferral(storage);
    return null;
  }
  return parsed;
}

/** Just the token to send with an OTP login, or null. */
export function referralTokenForLogin(
  now: number = Date.now(),
  storage: KeyValueStorage | null = defaultStorage(),
): string | null {
  return loadReferral(now, storage)?.token ?? null;
}

/**
 * Add `referral_token` to a login request body ONLY when there is one —
 * without an invite the request is byte-for-byte what it was before.
 */
export function withReferralToken<T extends object>(
  body: T,
  referralToken: string | null | undefined,
): T | (T & { referral_token: string }) {
  return referralToken ? { ...body, referral_token: referralToken } : body;
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "₹150 in your Draep wallet, to use from your 2nd order" — the friend's side. */
export function offerLine(offer: ReferralOffer | null): string | null {
  if (!offer || offer.friend_welcome_credit_rupees <= 0) return null;
  return `${rupees(offer.friend_welcome_credit_rupees)} in your Draep wallet, to use from your 2nd order`;
}

/** "You get ₹100 when their 1st order is delivered and paid, then ₹50, ₹25, ₹20 and ₹10 on their next orders." */
export function referrerRewardLine(offer: ReferralOffer | null): string | null {
  const rewards = offer?.referrer_rewards_rupees ?? [];
  const first = rewards[0] ?? 0;
  const later = rewards.slice(1).filter((r) => r > 0).map(rupees);
  if (first <= 0 && later.length === 0) return null;
  const head =
    first > 0
      ? `You get ${rupees(first)} when their 1st order is delivered and paid`
      : "You get rewarded on their later orders";
  if (later.length === 0) return `${head}.`;
  const list = later.length === 1 ? later[0] : `${later.slice(0, -1).join(", ")} and ${later[later.length - 1]}`;
  return first > 0 ? `${head}, then ${list} on their next orders.` : `${head}: ${list}.`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

// ─── the referrer's own page (GET /referrals/me) ────────────────────────────

export type ReferralStep = "invited" | "measured" | "delivered" | "credit_added";
export const REFERRAL_STEPS: { key: ReferralStep; label: string }[] = [
  { key: "invited", label: "Invited" },
  { key: "measured", label: "Measured" },
  { key: "delivered", label: "Delivered" },
  { key: "credit_added", label: "Credit added" },
];

export interface FriendProgress {
  first_name: string | null;
  status: string;
  steps: Record<ReferralStep, boolean>;
  joined_at: string | null;
  credit_rupees: number | null;
}

export interface CreditEntry {
  created_at: string | null;
  amount_rupees: number;
  kind: string;
  reason: string | null;
  expires_at: string | null;
}

export type InviteStatus = "open" | "used" | "expired";

/** One shareable, single-use invite. Mirrors InviteOut. */
export interface ReferralInvite {
  code: string;
  share_path: string;
  status: InviteStatus;
  created_at: string | null;
  expires_at: string | null;
}

/** Mirrors be/app/schemas/referral.py ReferralMeOut. */
export interface ReferralMeOut {
  eligible: boolean;
  reason: string | null;
  message: string | null;
  offer: ReferralOffer | null;
  /** Newest first. Every share makes a new one-friend code. */
  invites: ReferralInvite[];
  friends: FriendProgress[];
  credit_balance_rupees: number;
  credit_history: CreditEntry[];
  credit_spend_enabled: boolean;
  /** Wallet credit can be spent from this order number on (2). */
  credit_spendable_from_order: number;
  /** Show the sign-up form's "Invite code" box (invites open, brand-new account). */
  invite_code_open: boolean;
}

/** POST /referrals/claim — the sign-up form's "Invite code" box. */
export interface ClaimOut {
  applied: boolean;
  message: string;
  welcome_credit_rupees: number;
}

export function inviteStatusLabel(status: InviteStatus): string {
  return status === "used" ? "Used by a friend" : status === "expired" ? "Expired" : "Not used yet";
}

/** Tidy what someone typed: trim, drop spaces/dashes, upper-case. */
export function normaliseInviteCode(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

/** Plain-words status for a friend's row. */
export function friendStatusLabel(status: string): string {
  switch (status) {
    case "attributed":
      return "Joined — hasn't ordered yet";
    case "ordered":
      return "Order placed";
    case "rewarded":
      return "Credit added";
    case "reversed":
      return "Order not completed — credit taken back";
    case "expired":
      return "Didn't order in time";
    case "rejected":
      return "Not eligible";
    default:
      return status;
  }
}

/** Whether to surface Refer & Earn at all (entry card on the profile tab). */
export function showReferEarn(me: ReferralMeOut | null): boolean {
  return !!me && (me.eligible || me.friends.length > 0 || me.credit_balance_rupees > 0);
}

/** The full invite URL for sharing. */
export function inviteUrl(origin: string, sharePath: string | null): string | null {
  return sharePath ? `${origin.replace(/\/$/, "")}${sharePath}` : null;
}

/** The pre-filled WhatsApp share text. */
export function shareMessage(url: string, offer: ReferralOffer | null): string {
  const line = offerLine(offer);
  return line
    ? `I get my blouses stitched with Draep — they measure at home. Join with my invite and get ${line}: ${url}`
    : `I get my blouses stitched with Draep — they measure at home. Try it with my invite: ${url}`;
}

// ─── the wallet at checkout (POST /referrals/wallet/{order_id}) ─────────────

/** Mirrors be/app/schemas/referral.py WalletOut. */
export interface WalletOut {
  balance_rupees: number;
  usable: boolean;
  applied_rupees: number;
  reason: string | null;
  message: string | null;
}

// ─── shared by the wallet and refer pages ───────────────────────────────────

/** "29 Dec 2026", or "" for a missing / bad date. */
export function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** Plain words for each wallet history line. */
export const KIND_LABEL: Record<string, string> = {
  earn: "Added",
  reverse: "Taken back",
  expire: "Expired",
  spend: "Used on an order",
  restore: "Given back",
  adjust: "Adjusted",
};

/** The Profile tab's one-line Refer & Earn hint, for every signed-in customer. */
export function referCardLine(me: ReferralMeOut | null): string {
  if (!me) return "Invite friends to Draep";
  if (me.eligible) {
    const first = me.offer?.referrer_rewards_rupees?.[0] ?? 0;
    return first > 0
      ? `Invite a friend and earn ₹${first.toLocaleString("en-IN")} on their first order`
      : "Invite friends to Draep";
  }
  if (me.reason === "no_delivered_paid_order") return "Opens after your first order is delivered";
  if (me.reason === "program_off") return "Coming soon";
  return me.message ?? "Invite friends to Draep";
}

/** The Profile tab's one-line wallet hint. */
export function walletCardLine(me: ReferralMeOut | null): string {
  if (!me) return "Your Draep wallet";
  if (me.credit_balance_rupees > 0) {
    return me.credit_spend_enabled
      ? `Use it at checkout from your ${ordinal(me.credit_spendable_from_order)} order`
      : "Using it at checkout is coming soon";
  }
  return "Earn credit by inviting friends";
}
