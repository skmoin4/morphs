import { howItWorks } from "@/lib/content";
import { IsoIcon } from "@/components/ui/IsoIcon";
import { RevealSection } from "@/components/ui/RevealSection";

const ICONS = ["install", "rules", "run"] as const;

/** Light section (CLAUDE.md §5.5): Install once → Set your rules → Run and check. */
export function HowItWorks() {
  return (
    <RevealSection
      id="how"
      aria-labelledby="how-title"
      className="relative overflow-hidden bg-paper-50 py-24 text-ink-900 md:py-36"
    >
      {/* Faint blueprint grid, fading out towards the bottom. */}
      <div aria-hidden className="paper-grid pointer-events-none absolute inset-0" />
      <div className="relative mx-auto max-w-7xl px-5 md:px-8">
        <p data-fade className="mb-5 font-mono text-[11px] tracking-[0.22em] text-morph-600 uppercase md:text-xs">
          {howItWorks.eyebrow}
        </p>
        <h2
          id="how-title"
          data-split
          className="max-w-3xl text-4xl leading-[1.05] font-semibold tracking-tight md:text-6xl"
        >
          {howItWorks.title}
        </h2>
        <p data-fade className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-700/85">
          {howItWorks.lead}
        </p>

        <div className="relative mt-16 md:mt-20">
          {/* Connector through the three steps (desktop). */}
          <div
            aria-hidden
            data-draw
            className="absolute top-[5rem] right-[16%] left-[16%] hidden h-px origin-left bg-[repeating-linear-gradient(90deg,var(--morph-600)_0_6px,transparent_6px_12px)] opacity-40 md:block"
          />
          <ol data-stagger className="relative grid gap-5 md:grid-cols-3 md:gap-6">
            {howItWorks.steps.map((step, i) => (
              <li
                key={step.title}
                className="group rounded-3xl border border-ink-900/8 bg-white p-7 shadow-[0_1px_0_rgba(4,9,13,0.04),0_24px_48px_-32px_rgba(0,104,152,0.35)] transition-[transform,box-shadow] duration-500 ease-expo-out hover:-translate-y-1 hover:shadow-[0_1px_0_rgba(4,9,13,0.04),0_32px_64px_-32px_rgba(0,104,152,0.5)] md:p-8"
              >
                <div className="flex items-start justify-between">
                  <IsoIcon
                    kind={ICONS[i]}
                    className="-ml-3 h-28 w-auto transition-transform duration-700 ease-expo-out group-hover:-translate-y-1"
                  />
                  <span className="font-mono text-sm text-morph-600">0{i + 1}</span>
                </div>
                <h3 className="mt-6 text-2xl font-semibold tracking-tight">{step.title}</h3>
                <p className="mt-3 leading-relaxed text-ink-700/85">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </RevealSection>
  );
}
