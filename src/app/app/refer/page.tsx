"use client";

/**
 * /app/refer — Refer & Earn for the logged-in customer.
 *
 * "Invite a friend" makes a NEW single-use code each time (one per friend,
 * with an admin-set expiry) — copy it or share it on WhatsApp. Also shows
 * the recent invites with their status, each invited friend's
 * progress (Invited → Measured → Delivered → Credit added — first name
 * only), the credit balance and its history. Everything comes from
 * GET /referrals/me, which uses the session only.
 *
 * The wallet can be used at checkout (from the 2nd order, all in one go)
 * once the admin switches "Wallet at checkout" on; until then the page says
 * it's coming soon.
 */

import { useEffect, useState } from "react";
import Link from "next/link";

import { ScreenShell } from "@/components/layout/ScreenShell";
import { ArrowLeft, Check } from "@/components/ui/icons";
import { createReferralInvite, getMyReferral } from "@/lib/api/referrals";
import { useAuthBootstrapped, useAuthStore } from "@/lib/auth-store";
import { formatPrice } from "@/lib/pricing";
import {
  REFERRAL_STEPS,
  friendStatusLabel,
  inviteStatusLabel,
  inviteUrl,
  offerLine,
  ordinal,
  referrerRewardLine,
  shareMessage,
  type ReferralInvite,
  type ReferralMeOut,
} from "@/lib/referral";

function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(d);
}

const KIND_LABEL: Record<string, string> = {
  earn: "Earned",
  reverse: "Taken back",
  expire: "Expired",
  spend: "Used",
  restore: "Given back",
  adjust: "Adjusted",
};

