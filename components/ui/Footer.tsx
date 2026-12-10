import Image from "next/image";
import Link from "next/link";
import { contact, footer, hero, site } from "@/lib/content";

export function Footer() {
  return (
    <footer className="grain relative z-10 overflow-hidden border-t border-white/8 bg-ink-950 text-steel-300">
      {/* Soft brand glow along the top edge */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-morph-600/20 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-7xl gap-12 px-5 pt-20 pb-10 md:grid-cols-12 md:px-8">
        <div className="md:col-span-5">
          <Image
            src={site.logo.src}
            alt={site.logo.alt}
            width={site.logo.width}
            height={site.logo.height}
            className="h-8 w-auto brightness-0 invert"
          />
          <p className="mt-6 max-w-sm text-base leading-relaxed">{site.description}</p>
          <p className="mt-6 font-mono text-xs tracking-wide text-steel-300/70 uppercase">
            {hero.meta.join(" · ")}
          </p>
        </div>

        <nav aria-label={footer.navLabel} className="md:col-span-2">
          <h2 className="mb-4 font-mono text-xs tracking-wide text-white uppercase">{footer.headings.site}</h2>
          <ul className="space-y-1">
            {footer.links.map((link) => (
              <li key={link.href}>
                {/* Sections are anchors on this page; other pages go through the router (the canvas stays). */}
                {link.href.startsWith("#") ? (
                  <a href={link.href} className="inline-flex min-h-11 items-center transition-colors hover:text-white">
                    {link.label}
                  </a>
                ) : (
                  <Link href={link.href} className="inline-flex min-h-11 items-center transition-colors hover:text-white">
                    {link.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="md:col-span-3">
          <h2 className="mb-4 font-mono text-xs tracking-wide text-white uppercase">{footer.headings.contact}</h2>
          <dl className="space-y-3">
            {contact.details.map((d) => (
              <div key={d.label}>
                <dt className="sr-only">{d.label}</dt>
                <dd>
                  {d.href ? (
                    <a
                      href={d.href}
                      className="inline-flex min-h-11 items-center transition-colors hover:text-white"
                    >
                      {d.value}
                    </a>
                  ) : (
                    d.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="md:col-span-2">
          <h2 className="mb-4 font-mono text-xs tracking-wide text-white uppercase">{footer.headings.follow}</h2>
          <ul className="space-y-1">
            {footer.socials.map((s) => (
              <li key={s.href}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center transition-colors hover:text-white"
                >
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="relative mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 border-t border-white/8 px-5 py-6 text-sm md:px-8">
        <p>
          {footer.copyright},{" "}
          <a
            href={site.parent.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-white/20 underline-offset-4 transition-colors hover:text-white"
          >
            {site.parent.line}
          </a>
          .
        </p>
        <a
          href="#top"
          className="inline-flex min-h-11 items-center gap-2 transition-colors hover:text-white"
        >
          {footer.backToTop} <span aria-hidden>↑</span>
        </a>
      </div>
    </footer>
  );
}
