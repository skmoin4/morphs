"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { hospital, hospitalStills, site } from "@/lib/content";
import { useFinePointer } from "@/lib/hooks";
import { useHospitalStore } from "@/lib/hospitalStore";
import { JOURNEY } from "@/lib/hospitalJourney";
import { useAppStore } from "@/lib/store";
import { BottomNav } from "./BottomNav";
import { ClinicalLabels, ClinicalPanel } from "./Clinical";
import { InfoCard } from "./InfoCard";
import { IntroCaption } from "./IntroCaption";
import { HospitalKiosk } from "./Kiosk";
import { JourneyCaption, JourneyLabels, useJourneyDriver } from "./Journey";
import { ToolTags } from "./Tools";
import { LevelRail } from "./LevelRail";
import { HoverTip } from "./HoverTip";
import { MepElementCard, MepPanel } from "./Mep";
import { DepartmentsPanel, OverviewCard } from "./Panels";
import { Pins } from "./Pins";
import { RoomSheet } from "./RoomSheet";
import { RoomCard, RoomPins } from "./Rooms";
import { StructurePanel } from "./Structure";
import { TimeControl } from "./TimeControl";
import { TourButton, TourCaption, useTourDriver } from "./Tour";

/**
 * /hospital: full-screen explorer over the persistent canvas. Swaps the
 * canvas to the hospital scene while mounted, owns the orbit region, the
 * panels and Esc (close floor → overview). `kiosk` runs it on the exhibition
 * stand (/kiosk/hospital): attract loop, touch only, nowhere to exit to.
 */
