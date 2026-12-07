"use client";

import { useId, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { contact, plugins, type PluginId } from "@/lib/content";
import { submitDemoRequest, validateDemoRequest, type DemoRequest, type FieldError } from "@/lib/contact";

const { form } = contact;
type Status = "idle" | "sending" | "done";

function readForm(el: HTMLFormElement): DemoRequest {
  const data = new FormData(el);
  const text = (key: string) => String(data.get(key) ?? "");
  return {
    name: text("name"),
    company: text("company"),
    email: text("email"),
    phone: text("phone"),
    interests: data.getAll("interests").map(String) as PluginId[],
    message: text("message"),
  };
}

/**
 * Demo request form (CLAUDE.md §5.8). Native fields and checkboxes, so it
 * works with keyboard, autofill and screen readers; errors are checked on
 * submit, then live as the visitor fixes them. Submits to a placeholder
 * handler until the client picks a destination.
 */
export function ContactForm() {
  const uid = useId();
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<Status>("idle");

  // After the first submit, errors update live as the visitor fixes them.
  const revalidate = (e: FormEvent<HTMLFormElement>) => {
    if (submitted) setErrors(validateDemoRequest(readForm(e.currentTarget)));
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const data = readForm(el);
    const found = validateDemoRequest(data);
    setSubmitted(true);
    setErrors(found);
    if (found.length) {
      el.querySelector<HTMLElement>(`[name="${found[0]}"]`)?.focus();
      return;
    }
    setStatus("sending");
    await submitDemoRequest(data);
    setStatus("done");
  };

  const fieldProps = (name: FieldError) => {
    const invalid = errors.includes(name);
    return {
      id: `${uid}-${name}`,
      name,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? `${uid}-${name}-error` : undefined,
    };
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      onChange={revalidate}
      aria-labelledby="contact-title"
      className="rounded-3xl border border-ink-900/8 bg-white p-6 shadow-[0_32px_64px_-40px_rgba(0,104,152,0.45)] sm:p-8 md:p-10"
    >
      {submitted && errors.length > 0 && (
        <p role="alert" className="mb-6 rounded-xl bg-[#FDECEC] px-4 py-3 text-sm font-medium text-[#A61B1B]">
          {form.errorSummary}
        </p>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={form.name} htmlFor={`${uid}-name`} required error={errors.includes("name") ? form.errors.name : null} errorId={`${uid}-name-error`}>
          <input {...fieldProps("name")} type="text" autoComplete="name" required className="field" />
        </Field>
        <Field label={form.company} htmlFor={`${uid}-company`}>
          <input id={`${uid}-company`} name="company" type="text" autoComplete="organization" className="field" />
        </Field>
        <Field label={form.email} htmlFor={`${uid}-email`} required error={errors.includes("email") ? form.errors.email : null} errorId={`${uid}-email-error`}>
          <input {...fieldProps("email")} type="email" autoComplete="email" inputMode="email" required className="field" />
        </Field>
        <Field label={form.phone} htmlFor={`${uid}-phone`} error={errors.includes("phone") ? form.errors.phone : null} errorId={`${uid}-phone-error`}>
          <input {...fieldProps("phone")} type="tel" autoComplete="tel" inputMode="tel" className="field" />
        </Field>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium text-ink-900">
          {form.interests} <span className="font-normal text-ink-700/70">({form.optional})</span>
        </legend>
        <p className="mt-1 text-sm text-ink-700/70">{form.interestsHint}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {plugins.map((p) => (
            <label key={p.id} className="chip" style={{ "--accent": p.accent.hex } as CSSProperties}>
              <input type="checkbox" name="interests" value={p.id} className="peer sr-only" />
              <span aria-hidden className="chip-dot" />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={form.message} htmlFor={`${uid}-message`} className="mt-6">
        <textarea id={`${uid}-message`} name="message" rows={4} placeholder={form.messagePlaceholder} className="field resize-y" />
      </Field>

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={status === "sending"}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-morph-600 px-7 font-medium text-white transition-[background-color,box-shadow] duration-500 ease-expo-out hover:bg-[#00577F] hover:shadow-[0_12px_32px_-12px_rgba(0,104,152,0.8)] disabled:opacity-70"
        >
          {status === "sending" && (
            <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          )}
          {status === "sending" ? form.sending : form.submit}
        </button>
      </div>

      <p role="status" className="mt-5 text-sm leading-relaxed">
        {status === "done" && (
          <span className="block rounded-xl border border-morph-600/20 bg-morph-600/6 px-4 py-3 text-ink-900">{form.notConnected}</span>
        )}
      </p>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  required,
  error,
  errorId,
  className = "",
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string | null;
  errorId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink-900">
        {label}
        {required ? (
          <span className="text-morph-600">
            {" "}
            <span aria-hidden>*</span>
            <span className="sr-only">({form.required})</span>
          </span>
        ) : (
          <span className="font-normal text-ink-700/70"> ({form.optional})</span>
        )}
      </label>
      <div className="mt-2">{children}</div>
      {error && (
        <p id={errorId} className="mt-2 text-sm text-[#A61B1B]">
          {error}
        </p>
      )}
    </div>
  );
}
