import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; title: string };

/** A button that's only a picture, in a slim border; its title is also its name for screen readers. */
export function IconButton({ icon, title, className = "icon-button", children, ...button }: Props) {
  return <button type="button" title={title} aria-label={title} className={className} {...button}><img src={icon} alt="" />{children}</button>;
}
