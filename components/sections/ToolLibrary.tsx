import { toolLibrary } from "@/lib/content";
import { RevealSection } from "@/components/ui/RevealSection";
import { ToolBrowser } from "./ToolBrowser";

/**
 * The MorphLab ecosystem: every tool from the client's tool guide, in its
 * four packages (lib/toolCatalog.ts). The 3D chapters above show the MEP
 * plugins at work; this is where a visitor (or the team at the stand) finds
 * any one tool in a couple of seconds.
 */
export function ToolLibrary() {
  return (
    <RevealSection
      id="tools"
      aria-labelledby="tools-title"
      className="grain relative isolate overflow-hidden bg-ink-950 py-24 md:py-36"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-1/4 -z-10 h-[36rem] w-[56rem] -translate-x-1/2 -translate-y-1/3 rounded-full bg-morph-600/20 blur-[140px]"
      />
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <div className="max-w-3xl">
          <p data-fade className="mb-5 font-mono text-[11px] tracking-[0.22em] text-morph-400 uppercase md:text-xs">
            {toolLibrary.eyebrow}
          </p>
          <h2 id="tools-title" data-split className="text-4xl leading-[1.05] font-semibold tracking-tight md:text-6xl">
            {toolLibrary.title}
          </h2>
          <p data-fade className="mt-6 text-lg leading-relaxed text-steel-300">
            {toolLibrary.lead}
          </p>
        </div>

        <div data-fade className="mt-14 md:mt-16">
          <ToolBrowser />
        </div>
      </div>
    </RevealSection>
  );
}
