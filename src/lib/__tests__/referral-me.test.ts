import { describe, expect, it } from "vitest";

import {
  REFERRAL_STEPS,
  friendStatusLabel,
  inviteUrl,
  shareMessage,
  showReferEarn,
  referCardLine,
  walletCardLine,
  type ReferralMeOut,
} from "../referral";

const OFFER = {
  friend_welcome_credit_rupees: 200,
  friend_min_order_rupees: 799,
  referrer_rewards_rupees: [200, 50, 25, 20, 10],
};

function me(over: Partial<ReferralMeOut> = {}): ReferralMeOut {
  return {
    eligible: false,
    reason: "program_off",
    message: "Refer & Earn isn't available yet.",
    offer: null,
    invites: [],
    friends: [],
    credit_balance_rupees: 0,
    credit_history: [],
    credit_spend_enabled: false,
    credit_spendable_from_order: 2,
    invite_code_open: false,
    ...over,
  };
}

describe("showReferEarn", () => {
  it("hides the card when nothing loaded or the user can't refer and has nothing", () => {
    expect(showReferEarn(null)).toBe(false);
    expect(showReferEarn(me())).toBe(false);
  });

  it("shows the card when eligible", () => {
    expect(showReferEarn(me({ eligible: true, offer: OFFER }))).toBe(true);
  });

  it("shows a new friend their welcome credit even before they can refer", () => {
    expect(showReferEarn(me({ reason: "no_order", credit_balance_rupees: 150 }))).toBe(true);
  });

  it("still shows it to a former referrer with friends or credit, even if no longer eligible", () => {
    const friend = {
      first_name: "Riya",
      status: "rewarded",
      steps: { invited: true, measured: true, delivered: true, credit_added: true },
      joined_at: null,
      credit_rupees: 200,
    };
    expect(showReferEarn(me({ friends: [friend] }))).toBe(true);
    expect(showReferEarn(me({ credit_balance_rupees: 200 }))).toBe(true);
  });
});

describe("friendStatusLabel", () => {
  it("says every status in plain words", () => {
    for (const s of ["attributed", "ordered", "rewarded", "reversed", "expired", "rejected"]) {
      const label = friendStatusLabel(s);
      expect(label).not.toBe(s);
      expect(label.length).toBeGreaterThan(3);
    }
  });

  it("falls back to the raw value for an unknown status", () => {
    expect(friendStatusLabel("something_new")).toBe("something_new");
  });
});

describe("inviteUrl", () => {
  it("joins origin and path without a double slash", () => {
    expect(inviteUrl("https://draep.com", "/r/ABC")).toBe("https://draep.com/r/ABC");
    expect(inviteUrl("https://draep.com/", "/r/ABC")).toBe("https://draep.com/r/ABC");
  });

  it("is null without a code", () => {
    expect(inviteUrl("https://draep.com", null)).toBeNull();
  });
});

describe("shareMessage", () => {
  it("includes the link and the offer", () => {
    const msg = shareMessage("https://draep.com/r/ABC", OFFER);
    expect(msg).toContain("https://draep.com/r/ABC");
    expect(msg).toContain("₹200 in your Draep wallet");
    expect(msg).toContain("2nd order");
  });

  it("still works without an offer", () => {
    const msg = shareMessage("https://draep.com/r/ABC", null);
    expect(msg).toContain("https://draep.com/r/ABC");
    expect(msg).not.toContain("₹");
  });
});

describe("REFERRAL_STEPS", () => {
  it("are the four steps in order", () => {
    expect(REFERRAL_STEPS.map((s) => s.key)).toEqual(["invited", "measured", "delivered", "credit_added"]);
  });
});

describe("profile card lines", () => {
  it("wallet line follows the balance and the checkout switch", () => {
    expect(walletCardLine(null)).toBe("Your Draep wallet");
    expect(walletCardLine(me())).toBe("Earn credit by inviting friends");
    expect(walletCardLine(me({ credit_balance_rupees: 150, credit_spend_enabled: true }))).toBe(
      "Use it at checkout from your 2nd order",
    );
    expect(walletCardLine(me({ credit_balance_rupees: 150 }))).toBe("Using it at checkout is coming soon");
  });

  it("refer line explains why someone can't invite yet", () => {
    expect(referCardLine(me({ eligible: true, reason: null, offer: OFFER }))).toBe(
      "Invite a friend and earn ₹200 on their first order",
    );
    expect(referCardLine(me({ reason: "no_delivered_paid_order" }))).toBe(
      "Opens after your first order is delivered",
    );
    expect(referCardLine(me({ reason: "program_off" }))).toBe("Coming soon");
    expect(referCardLine(null)).toBe("Invite friends to Draep");
  });
});
