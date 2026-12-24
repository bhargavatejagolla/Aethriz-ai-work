import type { Metadata } from "next";

export const metadata: Metadata = { title: "Find a doctor" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
