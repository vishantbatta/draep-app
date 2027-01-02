/**
 * Content for the landing page (src/app/page.tsx), taken from the design
 * draep-home-page.pdf. Prices and design ids match the live catalogue
 * (GET /api/v1/catalog/garments and /api/v1/library) as checked on
 * 2 January 2027.
 */

/* ------------------------------------------------------------------ */
/* Reviewer names                                                      */
/* ------------------------------------------------------------------ */

/**
 * Set to true once every reviewer has agreed to be quoted by name.
 * While false, each review shows only the first initial ("S.").
 */
export const SHOW_REVIEWER_NAMES = false;

/* ------------------------------------------------------------------ */
/* Links                                                               */
/* ------------------------------------------------------------------ */

/** Where every booking button goes (same as the old landing page). */
export const BOOK_HREF = "/app/create";
export const EXPLORE_HREF = "/app/explore";

export const WA_PHONE = "918147497006";
export const WA_DISPLAY = "+91 81474 97006";
export const EMAIL = "info@draep.com";
export const GOOGLE_REVIEWS_URL = "https://share.google/KqaA70byoQ8YFDVjr";
export const ANDROID_APP_URL =
  "https://play.google.com/store/apps/details?id=com.draep";

export function whatsappHref(message: string): string {
  return `https://wa.me/${WA_PHONE}?text=${encodeURIComponent(message)}`;
}

export const WA_GENERAL_MESSAGE =
  "Hi Draep! I'd like to book a free home visit for blouse stitching.";

/** Section anchors on this page. */
export const SECTION = {
  stitch: "stitch",
  how: "how",
  designs: "designs",
  reviews: "reviews",
  prices: "prices",
  guides: "guides",
  story: "story",
  areas: "areas",
  groups: "groups",
  faq: "faq",
} as const;

export const anchor = (id: (typeof SECTION)[keyof typeof SECTION]) => `#${id}`;

export const NAV_LINKS = [
  { label: "Designs", href: EXPLORE_HREF },
  { label: "Prices", href: anchor("prices") },
  { label: "How it works", href: anchor("how") },
  { label: "Style guides", href: anchor("guides") },
  { label: "Our story", href: anchor("story") },
  { label: "Partners", href: anchor("groups") },
];

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

export const RATING = { value: "5.0", count: 7, checkedOn: "28 December 2026" };

export const HERO_PHOTOS = {
  main: { src: "/landing/hero-temple-silk.webp", w: 502, h: 754, name: "Temple Silk Classic" },
  top: { src: "/landing/hero-boat-neck.webp", w: 534, h: 816, name: "Boat Neck Elegance" },
  bottom: { src: "/landing/hero-back-keyhole.webp", w: 405, h: 816, name: "Back Keyhole Classic" },
};

export const BOOKING_OPTIONS = {
  what: ["Saree blouse", "Kurti", "Salwar", "Ready-to-wear saree"],
  where: ["HSR Layout", "Sarjapur Road", "Harlur", "Kasavanahalli", "Nearby (within 5 km)"],
  when: ["This week", "Next week", "Later"],
};

/* ------------------------------------------------------------------ */
/* Garments                                                            */
/* ------------------------------------------------------------------ */

export type Garment = {
  name: string;
  text: string;
  price: number;
  img: { src: string; w: number; h: number };
  link: { label: string; href: string };
};

export const GARMENTS: Garment[] = [
  {
    name: "Saree blouse",
    text: "Princess, katori, padded or plain. 50 designs, or bring your own photo.",
    price: 699,
    img: { src: "/landing/garment-blouse.webp", w: 686, h: 987 },
    link: { label: "See blouse prices", href: anchor("prices") },
  },
  {
    name: "Ready-to-wear saree",
    text: "Your own saree with fixed pleats.",
    price: 1199,
    img: { src: "/landing/garment-rtw-saree.webp", w: 283, h: 604 },
    link: { label: "How it works", href: anchor("how") },
  },
  {
    name: "Kurti",
    text: "Cut to your measurements.",
    price: 799,
    img: { src: "/landing/garment-kurti.webp", w: 371, h: 544 },
    link: { label: "Book in the app", href: BOOK_HREF },
  },
  {
    name: "Salwar",
    text: "Pleated, to your waist and length.",
    price: 499,
    img: { src: "/landing/garment-salwar.webp", w: 369, h: 545 },
    link: { label: "Book in the app", href: BOOK_HREF },
  },
];

export const PRICES_CHECKED_ON = "28 December 2026";

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

