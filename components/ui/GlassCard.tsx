import type { ComponentProps } from "react";

/** Glass card on dark sections (CLAUDE.md §4). Accent glow + tilt added in later phases. */
export function GlassCard({ className = "", ...rest }: ComponentProps<"div">) {
  return <div className={`glass rounded-3xl ${className}`.trim()} {...rest} />;
}
