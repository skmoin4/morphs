import { contact } from "@/lib/content";
import { RevealSection } from "@/components/ui/RevealSection";
import { ContactForm } from "./ContactForm";

const ICONS: Record<string, string> = {
  Email: "M2 4h12v8H2zM2 4l6 5 6-5",
  Phone: "M4 2h3l1 3-2 1a8 8 0 0 0 4 4l1-2 3 1v3a1 1 0 0 1-1 1A12 12 0 0 1 3 3a1 1 0 0 1 1-1z",
  Offices: "M8 14s5-4.5 5-8.5A5 5 0 0 0 3 5.5C3 9.5 8 14 8 14zM8 7.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  Hours: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 5v3l2 1.5",
};

/** Light section (CLAUDE.md §5.8): demo request form with plugin chips and contact details. */
export function Contact() {
  return (
    <RevealSection id="contact" aria-labelledby="contact-title" className="relative bg-paper-50 py-24 text-ink-900 md:py-36">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 md:px-8 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-5">
          <p data-fade className="mb-5 font-mono text-[11px] tracking-[0.22em] text-morph-600 uppercase md:text-xs">
            {contact.eyebrow}
          </p>
          <h2 id="contact-title" data-split className="text-4xl leading-[1.05] font-semibold tracking-tight md:text-6xl">
            {contact.title}
          </h2>
          <p data-fade className="mt-6 max-w-md text-lg leading-relaxed text-ink-700/85">
            {contact.lead}
          </p>
          <dl aria-label={contact.detailsLabel} data-stagger className="mt-10 grid gap-1">
            {contact.details.map((d) => (
              // dt / dd sit directly in the group (valid <dl>); the icon rides in the dt.
              <div key={d.label} className="relative border-t border-ink-900/8 py-3 pl-14">
                <dt className="font-mono text-[11px] tracking-[0.16em] text-ink-700/70 uppercase">
                  <span
                    aria-hidden
                    className="absolute top-1/2 left-0 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white text-morph-600 shadow-sm"
                  >
                    <svg viewBox="0 0 16 16" className="size-4 stroke-current" fill="none" strokeWidth="1.4" strokeLinejoin="round">
                      <path d={ICONS[d.label]} />
                    </svg>
                  </span>
                  {d.label}
                </dt>
                <dd className="font-medium">
                  {d.href ? (
                    <a href={d.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-morph-600 hover:underline">
                      {d.value}
                    </a>
                  ) : (
                    <span className="inline-flex min-h-11 items-center">{d.value}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div data-fade className="lg:col-span-7">
          <ContactForm />
        </div>
      </div>
    </RevealSection>
  );
}
