// DomPart.tsx — a piece built by framework-free code (shared with the table), inside a React page.
import { useLayoutEffect, useRef, type DependencyList } from "react";

type Props = { build: (box: HTMLElement) => void; /** built again when one of these changes */ deps: DependencyList; className?: string };

/** Without a class, the box itself takes no part in the layout. */
export function DomPart({ build, deps, className }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    build(el);
    return () => el.replaceChildren();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says what it depends on
  }, deps);
  return <div ref={box} className={className} style={className ? undefined : { display: "contents" }} />;
}
