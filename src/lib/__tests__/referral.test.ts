import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  REFERRAL_STORAGE_KEY,
  clearReferral,
  loadReferral,
  inviteStatusLabel,
  normaliseInviteCode,
  offerLine,
  ordinal,
  referrerRewardLine,
  referralTokenForLogin,
  saveReferral,
  withReferralToken,
  type KeyValueStorage,
  type ReferralLinkOut,
} from "@/lib/referral";

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

const NOW = Date.parse("2026-12-29T10:00:00Z");
const OFFER = {
  friend_welcome_credit_rupees: 150,
  friend_min_order_rupees: 799,
  referrer_rewards_rupees: [100, 50, 25, 20, 10],
};

function link(over: Partial<ReferralLinkOut> = {}): ReferralLinkOut {
  return {
    valid: true,
    code: "ABCD2345",
    referrer_first_name: "Priya",
    offer: OFFER,
    referral_token: "signed.jwt.token",
    expires_at: new Date(NOW + 30 * 86_400_000).toISOString(),
    ...over,
  };
}

// ─── storage helpers ────────────────────────────────────────────────────────

describe("saveReferral / loadReferral", () => {
  it("keeps a valid invite until it expires", () => {
    const s = memoryStorage();
    saveReferral(link(), s);
    expect(loadReferral(NOW, s)?.token).toBe("signed.jwt.token");
    expect(loadReferral(NOW + 29 * 86_400_000, s)?.firstName).toBe("Priya");
  });

  it("drops the invite once it has expired", () => {
    const s = memoryStorage();
    saveReferral(link(), s);
    expect(loadReferral(NOW + 30 * 86_400_000, s)).toBeNull();
    expect(s.data.has(REFERRAL_STORAGE_KEY)).toBe(false);
  });

  it.each([
    ["invalid link", link({ valid: false })],
    ["no token", link({ referral_token: null })],
    ["no code", link({ code: null })],
    ["no expiry", link({ expires_at: null })],
    ["bad expiry", link({ expires_at: "not a date" })],
  ])("ignores %s", (_name, l) => {
    const s = memoryStorage();
    expect(saveReferral(l, s)).toBeNull();
    expect(s.data.size).toBe(0);
  });

  it("an invalid link does not wipe an earlier valid invite", () => {
    const s = memoryStorage();
    saveReferral(link(), s);
    saveReferral(link({ valid: false }), s);
    expect(loadReferral(NOW, s)?.code).toBe("ABCD2345");
  });

  it.each(["{not json", "null", "42", JSON.stringify({ token: "", code: "X", expiresAt: 1 }),
    JSON.stringify({ token: "t", code: "X" })])("clears corrupt value %s", (raw) => {
    const s = memoryStorage();
    s.setItem(REFERRAL_STORAGE_KEY, raw);
    expect(loadReferral(NOW, s)).toBeNull();
    expect(s.data.has(REFERRAL_STORAGE_KEY)).toBe(false);
  });

  it("never throws when storage is missing or broken", () => {
    const broken: KeyValueStorage = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("quota"); },
      removeItem: () => { throw new Error("denied"); },
    };
    expect(saveReferral(link(), broken)).toBeNull();
    expect(loadReferral(NOW, broken)).toBeNull();
    expect(() => clearReferral(broken)).not.toThrow();
    expect(referralTokenForLogin(NOW, null)).toBeNull();
  });
});

describe("withReferralToken", () => {
  const body = { phone: "9000000001", country_code: "+91", otp: "1221", order_id: null };

  it("leaves the login body untouched without an invite", () => {
    for (const t of [null, undefined, ""]) {
      const out = withReferralToken(body, t);
      expect(out).toBe(body);
      expect(Object.keys(out)).toEqual(["phone", "country_code", "otp", "order_id"]);
    }
  });

  it("adds referral_token when there is one", () => {
    expect(withReferralToken(body, "tok")).toEqual({ ...body, referral_token: "tok" });
    expect(body).not.toHaveProperty("referral_token"); // not mutated
  });
});

describe("offerLine", () => {
  it("describes the friend's wallet credit", () => {
    expect(offerLine(OFFER)).toBe("₹150 in your Draep wallet, to use from your 2nd order");
    expect(offerLine({ ...OFFER, friend_welcome_credit_rupees: 1500 })).toBe(
      "₹1,500 in your Draep wallet, to use from your 2nd order",
    );
  });
  it("shows nothing for no offer", () => {
    expect(offerLine(null)).toBeNull();
    expect(offerLine({ ...OFFER, friend_welcome_credit_rupees: 0 })).toBeNull();
  });
});

describe("referrerRewardLine", () => {
  it("lists the reward for each order", () => {
    expect(referrerRewardLine(OFFER)).toBe(
      "You get ₹100 when their 1st order is delivered and paid, then ₹50, ₹25, ₹20 and ₹10 on their next orders.",
    );
    expect(referrerRewardLine({ ...OFFER, referrer_rewards_rupees: [100, 50] })).toBe(
      "You get ₹100 when their 1st order is delivered and paid, then ₹50 on their next orders.",
    );
  });
  it("leaves out zero amounts and handles a single reward", () => {
    expect(referrerRewardLine({ ...OFFER, referrer_rewards_rupees: [100, 0, 30] })).toBe(
      "You get ₹100 when their 1st order is delivered and paid, then ₹30 on their next orders.",
    );
    expect(referrerRewardLine({ ...OFFER, referrer_rewards_rupees: [100] })).toBe(
      "You get ₹100 when their 1st order is delivered and paid.",
    );
  });
  it("is null with no reward", () => {
    expect(referrerRewardLine(null)).toBeNull();
    expect(referrerRewardLine({ ...OFFER, referrer_rewards_rupees: [0, 0] })).toBeNull();
    expect(referrerRewardLine({ ...OFFER, referrer_rewards_rupees: [] })).toBeNull();
  });
});

