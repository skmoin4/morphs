import type { Viewport } from "next";

/** Touch screen on the stand: no pinch / double-tap page zoom (the explorers zoom the camera). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#04090D",
  colorScheme: "dark",
};

/** Exhibition kiosks: /kiosk (the MorphLab building) and /kiosk/hospital. */
export default function KioskLayout({ children }: LayoutProps<"/kiosk">) {
  return children;
}
