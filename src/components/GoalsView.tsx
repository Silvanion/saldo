import React, { useState } from "react";
import { Profile, Goal, Investment } from "../types";
import type { InvestmentInput } from "../hooks/useAppActions";
import { formatDate, getLocalDateIso } from "../utils";
import { convertAmountToCurrency } from "../services/currencyService";
import { formatMoney, parseAmountInput, pluralize } from "../utils/format";
import { getGoalPace, summarizeGoals } from "../services/goalPlan";
import { investmentValue } from "../services/investmentValue";
import { Plus, Pencil, Trash2, Target, TrendingUp, Trophy } from "lucide-react";

const INVESTMENT_TYPES = [
  "Poduszka finansowa",
  "IKE / IKZE (Emerytura)",
  "Lokaty / Obligacje",
  "Akcje / ETF",
  "Kryptowaluty",
  "Inne"
];

interface GoalsViewProps {
  profile: Profile;
  onOpenGoalModal: () => void;
  onOpenGoalDepositModal: (goal: Goal, direction: "deposit" | "withdraw") => void;
  onEditGoal: (goal: Goal) => void;
  onAddInvestment: (data: InvestmentInput) => void;
  onUpdateInvestment: (investmentId: string, data: InvestmentInput) => void;
  onDeleteInvestment: (investmentId: string) => void;
  onDeleteGoal: (goalId: string) => void;
}

