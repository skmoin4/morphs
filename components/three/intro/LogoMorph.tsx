"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { useLenis } from "lenis/react";
import { intro as copy } from "@/lib/content";
import { EASE, gsap } from "@/lib/gsap";
import { REDUCED_MOTION_QUERY, matches } from "@/lib/hooks";
import { INTRO_SEEN_KEY, INTRO_TIMING } from "@/lib/intro";
import { LOGO_CELLS, LOGO_GRID_BOX, LOGO_WORDMARK } from "@/lib/logo";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";

/** Lit colour of the squares at hand-over (matches the 3D squares' flight colour). */
const LIT = "#3dbcf2";
const pct = (v: number) => `${v * 100}%`;

function shouldPlay(): boolean {
  if (document.documentElement.classList.contains("intro-skip")) return false;
  if (matches(REDUCED_MOTION_QUERY)) return false;
  // Deep links (#contact, …) go straight to their section.
  if (window.location.hash) return false;
  try {
    return !sessionStorage.getItem(INTRO_SEEN_KEY);
  } catch {
    return false;
  }
}

function markSeen() {
  // Also hides the overlay (CSS) for client-side navigations back to "/".
  document.documentElement.classList.add("intro-skip");
  try {
    sessionStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch {
    // Storage blocked: the intro simply plays again next visit.
  }
}

/** Timeout / skip path: grow the building (no squares) once the stage is ready. */
function assembleWhenReady() {
  const run = () => {
    gsap.to(stageFrame, { assembly: 1, duration: INTRO_TIMING.assembleOnly, ease: EASE.inOut });
    gsap.to(stageFrame.intro, { camera: 1, duration: INTRO_TIMING.assembleOnly + 0.4, ease: EASE.inOut });
  };
  const settle = () => {
    stageFrame.assembly = 1;
    stageFrame.intro.camera = 1;
  };
  const { stageReady, webgl } = useAppStore.getState();
  if (webgl === "unsupported") return settle();
  if (stageReady) return run();
  const unsubscribe = useAppStore.subscribe((s) => {
    if (s.stageReady) run();
    else if (s.webgl === "unsupported") settle();
    else return;
    unsubscribe();
  });
}

/**
 * Intro / preloader (CLAUDE.md §5.1): the morph logo, real loading progress,
 * then the grey grid inside the "o" lifts off and its squares fly into the 3D
 * building (handed over to <IntroCubes /> at the same screen positions), which
 * assembles floor by floor. Under 4 s; skipped for returning visitors (this
 * session), reduced motion and deep links. Server-rendered so the logo is the
 * first paint; the head script hides it before paint when it will be skipped.
 */
export function LogoMorph() {
  const root = useRef<HTMLDivElement>(null);
  const skipRef = useRef<() => void>(null);
  const playing = useRef(false);
  const setIntroDone = useAppStore((s) => s.setIntroDone);

  const lenis = useLenis();
  const lenisRef = useRef(lenis);
  useEffect(() => {
    lenisRef.current = lenis;
    if (lenis && playing.current) lenis.stop();
  }, [lenis]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (!shouldPlay()) {
      document.documentElement.classList.add("intro-skip");
      setIntroDone(true);
      return;
    }

    const one = <T extends Element>(sel: string) => el.querySelector<T>(sel);
    const all = (sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel));
    const bg = one<HTMLElement>("[data-intro-bg]");
    const wordmark = one<HTMLElement>("[data-intro-wordmark]");
    const grid = one<HTMLElement>("[data-intro-grid]");
    const status = one<HTMLElement>("[data-intro-status]");
    const bar = one<HTMLElement>("[data-intro-bar]");
    const meter = one<HTMLElement>("[role=progressbar]");
    const label = one<HTMLElement>("[data-intro-pct]");
    const skipBtn = one<HTMLElement>("[data-intro-skip]");
    const cells = all("[data-cell]");
    const holes = all("[data-hole]");
    if (!grid || !bar) return;

    playing.current = true;
    lenisRef.current?.stop();
    window.history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    stageFrame.assembly = 0;
    stageFrame.intro.camera = 0;

    const t0 = performance.now();
    let fontsReady = false;
    document.fonts.ready.then(() => {
      fontsReady = true;
    });
    let shown = 0;
    let started = false;
    let tl: gsap.core.Timeline | null = null;

    const finish = () => {
      if (!playing.current) return;
      playing.current = false;
      gsap.ticker.remove(tick);
      stageFrame.intro.active = false;
      markSeen();
      window.history.scrollRestoration = "auto";
      lenisRef.current?.start();
      setIntroDone(true);
    };

    const fadeOut = (duration: number) => {
      started = true;
      gsap.to(el, { autoAlpha: 0, duration, ease: "power2.out", onComplete: finish });
    };

    /** The real morph: lift → hand-over to 3D → fly + assemble. */
    const morph = () => {
      started = true;
      const L = INTRO_TIMING.lift;
      const F = INTRO_TIMING.fly;
      const box = grid.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Lifted grid: big enough to read as squares, centred a little high.
      const scale = gsap.utils.clamp(110, 240, Math.min(vw, vh) * 0.32) / box.width;
      const spread = 0.55;
      const offsets = LOGO_CELLS.map((c) => [
        (c.x + c.w / 2 - 0.5) * grid.offsetWidth * spread,
        (c.y + c.h / 2 - 0.5) * grid.offsetHeight * spread,
      ]);

      const handover = () => {
        const intro = stageFrame.intro;
        intro.cells = cells.map((c) => {
          const r = c.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height };
        });
        intro.seq += 1;
        intro.fly = 0;
        intro.active = true;
        gsap.set(el, { pointerEvents: "none" });
        gsap.to(skipBtn, { autoAlpha: 0, duration: 0.3 });
        // One frame of overlap so the 3D squares are drawn before the DOM ones go.
        gsap.delayedCall(0.05, () => gsap.set(cells, { autoAlpha: 0 }));
      };

      tl = gsap
        .timeline({ defaults: { ease: EASE.inOut } })
        .to(status, { autoAlpha: 0, y: 8, duration: 0.35, ease: "power2.in" }, 0)
        .to(wordmark, { autoAlpha: 0, scale: 0.97, duration: L, ease: "power2.inOut" }, 0)
        .to(grid, { x: vw / 2 - (box.left + box.width / 2), y: vh * 0.42 - (box.top + box.height / 2), scale, duration: L }, 0)
        .to(cells, { x: (i) => offsets[i][0], y: (i) => offsets[i][1], duration: L }, 0)
        .to(cells, { backgroundColor: LIT, boxShadow: `0 0 10px 1px ${LIT}`, duration: L * 0.7 }, 0.05)
        .to(holes, { autoAlpha: 0, duration: L * 0.5, stagger: { each: 0.012, from: "random" } }, 0)
        .to(bg, { autoAlpha: 0, duration: L + 0.25, ease: "power2.inOut" }, 0.1)
        .add(handover, L)
        .to(stageFrame.intro, {
          fly: 1,
          duration: F,
          ease: "none",
          onUpdate: () => {
            stageFrame.assembly = stageFrame.intro.fly;
          },
        }, L)
        .to(stageFrame.intro, { camera: 1, duration: F + 0.4, ease: EASE.inOut }, L * 0.5)
        // Hero copy starts while the roof lands, so the hand-off feels continuous.
        .call(() => setIntroDone(true), undefined, L + F * 0.7)
        .call(() => {
          stageFrame.assembly = 1;
          finish();
        }, undefined, L + F);
    };

    const tick = () => {
      const s = useAppStore.getState();
      const target =
        (fontsReady ? 15 : 0) +
        (s.webgl !== "pending" ? 25 : 0) +
        (s.webgl === "ok" ? s.loadProgress * 0.3 : 0) +
        (s.stageReady ? 30 : 0);
      shown += (target - shown) * 0.18;
      const value = Math.round(shown);
      bar.style.transform = `scaleX(${shown / 100})`;
      if (label) label.textContent = `${String(value).padStart(3, "0")}%`;
      meter?.setAttribute("aria-valuenow", String(value));
      if (started) return;

      const elapsed = (performance.now() - t0) / 1000;
      const ready = fontsReady && s.webgl === "ok" && s.loadProgress >= 100 && s.stageReady;
      if (ready && elapsed >= INTRO_TIMING.minHold) {
        morph();
      } else if (s.webgl === "unsupported" || elapsed >= INTRO_TIMING.maxWait) {
        // Slow device / network or no WebGL: no morph, the building grows when it can.
        fadeOut(0.5);
        assembleWhenReady();
      }
    };
    gsap.ticker.add(tick);

    skipRef.current = () => {
      if (!playing.current) return;
      tl?.kill();
      stageFrame.intro.active = false;
      stageFrame.intro.fly = 1;
      stageFrame.intro.camera = 1;
      stageFrame.assembly = 1;
      fadeOut(0.35);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skipRef.current?.();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      // Unmount mid-intro (dev Strict Mode / fast navigation): leave a complete scene.
      window.removeEventListener("keydown", onKey);
      gsap.ticker.remove(tick);
      tl?.kill();
      gsap.killTweensOf(el);
      if (playing.current) {
        playing.current = false;
        stageFrame.intro.active = false;
        stageFrame.assembly = 1;
        stageFrame.intro.camera = 1;
        window.history.scrollRestoration = "auto";
        lenisRef.current?.start();
      }
    };
  }, [setIntroDone]);

  return (
    <div id="intro" ref={root} data-no-3d className="fixed inset-0 z-90 items-center justify-center">
      <div data-intro-bg aria-hidden className="intro-bg absolute inset-0" />

      <div className="relative flex flex-col items-center">
        <div
          aria-hidden
          className="intro-logo relative w-[clamp(220px,42vw,520px)]"
          style={{ aspectRatio: `${LOGO_WORDMARK.width} / ${LOGO_WORDMARK.height}` }}
        >
          <Image
            data-intro-wordmark
            src={LOGO_WORDMARK.src}
            alt=""
            fill
            priority
            sizes="(min-width: 1240px) 520px, 42vw"
            className="brightness-0 invert"
          />
          <div
            data-intro-grid
            className="absolute"
            style={{
              left: pct(LOGO_GRID_BOX.x),
              top: pct(LOGO_GRID_BOX.y),
              width: pct(LOGO_GRID_BOX.w),
              height: pct(LOGO_GRID_BOX.h),
            }}
          >
            {LOGO_CELLS.map((c) => (
              <span
                key={`${c.row}-${c.col}`}
                data-cell
                className="intro-cell absolute"
                style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }}
              >
                <span
                  data-hole
                  className="absolute bg-ink-950"
                  style={{
                    left: pct(c.hole[0]),
                    top: pct(c.hole[1]),
                    width: pct(c.hole[2]),
                    height: pct(c.hole[3]),
                  }}
                />
              </span>
            ))}
          </div>
        </div>

        <div data-intro-status className="intro-status mt-12 w-[min(300px,74vw)]">
          <div
            role="progressbar"
            aria-label={copy.progressLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            className="h-px w-full overflow-hidden bg-white/10"
          >
            <div data-intro-bar className="intro-bar h-full origin-left" style={{ transform: "scaleX(0)" }} />
          </div>
          <div className="mt-3 flex justify-between gap-4 font-mono text-[10px] tracking-[0.2em] whitespace-nowrap text-steel-300 uppercase sm:text-[11px]">
            <span>{copy.status}</span>
            <span data-intro-pct aria-hidden>
              000%
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        data-intro-skip
        onClick={() => skipRef.current?.()}
        className="absolute right-5 bottom-5 min-h-11 rounded-full border border-white/12 px-5 font-mono text-[11px] tracking-[0.2em] text-steel-300 uppercase transition-colors hover:border-white/30 hover:text-white md:right-8 md:bottom-8"
      >
        {copy.skip}
      </button>
    </div>
  );
}
