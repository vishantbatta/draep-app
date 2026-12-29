/**
 * The walk-in login gate must never send a saved Refer & Earn invite: it runs
 * on a device a Style Captain may have handed over. The store behaviour for
 * sendReferral:false is tested in referral.test.ts; this pins the gate to it
 * (the repo's vitest runs in node without a DOM, so the component itself
 * isn't rendered here).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = readFileSync(
  fileURLToPath(new URL("../../components/order/WalkInLoginGate.tsx", import.meta.url)),
  "utf8",
);

describe("WalkInLoginGate", () => {
  it("opts out of the invite on both OTP paths", () => {
    expect(src).toMatch(/const noInvite = \{ sendReferral: false \} as const;/);
    const calls = src.match(/await verifyOtp(Widget)?\([^)]*\)/g) ?? [];
    expect(calls).toHaveLength(2);
    for (const call of calls) expect(call).toMatch(/noInvite\)$/);
  });

  it("never touches the invite storage directly", () => {
    expect(src).not.toContain("@/lib/referral");
    expect(src).not.toMatch(/referralTokenForLogin|clearReferral|draep_referral/);
  });
});
