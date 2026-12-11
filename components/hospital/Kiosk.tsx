"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { explore, kiosk, site } from "@/lib/content";
import { useHospitalStore } from "@/lib/hospitalStore";
import { useKioskShell } from "@/components/kiosk/useKioskShell";

/**
 * Hospital explorer as the exhibition kiosk (/kiosk/hospital): the stand-PC
 * shell, then the attract loop as soon as the scene is on screen (the guided
 * tour plays under a "touch to explore" layer). A minute without input brings
 * it back (useTourDriver). The first touch only hands over the view where the
 * tour left it; it never fires an action underneath.
 */
export function HospitalKiosk() {
  const attract = useHospitalStore((s) => s.attract);
  const ready = useHospitalStore((s) => s.sceneReady);
  const setKiosk = useHospitalStore((s) => s.setKiosk);
  const stopTour = useHospitalStore((s) => s.stopTour);
  const started = useRef(false);

  useKioskShell(attract);

  useEffect(() => {
    setKiosk(true);
    return () => setKiosk(false);
  }, [setKiosk]);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    useHospitalStore.getState().startAttract();
  }, [ready]);

  return (
    <button
      type="button"
      aria-label={kiosk.hospital.attractLabel}
      onClick={stopTour}
      data-on={attract}
      inert={!attract}
      className="attract hospital-attract absolute inset-0 z-40 block w-full"
    >
      <span className="attract-prompt">
        <span aria-hidden className="attract-touch">
          <i />
          <i />
        </span>
        <span className="flex flex-col items-start gap-1.5 text-left">
          <span className="font-display text-4xl leading-none font-semibold tracking-tight">{explore.attract}</span>
          <span className="font-mono text-sm tracking-[0.14em] text-steel-300 uppercase">
            {kiosk.hospital.attractSub}
          </span>
        </span>
        <Image
          src={site.logo.src}
          alt=""
          width={site.logo.width}
          height={site.logo.height}
          className="ml-4 h-9 w-auto border-l border-white/12 pl-6 max-md:hidden"
        />
      </span>
    </button>
  );
}
