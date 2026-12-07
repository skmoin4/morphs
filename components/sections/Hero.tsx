import { hero } from "@/lib/content";
import { ButtonLink } from "@/components/ui/Button";
import { HeroCta } from "./HeroCta";
import { HeroShell } from "./HeroShell";

/**
 * Hero copy over the 3D stage (the building renders in the fixed canvas behind).
 * Copy is server-rendered so it is readable before WebGL loads.
 * `data-no-3d` keeps the copy from triggering building hover through the text.
 */
export function Hero() {
  const [before, after] = hero.headline.split(hero.highlight);

  return (
    <HeroShell>
      <div aria-hidden className="hero-scrim pointer-events-none absolute inset-0" />

      <div className="relative mx-auto flex h-full max-w-7xl items-end px-5 pt-24 pb-12 md:px-8 md:landscape:items-center md:landscape:pb-0">
        <div data-reveal data-no-3d className="max-w-160 md:pt-6">
          <p
            data-fade
            className="mb-5 font-mono text-[11px] tracking-[0.22em] text-morph-400 uppercase md:text-xs"
          >
            {hero.eyebrow}
          </p>
          <h1
            id="hero-title"
            data-split
            className="text-[2.15rem] leading-[1.04] font-semibold tracking-[-0.025em] sm:text-5xl md:text-[clamp(2.75rem,min(5vw,8.6vh),4.75rem)] md:leading-[1.02]"
          >
            {before}
            <span className="text-aurora">{hero.highlight}</span>
            {after}
          </h1>
          <p
            data-fade
            className="mt-5 max-w-[44ch] text-[15px] leading-relaxed text-steel-300 sm:text-base md:mt-7 md:text-lg [@media(max-height:780px)]:md:mt-5"
          >
            {hero.sub}
          </p>
          <div data-fade className="mt-7 flex flex-wrap gap-3 md:mt-9 [@media(max-height:780px)]:md:mt-6">
            <HeroCta label={hero.primaryCta} />
            <ButtonLink variant="ghost" href={hero.secondaryCta.href}>
              {hero.secondaryCta.label}
            </ButtonLink>
          </div>
          <ul
            data-fade
            className="mt-8 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11px] tracking-wider text-steel-300 uppercase md:mt-11 md:text-xs [@media(max-height:780px)]:md:mt-7"
          >
            {hero.meta.map((m) => (
              <li key={m} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-morph-400 shadow-[0_0_8px_#1BA3E0]" aria-hidden />
                {m}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <a
        href="#plugins"
        data-no-3d
        className="absolute bottom-7 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 font-mono text-[11px] tracking-[0.2em] text-steel-300 uppercase md:flex"
      >
        {hero.scrollCue}
        <span aria-hidden className="scroll-cue-line block h-9 w-px" />
      </a>
    </HeroShell>
  );
}