export const STEPS = [
  { title: "Book", text: "Pick a 3-hour slot. The visit is free." },
  {
    title: "Get measured",
    text: "Your Measurement Captain takes 22 measurements, helps with the design and collects your fabric.",
  },
  {
    title: "We stitch",
    text: "A trained tailor makes it to the agreed design, and it is checked before it leaves the hub.",
  },
  { title: "Try it at home", text: "If the fit is not right, we alter it free within 7 days." },
];

/* ------------------------------------------------------------------ */
/* Designs (ids and prices from the live design library)               */
/* ------------------------------------------------------------------ */

export type Design = { id: string; name: string; price: number; img: { src: string; w: number; h: number } };

export const DESIGN_COUNT = 50;
export const DESIGN_PRICE_RANGE = { from: 699, to: 1629 };

export const DESIGNS: Design[] = [
  { id: "aed74fff-9ca0-4e4e-8822-254149bd2424", name: "Bridal Zardozi Classic", price: 1329, img: { src: "/landing/design-bridal-zardozi.webp", w: 520, h: 816 } },
  { id: "93e392cc-b660-410f-ab4a-b97a1568de42", name: "Princess Evening Sculpt", price: 1629, img: { src: "/landing/design-princess-evening.webp", w: 515, h: 816 } },
  { id: "fbbbee37-6caf-4ca0-882d-d2532ecf1bf9", name: "Elbow Grace", price: 849, img: { src: "/landing/design-elbow-grace.webp", w: 416, h: 816 } },
  { id: "6cafb68e-9066-4052-b3f6-3520e825870e", name: "Boat Neck Elegance", price: 1079, img: { src: "/landing/design-boat-neck.webp", w: 485, h: 816 } },
  { id: "8114aa4f-3015-4759-a039-f5121e06a88c", name: "Latkan Festival Tassel", price: 1099, img: { src: "/landing/design-latkan-tassel.webp", w: 560, h: 816 } },
  { id: "f986e173-6875-42ee-9939-b4a05f3ce1e0", name: "Halter Glam", price: 1099, img: { src: "/landing/design-halter-glam.webp", w: 502, h: 816 } },
  { id: "fb8f742c-8b3f-4aa0-b232-a376067597f0", name: "Midnight Velvet", price: 1428, img: { src: "/landing/design-midnight-velvet.webp", w: 467, h: 816 } },
];

export const designHref = (id: string) => `${EXPLORE_HREF}/${id}`;

/* ------------------------------------------------------------------ */
/* Reviews (quoted word for word from Draep's Google profile)          */
/* ------------------------------------------------------------------ */

export type Review = { name: string; date: string; text: string };

export const REVIEWS: Review[] = [
  {
    name: "Shikha Verma",
    date: "December 2026",
    text: "The best part is the convenience. They come to your home to take measurements at a time slot of your choice, so there's no need to step out or travel anywhere. Once the blouse is ready, it's delivered right to your doorstep.",
  },
  {
    name: "Usha Harinarayan",
    date: "December 2026",
    text: "Honestly, I was initially quite hesitant to trust a new tailor with my blouses, as I\u2019ve often had issues with loose fitting around the armholes. But this team has really impressed me. They actually have a quality check process before delivering the outfits, which makes such a difference.",
  },
  {
    name: "Sanjana Malhotra",
    date: "December 2026",
    text: "What makes them even better is their doorstep service. They come home, take your measurements, understand the design you have in mind, and bring your dream blouse to life.",
  },
];

/** The name shown on the page: full name, or first initial only. */
export function reviewerLabel(name: string, showNames: boolean = SHOW_REVIEWER_NAMES): string {
  const trimmed = name.trim();
  if (showNames) return trimmed;
  return trimmed ? `${trimmed[0].toUpperCase()}.` : "";
}

/* ------------------------------------------------------------------ */
/* Price promise                                                       */
/* ------------------------------------------------------------------ */

export const PRICE_ROWS = [
  { label: "Home visit and measuring", value: "Free" },
  { label: "Fabric pickup and delivery", value: "Included" },
  { label: "Fit alterations for 7 days", value: "Free" },
  { label: "If we damage your fabric", value: "Covered in writing" },
  { label: "Your 22 measurements", value: "Saved for next time" },
];

/* ------------------------------------------------------------------ */
/* Guides                                                              */
/* ------------------------------------------------------------------ */

