"use client";

/**
 * Profile-tab entry to Refer & Earn. Renders NOTHING unless the customer
 * can refer (or already has invited friends / credit) — so while the
 * program is off nobody outside the pilot list sees it. Any error → nothing.
 */

import { useEffect, useState } from "react";
import Link from "next/link";

import { ChevronRight } from "@/components/ui/icons";
import { getMyReferral } from "@/lib/api/referrals";
import { formatPrice } from "@/lib/pricing";
import { showReferEarn, type ReferralMeOut } from "@/lib/referral";

export function ReferEarnCard() {
  const [me, setMe] = useState<ReferralMeOut | null>(null);

  useEffect(() => {
    let alive = true;
    getMyReferral()
      .then((r) => alive && setMe(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!showReferEarn(me) || !me) return null;

  const credit = me.offer?.referrer_rewards_rupees?.[0];
  return (
    <Link
      href="/app/refer"
      className="mt-5 flex items-center justify-between gap-3 rounded-card border border-hairline bg-chalk-white p-4 shadow-card transition-all ease-brand active:scale-[0.99]"
    >
      <span>
        <span className="block font-heading text-body font-semibold text-ink-navy">Refer &amp; Earn</span>
        <span className="block text-caption text-muted">
          {me.credit_balance_rupees > 0
            ? `You have ${formatPrice(me.credit_balance_rupees)} credit`
            : credit
              ? `Invite a friend, get ${formatPrice(credit)} credit`
              : "Invite friends to Draep"}
        </span>
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}
