"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { useLenis } from "lenis/react";
import { pluginById, pluginsSection, type PluginId } from "@/lib/content";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { MOBILE_QUERY, REDUCED_MOTION_QUERY, STACKED_LAYOUT_QUERY } from "@/lib/hooks";
import { CHAPTER_BUILD, CHAPTER_ORDER, chapterBuild, PIN } from "@/lib/journey";
import { hangerCount } from "@/lib/mep";
import { placedAt, type BuiltSystems } from "@/lib/mepSchedule";
import { stageFrame } from "@/lib/stage";
import { useAppStore } from "@/lib/store";
import { Button } from "@/components/ui/Button";
import { PackageTools } from "@/components/ui/PackageTools";
import { PanelSchedule } from "@/components/ui/PanelSchedule";
import { enterExplore } from "@/components/three/explore/ExploreController";
import { fadeScrimOnExit } from "./scrimExit";

const pad = (n: number) => String(n).padStart(2, "0");

/** Where keyboard focus parks a chapter: system built, still pinned. */
const FOCUS_PROGRESS = 0.9;

/** Systems the scroll story has built before this chapter (pipe / tray hangers need them). */
function builtBefore(index: number): BuiltSystems {
  const before = CHAPTER_ORDER.slice(0, index);
  return { sprinkler: before.includes("sprinkler"), electrical: before.includes("electrical") };
}

/** Stat line under the panel; hangers depend on which systems the story has built so far. */
function statFor(id: PluginId, index: number): string | null {
  if (id !== "hangers") return pluginById(id).demoStat;
  return pluginsSection.hangersStat(hangerCount(builtBefore(index)));
}

/**
 * One pinned, scrubbed chapter per plugin (CLAUDE.md §5.4). While the section
 * scrolls in, the camera travels to the plugin's preset (stageFrame
 * .chapterApproach); while it is pinned, scroll builds the system
 * (.chapterProgress → ScrollDriver). Side glass panel on desktop, bottom sheet
 * on phones; the build bar and the live counter follow the same progress as
 * the 3D build (lib/mepSchedule.ts), so they always match the screen.
 */