export const GUIDES = [
  { title: "Find your neckline", text: "By body type and face shape.", img: { src: "/landing/guide-neckline.webp", w: 485, h: 816 } },
  { title: "Choose a colour", text: "Four blouse colours for every saree.", img: { src: "/landing/guide-colour.webp", w: 550, h: 816 } },
  { title: "Plus-size and petite", text: "What changes in the cut.", img: { src: "/landing/guide-plus-petite.webp", w: 523, h: 816 } },
];

/** There are no guide pages yet: each guide opens the design library. */
export const GUIDE_HREF = EXPLORE_HREF;

/* ------------------------------------------------------------------ */
/* Areas                                                               */
/* ------------------------------------------------------------------ */

export const AREAS = ["HSR Layout", "Sarjapur Road", "Harlur", "Kasavanahalli"];

/* ------------------------------------------------------------------ */
/* Groups                                                              */
/* ------------------------------------------------------------------ */

export const GROUPS = [
  { name: "Kitty groups", text: "One visit for everyone" },
  { name: "Apartment societies", text: "A Draep day in your clubhouse" },
  { name: "Wedding parties", text: "Everyone ready by the date" },
  { name: "Women's organisations", text: "Member offers and measuring days" },
].map((g) => ({
  ...g,
  href: whatsappHref(`Hi Draep! I'd like to book for our group (${g.name}). Please share the details.`),
}));

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

export const FAQS = [
  {
    q: "How much does blouse stitching cost in Bangalore?",
    a: "At Draep, blouse stitching starts at ₹699. The design, lining, padding and add-ons such as piping or latkans change the total. You see the full price before you confirm, and the home measuring visit is free.",
  },
  {
    q: "Can a blouse be stitched in 2 days?",
    a: "Yes, for many designs. Draep can deliver a blouse for trial in as little as 48 hours in the areas it serves. Heavy or complex designs take longer. You get a delivery date in writing when the order is confirmed.",
  },
  {
    q: "Is there a tailor who comes home in Bangalore?",
    a: "Yes. Draep sends a trained Measurement Captain to your home in Harlur, HSR Layout, Sarjapur Road and Kasavanahalli. They take your measurements, help you choose a design and collect your fabric. The visit is free.",
  },
  {
    q: "Which areas in Bengaluru does Draep serve?",
    a: "Draep serves Harlur, HSR Layout, Sarjapur Road and Kasavanahalli, plus nearby places within about 5 km. Your pincode is checked when you book.",
  },
  {
    q: "What happens if the blouse does not fit?",
    a: "Draep alters it free if you report a fit problem within 7 days of delivery, for up to 2 rounds. If a Draep measuring or stitching mistake makes it unwearable, it is remade free when fabric is available, or the stitching charge is refunded.",
  },
  {
    q: "What does Draep stitch besides blouses?",
    a: "Draep is blouse first. The booking app also lists kurtis from ₹799, salwars from ₹499 and ready-to-wear saree conversion from ₹1,199.",
  },
];

/* ------------------------------------------------------------------ */
/* Footer                                                              */
/* ------------------------------------------------------------------ */

export const FOOTER_COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Get it stitched",
    links: [
      { label: "Blouse designs", href: EXPLORE_HREF },
      { label: "Blouse prices", href: anchor("prices") },
      { label: "48-hour blouse", href: anchor("faq") },
      { label: "Home visit", href: anchor("how") },
      { label: "Ready-to-wear saree", href: anchor("stitch") },
      { label: "Plus-size and petite", href: anchor("guides") },
    ],
  },
  {
    title: "Find your style",
    links: [
      { label: "All guides", href: anchor("guides") },
      { label: "Style finder", href: anchor("guides") },
      { label: "Colour guide", href: anchor("guides") },
      { label: "Types of blouse cuts", href: anchor("guides") },
      { label: "FAQ", href: anchor("faq") },
    ],
  },
  {
    title: "Groups and events",
    links: [
      { label: "Kitty groups", href: anchor("groups") },
      { label: "Women's organisations", href: anchor("groups") },
      { label: "Apartment societies", href: anchor("groups") },
      { label: "Wedding party pack", href: anchor("groups") },
    ],
  },
  {
    title: "Draep",
    links: [
      { label: "Our story", href: anchor("story") },
      { label: "About us", href: anchor("story") },
      { label: "Android app", href: ANDROID_APP_URL },
    ],
  },
];

export const LEGAL_LINKS = [
  { label: "Terms & conditions", href: "/tnc" },
  { label: "Privacy policy", href: "/privacy" },
];

/** Indian-style rupee formatting: 1199 -> "₹1,199". */
export function rupees(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}
