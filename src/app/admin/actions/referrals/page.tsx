"use client";

/**
 * Admin → Configure → Referrals (Refer & Earn).
 *
 *  Settings  — program on/off, wallet at checkout on/off, friend's welcome
 *              credit, minimum first order, the referrer's reward for each
 *              of the friend's orders (1st, 2nd, …), time limits, yearly cap,
 *              pilot phones. Every save is a new audited version; changes
 *              apply to NEW referrals and newly earned credit only.
 *  Referrals — every referral; the "held for review" queue with Approve /
 *              Reject; Re-check (re-runs the reward rules now).
 *  Codes     — find a customer's code, disable / re-enable it.
 *  Credit    — the append-only credit history, per phone with balance.
 *  Blocked   — numbers that can never refer or be referred.
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  AdminApiError,
  blockPhone,
  getSettings,
  getSettingsHistory,
  listBlocked,
  listCodes,
  listLedger,
  listReferrals,
  recheckReferral,
  reviewReferral,
  saveSettings,
  setCodeActive,
  unblockPhone,
  type AdminCode,
  type AdminReferral,
  type BlockedPhone,
  type LedgerEntry,
  type ReferralSettingsOut,
  type ReferralSettingsValues,
  type SettingsVersion,
} from "@/lib/admin-referrals-api";

const ACTION_TABS = [
  { key: "slot-scheduling", label: "Slot Scheduling", href: "/admin/actions/slot-scheduling" },
  { key: "serviceability", label: "Serviceability Areas", href: "/admin/actions/serviceability" },
  { key: "urls", label: "URLs", href: "/admin/actions/urls" },
  { key: "invoices", label: "Invoices", href: "/admin/actions/invoices" },
  { key: "promotions", label: "Promotions", href: "/admin/actions/promotions" },
  { key: "referrals", label: "Referrals", href: "/admin/actions/referrals" },
  { key: "measurements", label: "Measurements", href: "/admin/measurements" },
  { key: "validation-rules", label: "Validation Rules", href: "/admin/catalogue/validation-rules" },
  { key: "sop-video", label: "SOP Video Generator", href: "/admin/actions/sop-video" },
] as const;

const TABS = [
  { key: "settings", label: "Settings" },
  { key: "referrals", label: "Referrals" },
  { key: "codes", label: "Codes" },
  { key: "credit", label: "Credit history" },
  { key: "blocked", label: "Blocked numbers" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const STATUS_LABELS: Record<string, string> = {
  attributed: "Signed up",
  ordered: "Ordered",
  rewarded: "Credit given",
  reversed: "Credit taken back",
  expired: "Expired",
  rejected: "Rejected",
};

function when(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

const btn = "rounded-pill border border-hairline-strong px-3 py-1.5 text-caption font-medium text-ink-navy hover:bg-mist-navy disabled:opacity-40";
const btnPrimary = "rounded-pill bg-ink-navy px-4 py-2 text-caption font-semibold text-chalk-white hover:bg-ink-navy/90 disabled:opacity-40";
const input = "w-full rounded-card border border-hairline-strong bg-chalk-white px-3 py-2 text-body";

export default function ReferralsAdminPage() {
  return (
    <Suspense fallback={null}>
      <ReferralsAdminInner />
    </Suspense>
  );
}

function ReferralsAdminInner() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "settings") as TabKey;

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("admin-sidebar-update", {
        detail: {
          items: ACTION_TABS.map((t) => ({
            label: t.label,
            active: t.key === "referrals",
            onClick: () => router.push(t.href),
          })),
        },
      }),
    );
  }, [router]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="font-heading text-h2 text-ink-navy">Refer &amp; Earn</h1>
      <p className="mt-1 text-caption text-muted">
        Changes apply to new referrals and newly earned credit only. Wallet money used at checkout is a
        discount: it comes off the order total, so GST is on the reduced amount.
      </p>
      <nav className="mt-4 flex flex-wrap gap-2" aria-label="Referral sections">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => router.replace(`/admin/actions/referrals?tab=${t.key}`)}
            className={`rounded-pill px-4 py-1.5 text-caption font-medium ${
              tab === t.key ? "bg-ink-navy text-chalk-white" : "border border-hairline-strong text-ink-navy"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className="mt-5">
        {tab === "settings" && <SettingsTab />}
        {tab === "referrals" && <ReferralsTab />}
        {tab === "codes" && <CodesTab />}
        {tab === "credit" && <CreditTab />}
        {tab === "blocked" && <BlockedTab />}
      </div>
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? <p role="alert" className="mt-2 rounded-card bg-error-bg px-3 py-2 text-caption text-error-text">{error}</p> : null;
}

/* ─── Settings ─────────────────────────────────────────────────────────────── */

