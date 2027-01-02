import type { Metadata } from "next";

import LandingPage from "@/components/landing/LandingPage";
import "@/components/landing/landing.css";

// Title and description stay exactly as in src/app/layout.tsx; this page
// only adds the share preview image.
const TITLE = "Draep - Stitch Your Wish";
const DESCRIPTION =
  "Design your custom garment on the phone. A Measurement Captain visits your home to measure, then delivers and trials — fixes included.";
const SHARE_IMAGE = {
  url: "/landing/share-temple-silk.jpg",
  width: 1200,
  height: 630,
  alt: "Temple Silk Classic blouse by Draep",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://draep.com"),
  openGraph: {
    type: "website",
    siteName: "Draep",
    url: "/",
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [SHARE_IMAGE.url],
  },
};

export default function Home() {
  return <LandingPage />;
}