export default function ReferPage() {
  const hydrated = useAuthBootstrapped();
  const sessionType = useAuthStore((s) => s.sessionType);
  const [me, setMe] = useState<ReferralMeOut | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [current, setCurrent] = useState<ReferralInvite | null>(null);
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);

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
        <h1 className="mt-4 font-heading text-h1 text-ink-navy">Refer &amp; Earn</h1>
        <p className="mt-3 text-body text-ink/80">Sign in to see your invite link.</p>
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
        <h1 className="mt-4 font-heading text-h1 text-ink-navy">Refer &amp; Earn</h1>
        <p className="mt-3 text-body text-ink/80">We couldn&apos;t load this right now. Please try again.</p>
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

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const url = current ? inviteUrl(origin, current.share_path) : null;
  const friendOffer = offerLine(me.offer);
  const yourReward = referrerRewardLine(me.offer);

  const makeInvite = async () => {
    setMaking(true);
    setMakeError(null);
    try {
      const inv = await createReferralInvite();
      setCurrent(inv);
      setCopied(false);
      setMe((m) => (m ? { ...m, invites: [inv, ...m.invites] } : m));
    } catch (e) {
      const status = (e as { status?: number })?.status;
      setMakeError(
        status === 429
          ? "You've made a lot of invites today. Please try again tomorrow."
          : "Couldn't make an invite right now. Please try again.",
      );
    } finally {
      setMaking(false);
    }
  };

  const copy = async () => {
    if (!url || !current) return;
    try {
      await navigator.clipboard.writeText(shareMessage(url, me.offer));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — the link is still visible to copy by hand */
    }
  };

  return (
    <ScreenShell className="px-4 pt-6">
      <BackLink />
      <p className="eyebrow mt-4">Refer &amp; Earn</p>
      <h1 className="mt-1 font-heading text-h1 text-ink-navy">Invite friends to Draep</h1>

      {me.eligible ? (
        <section className="mt-5 rounded-card border border-hairline bg-chalk-white p-4 shadow-card">
          {me.offer && (
            <p className="text-body text-ink/80">
              {friendOffer ? <>Your friend gets <strong>{friendOffer}</strong> when they join with a new account. </> : null}
              {yourReward}
            </p>
          )}
          <p className="mt-2 text-caption text-muted">
            Each invite works for one friend only. Make a new one for every friend.
          </p>

          {current && url ? (
            <>
              <p className="mt-4 text-caption text-muted">Invite code</p>
              <p data-mono className="mt-1 rounded-card bg-mist-navy px-3 py-2 font-mono text-h3 tracking-widest text-ink-navy">
                {current.code}
              </p>
              <p data-mono className="mt-1 break-all font-mono text-caption text-muted">{url}</p>
              {current.expires_at && (
                <p className="mt-1 text-caption text-muted">Valid till {shortDate(current.expires_at)}</p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={copy}
                  className="tap rounded-pill border border-hairline-strong px-4 py-2.5 text-body font-semibold text-ink-navy"
                >
                  {copied ? "Copied" : "Copy invite"}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareMessage(url, me.offer))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tap rounded-pill bg-ink-navy px-4 py-2.5 text-center text-body font-semibold text-chalk-white"
                >
                  Share on WhatsApp
                </a>
              </div>
            </>
          ) : null}

          <button
            type="button"
            onClick={makeInvite}
            disabled={making}
            className={`tap mt-4 w-full rounded-pill px-4 py-2.5 text-body font-semibold disabled:opacity-60 ${
              current ? "border border-hairline-strong text-ink-navy" : "bg-draep-orange text-chalk-white"
            }`}
          >
            {making ? "Making invite…" : current ? "Invite another friend" : "Invite a friend"}
          </button>
          {makeError && <p role="alert" className="mt-2 text-caption text-error-text">{makeError}</p>}

          {me.invites.length > 0 && (
            <div className="mt-5">
              <p className="text-caption text-muted">Your recent invites</p>
              <ul className="mt-1 divide-y divide-hairline">
                {me.invites.slice(0, 10).map((inv) => (
                  <li key={inv.code} className="flex items-center justify-between py-2 text-caption">
                    <span data-mono className="font-mono text-ink-navy">{inv.code}</span>
                    <span className={inv.status === "used" ? "text-accent-text" : "text-muted"}>
                      {inviteStatusLabel(inv.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        <section className="mt-5 rounded-card border border-hairline bg-chalk-white p-4">
          <p className="text-body text-ink/80">{me.message ?? "Refer & Earn isn't available right now."}</p>
        </section>
      )}

      <section className="mt-5 rounded-card border border-hairline bg-chalk-white p-4">
        <p className="text-caption text-muted">Your credit</p>
        <p data-mono className="mt-1 font-mono text-h2 text-ink-navy">{formatPrice(me.credit_balance_rupees)}</p>
        <p className="mt-1 text-caption text-muted">
          {me.credit_spend_enabled
            ? <>Use it at checkout from your {ordinal(me.credit_spendable_from_order)} order, all in one go.</>
            : <>Using credit at checkout is coming soon. It will work from your{" "}
                {ordinal(me.credit_spendable_from_order)} order, all in one go.</>}
        </p>
        {me.credit_history.length > 0 && (
          <ul className="mt-3 divide-y divide-hairline">
            {me.credit_history.map((e, i) => (
              <li key={i} className="flex items-center justify-between py-2 text-caption">
                <span>
                  <span className="font-semibold text-ink-navy">{KIND_LABEL[e.kind] ?? e.kind}</span>
                  <span className="text-muted"> · {shortDate(e.created_at)}</span>
                  {e.kind === "earn" && e.expires_at && (
                    <span className="block text-muted">Valid till {shortDate(e.expires_at)}</span>
                  )}
                </span>
                <span data-mono className={`font-mono ${e.amount_rupees < 0 ? "text-error-text" : "text-accent-text"}`}>
                  {e.amount_rupees < 0 ? "−" : "+"}
                  {formatPrice(Math.abs(e.amount_rupees))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-5">
        <h2 className="font-heading text-h3 text-ink-navy">Friends you invited</h2>
        {me.friends.length === 0 ? (
          <p className="mt-2 text-caption text-muted">No one has joined with your invites yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {me.friends.map((f, i) => (
              <li key={i} className="rounded-card border border-hairline bg-chalk-white p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold text-ink-navy">{f.first_name ?? "A friend"}</p>
                  {f.credit_rupees ? (
                    <p data-mono className="font-mono text-caption text-accent-text">
                      +{formatPrice(f.credit_rupees)}
                    </p>
                  ) : null}
                </div>
                <p className="text-caption text-muted">{friendStatusLabel(f.status)}</p>
                <ol className="mt-3 grid grid-cols-4 gap-1" aria-label="Progress">
                  {REFERRAL_STEPS.map((s) => {
                    const done = f.steps[s.key];
                    return (
                      <li key={s.key} className="flex flex-col items-center text-center">
                        <span
                          aria-hidden
                          className={`flex h-6 w-6 items-center justify-center rounded-full ${
                            done ? "bg-ink-navy text-chalk-white" : "border border-hairline-strong text-muted"
                          }`}
                        >
                          {done ? <Check size={12} /> : null}
                        </span>
                        <span className={`mt-1 text-[11px] leading-tight ${done ? "text-ink-navy" : "text-muted"}`}>
                          {s.label}
                          <span className="sr-only">{done ? " (done)" : " (not yet)"}</span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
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