describe("ordinal / normaliseInviteCode / inviteStatusLabel", () => {
  it("says 2nd, 3rd, 5th, 11th, 21st", () => {
    expect([1, 2, 3, 5, 11, 12, 13, 21, 22].map(ordinal)).toEqual(
      ["1st", "2nd", "3rd", "5th", "11th", "12th", "13th", "21st", "22nd"],
    );
  });
  it("tidies a typed code", () => {
    expect(normaliseInviteCode(" ab cd-23 45 ")).toBe("ABCD2345");
  });
  it("labels each invite status", () => {
    expect(inviteStatusLabel("open")).toBe("Not used yet");
    expect(inviteStatusLabel("used")).toBe("Used by a friend");
    expect(inviteStatusLabel("expired")).toBe("Expired");
  });
});

// ─── both OTP login paths through the real auth store ───────────────────────

describe("auth store login carries the invite", () => {
  let storage: ReturnType<typeof memoryStorage>;
  let sent: { url: string; body: Record<string, unknown> }[];
  let status: number;

  beforeEach(() => {
    vi.resetModules();
    storage = memoryStorage();
    sent = [];
    status = 200;
    const ls = { ...storage, clear: () => storage.data.clear(), key: () => null, length: 0 };
    vi.stubGlobal("window", { localStorage: ls });
    vi.stubGlobal("localStorage", ls);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      const ok = {
        session_token: "user-session",
        session_type: "user",
        user: { id: "u1", phone: "9000000001", is_new_user: true },
        active_order_id: null,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        referral_applied: true,
      };
      const err = { error: { code: "invalid_otp", message: "The OTP you entered is incorrect." } };
      return new Response(JSON.stringify(status === 200 ? ok : err), { status });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function store() {
    const { useAuthStore } = await import("@/lib/auth-store");
    return useAuthStore.getState();
  }

  function invite(expiresInMs = 86_400_000) {
    saveReferral(
      link({ expires_at: new Date(Date.now() + expiresInMs).toISOString() }),
      storage,
    );
  }

  it.each([
    ["verifyOtp", "/auth/otp/verify"],
    ["verifyOtpWidget", "/auth/otp/widget/verify"],
  ] as const)("%s sends the token, then clears it", async (fn, path) => {
    invite();
    const s = await store();
    await s[fn]("9000000001", "123456");
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toContain(path);
    expect(sent[0].body.referral_token).toBe("signed.jwt.token");
    expect(storage.data.has(REFERRAL_STORAGE_KEY)).toBe(false);
  });

  it.each(["verifyOtp", "verifyOtpWidget"] as const)(
    "%s without an invite sends exactly the old body",
    async (fn) => {
      const s = await store();
      await s[fn]("9000000001", "123456", "+91", "order-1");
      const otpKey = fn === "verifyOtp" ? "otp" : "otp_token";
      expect(sent[0].body).toEqual({
        phone: "9000000001", country_code: "+91", [otpKey]: "123456", order_id: "order-1",
      });
    },
  );

  it.each(["verifyOtp", "verifyOtpWidget"] as const)(
    "%s keeps the invite when the OTP is wrong",
    async (fn) => {
      invite();
      status = 422;
      const s = await store();
      await expect(s[fn]("9000000001", "000000")).rejects.toThrow("incorrect");
      expect(storage.data.has(REFERRAL_STORAGE_KEY)).toBe(true);
    },
  );

  it.each(["verifyOtp", "verifyOtpWidget"] as const)(
    "%s with sendReferral:false (walk-in gate) neither sends nor clears the invite",
    async (fn) => {
      invite();
      const s = await store();
      await s[fn]("9000000001", "123456", undefined, undefined, { sendReferral: false });
      expect(sent[0].body).not.toHaveProperty("referral_token");
      expect(storage.data.has(REFERRAL_STORAGE_KEY)).toBe(true);
    },
  );

  it("does not send an expired invite, and removes it", async () => {
    invite(-1000);
    const s = await store();
    await s.verifyOtp("9000000001", "123456");
    expect(sent[0].body).not.toHaveProperty("referral_token");
    expect(storage.data.has(REFERRAL_STORAGE_KEY)).toBe(false);
  });

  it("logs in normally even when the invite storage is broken", async () => {
    // Only the invite key fails — the session token's own storage is the
    // existing code's concern, unchanged here.
    const deny = (k: string) => {
      if (k === REFERRAL_STORAGE_KEY) throw new Error("denied");
    };
    const broken = {
      getItem: (k: string) => { deny(k); return storage.getItem(k); },
      setItem: (k: string, v: string) => { deny(k); storage.setItem(k, v); },
      removeItem: (k: string) => { deny(k); storage.removeItem(k); },
      clear: () => undefined, key: () => null, length: 0,
    };
    vi.stubGlobal("window", { localStorage: broken });
    vi.stubGlobal("localStorage", broken);
    const s = await store();
    const result = await s.verifyOtp("9000000001", "123456");
    expect(result.session_token).toBe("user-session");
    expect(sent[0].body).not.toHaveProperty("referral_token");
  });
});
