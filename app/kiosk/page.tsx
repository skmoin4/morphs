import type { Metadata } from "next";
import { kiosk } from "@/lib/content";
import { KioskApp } from "@/components/kiosk/KioskApp";

export const metadata: Metadata = {
  title: kiosk.title,
  robots: { index: false, follow: false },
};

/** Exhibition full-screen explorer (attract loop, big touch targets, offline static export). */
export default function KioskPage() {
  return <KioskApp />;
}
