import { why } from "@/lib/content";
import { RevealSection } from "@/components/ui/RevealSection";
import { WireframeBuilding } from "@/components/ui/WireframeBuilding";

/** Dark section with brand-blue glow (CLAUDE.md §5.6) and the MorphVision credibility strip. */
export function Why() {
  const { builtBy } = why;
  return (
    <RevealSection
      id="why"
      aria-labelledby="why-title"
      className="grain relative isolate overflow-hidden bg-ink-900 py-24 md:py-36"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/3 left-2/3 -z-10 h-[44rem] w-[64rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-morph-600/25 blur-[140px]"
      />
      <WireframeBuilding className="pointer-events-none absolute top-24 right-[-12rem] -z-10 opacity-60 max-lg:hidden xl:right-[-4rem]" />

      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <div className="max-w-2xl">
          <p data-fade className="mb-5 font-mono text-[11px] tracking-[0.22em] text-morph-400 uppercase md:text-xs">
            {why.eyebrow}
          </p>
          <h2 id="why-title" data-split className="text-4xl leading-[1.05] font-semibold tracking-tight md:text-6xl">
            {why.title}
          </h2>
          <p data-fade className="mt-6 text-lg leading-relaxed text-steel-300">
            {why.lead}
          </p>
        </div>

        <ul data-stagger className="mt-16 grid gap-x-8 gap-y-10 sm:grid-cols-2 md:mt-20 lg:max-w-3xl">
          {why.points.map((p, i) => (
            <li key={p.title} className="relative border-t border-white/12 pt-6">
              <span aria-hidden className="absolute -top-px left-0 h-px w-12 bg-(image:--gradient-aurora)" />
              <span className="font-mono text-xs text-morph-400">0{i + 1}</span>
              <h3 className="mt-3 text-xl font-semibold tracking-tight">{p.title}</h3>
              <p className="mt-2 leading-relaxed text-steel-300">{p.text}</p>
            </li>
          ))}
        </ul>

        {/* Credibility strip: who builds the plugins (figures from morphbim.com, see content.ts). */}
        <div className="glass mt-20 grid gap-10 rounded-3xl p-7 md:mt-28 md:p-10 lg:grid-cols-12 lg:items-center">
          <div data-fade className="lg:col-span-6">
            <h3 className="text-2xl leading-tight font-semibold tracking-tight md:text-3xl">{builtBy.title}</h3>
            <p className="mt-4 leading-relaxed text-steel-300">{builtBy.text}</p>
            <a
              href={builtBy.link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-11 items-center gap-2 font-medium text-cyan-300 underline decoration-cyan-300/30 underline-offset-4 transition-colors hover:decoration-cyan-300"
            >
              {builtBy.link.label}
              <span aria-hidden>↗</span>
            </a>
          </div>
          <dl aria-label={builtBy.statsLabel} data-stagger className="grid grid-cols-3 gap-3 sm:gap-4 lg:col-span-6">
            {builtBy.stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse justify-end gap-2 border-l border-white/12 pl-3 sm:pl-4 md:pl-6">
                <dt className="text-sm leading-snug text-steel-300">{s.label}</dt>
                <dd data-count className="text-aurora font-display text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl md:text-5xl">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </RevealSection>
  );
}
