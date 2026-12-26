import { useLayoutEffect, useRef } from "react";

/** Położenie znacznika, który właśnie zniknął, dla każdej grupy zakładek. */
const lastPosition = new Map<string, { left: number; width: number; at: number }>();
const SAME_CLICK_MS = 100;

/**
 * Znacznik aktywnej zakładki, który przesuwa się między zakładkami tej samej grupy.
 * Przycisk musi mieć klasę `relative`, a przy `pill` także `isolate`, żeby tło zostało pod napisem.
 * Ruch prowadzi przeglądarka (Web Animations), więc nie zacina się, gdy w tym czasie rysuje się nowy widok.
 */
export function TabMarker({ group, pill = false }: { group: string; pill?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const marker = ref.current;
    if (!marker) return;
    const previous = lastPosition.get(group);
    const now = marker.getBoundingClientRect();
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (previous && now.width > 0 && performance.now() - previous.at < SAME_CLICK_MS && !reduceMotion) {
      marker.animate?.(
        [{ transform: `translateX(${previous.left - now.left}px) scaleX(${previous.width / now.width})` }, { transform: "none" }],
        { duration: 200, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
    }
    return () => {
      const { left, width } = marker.getBoundingClientRect();
      lastPosition.set(group, { left, width, at: performance.now() });
    };
  }, [group]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`origin-left ${pill ? "absolute inset-0 -z-10 rounded-lg bg-surface shadow-xs" : "absolute inset-x-0 bottom-0 h-0.5 bg-brand"}`}
    />
  );
}
