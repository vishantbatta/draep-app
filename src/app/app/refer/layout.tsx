import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Refer & Earn" };

export default function ReferLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
