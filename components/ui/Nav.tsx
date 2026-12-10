"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLenis } from "lenis/react";
import { nav, site } from "@/lib/content";
import { MagneticButton } from "./MagneticButton";

const SECTION_IDS = nav.links.map((l) => l.href.slice(1));

/** Nav turns to glass once the hero (#hero) is mostly scrolled past. */
function solidThreshold(): number {
  const hero = document.getElementById("hero");
  return hero ? hero.offsetHeight * 0.75 : 40;
}

export function Nav() {
  const [solid, setSolid] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const lenis = useLenis();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Transparent on hero, glass after scroll.
  useEffect(() => {
    const update = () => setSolid(window.scrollY > solidThreshold());
    const frame = requestAnimationFrame(update);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // Active section indicator: the section crossing the middle of the viewport.
  useEffect(() => {
    const sections = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (!sections.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (entry.isIntersecting) setActive(id);
          else setActive((current) => (current === id ? null : current));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  // Mobile menu: lock scroll, Esc closes, focus moves into the menu.
  useEffect(() => {
    if (!menuOpen) return;
    lenis?.stop();
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      lenis?.start();
    };
  }, [menuOpen, lenis]);

  const goTo = (href: string) => {
    setMenuOpen(false);
    lenis?.start();
    lenis?.scrollTo(href);
  };

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-[background-color,border-color,backdrop-filter] duration-500 ease-expo-out ${
          solid
            ? "border-b border-white/8 bg-ink-950/85 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <nav
          aria-label="Main"
          className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-6 px-5 md:px-8"
        >
          <a href="#top" aria-label={`${site.name} home`} className="flex min-h-11 items-center">
            <Image
              src={site.logo.src}
              alt={site.logo.alt}
              width={site.logo.width}
              height={site.logo.height}
              priority
              className="h-6 w-auto brightness-0 invert md:h-7"
            />
          </a>

          <ul className="hidden items-center gap-1 lg:flex">
            {nav.links.map((link) => {
              const isActive = active === link.href.slice(1);
              return (
                <li key={link.href}>
                  <a
                    href={link.href}
                    aria-current={isActive ? "true" : undefined}
                    className={`relative inline-flex min-h-11 items-center px-3.5 text-sm font-medium transition-colors duration-300 ${
                      isActive ? "text-white" : "text-white/65 hover:text-white"
                    }`}
                  >
                    {link.label}
                    <span
                      aria-hidden
                      className={`absolute inset-x-3.5 bottom-2 h-px origin-left bg-(image:--gradient-aurora) transition-transform duration-500 ease-expo-out ${
                        isActive ? "scale-x-100" : "scale-x-0"
                      }`}
                    />
                  </a>
                </li>
              );
            })}
            <li className="ml-2 border-l border-white/10 pl-3">
              <PageLink className="min-h-11 text-sm text-white/80 hover:text-white" />
            </li>
          </ul>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <MagneticButton href={nav.cta.href} className="text-sm">
                {nav.cta.label}
              </MagneticButton>
            </div>
            <button
              type="button"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/15 text-sm font-medium lg:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen(true)}
            >
              <span className="sr-only">Open menu</span>
              <span aria-hidden className="flex flex-col gap-1.5">
                <span className="block h-px w-5 bg-white" />
                <span className="block h-px w-5 bg-white" />
              </span>
            </button>
          </div>
        </nav>
      </header>

      {/* Mobile / tablet menu: outside <header>, whose backdrop-filter would trap a fixed child. */}
      <div
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        hidden={!menuOpen}
        className="grain fixed inset-0 z-50 flex flex-col bg-ink-950/97 px-6 pt-5 pb-10 backdrop-blur-xl lg:hidden"
      >
        <div className="flex h-11 items-center justify-end">
          <button
            ref={closeRef}
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/15 text-2xl leading-none"
            onClick={() => setMenuOpen(false)}
          >
            <span className="sr-only">Close menu</span>
            <span aria-hidden>×</span>
          </button>
        </div>
        <ul className="mt-10 flex flex-col gap-2">
          {nav.links.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  goTo(link.href);
                }}
                className="font-display flex min-h-14 items-center text-4xl font-semibold"
              >
                {link.label}
              </a>
            </li>
          ))}
          <li className="mt-4 border-t border-white/10 pt-6">
            <PageLink className="min-h-14 text-2xl font-semibold" />
          </li>
        </ul>
        <div className="mt-auto">
          <a
            href={nav.cta.href}
            onClick={(e) => {
              e.preventDefault();
              goTo(nav.cta.href);
            }}
            className="inline-flex min-h-14 w-full items-center justify-center rounded-full bg-morph-600 font-medium"
          >
            {nav.cta.label}
          </a>
        </div>
      </div>
    </>
  );
}

/** The hospital page: a route, not a section, so it goes through the router (the canvas stays). */
function PageLink({ className = "" }: { className?: string }) {
  return (
    <Link href={nav.page.href} aria-label={nav.page.label} className={`group inline-flex items-center gap-2 transition-colors ${className}`}>
      <span
        aria-hidden
        className="rounded-full border border-cyan-300/40 bg-cyan-300/10 px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-[0.08em] text-cyan-300 transition-colors group-hover:border-cyan-300/80"
      >
        {nav.page.tag}
      </span>
      {nav.page.short}
    </Link>
  );
}
