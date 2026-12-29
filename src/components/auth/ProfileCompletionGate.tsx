"use client";

/**
 * ProfileCompletionGate — the app-wide blocking step for a signed-in user
 * still missing their name or gender.
 *
 * Mounted once in the /app layout; while either field is empty it covers
 * the whole surface (above every sheet and toast) and cannot be dismissed —
 * the only way past it is saving the profile. This includes the moment a
 * fresh OTP signup lands: the mid-flow LoginGateSheet succeeds, its host's
 * next step opens underneath, and this gate collects the profile on top.
 * Anonymous visitors never see it — they get the login gates first.
 *
 * Only the missing fields are asked: a user with a name but no gender gets
 * just the gender chips, and vice versa.
 *
 * Refer & Earn: a brand-new account (no name yet) also sees an optional
 * "Invite code" box — only when the server says invites are open for it
 * (GET /referrals/me → invite_code_open), prefilled from an invite link
 * opened on this phone.
 * The code is checked (POST /referrals/claim) before the profile is saved;
 * if it doesn't apply, the reason is shown and they can fix or clear it.
 * Existing accounts never see the box — invites are for new accounts only.
 */

import { useEffect, useState } from "react";

import { Banner } from "@/components/ui/Banner";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { claimReferralCode, getMyReferral } from "@/lib/api/referrals";
import { useAuthStore, useAuthHydrated } from "@/lib/auth-store";
import { GENDER_OPTIONS } from "@/lib/gender";
import { clearReferral, loadReferral, normaliseInviteCode } from "@/lib/referral";
import { strings } from "@/lib/strings";

export function ProfileCompletionGate() {
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const sessionType = useAuthStore((s) => s.sessionType);
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthHydrated();

  const isLoggedIn = sessionType === "user";
  const needsName = isLoggedIn && !user?.name;
  const needsGender = isLoggedIn && !user?.gender;

  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteApplied, setInviteApplied] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const blocked = hydrated && (needsName || needsGender);

  // Reset the form whenever the block re-arms (e.g. logout of a complete
  // user into an incomplete one) so a half-typed attempt never leaks.
  useEffect(() => {
    if (blocked) {
      setName("");
      setGender("");
      setBusy(false);
      setError(null);
      setInviteCode(loadReferral()?.code ?? "");
      setInviteError(null);
      setInviteApplied(null);
      setInviteOpen(false);
    }
  }, [blocked]);

  // Ask once per block whether to offer the invite box; any failure → no box.
  useEffect(() => {
    if (!blocked || !needsName) return;
    let alive = true;
    getMyReferral()
      .then((me) => alive && setInviteOpen(me.invite_code_open))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [blocked, needsName]);

  if (!blocked) return null;

  const handleSave = async () => {
    const trimmed = name.trim();
    if ((needsName && !trimmed) || (needsGender && !gender)) return;
    setBusy(true);
    setError(null);
    setInviteError(null);
    const code = needsName && inviteOpen ? normaliseInviteCode(inviteCode) : "";
    if (code && !inviteApplied) {
      try {
        const claim = await claimReferralCode(code);
        if (!claim.applied) {
          setInviteError(`${claim.message} Clear the box to continue without it.`);
          setBusy(false);
          return;
        }
        setInviteApplied(claim.message);
        clearReferral();
      } catch {
        setInviteError("Couldn't check the invite code. Try again, or clear the box to continue.");
        setBusy(false);
        return;
      }
    }
    try {
      // Always send a full payload — fields the user wasn't asked for keep
      // their stored values through the PATCH.
      await updateProfile(
        needsName ? trimmed : user!.name!,
        needsGender ? gender : user!.gender!,
      );
      // Store user updates → the block disarms and this unmounts.
    } catch (err) {
      setError(err instanceof Error ? err.message : strings.dashboard.profileError);
    } finally {
      setBusy(false);
    }
  };

  const body = needsName && needsGender
    ? strings.dashboard.profileBody
    : needsName
      ? strings.dashboard.profileBodyName
      : strings.dashboard.profileBodyGender;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={strings.dashboard.profileTitle}
      className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-warm-sand"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="overflow-hidden rounded-card border border-hairline bg-chalk-white shadow-card">
          <div className="flex flex-col items-center border-b border-hairline bg-warm-sand px-4 py-6 text-center">
            <span className="inline-block animate-logo-float motion-reduce:animate-none drop-shadow-[0_12px_14px_rgba(168,80,16,0.28)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo_alpha_icon.png" alt="draep" className="block h-[48px] w-auto" />
            </span>
            <h2 className="mt-4 font-heading text-h3 text-ink-navy">
              {strings.dashboard.profileTitle}
            </h2>
            <p className="mt-0.5 font-heading text-body text-accent-text">{body}</p>
          </div>

          <div className="p-4">
            {needsName && (
              <>
                <label htmlFor="profile-gate-name" className="text-caption text-muted">
                  {strings.dashboard.nameLabel}
                </label>
                <input
                  id="profile-gate-name"
                  autoComplete="name"
                  autoFocus
                  maxLength={160}
                  value={name}
                  onChange={(e) => setName(e.target.value.slice(0, 160))}
                  placeholder={strings.dashboard.namePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-card border-[1.5px] border-hairline bg-chalk-white px-3 py-2.5 font-heading text-body text-ink-navy placeholder:text-muted focus:border-navy-interactive focus:outline-none"
                />
              </>
            )}

            {needsName && inviteOpen && (
              <>
                <label htmlFor="profile-gate-invite" className="mt-4 block text-caption text-muted">
                  Invite code (optional)
                </label>
                <input
                  id="profile-gate-invite"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={40}
                  value={inviteCode}
                  disabled={!!inviteApplied}
                  onChange={(e) => {
                    setInviteCode(e.target.value.slice(0, 40));
                    setInviteError(null);
                  }}
                  placeholder="From a friend's invite"
                  className="mt-1 min-h-[44px] w-full rounded-card border-[1.5px] border-hairline bg-chalk-white px-3 py-2.5 font-mono text-body uppercase tracking-widest text-ink-navy placeholder:font-heading placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:border-navy-interactive focus:outline-none disabled:bg-mist-navy"
                />
                {inviteApplied && <p className="mt-1 text-caption text-accent-text">{inviteApplied}</p>}
                {inviteError && (
                  <p role="alert" className="mt-1 text-caption text-error-text">{inviteError}</p>
                )}
              </>
            )}

            {needsGender && (
              <>
                <p aria-hidden className={needsName ? "mt-4 text-caption text-muted" : "text-caption text-muted"}>
                  {strings.dashboard.genderLabel}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label={strings.dashboard.genderLabel}>
                  {GENDER_OPTIONS.map((option) => (
                    <Chip
                      key={option.value}
                      selected={gender === option.value}
                      onClick={() => setGender(option.value)}
                      ariaLabel={option.label}
                    >
                      {option.label}
                    </Chip>
                  ))}
                </div>
              </>
            )}

            <Button
              fullWidth
              className="mt-4"
              loading={busy}
              disabled={(needsName && !name.trim()) || (needsGender && !gender)}
              onClick={() => void handleSave()}
            >
              {strings.dashboard.profileSubmit}
            </Button>

            {error && (
              <Banner variant="error" className="mt-3">
                <p className="text-caption">{error}</p>
              </Banner>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
