"use client";

import { Button, ButtonLink, type ButtonLinkProps, type ButtonProps } from "./Button";
import { Magnetic } from "./Magnetic";

type MagneticButtonProps = (ButtonProps | ButtonLinkProps) & { strength?: number };

/** Primary CTA that follows the cursor. Renders a link when `href` is given. */
export function MagneticButton({ strength, ...props }: MagneticButtonProps) {
  return (
    <Magnetic strength={strength}>
      {props.href !== undefined ? <ButtonLink {...props} /> : <Button {...props} />}
    </Magnetic>
  );
}
