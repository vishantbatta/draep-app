"use client";

/**
 * /app/wallet — the customer's Draep wallet, for every signed-in customer
 * (ordered or not): balance, how to use it, and every movement (added,
 * used on an order, given back, expired…). Data from GET /referrals/me,
 * which uses the session only.
 */

import { useEffect, useState } from "react";
import Link from "next/link";

import { ScreenShell } from "@/components/layout/ScreenShell";
import { ArrowLeft } from "@/components/ui/icons";
import { getMyReferral } from "@/lib/api/referrals";
import { useAuthBootstrapped, useAuthStore } from "@/lib/auth-store";
import { formatPrice } from "@/lib/pricing";
import { KIND_LABEL, ordinal, shortDate, type ReferralMeOut } from "@/lib/referral";

export default function WalletPage() {
  const hydrated = useAuthBootstrapped();
  const sessionType = useAuthStore((s) => s.sessionType);
  const [me, setMe] = useState<ReferralMeOut | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!hydrated || sessionType !== "user") return;
    getMyReferral()
      .then(setMe)
      .catch(() => setFailed(true));
  }, [hydrated, sessionType]);

  if (hydrated && sessionType !== "user") {
    return (
      <ScreenShell className="px-4 pt-6">
        <BackLink />
        <h1 className="mt-4 font-heading text-h1 text-ink-navy">Draep wallet</h1>
        <p className="mt-3 text-body text-ink/80">Sign in to see your wallet.</p>
        <Link href="/app/profile" className="mt-5 inline-block text-body font-semibold text-navy-interactive underline">
          Sign in
        </Link>
      </ScreenShell>
    );
  }

  if (failed) {
    return (
      <ScreenShell className="px-4 pt-6">
        <BackLink />
        <h1 className="mt-4 font-heading text-h1 text-ink-navy">Draep wallet</h1>
        <p className="mt-3 text-body text-ink/80">We couldn&apos;t load your wallet right now. Please try again.</p>
      </ScreenShell>
    );
  }

  if (!me) {
    return (
      <ScreenShell className="flex items-center justify-center">
        <div role="status" aria-label="Loading" className="h-1 w-24 overflow-hidden rounded-pill bg-tape-silver">
          <div className="h-full w-1/2 animate-pulse bg-draep-orange" />
        </div>
      </ScreenShell>
    );
  }

  const from = ordinal(me.credit_spendable_from_order);

  return (
    <ScreenShell className="px-4 pt-6">
      <BackLink />
      <p className="eyebrow mt-4">Draep wallet</p>
      <h1 className="mt-1 font-heading text-h1 text-ink-navy">Your wallet</h1>

      <section className="mt-5 rounded-card border border-hairline bg-chalk-white p-5 shadow-card">
        <p className="text-caption text-muted">Balance</p>
        <p data-mono className="mt-1 font-mono text-[40px] leading-none text-ink-navy">
          {formatPrice(me.credit_balance_rupees)}
        </p>
        <p className="mt-3 text-caption text-muted">
          {me.credit_spend_enabled
            ? <>Use it at checkout from your {from} order — switch on &quot;Use my wallet&quot; on the order page. The whole balance comes off in one go.</>
            : <>Using your wallet at checkout is coming soon. It will work from your {from} order.</>}
        </p>
      </section>

      <section className="mt-5 rounded-card border border-hairline bg-chalk-white p-4">
        <h2 className="font-heading text-h3 text-ink-navy">How to add money</h2>
        <p className="mt-1 text-caption text-muted">
          Invite friends to Draep. You earn credit when their orders are delivered and paid.
        </p>
        <Link
          href="/app/refer"
          className="tap mt-3 inline-block rounded-pill bg-ink-navy px-4 py-2.5 text-body font-semibold text-chalk-white"
        >
          Refer &amp; Earn
        </Link>
      </section>

      <section className="mt-5">
        <h2 className="font-heading text-h3 text-ink-navy">History</h2>
        {me.credit_history.length === 0 ? (
          <p className="mt-2 text-caption text-muted">Nothing here yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline rounded-card border border-hairline bg-chalk-white px-4">
            {me.credit_history.map((e, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-3 text-caption">
                <span className="min-w-0">
                  <span className="block font-semibold text-ink-navy">{KIND_LABEL[e.kind] ?? e.kind}</span>
                  {e.reason && <span className="block text-muted">{e.reason}</span>}
                  <span className="block text-muted">
                    {shortDate(e.created_at)}
                    {e.kind === "earn" && e.expires_at ? ` · valid till ${shortDate(e.expires_at)}` : ""}
                  </span>
                </span>
                <span
                  data-mono
                  className={`flex-none font-mono ${e.amount_rupees < 0 ? "text-error-text" : "text-accent-text"}`}
                >
                  {e.amount_rupees < 0 ? "−" : "+"}
                  {formatPrice(Math.abs(e.amount_rupees))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </ScreenShell>
  );
}

function BackLink() {
  return (
    <Link href="/app/profile" className="inline-flex items-center gap-1 text-caption text-navy-interactive">
      <ArrowLeft size={16} /> Back
    </Link>
  );
}