export function HospitalApp({ kiosk = false }: { kiosk?: boolean }) {
  const setScene = useAppStore((s) => s.setScene);
  const changeStageUsers = useAppStore((s) => s.changeStageUsers);
  const webgl = useAppStore((s) => s.webgl);
  const ready = useHospitalStore((s) => s.sceneReady);
  const mode = useHospitalStore((s) => s.mode);
  const picked = useHospitalStore((s) => s.level !== null);
  const touched = useHospitalStore((s) => s.touched);
  const introDone = useHospitalStore((s) => s.intro === "done");
  const setRegion = useHospitalStore((s) => s.setRegion);
  const touring = useHospitalStore((s) => s.tour !== null);
  // The kiosk is a touch screen, even when its overlay reports a mouse.
  const fine = useFinePointer() && !kiosk;
  const journey = useHospitalStore((s) => s.journey !== null);
  useTourDriver();
  useJourneyDriver();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.hospital = "";
    setScene("hospital");
    changeStageUsers(1);
    return () => {
      delete root.dataset.hospital;
      changeStageUsers(-1);
      setScene("office");
      useHospitalStore.getState().reset();
      document.body.style.cursor = "";
    };
  }, [setScene, changeStageUsers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useHospitalStore.getState();
      // Any key hands control back from the tour.
      if (s.tour !== null && !(e.target instanceof Element && e.target.closest("[data-tour-keep]"))) {
        s.stopTour();
        return;
      }
      if (s.journey !== null) {
        // Arrow keys step through the patient's journey, Esc leaves it.
        if (e.key === "ArrowRight" && s.journey < JOURNEY.length - 1) s.setJourneyStep(s.journey + 1);
        else if (e.key === "ArrowLeft" && s.journey > 0) s.setJourneyStep(s.journey - 1);
        else if (e.key === "Escape") s.stopJourney();
        return;
      }
      if (e.key !== "Escape") return;
      if (s.mepPick !== null) s.setMepPick(null);
      else if (s.room !== null) s.pickRoom(null);
      else if (s.walkTour) s.setWalkTour(false);
      else if (s.space !== null) s.enterSpace(null);
      else if (s.inside !== null) s.setInside(null);
      else if (s.level && s.mode === "floors") s.openLevel(null);
      else if (s.dept) s.pickDept(null);
      else if (s.mode !== "overview") s.setMode("overview");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unsupported = webgl === "unsupported";
  const loading = !unsupported && !ready;

  return (
    <main
      className="hospital fixed inset-0 z-10 overflow-hidden text-white"
      data-mode={mode}
      data-picked={picked || undefined}
      data-touring={touring || undefined}
      data-journey={journey || undefined}
      onPointerDownCapture={(e) => {
        // A touch anywhere but the tour's own controls hands control back.
        const s = useHospitalStore.getState();
        if (s.tour !== null && !(e.target instanceof Element && e.target.closest("[data-tour-keep]"))) s.stopTour();
      }}
    >
      {/* No WebGL (CLAUDE.md §7): a still of the hospital takes the model's place. */}
      {unsupported && (
        <div aria-hidden className="absolute inset-0">
          <Image src={hospitalStills.landscape} alt="" fill sizes="100vw" className="object-cover portrait:hidden" />
          <Image src={hospitalStills.portrait} alt="" fill sizes="100vw" className="object-cover object-top landscape:hidden" />
        </div>
      )}
      {/* Takes orbit drags and storey clicks (the canvas raycasts through it). */}
      <div ref={setRegion} data-3d-region className="absolute inset-0 touch-none" />
      <div className="hospital-scrim pointer-events-none absolute inset-0" aria-hidden />

      <Pins />
      <RoomPins />
      <JourneyLabels />
      <ToolTags />
      <ClinicalLabels />

      {/* Top bar: brand and project, time of day. */}
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 sm:pt-5 lg:px-8">
        {/* Scene labels keep clear of the title block. */}
        <div data-label-blocker className="pointer-events-auto flex min-w-0 flex-col gap-3">
          {kiosk ? (
            <span className="inline-flex">
              <Image
                src={site.logo.src}
                alt={site.logo.alt}
                width={site.logo.width}
                height={site.logo.height}
                priority
                className="h-7 w-auto sm:h-9"
              />
            </span>
          ) : (
            <Link
              href="/"
              className="group inline-flex items-center gap-3 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-morph-400"
              aria-label={hospital.backToSite}
            >
              <Image
                src={site.logo.src}
                alt={site.logo.alt}
                width={site.logo.width}
                height={site.logo.height}
                priority
                className="h-7 w-auto sm:h-9"
              />
            </Link>
          )}
          <div>
            <p className="hidden font-mono text-[11px] tracking-[0.18em] text-cyan-300 uppercase sm:block">
              {hospital.eyebrow}
            </p>
            {/* The one h1: visible from tablets up, read by screen readers everywhere. */}
            <h1 className="sr-only font-display text-2xl leading-tight font-semibold tracking-tight sm:not-sr-only sm:mt-1 sm:block lg:text-3xl">
              {hospital.projectName}
            </h1>
            <p className="mt-1 hidden font-mono text-[11px] tracking-[0.08em] text-white/75 sm:block">
              {hospital.projectMeta}
            </p>
            <p
              title={hospital.source.detail}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-cyan-300/35 bg-ink-950/75 px-2.5 py-1 font-mono text-[9px] tracking-[0.06em] whitespace-nowrap text-cyan-300 uppercase backdrop-blur-sm sm:mt-2.5 sm:text-[10px] sm:tracking-[0.12em]"
            >
              <span aria-hidden className="size-1.5 rounded-full bg-cyan-300" />
              {hospital.source.label}
              <span className="sr-only">: {hospital.source.detail}</span>
            </p>
          </div>
        </div>
        {/* Time of day and the tour only mean something with the 3D model. */}
        {!unsupported && (
          <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-start">
            <TimeControl />
            <TourButton />
          </div>
        )}
      </header>

      <OverviewCard />
      <DepartmentsPanel />
      <MepPanel />
      <MepElementCard />
      <StructurePanel />
      <ClinicalPanel />
      <RoomSheet />
      <RoomCard />
      <LevelRail />
      <InfoCard />

      {ready && !introDone && <IntroCaption />}
      {!touched && ready && introDone && (
        <p
          aria-hidden
          className="hospital-hint pointer-events-none absolute top-[7.5rem] left-1/2 whitespace-nowrap sm:top-auto sm:bottom-28 -translate-x-1/2 rounded-full border border-white/10 bg-ink-900/60 px-4 py-2 font-mono text-[11px] tracking-[0.12em] text-steel-300 uppercase backdrop-blur-md"
        >
          {fine ? hospital.hint.mouse : hospital.hint.touch}
        </p>
      )}

      <TourCaption />
      <JourneyCaption />
      {!kiosk && <HoverTip />}
      <BottomNav />
      {kiosk && <HospitalKiosk />}

      {unsupported && (
        <div
          role="alert"
          className="glass absolute top-24 left-1/2 w-[min(92vw,30rem)] -translate-x-1/2 rounded-2xl p-5 text-center sm:top-5 sm:right-6 sm:left-auto sm:w-[26rem] sm:translate-x-0 sm:text-left lg:right-8"
        >
          <p className="font-display text-lg font-semibold">{hospital.unsupported.title}</p>
          <p className="mt-2 text-sm text-steel-300">{hospital.unsupported.body}</p>
        </div>
      )}

      {/* Loader: covers the canvas until the scene has drawn its first frames. */}
      <div
        aria-hidden={!loading}
        data-done={!loading}
        className="hospital-boot fixed inset-0 z-50 grid place-items-center bg-ink-950 px-8 text-center"
      >
        <div className="flex flex-col items-center gap-6" role={loading ? "status" : undefined}>
          <Image
            src={site.logo.src}
            alt=""
            width={site.logo.width}
            height={site.logo.height}
            className="h-12 w-auto"
          />
          <span aria-hidden className="kiosk-boot-bar" />
          <span className="font-mono text-xs tracking-[0.18em] text-steel-300 uppercase">{hospital.loading}</span>
        </div>
      </div>
    </main>
  );
}
