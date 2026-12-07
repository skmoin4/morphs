import type { Metadata, Viewport } from "next";
import { kiosk } from "@/lib/content";
import { KioskApp } from "@/components/kiosk/KioskApp";

export const metadata: Metadata = {
  title: kiosk.title,
  robots: { index: false, follow: false },
};

/** Touch screen on the stand: no pinch / double-tap page zoom (the explorer zooms the camera). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#04090D",
  colorScheme: "dark",
};

/** Exhibition full-screen explorer (attract loop, big touch targets, offline static export). */
export default function KioskPage() {
  return <KioskApp />;
}
