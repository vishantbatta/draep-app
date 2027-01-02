"use client";

import { useEffect } from "react";

/**
 * Fades sections in as they scroll into view. Content stays visible
 * without JavaScript, and the CSS switches the effect off for
 * "reduce motion".
 */
export default function Reveal() {
  useEffect(() => {
    const root = document.querySelector(".lnd");
    if (!root || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const els = Array.from(root.querySelectorAll<HTMLElement>(".lnd-rv"));
    const vh = window.innerHeight;
    // Only animate what starts below the fold, so nothing visible blinks.
    const below = els.filter((el) => el.getBoundingClientRect().top > vh * 0.9);
    below.forEach((el) => el.classList.add("lnd-rv-wait"));

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("lnd-rv-in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    below.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return null;
}
