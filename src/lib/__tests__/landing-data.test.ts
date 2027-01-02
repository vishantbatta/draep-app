import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  BOOK_HREF,
  DESIGNS,
  FOOTER_COLUMNS,
  GARMENTS,
  GROUPS,
  GUIDE_HREF,
  LEGAL_LINKS,
  NAV_LINKS,
  REVIEWS,
  SECTION,
  SHOW_REVIEWER_NAMES,
  designHref,
  reviewerLabel,
  rupees,
} from "@/components/landing/landing-data";

const pageSource = readFileSync(
  fileURLToPath(new URL("../../components/landing/LandingPage.tsx", import.meta.url)),
  "utf8",
);

const sectionIds = new Set<string>(Object.values(SECTION));
// Routes that exist in src/app and that the landing page may link to.
const APP_ROUTES = ["/app/create", "/app/explore", "/tnc", "/privacy"];

function isAllowed(href: string): boolean {
  if (href.startsWith("#")) return sectionIds.has(href.slice(1)) || href === "#top";
  if (href.startsWith("/app/explore/")) return /^\/app\/explore\/[0-9a-f-]{36}$/.test(href);
  if (href.startsWith("/")) return APP_ROUTES.includes(href);
  return /^(https:\/\/wa\.me\/918147497006\?text=|mailto:info@draep\.com$|https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.draep$|https:\/\/share\.google\/)/.test(
    href,
  );
}

describe("landing page links", () => {
  it("sends every booking button to /app/create", () => {
    expect(BOOK_HREF).toBe("/app/create");
    // Every element marked as a booking button links to BOOK_HREF.
    const bookButtons = pageSource.match(/<Link[^>]*data-book=[^>]*>/g) ?? [];
    expect(bookButtons.length).toBeGreaterThanOrEqual(3);
    for (const tag of bookButtons) {
      expect(tag).toMatch(/href=\{(BOOK_HREF|g\.link\.href)\}/);
    }
    expect(GARMENTS.filter((g) => g.link.label === "Book in the app").every((g) => g.link.href === BOOK_HREF)).toBe(true);
  });

  it("only links to pages and sections that exist", () => {
    const hrefs = [
      ...NAV_LINKS.map((l) => l.href),
      ...GARMENTS.map((g) => g.link.href),
      ...DESIGNS.map((d) => designHref(d.id)),
      ...GROUPS.map((g) => g.href),
      GUIDE_HREF,
      ...FOOTER_COLUMNS.flatMap((c) => c.links.map((l) => l.href)),
      ...LEGAL_LINKS.map((l) => l.href),
    ];
    for (const href of hrefs) expect(isAllowed(href), href).toBe(true);
  });

  it("gives every anchor target a section on the page", () => {
    for (const id of sectionIds) {
      expect(pageSource.includes(`id="${id}"`), id).toBe(true);
    }
  });

  it("drops the footer links the team removed", () => {
    const labels = FOOTER_COLUMNS.flatMap((c) => c.links.map((l) => l.label));
    for (const gone of ["Festival deadlines 2027", "Brand ambassadors", "Host a Stitch Day", "Partner with us"]) {
      expect(labels).not.toContain(gone);
    }
  });

  it("names the group in each group WhatsApp message", () => {
    for (const g of GROUPS) {
      expect(decodeURIComponent(g.href)).toContain(g.name);
    }
  });
});

describe("reviewer names", () => {
  it("shows first initials only while SHOW_REVIEWER_NAMES is off", () => {
    expect(SHOW_REVIEWER_NAMES).toBe(false);
    expect(REVIEWS.map((r) => reviewerLabel(r.name))).toEqual(["S.", "U.", "S."]);
  });

  it("shows full names when switched on", () => {
    expect(reviewerLabel("Usha Harinarayan", true)).toBe("Usha Harinarayan");
  });
});

describe("prices", () => {
  it("formats rupees Indian-style", () => {
    expect(rupees(699)).toBe("₹699");
    expect(rupees(1199)).toBe("₹1,199");
    expect(GARMENTS.map((g) => g.price)).toEqual([699, 1199, 799, 499]);
  });
});
