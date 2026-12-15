import type { DeptId } from "@/lib/hospital";

/**
 * Pictogram per department (24 × 24, stroked, currentColor), drawn for this
 * page. Used on the facade pins, in the departments list and the tooltips.
 */
const PATHS: Record<DeptId, string> = {
  // Plus in a rounded square.
  emergency: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7.5v9M7.5 12h9",
  // Patient monitor with a heartbeat.
  icu: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM12 17v3M8 20h8M6 11h3l1.5-3 2.5 6 1.5-3H18",
  // Heart with a pulse line.
  ccu: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20zM7 12h2.5l1-2 2 4 1-2H17",
  // Baby: round face, curl, closed eyes.
  nicu: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM11 4.2c-.4 1.6.6 2.6 2 2.2M9 11.5h1M14 11.5h1M9.8 15a3 3 0 0 0 4.4 0",
  // Scalpel.
  theatres: "M3.5 20.5l7-7M10.5 13.5l7.8-9.3c1.6 1.4 1.9 4 .4 5.6L13 15.8zM8.2 15.8l1.9 1.9",
  // Flexible scope ending in a lens.
  endoscopy: "M3 20c4.5 0 4.5-6 9-6s4-6 6.5-6M18.5 5.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z",
  // Shield with a tick (sterile).
  cssd: "M12 3l7 3v5.5c0 4.6-3.2 8-7 9.5-3.8-1.5-7-4.9-7-9.5V6zM8.8 12l2.2 2.2 4.2-4.4",
  // Scanner ring on its base.
  imaging: "M12 3.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM12 8.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM5 21h14",
  // Lab flask.
  labs: "M9 3h6M10 3v6.5L4.8 18.2A1.9 1.9 0 0 0 6.4 21h11.2a1.9 1.9 0 0 0 1.6-2.8L14 9.5V3M7.2 15h9.6",
  // Stethoscope.
  outpatient: "M6 3v5a4 4 0 0 0 8 0V3M10 12v2.5a5 5 0 0 0 10 0V13M20 9a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
  // Hospital bed with a pillow.
  inpatient: "M3 6v13M3 15h18v4M21 15v-2.5a3 3 0 0 0-3-3h-7V15M7 9.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
  // Crown.
  suites: "M4 17L3 8l5 4 4-7 4 7 5-4-1 9zM4 20h16",
  // Fork and spoon.
  therapy: "M6 3v6a3 3 0 0 0 6 0V3M9 3v18M17.5 3C15.6 3 15 5.5 15 7.5s1 3.5 2.5 3.5S20 9.5 20 7.5 19.4 3 17.5 3zM17.5 11v10",
  // Doorway.
  entrance: "M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14.5 12.5v.01",
  // Chef's hat.
  kitchen: "M7 17h10v4H7zM7 17a4 4 0 0 1-1.6-7.7A4.5 4.5 0 0 1 12 5a4.5 4.5 0 0 1 6.6 4.3A4 4 0 0 1 17 17",
  // Briefcase.
  admin: "M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V8M3 13h18",
  // Lightning bolt (plant, power).
  plant: "M13 3L5 14h6l-1 7 8-11h-6z",
  // P in a rounded square.
  parking: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9.5 17V7h3.5a3 3 0 0 1 0 6H9.5",
};

export function DeptIcon({ id, className = "size-4" }: { id: DeptId; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d={PATHS[id]} />
    </svg>
  );
}
