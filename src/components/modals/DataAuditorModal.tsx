import React, { useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Profile } from "../../types";
import { needsDecision, repairAuditIssue, repairAuditIssues, runDataAudit, type AuditIssueType } from "../../services/dataAuditor";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import type { ShowToast } from "../../hooks/useToast";
import { useScrollLock } from "../../hooks/useScrollLock";
import { iconButtonClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from "../settings/settingsUi";

export interface DataAuditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: Profile;
  onApplyRepair: (updatedProfile: Profile) => void;
  showToast?: ShowToast;
}

const GROUPS: { type: AuditIssueType; label: string }[] = [
  { type: "duplicate", label: "Możliwe duplikaty" },
  { type: "date_anomaly", label: "Daty" },
  { type: "orphaned_account", label: "Konta" },
  { type: "missing_category", label: "Kategorie" },
  { type: "unlinked_payment", label: "Rachunki" },
  { type: "goal_desync", label: "Cele" }
];

export function DataAuditorModal({ isOpen, onClose, profile, onApplyRepair, showToast }: DataAuditorModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useScrollLock(isOpen);
  useFocusTrap(modalRef, isOpen, onClose);

  const [ignoredIds, setIgnoredIds] = useState<Set<string>>(new Set());
  const report = useMemo(() => runDataAudit(profile), [profile]);

  if (!isOpen) return null;

  const issues = report.issues.filter((issue) => !ignoredIds.has(issue.id));
  const repairableCount = issues.filter((issue) => !needsDecision(issue)).length;
  const groups = GROUPS.map((group) => ({ ...group, issues: issues.filter((issue) => issue.type === group.type) })).filter(
    (group) => group.issues.length > 0
  );

  const apply = (repaired: Profile, count: number) => {
    onApplyRepair(repaired);
    showToast?.(`Poprawiono: ${count}.`, "success", { label: "Cofnij", onClick: () => onApplyRepair(profile) });
  };

  const repairMany = () => {
    const { updatedProfile, repairedCount } = repairAuditIssues(profile, issues);
    apply(updatedProfile, repairedCount);
  };

  return (
    <div className="dialog-backdrop z-50" role="dialog" aria-modal="true" aria-labelledby="data-auditor-modal-title">
      <div ref={modalRef} className="dialog-panel dialog-enter flex max-w-2xl flex-col overflow-hidden border border-border bg-surface">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border p-5">
          <div className="min-w-0">
            <h2 id="data-auditor-modal-title" className="text-xl font-semibold text-text-main">Doktor Saldo</h2>
            <p className="mt-1 text-sm text-text-muted" id="data-auditor-summary">
              Sprawdzone: transakcje {report.scannedCounts.transactions}, rachunki {report.scannedCounts.payments}, konta{" "}
              {report.scannedCounts.accounts}, cele {report.scannedCounts.goals}.
            </p>
          </div>
          <button type="button" onClick={onClose} className={iconButtonClass} aria-label="Zamknij Doktora Saldo">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
          {issues.length === 0 && (
            <div className="py-6 text-center">
              <p className="text-lg font-semibold text-text-main">Nie ma nic do poprawienia</p>
              <p className="mt-1 text-sm text-text-muted">Brak duplikatów, pustych kategorii i niezgodnych kwot.</p>
            </div>
          )}
          {groups.map((group) => (
            <section key={group.type} aria-label={group.label}>
              <h3 className="text-base font-semibold text-text-main">
                {group.label} <span className="font-normal text-text-muted">({group.issues.length})</span>
              </h3>
              <ul className="mt-1 divide-y divide-border/60">
                {group.issues.map((issue) => (
                  <li key={issue.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="break-words text-base font-medium text-text-main">{issue.title}</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-text-muted">{issue.description}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <button type="button" onClick={() => setIgnoredIds((current) => new Set(current).add(issue.id))} className={textButtonClass}>
                        To nie błąd
                      </button>
                      <button type="button" onClick={() => apply(repairAuditIssue(profile, issue.id), 1)} className={secondaryButtonClass}>
                        {issue.suggestedActionLabel}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {repairableCount > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border p-5">
            <p className="min-w-0 flex-1 basis-56 text-sm text-text-muted">Duplikaty i daty wymagają Twojej decyzji, więc ten przycisk ich nie zmienia.</p>
            <button type="button" onClick={repairMany} className={primaryButtonClass} id="btn-heal-all-issues">
              Popraw pozostałe ({repairableCount})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
