"use client";

import { useState } from "react";
import Link from "next/link";

import { BOOKING_OPTIONS, BOOK_HREF, whatsappHref } from "./landing-data";

function Field({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="lnd-bar-field">
      <span className="lnd-bar-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <svg className="lnd-bar-chev" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}

/**
 * Hero booking bar. The three choices are a guide for the visitor; the
 * main button always opens the booking app. The small WhatsApp link
 * carries the choices into the message.
 */
export default function BookingBar() {
  const [what, setWhat] = useState(BOOKING_OPTIONS.what[0]);
  const [where, setWhere] = useState(BOOKING_OPTIONS.where[0]);
  const [when, setWhen] = useState(BOOKING_OPTIONS.when[0]);

  const waMessage = `Hi Draep! I'd like a free home visit. I need: ${what}. Area: ${where}. When: ${when}.`;

  return (
    <div className="lnd-bar-wrap">
      <div className="lnd-bar">
        <Field label="What do you need?" options={BOOKING_OPTIONS.what} value={what} onChange={setWhat} />
        <Field label="Where?" options={BOOKING_OPTIONS.where} value={where} onChange={setWhere} />
        <Field label="When?" options={BOOKING_OPTIONS.when} value={when} onChange={setWhen} />
        <Link href={BOOK_HREF} className="lnd-btn lnd-btn-orange lnd-bar-btn" data-book="bar">
          Book a free visit
        </Link>
      </div>
      <p className="lnd-bar-note">
        The visit is free and you pick the slot in the app, or{" "}
        <a href={whatsappHref(waMessage)} target="_blank" rel="noopener noreferrer">
          WhatsApp us
        </a>
        .
      </p>
    </div>
  );
}
