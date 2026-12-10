import type { Metadata } from "next";
import { hospital } from "@/lib/content";
import { HospitalApp } from "@/components/hospital/HospitalApp";

export const metadata: Metadata = {
  title: hospital.title,
  description: hospital.description,
  alternates: { canonical: "/hospital" },
  openGraph: { title: hospital.title, description: hospital.description, url: "/hospital" },
};

/**
 * Interactive hospital explorer: a full-screen app over the persistent canvas
 * (outside the marketing chrome, like /kiosk).
 */
export default function HospitalPage() {
  return <HospitalApp />;
}
