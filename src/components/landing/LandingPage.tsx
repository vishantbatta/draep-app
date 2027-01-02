/**
 * Draep landing page, built from the design draep-home-page.pdf.
 * Server-rendered; only the booking bar and the scroll fade-in use
 * JavaScript. Every booking button goes to BOOK_HREF (/app/create).
 */

import Link from "next/link";

import AreasMap from "./AreasMap";
import BookingBar from "./BookingBar";
import Reveal from "./Reveal";
import {
  ANDROID_APP_URL,
  AREAS,
  BOOK_HREF,
  DESIGNS,
  DESIGN_COUNT,
  DESIGN_PRICE_RANGE,
  EMAIL,
  EXPLORE_HREF,
  FAQS,
  FOOTER_COLUMNS,
  GARMENTS,
  GOOGLE_REVIEWS_URL,
  GROUPS,
  GUIDES,
  GUIDE_HREF,
  HERO_PHOTOS,
  LEGAL_LINKS,
  NAV_LINKS,
  PRICES_CHECKED_ON,
  PRICE_ROWS,
  RATING,
  REVIEWS,
  STEPS,
  WA_DISPLAY,
  WA_GENERAL_MESSAGE,
  anchor,
  designHref,
  reviewerLabel,
  rupees,
  whatsappHref,
} from "./landing-data";

/* ---------------------------------------------------------------- icons */

const Arrow = () => (
  <svg className="lnd-ico" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Star = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="m10 1.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z" fill="currentColor" />
  </svg>
);

const Stars = ({ className = "" }: { className?: string }) => (
  <span className={`lnd-stars ${className}`} aria-hidden="true">
    <Star />
    <Star />
    <Star />
    <Star />
    <Star />
  </span>
);

