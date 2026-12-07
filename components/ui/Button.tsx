import type { ComponentProps, ReactNode } from "react";

export type ButtonVariant = "primary" | "ghost";

const base =
  "group/btn relative isolate inline-flex min-h-11 items-center justify-center gap-2 overflow-hidden rounded-full px-6 font-medium whitespace-nowrap transition-[color,border-color,box-shadow] duration-500 ease-expo-out";

const variants: Record<ButtonVariant, string> = {
  // Aurora gradient fades in on hover (CLAUDE.md §4: gradient on CTA hover).
  primary:
    "bg-morph-600 text-white shadow-[0_0_0_0_rgba(27,163,224,0)] hover:shadow-[0_8px_32px_-8px_rgba(27,163,224,0.65)] before:absolute before:inset-0 before:-z-0 before:bg-(image:--gradient-aurora) before:opacity-0 before:transition-opacity before:duration-500 hover:before:opacity-100",
  ghost: "border border-white/20 text-white hover:border-morph-400 hover:text-cyan-300",
};

interface CommonProps {
  variant?: ButtonVariant;
  children: ReactNode;
  className?: string;
}

export type ButtonProps = CommonProps & ComponentProps<"button"> & { href?: undefined };
export type ButtonLinkProps = CommonProps & ComponentProps<"a"> & { href: string };

export function buttonClass(variant: ButtonVariant = "primary", className = ""): string {
  return `${base} ${variants[variant]} ${className}`.trim();
}

/** Label sits above the hover gradient layer. */
const Label = ({ children }: { children: ReactNode }) => (
  <span className="relative z-10 inline-flex items-center gap-2" data-magnetic-inner>
    {children}
  </span>
);

export function Button({ variant = "primary", className, children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={buttonClass(variant, className)} {...rest}>
      <Label>{children}</Label>
    </button>
  );
}

export function ButtonLink({ variant = "primary", className, children, ...rest }: ButtonLinkProps) {
  return (
    <a className={buttonClass(variant, className)} {...rest}>
      <Label>{children}</Label>
    </a>
  );
}
