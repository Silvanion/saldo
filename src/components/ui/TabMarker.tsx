import { motion } from "motion/react";

/**
 * Znacznik aktywnej zakładki, który przesuwa się między zakładkami tej samej grupy.
 * Przycisk musi mieć klasę `relative`, a przy `pill` także `isolate`, żeby tło zostało pod napisem.
 */
export function TabMarker({ group, pill = false }: { group: string; pill?: boolean }) {
  return (
    <motion.span
      layoutId={`tab-marker-${group}`}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      aria-hidden="true"
      className={pill ? "absolute inset-0 -z-10 rounded-lg bg-surface shadow-xs" : "absolute inset-x-0 bottom-0 h-0.5 bg-brand"}
    />
  );
}
