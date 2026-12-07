import { exhibition, site } from "@/lib/content";
import { ButtonLink } from "@/components/ui/Button";
import { ExploreButton } from "@/components/ui/ExploreButton";
import { RevealSection } from "@/components/ui/RevealSection";

/** Exhibition (CLAUDE.md §5.7): date, venue and stand stay placeholders until the client confirms. */
export function Exhibition() {
  return (
    <RevealSection
      id="exhibition"
      aria-labelledby="exhibition-title"
      className="grain relative isolate overflow-hidden border-t border-white/6 bg-ink-950 py-24 md:py-36"
    >
      <div aria-hidden className="blueprint-grid pointer-events-none absolute inset-0 -z-10" />
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 md:px-8 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <p data-fade className="mb-5 font-mono text-[11px] tracking-[0.22em] text-morph-400 uppercase md:text-xs">
            {exhibition.eyebrow}
          </p>
          <h2 id="exhibition-title" data-split className="text-4xl leading-[1.05] font-semibold tracking-tight md:text-6xl">
            {exhibition.title}
          </h2>
          <p data-fade className="mt-6 max-w-xl text-lg leading-relaxed text-steel-300">
            {exhibition.lead}
          </p>
          <div data-fade className="mt-9 flex flex-wrap gap-3">
            <ButtonLink href={exhibition.cta.href}>{exhibition.cta.label}</ButtonLink>
            <ExploreButton>{exhibition.tryCta}</ExploreButton>
          </div>
        </div>

        {/* Stand "pass": the facts the client still has to confirm. */}
        <div data-stagger className="lg:col-span-5 lg:col-start-8">
          <article className="glass relative overflow-hidden rounded-3xl">
            <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-(image:--gradient-aurora)" />
            <header className="flex items-center justify-between gap-4 px-7 pt-7 md:px-8">
              <h3 className="font-mono text-xs tracking-[0.2em] text-white uppercase">{exhibition.card.title}</h3>
              <span className="font-display text-lg font-semibold text-morph-400">{site.wordmark}</span>
            </header>
            <dl className="mt-6 px-7 md:px-8">
              {exhibition.facts.map((f) => (
                <div key={f.label} className="flex items-baseline justify-between gap-6 border-t border-white/8 py-5">
                  <dt className="text-steel-300">{f.label}</dt>
                  <dd className="text-right font-mono text-sm text-white">{f.value}</dd>
                </div>
              ))}
            </dl>
            {/* Tear-off line */}
            <div aria-hidden className="relative mx-7 border-t border-dashed border-white/15 md:mx-8">
              <span className="absolute -top-3 -left-10 size-6 rounded-full bg-ink-950 md:-left-11" />
              <span className="absolute -top-3 -right-10 size-6 rounded-full bg-ink-950 md:-right-11" />
            </div>
            <p className="px-7 py-6 text-sm leading-relaxed text-steel-300 md:px-8">{exhibition.card.note}</p>
          </article>
        </div>
      </div>
    </RevealSection>
  );
}
