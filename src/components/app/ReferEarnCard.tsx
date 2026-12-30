"use client";

/**
 * Profile-tab cards, shown to EVERY signed-in customer (ordered or not):
 *  - Draep wallet — the balance, opens /app/wallet.
 *  - Refer & Earn — opens /app/refer; a customer who can't invite yet sees
 *    why ("Opens after your first order is delivered").
 * A load error still shows both cards (without the amount), never breaks
 * the Profile tab.
 */

import { useEffect, useState } from "react";
import Link from "next/link";

import { ChevronRight } from "@/components/ui/icons";
import { getMyReferral } from "@/lib/api/referrals";
import { formatPrice } from "@/lib/pricing";
import { referCardLine, walletCardLine, type ReferralMeOut } from "@/lib/referral";

const card =
  "flex items-center justify-between gap-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card transition-all ease-brand active:scale-[0.99]";

export function ReferEarnCard() {
  const [me, setMe] = useState<ReferralMeOut | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    getMyReferral()
      .then((r) => alive && setMe(r))
      .catch(() => undefined)
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="mt-5 grid gap-3">
      <Link href="/app/wallet" className={card} aria-label="Draep wallet">
        <span className="min-w-0">
          <span className="block font-heading text-body font-semibold text-ink-navy">Draep wallet</span>
          <span className="block text-caption text-muted">{walletCardLine(me)}</span>
        </span>
        <span className="flex flex-none items-center gap-2">
          <span data-mono className="font-mono text-body font-semibold text-ink-navy">
            {me ? formatPrice(me.credit_balance_rupees) : loaded ? "" : "…"}
          </span>
          <ChevronRight size={18} />
        </span>
      </Link>
      <Link href="/app/refer" className={card} aria-label="Refer and Earn">
        <span className="min-w-0">
          <span className="block font-heading text-body font-semibold text-ink-navy">Refer &amp; Earn</span>
          <span className="block text-caption text-muted">{referCardLine(me)}</span>
        </span>
        <ChevronRight size={18} />
      </Link>
    </div>
  );
}