export function GoalsView({
  profile,
  onOpenGoalModal,
  onOpenGoalDepositModal,
  onEditGoal,
  onAddInvestment,
  onUpdateInvestment,
  onDeleteInvestment,
  onDeleteGoal
}: GoalsViewProps) {
  const [invName, setInvName] = useState("");
  const [invAmount, setInvAmount] = useState("");
  const [invType, setInvType] = useState("Poduszka finansowa");
  const [invValue, setInvValue] = useState("");
  const [invDate, setInvDate] = useState(getLocalDateIso());
  const [editedInvestment, setEditedInvestment] = useState<Investment | null>(null);

  const today = getLocalDateIso();
  const goalsSummary = summarizeGoals(profile, today);

  const resetInvestmentForm = () => {
    setEditedInvestment(null);
    setInvName("");
    setInvAmount("");
    setInvValue("");
    setInvDate(getLocalDateIso());
  };

  const startEditingInvestment = (investment: Investment) => {
    setEditedInvestment(investment);
    setInvName(investment.name);
    setInvAmount(String(investment.amount));
    setInvValue(investment.currentValue === undefined ? "" : String(investment.currentValue));
    setInvType(investment.type || "Inne");
    setInvDate(investment.isoDate);
    document.getElementById("input-inv-name")?.focus();
  };

  const handleInvSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseAmountInput(invAmount);
    if (!invName.trim() || amountNum === null || amountNum <= 0) return;
    const currentValue = parseAmountInput(invValue) ?? undefined;
    if (currentValue !== undefined && currentValue < 0) return;
    // Data wyceny zmienia się tylko razem z kwotą, żeby poprawka nazwy nie odświeżała starej wyceny.
    const valueDate =
      currentValue === undefined ? undefined : currentValue === editedInvestment?.currentValue ? editedInvestment.valueDate : today;
    const data: InvestmentInput = {
      name: invName.trim(),
      amount: amountNum,
      isoDate: invDate || today,
      type: invType,
      currentValue,
      valueDate
    };
    if (editedInvestment) {
      onUpdateInvestment(editedInvestment.id, data);
    } else {
      onAddInvestment(data);
    }
    resetInvestmentForm();
  };

  return (
    <div className="space-y-8" id="goals-view-container">
      {profile.goals.length > 0 && (
        <dl className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-3 sm:p-6" id="goals-summary">
          <div>
            <dt className="text-sm text-text-muted">Odłożone na cele</dt>
            <dd className="text-2xl font-semibold tabular-nums text-text-main">{formatMoney(goalsSummary.saved, profile.currency)}</dd>
          </div>
          <div>
            <dt className="text-sm text-text-muted">Brakuje do celów</dt>
            <dd className="text-2xl font-semibold tabular-nums text-text-main">{formatMoney(goalsSummary.remaining, profile.currency)}</dd>
          </div>
          <div>
            <dt className="text-sm text-text-muted">Potrzebna wpłata co miesiąc</dt>
            <dd className="text-2xl font-semibold tabular-nums text-text-main">{formatMoney(goalsSummary.monthlyNeeded, profile.currency)}</dd>
            {goalsSummary.withoutDate > 0 && (
              <dd className="text-sm text-text-muted">
                Nie obejmuje {pluralize(goalsSummary.withoutDate, "celu", "celów", "celów")} bez terminu lub po terminie.
              </dd>
            )}
          </div>
        </dl>
      )}

      {/* SECTION 1: SAVINGS GOALS */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 min-w-0">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-text-main truncate" title="Cele oszczędnościowe">
              Cele oszczędnościowe
            </h2>
            <p className="text-sm text-text-muted mt-1 max-w-lg">
              Wpłata na cel nie jest wydatkiem. Odłożona kwota zmniejsza tylko to, co możesz wydać.
            </p>
          </div>
          <button
            onClick={onOpenGoalModal}
            className="bg-brand text-text-inverse font-bold py-2.5 px-4 min-h-[44px] rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all shadow-sm text-xs flex items-center justify-center gap-1.5 w-full sm:w-auto shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
            id="btn-add-goal"
          >
            <Plus className="w-4 h-4" />
            <span>Nowy cel</span>
          </button>
        </div>

        {profile.goals.length === 0 ? (
          <div className="text-center py-10 px-6 bg-surface-2/20 rounded-xl border border-dashed border-border/70 flex flex-col items-center justify-center min-w-0">
            <div className="w-12 h-12 rounded-xl bg-brand-subtle flex items-center justify-center mb-3 border border-brand/20 shadow-xs">
              <Target className="w-6 h-6 text-brand" />
            </div>
            <h3 className="text-sm font-semibold text-text-main">Nie masz jeszcze celów oszczędnościowych</h3>
            <p className="text-xs text-text-muted max-w-sm mt-1 mb-4">
              Wyznacz cel oszczędnościowy (np. wakacje, poduszka finansowa), aby łatwo odkładać rezerwę.
            </p>
            <button
              onClick={onOpenGoalModal}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand bg-brand-subtle hover:bg-brand-subtle/80 border border-brand/20 px-4 py-2.5 min-h-[44px] rounded-xl active:scale-[0.98] transition-all shadow-xs focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Stwórz swój pierwszy cel</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" id="goals-grid">
            {profile.goals.map((g) => {
              const percent = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
              const isCompleted = g.saved >= g.target;
              const goalCurrency = g.currency || profile.currency || "PLN";
              
              let paceText = "";
              let badgeInfo: { text: string; colorClass: string } | null = null;

              if (isCompleted) {
                badgeInfo = { text: "Osiągnięty", colorClass: "bg-brand-subtle text-brand border-brand/20" };
              } else if (percent >= 90) {
                badgeInfo = { text: "Prawie u celu!", colorClass: "bg-warning-subtle text-warning border-warning/20" };
              } else if (percent > 0) {
                badgeInfo = { text: "W trakcie", colorClass: "bg-brand-subtle text-brand border-brand/20" };
              } else {
                badgeInfo = { text: "Do startu", colorClass: "bg-surface-2 text-text-muted border-border/70" };
              }

              const pace = getGoalPace(g, today);
              if (!isCompleted) {
                if (pace.monthsLeft === null) paceText = `Brakuje ${formatMoney(pace.remaining, goalCurrency)}`;
                else if (pace.monthsLeft < 0) paceText = "Termin minął. Ustaw nowy w edycji celu.";
                else if (pace.monthsLeft === 0) paceText = `Ostatni miesiąc, brakuje ${formatMoney(pace.remaining, goalCurrency)}`;
                else paceText = `Odkładaj ${formatMoney(pace.monthlyNeeded ?? 0, goalCurrency)} miesięcznie, do ${formatDate(g.targetDate!)}`;
              }

              return (
                <div
                  key={g.id}
                  className="bg-surface border border-border/70 rounded-xl p-4 sm:p-5 shadow-xs hover:shadow-md hover:border-brand/40 transition-all flex flex-col justify-between min-h-[12.5rem] relative min-w-0 space-y-3"
                >
                  <div className="min-w-0">
                    <div className="flex justify-between items-start mb-2.5 min-w-0 gap-2">
                      <span className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm border shrink-0 shadow-xs ${isCompleted ? "bg-brand-subtle text-brand border-brand/20" : "bg-surface-2 text-text-muted border-border/70"}`}>
                        {isCompleted ? <Trophy className="w-4 h-4 text-brand" /> : <Target className="w-4 h-4 text-text-muted" />}
                        <span className="sr-only">{isCompleted ? "🏆" : "🎯"}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                        {badgeInfo && (
                          <span className={`text-xs font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border shrink-0 truncate max-w-[120px] ${badgeInfo.colorClass}`} title={badgeInfo.text}>
                            {badgeInfo.text}
                          </span>
                        )}
                        <button
                          onClick={() => onEditGoal(g)}
                          className="text-text-muted hover:text-brand hover:bg-brand-subtle/50 active:scale-[0.98] transition-all min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none rounded-xl"
                          title="Edytuj cel"
                          aria-label={`Edytuj cel ${g.name}`}
                          id={`btn-edit-goal-${g.id}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onDeleteGoal(g.id)}
                          className="text-text-muted hover:text-danger hover:bg-danger-subtle/50 text-xs active:scale-[0.98] transition-all min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none rounded-xl border border-transparent hover:border-danger/20"
                          title="Usuń cel"
                          aria-label={`Usuń cel ${g.name}`}
                          id={`btn-delete-goal-${g.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-text-main line-clamp-1" title={g.name}>{g.name}</h3>
                    <p className="text-xs text-text-muted mt-0.5 truncate" title={`${formatMoney(g.saved, g.currency || profile?.currency || 'PLN')} z ${formatMoney(g.target, g.currency || profile?.currency || 'PLN')}`}>
                      <span className="font-semibold text-text-main tabular-nums">{formatMoney(g.saved, g.currency || profile?.currency || 'PLN')}</span>
                      <span className="text-text-faint"> z </span>
                      <span className="tabular-nums">{formatMoney(g.target, g.currency || profile?.currency || 'PLN')}</span>
                    </p>
                    {paceText && (
                      <p className="text-xs text-text-muted mt-2" title={paceText}>
                        {paceText}
                      </p>
                    )}
                  </div>

                  <div className="min-w-0 pt-1">
                    {/* Progress */}
                    <div className="w-full bg-surface-2/60 h-2 rounded-full overflow-hidden mb-2 border border-border/40" role="progressbar" aria-label={`Postęp celu: ${g.name}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                      <div
                        style={{ width: `${percent}%` }}
                        className={`${isCompleted ? "bg-brand" : "bg-brand"} h-full rounded-full transition-all duration-500`}
                      ></div>
                    </div>
                    <div className="flex justify-between items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-text-muted tabular-nums shrink-0 truncate" title={`${percent}% celu`}>
                        {percent}% celu
                      </span>
                      <div className="flex gap-2">
                        {g.saved > 0 && (
                          <button
                            onClick={() => onOpenGoalDepositModal(g, "withdraw")}
                            className="min-h-[44px] cursor-pointer rounded-xl border border-border px-3 text-sm font-medium text-text-main hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-focus-ring"
                            id={`btn-withdraw-goal-${g.id}`}
                            aria-label={`Wypłać: ${g.name}`}
                          >
                            Wypłać
                          </button>
                        )}
                        <button
                          onClick={() => onOpenGoalDepositModal(g, "deposit")}
                          className="min-h-[44px] cursor-pointer rounded-xl bg-brand-subtle px-3 text-sm font-medium text-brand hover:bg-brand-subtle/80 focus-visible:ring-2 focus-visible:ring-focus-ring"
                          id={`btn-deposit-goal-${g.id}`}
                          aria-label={`Wpłać: ${g.name}`}
                        >
                          Wpłać
                        </button>
                      </div>
                    </div>
                    {g.transfers && g.transfers.length > 0 && (
                      <details className="mt-3 border-t border-border pt-1 text-sm">
                        <summary className="flex min-h-[44px] cursor-pointer items-center rounded-lg text-text-muted focus-visible:ring-2 focus-visible:ring-focus-ring">
                          Historia ({g.transfers.length})
                        </summary>
                        <ul className="max-h-48 space-y-1 overflow-y-auto">
                          {g.transfers.map((transfer) => (
                            <li key={transfer.id} className="flex justify-between gap-2">
                              <span className="text-text-muted">{formatDate(transfer.isoDate)}</span>
                              <span className="tabular-nums text-text-main">
                                {transfer.amount > 0 ? "+" : "-"}{formatMoney(Math.abs(transfer.amount), goalCurrency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: LONG-TERM INVESTMENTS */}
      <div className="border-t border-border/70 pt-6 mt-8 p-5 sm:p-6 bg-surface-2/20 rounded-xl border border-border/70 min-w-0">
        <div className="flex flex-wrap items-center gap-2.5 mb-2 min-w-0">
          <span className="p-1 rounded-lg bg-brand-subtle text-brand border border-brand/20">
            <TrendingUp className="w-4 h-4" />
          </span>
          <h2 className="text-xl font-bold text-text-main truncate" title="Inwestycje długoterminowe">
            Inwestycje długoterminowe
          </h2>
        </div>
        <p className="text-xs text-text-muted max-w-3xl mb-6">
          Wpłaty na inwestycje nie są wydatkami i nie zmieniają kwoty do wydania. Do majątku liczy się wartość dziś, a bez niej wpłacona kwota.
        </p>
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Quick contribute form */}
          <div className="bg-surface border border-border/70 rounded-xl p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-text-main">{editedInvestment ? "Edytuj wpis" : "Dodaj inwestycję"}</h3>
              <p className="text-xs text-text-muted leading-relaxed mt-1">
                Zapisz kwoty odkładane na IKE, IKZE, fundusze, akcje lub obligacje skarbowe.
              </p>
            </div>
            <form onSubmit={handleInvSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1" htmlFor="select-inv-type">Kategoria</label>
                <select
                  value={invType}
                  onChange={(e) => setInvType(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border bg-surface border-border/70 px-3 py-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none text-text-main placeholder-text-faint transition-shadow cursor-pointer"
                  id="select-inv-type"
                >
                  {INVESTMENT_TYPES.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                  {!INVESTMENT_TYPES.includes(invType) && <option value={invType}>{invType}</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1" htmlFor="input-inv-name">Nazwa aktywa / konta</label>
                <input
                  required
                  placeholder="np. Obligacje Skarbowe, IKE mBank"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border bg-surface border-border/70 px-3 py-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none text-text-main placeholder-text-faint transition-shadow"
                  id="input-inv-name"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1" htmlFor="input-inv-amount">Wpłacona kwota ({editedInvestment?.currency || profile.currency || "PLN"})</label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="0,00"
                  value={invAmount}
                  onChange={(e) => setInvAmount(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border bg-surface border-border/70 px-3 py-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none text-text-main placeholder-text-faint transition-shadow"
                  id="input-inv-amount"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1" htmlFor="input-inv-date">Data wpłaty</label>
                <input
                  required
                  type="date"
                  max={getLocalDateIso()}
                  value={invDate}
                  onChange={(e) => setInvDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border bg-surface border-border/70 px-3 py-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none text-text-main transition-shadow"
                  id="input-inv-date"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1" htmlFor="input-inv-value">Wartość dziś ({editedInvestment?.currency || profile.currency || "PLN"}), opcjonalnie</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={invValue}
                  onChange={(e) => setInvValue(e.target.value)}
                  aria-describedby="inv-value-hint"
                  className="w-full min-h-[44px] rounded-xl border bg-surface border-border/70 px-3 py-2.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none text-text-main transition-shadow"
                  id="input-inv-value"
                />
                <p id="inv-value-hint" className="mt-1 text-xs text-text-muted">Przepisz ją z banku lub domu maklerskiego. Saldo nie pobiera notowań.</p>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] bg-brand text-text-inverse font-semibold py-2.5 px-4 rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all text-xs shadow-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none flex items-center justify-center gap-1.5"
                id="btn-inv-submit"
              >
                {editedInvestment ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{editedInvestment ? "Zapisz zmiany" : "Dodaj wpłatę"}</span>
              </button>
              {editedInvestment && (
                <button
                  type="button"
                  onClick={resetInvestmentForm}
                  className="w-full min-h-[44px] bg-surface text-text-muted border border-border font-semibold py-2.5 px-4 rounded-xl hover:bg-surface-2 text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
                >
                  Anuluj edycję
                </button>
              )}
            </form>
          </div>

          {/* Investment log book */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-surface border border-border/70 rounded-xl p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-text-main mb-3">Wartość według rodzaju</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {Object.entries(
                  profile.investments.reduce((acc, inv) => {
                    const t = inv.type || "Inne";
                    acc[t] = (acc[t] || 0) + convertAmountToCurrency(investmentValue(inv), inv.currency, profile.currency);
                    return acc;
                  }, {} as Record<string, number>)
                ).map(([type, total]) => (
                  <div key={type} className="p-3 bg-surface-2/60 border border-border/70 rounded-xl min-w-0 shadow-xs space-y-0.5">
                    <span className="block text-xs font-medium text-text-muted uppercase tracking-wider truncate" title={type}>{type}</span>
                    <strong className="text-sm font-bold text-text-main tabular-nums block truncate max-w-full" title={formatMoney(total, profile?.currency || 'PLN')}>{formatMoney(total, profile?.currency || 'PLN')}</strong>
                  </div>
                ))}
                {profile.investments.length === 0 && (
                  <p className="text-xs text-text-faint col-span-full py-1">Brak danych inwestycyjnych.</p>
                )}
              </div>
            </div>

            <div className="bg-surface border border-border/70 rounded-xl p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-text-main mb-3">Wpisy</h3>
              <div className="divide-y divide-border/60 overflow-y-auto max-h-[14rem] pr-1">
                {profile.investments.length === 0 ? (
                  <div className="text-center py-8 px-4 bg-surface-2/20 rounded-xl border border-dashed border-border/70 my-1">
                    <p className="text-xs text-text-muted font-medium">Brak historii wpłat</p>
                    <p className="text-xs text-text-faint mt-0.5">Dodaj pierwszą inwestycję w formularzu.</p>
                  </div>
                ) : (
                  [...profile.investments]
                    .sort((a, b) => b.isoDate.localeCompare(a.isoDate))
                    .map((inv) => (
                      <div key={inv.id} className="flex justify-between items-center py-2.5 px-1 min-w-0 gap-3 hover:bg-surface-2/40 rounded-lg transition-colors">
                        <div className="min-w-0 flex-1">
                          <strong className="text-xs font-bold text-text-main block truncate" title={inv.name}>{inv.name}</strong>
                          <div className="flex items-center gap-2 mt-0.5 min-w-0">
                            <span className="text-xs text-text-faint shrink-0 whitespace-nowrap">{formatDate(inv.isoDate)}</span>
                            {inv.type && (
                              <span className="text-xs bg-surface-2 text-text-muted px-1.5 py-0.5 rounded-md font-medium border border-border shrink-0 max-w-[120px] truncate" title={inv.type}>{inv.type}</span>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <strong className="block text-sm text-text-main">{formatMoney(investmentValue(inv), inv.currency || profile.currency)}</strong>
                          {inv.currentValue !== undefined && (
                            <span className="block text-xs text-text-muted">
                              wpłacono {formatMoney(inv.amount, inv.currency || profile.currency)}
                              {inv.valueDate && <>, stan na {formatDate(inv.valueDate)}</>}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditingInvestment(inv)}
                            aria-label={`Edytuj wpis ${inv.name}`}
                            className="text-text-muted hover:text-brand min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editedInvestment?.id === inv.id) resetInvestmentForm();
                              onDeleteInvestment(inv.id);
                            }}
                            aria-label={`Usuń wpis ${inv.name}`}
                            className="text-text-muted hover:text-danger min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