export function PluginChapter({ id, index }: { id: PluginId; index: number }) {
  const ref = useRef<HTMLElement>(null);
  const lenis = useLenis();
  const lenisRef = useRef(lenis);
  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);
  const openVideo = useAppStore((s) => s.openVideo);
  const webglOff = useAppStore((s) => s.webgl === "unsupported");
  const plugin = pluginById(id);
  const total = CHAPTER_ORDER.length;
  const stat = statFor(id, index);
  const counterTotal = placedAt(id, 1, builtBefore(index)).total;

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const bar = el.querySelector("[data-build]");
      const count = el.querySelector("[data-count]");
      const built = builtBefore(index);
      let shown = -1;
      // Text only changes when an element lands (never per frame through React).
      const setCount = (buildProgress: number) => {
        const { placed } = placedAt(id, buildProgress, built);
        if (placed === shown || !count) return;
        shown = placed;
        count.textContent = String(placed);
      };
      const setProgress = (p: number) => {
        stageFrame.chapterProgress[index] = p;
      };
      const setApproach = (a: number) => {
        stageFrame.chapterApproach[index] = a;
      };
      const mm = gsap.matchMedia();

      // "all" keeps the callback running when neither query matches (gsap needs one true condition).
      mm.add(
        { all: "all", mobile: MOBILE_QUERY, reduce: REDUCED_MOTION_QUERY, stacked: STACKED_LAYOUT_QUERY },
        (ctx) => {
          const { mobile, reduce, stacked } = ctx.conditions as { mobile: boolean; reduce: boolean; stacked: boolean };
          if (reduce) {
            // Completed state, no scrub: the system is shown built once reached.
            gsap.set(bar, { scaleX: 1 });
            setCount(1);
            ScrollTrigger.create({
              trigger: el,
              start: "top 60%",
              onEnter: () => {
                setApproach(1);
                setProgress(1);
              },
              onLeaveBack: () => {
                setApproach(0);
                setProgress(0);
              },
            });
            if (stacked) fadeScrimOnExit(el);
            return;
          }
          const length = mobile ? PIN.chapter.mobile : PIN.chapter.desktop;
          const [b0, b1] = CHAPTER_BUILD;

          // Approach: from the section entering at the bottom to its pin, the camera flies to the preset.
          // Created before the pin so it measures the layout above this section's own pin spacer.
          ScrollTrigger.create({
            trigger: el,
            start: "top bottom",
            end: "top top",
            invalidateOnRefresh: true,
            onUpdate: (self) => setApproach(self.progress),
          });

          // The panel simply scrolls in and out with its section (no fades): something always moves.
          setCount(0);
          const tl = gsap
            .timeline({
              scrollTrigger: {
                trigger: el,
                start: "top top",
                end: () => `+=${window.innerHeight * length}`,
                pin: true,
                scrub: true,
                invalidateOnRefresh: true,
                onUpdate: (self) => {
                  setProgress(self.progress);
                  setCount(chapterBuild(self.progress));
                },
              },
            })
            .fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: b1 - b0, ease: "none" }, b0)
            .set({}, {}, 1);
          if (stacked) fadeScrimOnExit(el, tl.scrollTrigger);

          // Focusing a panel button before the build ran (or after the pin) parks the chapter on the built system.
          const onFocus = () => {
            const st = tl.scrollTrigger;
            if (!st || (st.progress > 0.2 && st.progress < 1)) return;
            const y = st.start + (st.end - st.start) * FOCUS_PROGRESS;
            if (lenisRef.current) lenisRef.current.scrollTo(y, { duration: 1 });
            else window.scrollTo(0, y);
          };
          el.addEventListener("focusin", onFocus);
          return () => el.removeEventListener("focusin", onFocus);
        },
      );
      return () => {
        mm.revert();
        setApproach(0);
        setProgress(0);
      };
    },
    { scope: ref },
  );

  const titleId = `plugin-${id}-title`;
  return (
    <section
      ref={ref}
      id={`plugin-${id}`}
      aria-labelledby={titleId}
      data-no-3d
      className="relative h-svh overflow-hidden"
      style={{ "--accent": plugin.accent.hex } as CSSProperties}
    >
      <div aria-hidden data-scrim className="stage-scrim pointer-events-none absolute inset-0" />
      <div className="relative mx-auto flex h-full max-w-7xl items-end px-3 pb-3 sm:px-5 sm:pb-6 md:px-8 md:landscape:items-center md:landscape:pb-0">
        <article data-panel className="chapter-panel glass w-full max-w-110 rounded-3xl p-5 sm:p-7 md:p-8">
          <div className="flex items-center justify-between gap-4 font-mono text-[11px] tracking-[0.18em] uppercase">
            <span className="flex items-center gap-2 text-white">
              <span aria-hidden className="size-2 rounded-full bg-(--accent) shadow-[0_0_12px_var(--accent)]" />
              {plugin.chip}
            </span>
            <span className="text-steel-300">
              {pluginsSection.chapterLabel} {pad(index + 1)} / {pad(total)}
            </span>
          </div>

          <h3 id={titleId} className="mt-4 text-2xl leading-tight font-semibold tracking-tight sm:text-3xl md:text-4xl">
            {plugin.name}
          </h3>
          <p className="mt-3 text-sm leading-relaxed text-steel-300 sm:text-base">{plugin.summary}</p>

          {/* Electrical gives its bullets' room to the live panel schedule on shorter screens. */}
          <ul
            className={`mt-4 grid gap-1.5 text-sm text-white/90 [@media(max-height:700px)]:hidden ${
              id === "electrical" ? "[@media(max-height:960px)]:sm:hidden" : ""
            }`}
          >
            {plugin.bullets.map((b) => (
              <li key={b} className="flex gap-2.5">
                <span aria-hidden className="mt-[0.55em] h-px w-3 shrink-0 bg-(--accent)" />
                {b}
              </li>
            ))}
          </ul>

          {plugin.toolPackage && (
            <PackageTools pkg={plugin.toolPackage} className="mt-2 [@media(max-height:700px)]:hidden" />
          )}

          {/* Live DB-L1 schedule beside the drawing; only where the panel has the height for it. */}
          {id === "electrical" && <PanelSchedule className="mt-4 max-sm:hidden [@media(max-height:820px)]:hidden" />}

          <div className="mt-5">
            <div className="flex items-center justify-between gap-4">
              {/* Live count for sighted users; the stat line below states the same for screen readers. */}
              <p aria-hidden className="font-mono text-[10px] tracking-[0.18em] text-steel-300 uppercase">
                {plugin.counterLabel}{" "}
                <span className="text-white tabular-nums">
                  <span data-count>{counterTotal}</span> / {counterTotal}
                </span>
              </p>
              <ol aria-label={`${pluginsSection.chapterLabel} ${index + 1} of ${total}`} className="flex gap-1.5">
                {CHAPTER_ORDER.map((other, i) => (
                  <li
                    key={other}
                    aria-current={i === index ? "step" : undefined}
                    className={`h-1.5 rounded-full ${
                      i === index ? "w-6 bg-(--accent)" : i < index ? "w-1.5 bg-white/50" : "w-1.5 bg-white/15"
                    }`}
                  />
                ))}
              </ol>
            </div>
            <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-white/10">
              <div data-build className="h-full origin-left bg-(--accent) shadow-[0_0_10px_var(--accent)]" />
            </div>
            {stat && (
              <p className="sr-only font-mono text-[11px] text-white/75 sm:not-sr-only sm:mt-2 sm:block">{stat}</p>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {!webglOff && (
              <Button onClick={() => enterExplore(id)} aria-haspopup="dialog" className="px-5">
                <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 stroke-current" fill="none" strokeWidth="1.5">
                  <path d="M8 1.5l5.5 3.2v6.6L8 14.5l-5.5-3.2V4.7zM8 8l5.5-3.3M8 8v6.5M8 8L2.5 4.7" />
                </svg>
                {pluginsSection.seeIn3d}
              </Button>
            )}
            <Button variant="ghost" onClick={() => openVideo(id)} aria-haspopup="dialog" className="px-5">
              <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 fill-current">
                <path d="M4 2.5v11l9-5.5z" />
              </svg>
              {pluginsSection.watchDemo}
            </Button>
          </div>
          <p className="mt-4 hidden text-[11px] text-steel-300/70 sm:block">{pluginsSection.sampleNote}</p>
        </article>
      </div>
    </section>
  );
}
