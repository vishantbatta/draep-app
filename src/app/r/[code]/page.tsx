"use client";

/**
 * Refer & Earn invite landing — draep.com/r/<code>.
 *
 * Asks the backend about the code (POST /referrals/link/<code>, public).
 * Valid → "<First name> invited you" + the offer, and the signed invite
 * token is kept on this device (lib/referral) so it rides along with the
 * OTP login later, however long the friend spends designing first.
 * Anything else (bad / expired / switched-off code, network error) → a
 * friendly note and the same "continue" button — an invite problem never
 * stops anyone using Draep.
 *
 * The backend reveals only the referrer's first name; this page shows
 * nothing more.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { ScreenShell } from "@/components/layout/ScreenShell";
import { openReferralLink } from "@/lib/api/referrals";
import {
  loadReferral,
  offerLine,
  saveReferral,
  type ReferralOffer,
} from "@/lib/referral";

type View =
  | { kind: "loading" }
  | { kind: "valid"; firstName: string | null; offer: ReferralOffer | null }
  | { kind: "invalid" };

export default function ReferralInvitePage({ params }: { params: { code: string } }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  // React strict mode runs effects twice in dev — count the click once.
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    loadReferral(); // drops an expired invite left over from an earlier link

    openReferralLink(params.code)
      .then((link) => {
        if (link.valid && saveReferral(link)) {
          setView({ kind: "valid", firstName: link.referrer_first_name, offer: link.offer });
        } else {
          setView({ kind: "invalid" });
        }
      })
      .catch(() => setView({ kind: "invalid" }));
  }, [params.code]);

  if (view.kind === "loading") {
    return (
      <ScreenShell className="flex items-center justify-center">
        <div aria-label="Checking your invite" role="status"
          className="h-1 w-24 overflow-hidden rounded-pill bg-tape-silver">
          <div className="h-full w-1/2 animate-pulse bg-draep-orange" />
        </div>
      </ScreenShell>
    );
  }

  const valid = view.kind === "valid";
  const offer = valid ? offerLine(view.offer) : null;
  const heading = valid
    ? `${view.firstName ?? "A friend"} invited you to Draep`
    : "This invite link isn't active";

  return (
    <ScreenShell className="flex flex-col justify-center pt-10">
      <div className="rounded-card border border-hairline bg-chalk-white p-6 shadow-card">
        <p className="eyebrow">{valid ? "You're invited" : "Invite link"}</p>
        <h1 className="mt-1 font-heading text-h1 text-ink-navy">{heading}</h1>

        {valid ? (
          <>
            {offer && (
              <p className="mt-4 rounded-card bg-mist-navy px-4 py-3 text-body font-semibold text-ink-navy">
                {offer}
              </p>
            )}
            <p className="mt-4 text-body text-ink/80">
              Design your blouse on your phone. A Measurement Captain visits your home to
              measure, and we deliver and trial it with you.
            </p>
            <p className="mt-3 text-caption text-muted">
              This invite is for a new Draep account. Sign up with your mobile number when
              you&apos;re ready to book — your invite is saved on this phone until then. Your
              wallet credit can be used from your 2nd order; for your first order, use our
              first-order offer at checkout.
            </p>
          </>
        ) : (
          <p className="mt-4 text-body text-ink/80">
            It may have expired, already been used by someone, or been switched off. You can still design and book your
            blouse as usual.
          </p>
        )}

        <Link
          href="/"
          className="tap mt-6 block w-full rounded-pill bg-ink-navy px-6 py-3 text-center text-body font-semibold text-chalk-white transition hover:bg-ink-navy/90"
        >
          {valid ? "Start designing" : "Continue to Draep"}
        </Link>
      </div>
    </ScreenShell>
  );
}