const NUMBER_FIELDS: { key: keyof ReferralSettingsValues; label: string; help: string; unit: string }[] = [
  { key: "friend_welcome_credit_rupees", label: "Friend's welcome credit", help: "Put in the new friend's wallet when they sign up with an invite. Usable from their 2nd order.", unit: "₹" },
  { key: "friend_min_order_rupees", label: "Minimum first order", help: "The friend's first order must be at least this (before discounts) for the referrer's reward.", unit: "₹" },
  { key: "order_window_days", label: "Days for the friend to order", help: "Counted from the friend's sign-up.", unit: "days" },
  { key: "link_validity_days", label: "Invite code lasts", help: "Each invite code expires this many days after the referrer makes it.", unit: "days" },
  { key: "credit_validity_days", label: "Credit expires after", help: "From when the credit is earned (both the friend's and the referrer's).", unit: "days" },
  { key: "max_rewards_per_year", label: "Rewards per referrer per year", help: "Rolling 365 days. Extra referrals get no credit.", unit: "" },
];

const MAX_REWARDED_ORDERS = 10;

function ordinalWord(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/** The referrer's reward for the friend's 1st, 2nd, 3rd … order. */
function RewardsPerOrder({
  rewards,
  onChange,
  error,
}: {
  rewards: number[];
  onChange: (next: number[]) => void;
  error?: string;
}) {
  const set = (i: number, value: number) => onChange(rewards.map((r, j) => (j === i ? value : r)));
  return (
    <fieldset className="mt-5 rounded-card border border-hairline p-4">
      <legend className="px-1 text-caption font-semibold text-ink-navy">Referrer&apos;s reward for each of the friend&apos;s orders</legend>
      <p className="text-[12px] text-muted">
        Given when that order is delivered and paid. The 1st order must reach the minimum below. Orders after the
        last one get nothing; 0 skips an order.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-5">
        {rewards.map((r, i) => (
          <label key={i} className="block">
            <span className="text-[12px] text-muted">{ordinalWord(i + 1)} order</span>
            <div className="mt-1 flex items-center gap-1">
              <span className="text-muted">₹</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                className={input}
                value={String(r)}
                onChange={(e) => set(i, e.target.value === "" ? 0 : Number(e.target.value))}
                aria-label={`Reward for the friend's ${ordinalWord(i + 1)} order`}
                aria-invalid={!!error}
              />
            </div>
          </label>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="rounded-pill border border-hairline-strong px-3 py-1 text-caption text-ink-navy disabled:opacity-50"
          disabled={rewards.length >= MAX_REWARDED_ORDERS}
          onClick={() => onChange([...rewards, 0])}
        >
          + Add order {rewards.length + 1}
        </button>
        <button
          type="button"
          className="rounded-pill border border-hairline-strong px-3 py-1 text-caption text-ink-navy disabled:opacity-50"
          disabled={rewards.length <= 1}
          onClick={() => onChange(rewards.slice(0, -1))}
        >
          Remove last
        </button>
      </div>
      {error && <span className="mt-1 block text-[12px] text-error-text">{error}</span>}
    </fieldset>
  );
}

function SettingsTab() {
  const [live, setLive] = useState<ReferralSettingsOut | null>(null);
  const [form, setForm] = useState<ReferralSettingsValues | null>(null);
  const [pilotText, setPilotText] = useState("");
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<SettingsVersion[]>([]);

  const load = useCallback(() => {
    getSettings()
      .then((s) => {
        setLive(s);
        setForm(s.values);
        setPilotText(s.values.pilot_phones.join("\n"));
      })
      .catch((e: Error) => setError(e.message));
    getSettingsHistory(10).then((h) => setHistory(h.items)).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  const changes = useMemo(() => {
    if (!live || !form) return {};
    const out: Partial<ReferralSettingsValues> = {};
    for (const k of Object.keys(form) as (keyof ReferralSettingsValues)[]) {
      if (k === "pilot_phones") continue;
      if (k === "referrer_rewards_rupees") {
        if (form[k].join(",") !== live.values[k].join(",")) out[k] = form[k];
        continue;
      }
      if (form[k] !== live.values[k]) (out as Record<string, unknown>)[k] = form[k];
    }
    const phones = pilotText.split(/[\n,]+/).map((p) => p.trim()).filter(Boolean);
    if (phones.join(",") !== live.values.pilot_phones.join(",")) out.pilot_phones = phones;
    return out;
  }, [live, form, pilotText]);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(null);
    setFieldErrors({});
    try {
      const res = await saveSettings(changes, note || undefined);
      setNote("");
      setSaved(res.created ? "Saved as a new version." : "Nothing changed.");
      load();
    } catch (e) {
      if (e instanceof AdminApiError) {
        setFieldErrors(e.fields);
        setError(e.message);
      } else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!form || !live) return <><p className="text-caption text-muted">Loading…</p><ErrorLine error={error} /></>;
  const dirty = Object.keys(changes).length > 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section className="rounded-card border border-hairline bg-chalk-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              className="h-5 w-5"
            />
            <span>
              <span className="block font-semibold text-ink-navy">Program on for everyone</span>
              <span className="block text-caption text-muted">
                When off, only the pilot phones below can refer and be referred (both must be listed).
              </span>
            </span>
          </label>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={form.credit_spend_enabled}
              onChange={(e) => setForm({ ...form, credit_spend_enabled: e.target.checked })}
              className="h-5 w-5"
            />
            <span>
              <span className="block font-semibold text-ink-navy">Wallet at checkout</span>
              <span className="block text-caption text-muted">
                Customers can use their whole wallet from their 2nd order.
              </span>
            </span>
          </label>
        </div>
        {fieldErrors.credit_spend_enabled && (
          <span className="block text-[12px] text-error-text">{fieldErrors.credit_spend_enabled}</span>
        )}

        <RewardsPerOrder
          rewards={form.referrer_rewards_rupees}
          onChange={(next) => setForm({ ...form, referrer_rewards_rupees: next })}
          error={fieldErrors.referrer_rewards_rupees}
        />

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {NUMBER_FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-caption font-semibold text-ink-navy">{f.label}</span>
              <div className="mt-1 flex items-center gap-2">
                {f.unit === "₹" && <span className="text-muted">₹</span>}
                <input
                  type="number"
                  inputMode="numeric"
                  className={input}
                  value={String(form[f.key] ?? "")}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value === "" ? 0 : Number(e.target.value) })}
                  aria-invalid={!!fieldErrors[f.key]}
                />
                {f.unit === "days" && <span className="text-caption text-muted">days</span>}
              </div>
              <span className="mt-1 block text-[12px] text-muted">{f.help}</span>
              {fieldErrors[f.key] && <span className="block text-[12px] text-error-text">{fieldErrors[f.key]}</span>}
            </label>
          ))}
        </div>

        <label className="mt-5 block">
          <span className="text-caption font-semibold text-ink-navy">Pilot phones</span>
          <span className="block text-[12px] text-muted">One 10-digit number per line. Used only while the program is off.</span>
          <textarea rows={4} className={`${input} mt-1 font-mono`} value={pilotText} onChange={(e) => setPilotText(e.target.value)} />
          {fieldErrors.pilot_phones && <span className="block text-[12px] text-error-text">{fieldErrors.pilot_phones}</span>}
        </label>

        <label className="mt-4 block">
          <span className="text-caption font-semibold text-ink-navy">Note (optional)</span>
          <input className={`${input} mt-1`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)}
            placeholder="Why are you changing this?" />
        </label>

        <div className="mt-4 flex items-center gap-3">
          <button type="button" className={btnPrimary} disabled={!dirty || busy} onClick={save}>
            {busy ? "Saving…" : "Save changes"}
          </button>
          {saved && <span className="text-caption text-accent-text">{saved}</span>}
        </div>
        <ErrorLine error={error} />
        <p className="mt-3 text-[12px] text-muted">
          {live.is_default ? "Using the default settings (never saved)." : `Last changed by ${live.changed_by} · ${when(live.changed_at)}`}
        </p>
      </section>

      <section className="rounded-card border border-hairline bg-chalk-white p-5">
        <h2 className="font-heading text-h3 text-ink-navy">Change history</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-caption text-muted">No changes yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {history.map((h) => (
              <li key={h.version_id} className="text-caption">
                <p className="font-semibold text-ink-navy">{h.changed_by ?? "—"} · {when(h.changed_at)}</p>
                {h.change_note && <p className="text-muted">“{h.change_note}”</p>}
                <ul className="mt-1 text-muted">
                  {Object.entries(h.changes ?? {}).map(([k, [from, to]]) => (
                    <li key={k}><span className="font-mono">{k}</span>: {JSON.stringify(from)} → {JSON.stringify(to)}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ─── Referrals + held reviews ─────────────────────────────────────────────── */

function ReferralsTab() {
  const [rows, setRows] = useState<AdminReferral[] | null>(null);
  const [status, setStatus] = useState("");
  const [heldOnly, setHeldOnly] = useState(false);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    listReferrals({ status: status || undefined, needs_review: heldOnly, q: q.trim() || undefined })
      .then((r) => setRows(r.items))
      .catch((e: Error) => setError(e.message));
  }, [status, heldOnly, q]);
  useEffect(load, [load]);

  const act = async (id: string, fn: () => Promise<unknown>) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-caption text-muted">Status</span>
          <select className={`${input} mt-1`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" checked={heldOnly} onChange={(e) => setHeldOnly(e.target.checked)} />
          <span className="text-caption text-ink-navy">Held for review only</span>
        </label>
        <label className="block min-w-[220px] flex-1">
          <span className="text-caption text-muted">Search code or phone</span>
          <input className={`${input} mt-1`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. K94S7MV3 or 9000000902" />
        </label>
      </div>
      <ErrorLine error={error} />
      {!rows ? (
        <p className="mt-4 text-caption text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-caption text-muted">No referrals match.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-card border border-hairline bg-chalk-white">
          <table className="w-full text-left text-caption">
            <thead className="bg-mist-navy/60 text-muted">
              <tr>
                <th className="px-3 py-2">Referrer → Friend</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Friend&apos;s order</th>
                <th className="px-3 py-2">Dates</th>
                <th className="px-3 py-2">Offer</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {rows.map((r) => (
                <tr key={r.id} className={r.needs_review ? "bg-error-bg/40" : undefined}>
                  <td className="px-3 py-2 align-top">
                    <p className="font-semibold text-ink-navy">{r.referrer.name ?? "—"} <span className="font-mono text-muted">{r.referrer.phone}</span></p>
                    <p className="text-muted">→ {r.friend.name ?? "—"} <span className="font-mono">{r.friend.phone}</span></p>
                    <p className="font-mono text-[11px] text-muted">{r.code}</p>
                  </td>
                  <td className="px-3 py-2 align-top">
                    <p className="font-semibold text-ink-navy">{STATUS_LABELS[r.status ?? ""] ?? r.status}</p>
                    {r.needs_review && (
                      <p className="text-error-text">Held: {r.review_reason === "address_match" ? "address matches referrer" : r.review_reason === "credit_shortfall" ? "credit already gone on reversal" : r.review_reason}</p>
                    )}
                    {r.rejected_reason && <p className="text-muted">Reason: {r.rejected_reason}</p>}
                    {r.review_decision && <p className="text-muted">Review: {r.review_decision} by {r.reviewed_by}</p>}
                  </td>
                  <td className="px-3 py-2 align-top">
                    {r.order_number ? (
                      <>
                        <p className="font-mono">{r.order_number}</p>
                        <p className="text-muted">{r.order_fulfillment_status} · {r.order_payment_status}</p>
                      </>
                    ) : <span className="text-muted">—</span>}
                  </td>
                  <td className="px-3 py-2 align-top text-muted">
                    <p>Joined {when(r.attributed_at)}</p>
                    {r.status === "attributed" && <p>Order by {when(r.order_deadline_at)}</p>}
                    {r.rewarded_at && <p>Credit {when(r.rewarded_at)}</p>}
                    {r.reversed_at && <p>Reversed {when(r.reversed_at)}</p>}
                  </td>
                  <td className="px-3 py-2 align-top text-muted">
                    Friend ₹{r.offer.friend_welcome_credit_rupees} wallet · referrer ₹{r.offer.referrer_rewards_rupees.join(" / ")} (min ₹{r.offer.friend_min_order_rupees})
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="flex flex-wrap gap-2">
                      {r.needs_review && r.status !== "rejected" && r.status !== "expired" && (
                        <>
                          <button type="button" className={btn} disabled={busyId === r.id}
                            onClick={() => act(r.id, () => reviewReferral(r.id, "approved", window.prompt("Note (optional)") ?? undefined))}>
                            Approve
                          </button>
                          <button type="button" className={btn} disabled={busyId === r.id}
                            onClick={() => {
                              const note = window.prompt("Why reject? (no credit will be given)");
                              if (note !== null) act(r.id, () => reviewReferral(r.id, "rejected", note));
                            }}>
                            Reject
                          </button>
                        </>
                      )}
                      <button type="button" className={btn} disabled={busyId === r.id} onClick={() => act(r.id, () => recheckReferral(r.id))}>
                        Re-check
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ─── Codes ────────────────────────────────────────────────────────────────── */

function CodesTab() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AdminCode[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listCodes(q.trim() || undefined).then((r) => setRows(r.items)).catch((e: Error) => setError(e.message));
  }, [q]);
  useEffect(load, [load]);

  const toggle = async (c: AdminCode) => {
    setError(null);
    try {
      if (c.is_active) {
        const reason = window.prompt(`Disable ${c.code}? Reason:`);
        if (reason === null) return;
        await setCodeActive(c.id, false, reason);
      } else {
        await setCodeActive(c.id, true);
      }
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section>
      <label className="block max-w-md">
        <span className="text-caption text-muted">Search code or the owner&apos;s phone</span>
        <input className={`${input} mt-1`} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ErrorLine error={error} />
      <div className="mt-4 overflow-x-auto rounded-card border border-hairline bg-chalk-white">
        <table className="w-full text-left text-caption">
          <thead className="bg-mist-navy/60 text-muted">
            <tr><th className="px-3 py-2">Code</th><th className="px-3 py-2">Owner</th><th className="px-3 py-2">Link opens</th><th className="px-3 py-2">Status</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {(rows ?? []).map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2 font-mono">{c.code}</td>
                <td className="px-3 py-2">{c.owner.name ?? "—"} <span className="font-mono text-muted">{c.owner.phone}</span></td>
                <td className="px-3 py-2">{c.click_count} <span className="text-muted">· last {when(c.last_clicked_at)}</span></td>
                <td className="px-3 py-2">
                  {c.is_active ? <span className="text-accent-text">Active</span> : (
                    <span className="text-error-text">Disabled — {c.disabled_reason} ({c.disabled_by})</span>
                  )}
                </td>
                <td className="px-3 py-2"><button type="button" className={btn} onClick={() => toggle(c)}>{c.is_active ? "Disable" : "Enable"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length === 0 && <p className="p-3 text-caption text-muted">No codes yet.</p>}
      </div>
    </section>
  );
}

/* ─── Credit history ───────────────────────────────────────────────────────── */

const KIND_LABEL: Record<string, string> = {
  earn: "Earned", reverse: "Taken back", expire: "Expired", spend: "Used", restore: "Returned", adjust: "Adjusted",
};

function CreditTab() {
  const [phone, setPhone] = useState("");
  const [rows, setRows] = useState<LedgerEntry[] | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((p?: string) => {
    setError(null);
    listLedger(p || undefined)
      .then((r) => { setRows(r.items); setBalance(r.balance_rupees); })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => load(), [load]);

  return (
    <section>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); load(phone.trim()); }}>
        <label className="block">
          <span className="text-caption text-muted">Customer phone (blank = latest for everyone)</span>
          <input className={`${input} mt-1 font-mono`} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <button type="submit" className={btnPrimary}>Show</button>
        {balance !== null && <span className="pb-2 text-body">Balance: <strong className="font-mono">₹{balance}</strong></span>}
      </form>
      <p className="mt-2 text-[12px] text-muted">Credit history can&apos;t be edited or deleted — every change is a new line.</p>
      <ErrorLine error={error} />
      <div className="mt-4 overflow-x-auto rounded-card border border-hairline bg-chalk-white">
        <table className="w-full text-left text-caption">
          <thead className="bg-mist-navy/60 text-muted">
            <tr><th className="px-3 py-2">When</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Change</th><th className="px-3 py-2">Why</th><th className="px-3 py-2">By</th></tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {(rows ?? []).map((e) => (
              <tr key={e.id} className={e.needs_review ? "bg-error-bg/40" : undefined}>
                <td className="px-3 py-2">{when(e.created_at)}</td>
                <td className="px-3 py-2">{e.user.name ?? "—"} <span className="font-mono text-muted">{e.user.phone}</span></td>
                <td className="px-3 py-2 font-mono">
                  {KIND_LABEL[e.kind ?? ""] ?? e.kind} {(e.amount_rupees ?? 0) < 0 ? "−" : "+"}₹{Math.abs(e.amount_rupees ?? 0)}
                  {e.shortfall_rupees ? <span className="block text-error-text">₹{e.shortfall_rupees} couldn&apos;t be taken back</span> : null}
                </td>
                <td className="px-3 py-2">{e.reason}{e.kind === "earn" && e.expires_at ? <span className="block text-muted">expires {when(e.expires_at)}</span> : null}</td>
                <td className="px-3 py-2 text-muted">{e.created_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length === 0 && <p className="p-3 text-caption text-muted">No credit yet.</p>}
      </div>
    </section>
  );
}

/* ─── Blocked numbers ──────────────────────────────────────────────────────── */

function BlockedTab() {
  const [rows, setRows] = useState<BlockedPhone[] | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listBlocked(showRemoved).then((r) => setRows(r.items)).catch((e: Error) => setError(e.message));
  }, [showRemoved]);
  useEffect(load, [load]);

  const add = async () => {
    setError(null);
    try {
      await blockPhone(phone.trim(), reason.trim() || undefined);
      setPhone("");
      setReason("");
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section>
      <p className="text-caption text-muted">A blocked number can&apos;t get a code, can&apos;t be referred, and earns no credit.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="block"><span className="text-caption text-muted">Phone</span>
          <input className={`${input} mt-1 font-mono`} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="block flex-1"><span className="text-caption text-muted">Reason</span>
          <input className={`${input} mt-1`} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button type="button" className={btnPrimary} disabled={!phone.trim()} onClick={add}>Block</button>
      </div>
      <label className="mt-3 flex items-center gap-2 text-caption">
        <input type="checkbox" checked={showRemoved} onChange={(e) => setShowRemoved(e.target.checked)} /> Show removed
      </label>
      <ErrorLine error={error} />
      <ul className="mt-3 divide-y divide-hairline rounded-card border border-hairline bg-chalk-white">
        {(rows ?? []).map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 px-3 py-2 text-caption">
            <span>
              <span className="font-mono text-ink-navy">{b.phone}</span>
              {b.reason && <span className="text-muted"> · {b.reason}</span>}
              <span className="block text-[11px] text-muted">
                Added by {b.added_by} · {when(b.created_at)}
                {b.is_active === false && ` · removed by ${b.removed_by} ${when(b.removed_at)}`}
              </span>
            </span>
            {b.is_active !== false && (
              <button type="button" className={btn} onClick={() => unblockPhone(b.id).then(load).catch((e: Error) => setError(e.message))}>
                Remove
              </button>
            )}
          </li>
        ))}
        {rows && rows.length === 0 && <li className="px-3 py-2 text-caption text-muted">No blocked numbers.</li>}
      </ul>
    </section>
  );
}
