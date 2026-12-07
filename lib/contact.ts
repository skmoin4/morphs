/**
 * Demo request form: validation and the (placeholder) submit handler.
 * TODO(client): connect submitDemoRequest to the chosen destination
 * (Resend via an API route, Formspree, or a CRM) once the client decides.
 */
import type { PluginId } from "./content";

export interface DemoRequest {
  name: string;
  company: string;
  email: string;
  phone: string;
  interests: PluginId[];
  message: string;
}

export type FieldError = "name" | "email" | "phone";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Digits with optional +, spaces, dashes, dots and brackets; 7 to 15 digits. */
const PHONE = /^\+?[\d\s().-]+$/;

export function validateDemoRequest(data: DemoRequest): FieldError[] {
  const errors: FieldError[] = [];
  if (!data.name.trim()) errors.push("name");
  if (!EMAIL.test(data.email.trim())) errors.push("email");
  const phone = data.phone.trim();
  const digits = phone.replace(/\D/g, "").length;
  if (phone && (!PHONE.test(phone) || digits < 7 || digits > 15)) errors.push("phone");
  return errors;
}

export type SubmitResult = { status: "sent" } | { status: "not-connected" };

/** Placeholder: nothing leaves the browser yet. */
export async function submitDemoRequest(data: DemoRequest): Promise<SubmitResult> {
  void data;
  await new Promise((resolve) => setTimeout(resolve, 700));
  return { status: "not-connected" };
}