const PinIcon = () => (
  <svg className="lnd-ico" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 14.5s4.6-4.2 4.6-7.6A4.6 4.6 0 0 0 3.4 6.9c0 3.4 4.6 7.6 4.6 7.6Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="8" cy="6.9" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

const ChatIcon = () => (
  <svg className="lnd-ico" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 2.8a7.2 7.2 0 0 0-6.3 10.7L2.8 17.2l3.8-.9A7.2 7.2 0 1 0 10 2.8Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M7 8.6h6M7 11.4h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const DocIcon = () => (
  <svg className="lnd-ico" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M5 2.8h6.5L15 6.3v10.9H5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M7.5 10h5M7.5 13h5M11.2 3v3.5H15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const CalendarIcon = () => (
  <svg className="lnd-ico" viewBox="0 0 20 20" aria-hidden="true">
    <rect x="3" y="4.2" width="14" height="12.8" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M3 8h14M7 2.6v3M13 2.6v3M7.6 12.2l1.7 1.7 3.2-3.3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Five small tape marks used before section labels. */
const Eyebrow = ({ children, light = false }: { children: React.ReactNode; light?: boolean }) => (
  <p className={`lnd-eyebrow${light ? " lnd-eyebrow-light" : ""}`}>
    <span className="lnd-eyebrow-tape" aria-hidden="true" />
    {children}
  </p>
);

/** The orange measuring tape above the navy steps band, marked 1–22. */
const Tape = () => (
  <div className="lnd-tape" aria-hidden="true">
    {Array.from({ length: 23 }, (_, i) => (
      <span key={i} className="lnd-tape-cell">
        {i > 0 && <span className={`lnd-tape-num${i % 2 ? " lnd-tape-odd" : ""}`}>{i}</span>}
      </span>
    ))}
  </div>
);

/* --------------------------------------------------------------- header */

function Header() {
  return (
    <header className="lnd-header">
      <div className="lnd-wrap lnd-header-in">
        <a href="#top" className="lnd-logo" aria-label="Draep home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-lockup.png" alt="draep" width={293} height={180} />
        </a>
        <nav className="lnd-nav" aria-label="Main">
          {NAV_LINKS.map((l) =>
            l.href.startsWith("/") ? (
              <Link key={l.label} href={l.href}>
                {l.label}
              </Link>
            ) : (
              <a key={l.label} href={l.href}>
                {l.label}
              </a>
            ),
          )}
        </nav>
        <Link href={BOOK_HREF} className="lnd-btn lnd-btn-orange lnd-header-book" data-book="header">
          Book now
        </Link>
        <details className="lnd-menu">
          <summary aria-label="Menu">
            <span />
            <span />
            <span />
          </summary>
          <div className="lnd-menu-panel">
            {NAV_LINKS.map((l) =>
              l.href.startsWith("/") ? (
                <Link key={l.label} href={l.href}>
                  {l.label}
                </Link>
              ) : (
                <a key={l.label} href={l.href}>
                  {l.label}
                </a>
              ),
            )}
          </div>
        </details>
      </div>
    </header>
  );
}

/* ----------------------------------------------------------------- page */

export default function LandingPage() {
  const hp = HERO_PHOTOS;
  return (
    <div className="lnd" id="top">
      <Reveal />
      <Header />

      <main>
        {/* 1. Hero */}
        <section className="lnd-hero">
          <div className="lnd-wrap">
            <div className="lnd-hero-grid">
              <div className="lnd-hero-copy">
                <Eyebrow>Doorstep tailor in Bengaluru</Eyebrow>
                <h1 className="lnd-h1">
                  <span className="lnd-h1-l">Blouse stitching,</span>{" "}
                  <span className="lnd-h1-l">
                    <span className="lnd-hl">measured</span>
                  </span>{" "}
                  <span className="lnd-h1-l">
                    <span className="lnd-hl lnd-hl-line">at your door</span>
                  </span>
                </h1>
                <p className="lnd-lead">
                  A trained Measurement Captain comes home, measures you and collects your fabric. Your blouse
                  comes back for trial in as little as 48 hours.
                </p>
                <a href={anchor("reviews")} className="lnd-rating">
                  <Stars />
                  <strong>{RATING.value}</strong>
                  <span>from {RATING.count} Google reviews</span>
                </a>
              </div>

              <div className="lnd-hero-photos">
                <figure className="lnd-hero-main">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={hp.main.src} width={hp.main.w} height={hp.main.h} alt={`${hp.main.name} blouse`} fetchPriority="high" decoding="async" />
                  <figcaption>{hp.main.name}</figcaption>
                </figure>
                <figure className="lnd-hero-small">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={hp.top.src} width={hp.top.w} height={hp.top.h} alt={`${hp.top.name} blouse, back view`} decoding="async" />
                  <figcaption>{hp.top.name}</figcaption>
                </figure>
                <figure className="lnd-hero-small">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={hp.bottom.src} width={hp.bottom.w} height={hp.bottom.h} alt={`${hp.bottom.name} blouse, side view`} decoding="async" />
                  <figcaption>{hp.bottom.name}</figcaption>
                </figure>
              </div>
            </div>
            <BookingBar />
          </div>
        </section>

        {/* 2. Garments */}
        <section className="lnd-sec" id="stitch">
          <div className="lnd-wrap lnd-rv">
            <h2 className="lnd-h2">What would you like stitched?</h2>
            <div className="lnd-garments">
              {GARMENTS.map((g, i) => (
                <article key={g.name} className={`lnd-garment${i === 0 ? " lnd-garment-wide" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.img.src} width={g.img.w} height={g.img.h} alt={`${g.name}, sample image`} loading="lazy" decoding="async" />
                  <h3>{g.name}</h3>
                  <p className="lnd-garment-text">{g.text}</p>
                  <p className="lnd-garment-price">
                    from <strong>{rupees(g.price)}</strong>
                  </p>
                  {g.link.href.startsWith("/") ? (
                    <Link href={g.link.href} className="lnd-link" data-book={g.link.href === BOOK_HREF ? "garment" : undefined}>
                      {g.link.label} <Arrow />
                    </Link>
                  ) : (
                    <a href={g.link.href} className="lnd-link">
                      {g.link.label} <Arrow />
                    </a>
                  )}
                </article>
              ))}
            </div>
            <p className="lnd-note">Sample images. Prices checked on {PRICES_CHECKED_ON}.</p>
          </div>
        </section>

        {/* 3. Steps */}
        <section className="lnd-steps" id="how">
          <Tape />
          <div className="lnd-wrap lnd-steps-in lnd-rv">
            <h2 className="lnd-h2 lnd-h2-light">From your door and back to it</h2>
            <ol className="lnd-step-list">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <span className="lnd-step-num">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
            <a href={anchor("faq")} className="lnd-btn lnd-btn-white">
              See what happens at a visit
            </a>
          </div>
        </section>

        {/* 4. Designs */}
        <section className="lnd-sec" id="designs">
          <div className="lnd-wrap lnd-rv">
            <div className="lnd-sec-head">
              <div>
                <h2 className="lnd-h2 lnd-h2-tight">Pick a design, see its price</h2>
                <p className="lnd-sub">
                  {DESIGN_COUNT} blouse designs from {rupees(DESIGN_PRICE_RANGE.from)} to {rupees(DESIGN_PRICE_RANGE.to)}.
                </p>
              </div>
              <Link href={EXPLORE_HREF} className="lnd-btn lnd-btn-navy">
                See all {DESIGN_COUNT} designs
              </Link>
            </div>
            <div className="lnd-designs">
              {DESIGNS.map((d, i) => (
                <Link key={d.id} href={designHref(d.id)} className={`lnd-design${i === 0 ? " lnd-design-tall" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.img.src} width={d.img.w} height={d.img.h} alt={`${d.name} blouse`} loading="lazy" decoding="async" />
                  <span className="lnd-design-cap">
                    <span>{d.name}</span>
                    <strong>{rupees(d.price)}</strong>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Reviews */}
        <section className="lnd-sec lnd-cream" id="reviews">
          <div className="lnd-wrap lnd-rv">
            <Eyebrow>Customer reviews</Eyebrow>
            <div className="lnd-sec-head lnd-sec-head-low">
              <h2 className="lnd-h2 lnd-h2-tight">What customers say on Google</h2>
              <p className="lnd-rating-pill">
                <Stars />
                <strong>{RATING.value}</strong> from {RATING.count} Google reviews
              </p>
            </div>
            <div className="lnd-reviews">
              {REVIEWS.map((r) => {
                const label = reviewerLabel(r.name);
                return (
                  <figure key={r.name} className="lnd-review">
                    <Stars className="lnd-stars-sm" />
                    <blockquote>&ldquo;{r.text}&rdquo;</blockquote>
                    <figcaption>
                      <span className="lnd-avatar" aria-hidden="true">
                        {label.charAt(0)}
                      </span>
                      <span>
                        <strong>{label}</strong>
                        <small>Google review, {r.date}</small>
                      </span>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
            <p className="lnd-note">
              Reviews are quoted from Draep&apos;s Google profile as written. Rating checked on {RATING.checkedOn}.{" "}
              <a href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer">
                Read all reviews on Google
              </a>
              .
            </p>
          </div>
        </section>

        {/* 6. Price */}
        <section className="lnd-sec" id="prices">
          <div className="lnd-wrap lnd-price lnd-rv">
            <div>
              <h2 className="lnd-h2 lnd-h2-tight">
                One price, shown <br className="lnd-br-d" />
                before you say yes
              </h2>
              <p className="lnd-body">
                You see the full price for your design before you confirm. Extras such as piping, lining and latkans
                are priced up front too.
              </p>
              <Link href={BOOK_HREF} className="lnd-btn lnd-btn-navy" data-book="prices">
                Full price list
              </Link>
            </div>
            <dl className="lnd-price-rows">
              {PRICE_ROWS.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 7. Guides */}
        <section className="lnd-sec lnd-cream lnd-guides-sec" id="guides">
          <div className="lnd-wrap lnd-rv">
            <h2 className="lnd-h2">Not sure what suits you?</h2>
            <div className="lnd-guides">
              {GUIDES.map((g) => (
                <Link key={g.title} href={GUIDE_HREF} className="lnd-guide">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.img.src} width={g.img.w} height={g.img.h} alt="" loading="lazy" decoding="async" />
                  <div className="lnd-guide-body">
                    <h3>{g.title}</h3>
                    <span className="lnd-guide-text">{g.text}</span>
                    <span className="lnd-link">
                      Open the guide <Arrow />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 8. 100+ */}
        <section className="lnd-story" id="story">
          <div className="lnd-wrap lnd-story-in lnd-rv">
            <div className="lnd-story-stat">
              <span className="lnd-100">100+</span>
              <span>people asked how they get clothes stitched</span>
            </div>
            <div>
              <Eyebrow light>Why Draep exists</Eyebrow>
              <h2 className="lnd-h2 lnd-h2-light lnd-h2-tight">Made around how you actually get clothes stitched</h2>
              <p className="lnd-body lnd-body-light">
                They told us the same things: it&apos;s hard to find a tailor you trust, fittings mean trips across the
                city, and a blouse is the hardest piece to get right. So Draep comes to you. We measure you at home,
                stitch to your 22 measurements, and bring it back for you to try.
              </p>
              <a href={anchor("how")} className="lnd-btn lnd-btn-white">
                <Arrow /> See how it works
              </a>
            </div>
          </div>
        </section>

        {/* 9. Areas */}
        <section className="lnd-sec" id="areas">
          <div className="lnd-wrap lnd-areas lnd-rv">
            <div className="lnd-areas-map">
              <AreasMap />
              <p className="lnd-note">
                Schematic map of south-east Bengaluru, not to scale. Your exact address is checked when you book.
              </p>
            </div>
            <div className="lnd-areas-copy">
              <Eyebrow>Where we visit</Eyebrow>
              <h2 className="lnd-h2 lnd-h2-tight">
                Areas served <br />
                in Bengaluru
              </h2>
              <p className="lnd-body">
                Draep visits homes in Harlur, HSR Layout, Sarjapur Road and Kasavanahalli, plus nearby places within
                about 5 km. Your pincode is checked when you book.
              </p>
              <ul className="lnd-chips">
                {AREAS.map((a) => (
                  <li key={a}>
                    <PinIcon />
                    {a}
                  </li>
                ))}
              </ul>
              <p className="lnd-body lnd-body-sm">
                Hard-to-find size? See <a href={anchor("guides")}>plus-size and petite blouses</a>.
              </p>
              <p className="lnd-body lnd-body-sm">
                Live in a large society? See <a href={anchor("groups")}>society offers</a> or{" "}
                <a href={GROUPS[1].href} target="_blank" rel="noopener noreferrer">
                  bring Draep to your society
                </a>
                .
              </p>
            </div>
          </div>
        </section>

        {/* 10. Groups */}
        <section className="lnd-sec lnd-sec-groups" id="groups">
          <div className="lnd-wrap lnd-rv">
            <h2 className="lnd-h2">Booking for more than one?</h2>
            <ul className="lnd-groups">
              {GROUPS.map((g) => (
                <li key={g.name}>
                  <a href={g.href} target="_blank" rel="noopener noreferrer">
                    <strong>{g.name}</strong>
                    <span>{g.text}</span>
                    <Arrow />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 11. FAQ */}
        <section className="lnd-sec lnd-cream" id="faq">
          <div className="lnd-wrap lnd-faq-wrap lnd-rv">
            <h2 className="lnd-h2">Questions people ask before booking</h2>
            <dl className="lnd-faq">
              {FAQS.map((f) => (
                <div key={f.q}>
                  <dt>
                    <span className="lnd-q" aria-hidden="true">
                      Q
                    </span>
                    {f.q}
                  </dt>
                  <dd>{f.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 12. Closing */}
        <section className="lnd-sec lnd-cta-sec">
          <div className="lnd-wrap lnd-rv">
            <div className="lnd-cta">
              <svg className="lnd-cta-deco lnd-cta-deco-1" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="25" cy="75" r="11" fill="none" stroke="currentColor" strokeWidth="6" />
                <circle cx="25" cy="40" r="11" fill="none" stroke="currentColor" strokeWidth="6" />
                <path d="M33 68 95 20M33 47l62 18" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
              </svg>
              <svg className="lnd-cta-deco lnd-cta-deco-2" viewBox="0 0 100 60" aria-hidden="true">
                <ellipse cx="32" cy="24" rx="28" ry="14" fill="none" stroke="currentColor" strokeWidth="6" />
                <path d="M4 24v14c0 8 12 14 28 14s28-6 28-14V24M60 34h34v12H60" fill="none" stroke="currentColor" strokeWidth="6" />
              </svg>
              <svg className="lnd-cta-deco lnd-cta-deco-3" viewBox="0 0 120 80" aria-hidden="true">
                <circle cx="14" cy="62" r="9" fill="none" stroke="currentColor" strokeWidth="6" />
                <path d="M22 56 110 8" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
              </svg>
              <h2 className="lnd-h2 lnd-h2-light">Ready when you are</h2>
              <p>Book a free home visit today. We&apos;ll take it from there.</p>
              <div className="lnd-cta-btns">
                <Link href={BOOK_HREF} className="lnd-btn lnd-btn-orange" data-book="closing">
                  <CalendarIcon /> Book a free visit
                </Link>
                <a href={whatsappHref(WA_GENERAL_MESSAGE)} className="lnd-btn lnd-btn-ghost" target="_blank" rel="noopener noreferrer">
                  <ChatIcon /> WhatsApp us
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="lnd-footer">
        <div className="lnd-wrap">
          <div className="lnd-foot-top">
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-lockup.png" alt="draep" width={293} height={180} className="lnd-foot-logo" loading="lazy" />
              <p>Doorstep tailoring in Bengaluru. We measure you at home and bring the finished blouse back for trial.</p>
            </div>
            <div className="lnd-contacts">
              <a href={whatsappHref(WA_GENERAL_MESSAGE)} target="_blank" rel="noopener noreferrer">
                <ChatIcon />
                <span>
                  <small>WhatsApp</small>
                  <strong>{WA_DISPLAY}</strong>
                </span>
              </a>
              <a href={`mailto:${EMAIL}`}>
                <DocIcon />
                <span>
                  <small>Email</small>
                  <strong>{EMAIL}</strong>
                </span>
              </a>
            </div>
          </div>
          <div className="lnd-foot-cols">
            {FOOTER_COLUMNS.map((c) => (
              <div key={c.title}>
                <h3>{c.title}</h3>
                <ul>
                  {c.links.map((l) => (
                    <li key={l.label}>
                      {l.href.startsWith("/") ? (
                        <Link href={l.href}>{l.label}</Link>
                      ) : l.href === ANDROID_APP_URL ? (
                        <a href={l.href} target="_blank" rel="noopener noreferrer">
                          {l.label}
                        </a>
                      ) : (
                        <a href={l.href}>{l.label}</a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="lnd-foot-areas">
            <span className="lnd-foot-areas-label">
              <PinIcon /> We visit homes in
            </span>
            <ul>
              {AREAS.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
          <div className="lnd-foot-legal">
            <span>© 2026 Draep Technologies Pvt. Ltd.</span>
            <span className="lnd-foot-legal-links">
              {LEGAL_LINKS.map((l) => (
                <Link key={l.href} href={l.href}>
                  {l.label}
                </Link>
              ))}
            </span>
          </div>
        </div>
        <div className="lnd-wordmark" aria-hidden="true">
          draep
        </div>
      </footer>
    </div>
  );
}
