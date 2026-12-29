import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Referrals",
  description: "Refer & Earn — program settings, referrals and held reviews, codes, credit history and blocked numbers.",
};

export default function ReferralsLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
