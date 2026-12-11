import type { Metadata } from "next";
import { kiosk } from "@/lib/content";
import { HospitalApp } from "@/components/hospital/HospitalApp";

export const metadata: Metadata = {
  title: kiosk.hospital.title,
  robots: { index: false, follow: false },
};

/** The hospital explorer on the exhibition stand (attract loop, touch only, offline static export). */
export default function HospitalKioskPage() {
  return <HospitalApp kiosk />;
}
