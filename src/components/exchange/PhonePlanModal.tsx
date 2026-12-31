import { useRef, useState } from "react";
import { useApp } from "../../app/providers/AppContext";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useScrollLock } from "../../hooks/useScrollLock";
import { acceptPlanSwap, preparePlanSwap, type PhonePlan } from "../../services/exchange/computer";
import { formatExchangeTime } from "../../services/exchange/transfer";
import type { AppState } from "../../types";
import { primaryButtonClass, secondaryButtonClass } from "../settings/settingsUi";
import { PackageReviewModal } from "./PackageReviewModal";
import { matchProfiles, ProfileTargets } from "./ProfileTargets";

interface PhonePlanModalProps {
  plan: PhonePlan;
  onClose: () => void;
  onAccept: (after: AppState) => Promise<void>;
}

/** Zastąpienie planu komputera planem z telefonu: najpierw profile, potem przegląd wpisów z komputera. */
export function PhonePlanModal({ plan, onClose, onAccept }: PhonePlanModalProps) {
  const { state } = useApp();
  const sources = state.profiles.filter((profile) => profile.transactions.length > 0);
  const [targets, setTargets] = useState(() => matchProfiles(sources, plan.profiles));
  const [swap, setSwap] = useState<ReturnType<typeof preparePlanSwap> | null>(null);

  if (swap) {
    return (
      <PackageReviewModal
        incoming={swap.incoming}
        base={swap.base}
        onClose={() => setSwap(null)}
        onAccept={(review, decisions) => onAccept(acceptPlanSwap(swap.base, plan, review, decisions))}
      />
    );
  }
  return (
    <TargetsDialog onClose={onClose}>
      <header className="shrink-0 border-b border-border/70 p-5">
        <h2 id="phone-plan-title" className="text-xl font-semibold text-text-main">Plan z telefonu</h2>
        <p className="mt-1 text-sm text-text-muted">Zapisany {formatExchangeTime(plan.createdAt)}. Profile: {plan.profiles.map((profile) => profile.name).join(", ")}.</p>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <p className="text-base text-text-main">Profile, konta, rachunki, cele i budżety z tego komputera zostaną zastąpione danymi z telefonu. Możesz to potem cofnąć.</p>
        {sources.length > 0 && <p className="text-base text-text-main">Wpisy z komputera sprawdzisz w następnym kroku. Wybierz, do którego profilu z telefonu trafią:</p>}
        <ProfileTargets sources={sources} options={plan.profiles} targets={targets} onChange={setTargets} skipLabel="Nie przenoś, usuń z komputera" />
      </div>
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border/70 p-5">
        <button type="button" onClick={onClose} className={secondaryButtonClass}>Anuluj</button>
        <button type="button" id="btn-phone-plan-next" onClick={() => setSwap(preparePlanSwap(state, plan, targets))} className={primaryButtonClass}>Dalej</button>
      </footer>
    </TargetsDialog>
  );
}

function TargetsDialog({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  useFocusTrap(ref, true, onClose);
  return (
    <div className="dialog-backdrop z-[100]">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="phone-plan-title" id="phone-plan-modal" className="dialog-panel flex max-w-xl flex-col overflow-hidden border border-border bg-surface">
        {children}
      </div>
    </div>
  );
}
