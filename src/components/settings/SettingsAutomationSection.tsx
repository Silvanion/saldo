import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { BankAccount, RecurringRule, TransactionRule, SupportedCurrency } from "../../types";
import { expenseCategories, incomeCategories, iconByCategory } from "../../utils";
import { formatDate } from "../../utils/date";
import { formatMoney, parseAmountInput } from "../../utils/format";
import { StatementFolderWatchCard } from "./StatementFolderWatchCard";
import { SettingsCard, dangerButtonClass, fieldClass, iconButtonClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";

const FREQUENCY_LABELS: Record<RecurringRule["frequency"], string> = {
  weekly: "Co tydzień",
  biweekly: "Co 2 tygodnie",
  monthly: "Co miesiąc",
  quarterly: "Co kwartał",
  yearly: "Co rok"
};

export function TransactionRulesManager({
  transactionRules,
  onSaveTransactionRules
}: {
  transactionRules: TransactionRule[];
  onSaveTransactionRules: (rules: TransactionRule[]) => void;
}) {
  const [rulePattern, setRulePattern] = useState("");
  const [ruleCategory, setRuleCategory] = useState("Żywność");

  const handleAddTransactionRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rulePattern.trim()) return;
    const newRule: TransactionRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      pattern: rulePattern.trim(),
      category: ruleCategory,
      categoryIcon: iconByCategory[ruleCategory] || "✨"
    };
    onSaveTransactionRules([...transactionRules, newRule]);
    setRulePattern("");
  };

  const handleDeleteTransactionRule = (id: string) => {
    onSaveTransactionRules(transactionRules.filter((r) => r.id !== id));
  };

  const handleLoadStarterRules = () => {
    const starters: Array<{ pattern: string; category: string }> = [
      { pattern: "biedronka", category: "Żywność" },
      { pattern: "lidl", category: "Żywność" },
      { pattern: "orlen", category: "Transport" },
      { pattern: "shell", category: "Transport" },
      { pattern: "netflix", category: "Rozrywka" },
      { pattern: "spotify", category: "Rozrywka" },
      { pattern: "pge", category: "Dom i rachunki" },
      { pattern: "tauron", category: "Dom i rachunki" },
      { pattern: "orange", category: "Dom i rachunki" },
      { pattern: "apteka", category: "Zdrowie" },
      { pattern: "rossmann", category: "Zdrowie" }
    ];

    const existingPatterns = new Set(transactionRules.map(r => r.pattern.toLowerCase()));
    const newRules: TransactionRule[] = starters
      .filter(s => !existingPatterns.has(s.pattern.toLowerCase()))
      .map(s => ({
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pattern: s.pattern,
        category: s.category,
        categoryIcon: iconByCategory[s.category] || "✨"
      }));

    if (newRules.length > 0) {
      onSaveTransactionRules([...transactionRules, ...newRules]);
    }
  };

  return (
    <SettingsCard
      id="settings-category-rules-card"
      title="Kategorie nadawane automatycznie"
      description="Gdy opis wpisu zawiera podane słowo, Saldo przypisze kategorię. Działa przy imporcie i przy ręcznym dodawaniu."
    >
      <form onSubmit={handleAddTransactionRule} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="block">
          <span className={labelClass}>Słowo w opisie</span>
          <input type="text" id="input-rule-pattern" value={rulePattern} onChange={(e) => setRulePattern(e.target.value)} placeholder="np. biedronka" className={fieldClass} />
        </label>
        <label className="block">
          <span className={labelClass}>Kategoria</span>
          <select id="select-rule-category" value={ruleCategory} onChange={(e) => setRuleCategory(e.target.value)} className={fieldClass}>
            {expenseCategories.concat(incomeCategories).filter((v, i, a) => a.indexOf(v) === i).map((cat) => (
              <option key={cat} value={cat}>
                {iconByCategory[cat] || "✨"} {cat}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={secondaryButtonClass}>Dodaj regułę</button>
      </form>

      {transactionRules.length === 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2/60 p-4">
          <p className="min-w-0 flex-1 basis-56 text-sm text-text-muted">Nie masz jeszcze reguł. Możesz zacząć od 11 popularnych, na przykład Biedronka, Orlen i Netflix.</p>
          <button type="button" onClick={handleLoadStarterRules} className={secondaryButtonClass} id="btn-load-starter-rules">
            Dodaj popularne reguły
          </button>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border/60">
          {transactionRules.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-1">
              <span className="min-w-0 flex-1 break-words text-base font-medium text-text-main">
                {r.pattern}
                {r.enabled === false && <span className="ml-2 text-sm font-normal text-text-muted">wyłączona</span>}
              </span>
              <span className="min-w-0 text-right text-sm text-text-muted">
                <span aria-hidden="true" className="mr-1.5">{r.categoryIcon || "✨"}</span>
                {r.category}
              </span>
              <button type="button" onClick={() => handleDeleteTransactionRule(r.id)} aria-label={`Usuń regułę dla ${r.pattern}`} className={iconButtonClass}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}

interface SettingsAutomationSectionProps {
  transactionRules: TransactionRule[];
  onSaveTransactionRules: (rules: TransactionRule[]) => void;
  recurringRules: RecurringRule[];
  onSaveRecurringRules: (rules: RecurringRule[]) => void;
  accounts?: BankAccount[];
  currency: SupportedCurrency;
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
}

export function SettingsAutomationSection({
  transactionRules,
  onSaveTransactionRules,
  recurringRules,
  onSaveRecurringRules,
  accounts = [],
  currency,
  showToast
}: SettingsAutomationSectionProps) {
  // Form states for Recurring Rules
  const [recName, setRecName] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recType, setRecType] = useState<"expense" | "income">("expense");
  const [recCategory, setRecCategory] = useState("Żywność");
  const defaultAccount = accounts[0]?.name || "Konto główne";
  const [recAccount, setRecAccount] = useState(defaultAccount);
  const [recFrequency, setRecFrequency] = useState<RecurringRule["frequency"]>("monthly");
  const [recNextDate, setRecNextDate] = useState("");
  const [editedRule, setEditedRule] = useState<RecurringRule | null>(null);
  const [ruleToDelete, setRuleToDelete] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(recurringRules.length === 0);

  const withCurrent = (options: string[], current: string) => (options.includes(current) ? options : [...options, current]);
  const categoryOptions = withCurrent(recType === "income" ? incomeCategories : expenseCategories, recCategory);
  // Konto spoza listy (np. usunięte) zostaje widoczne przy edycji, żeby nie zmieniło się po cichu.
  const accountOptions = withCurrent(accounts.map((a) => a.name), recAccount);

  const resetRecurringForm = () => {
    setIsFormOpen(false);
    setEditedRule(null);
    setRecName("");
    setRecAmount("");
    setRecType("expense");
    setRecCategory("Żywność");
    setRecAccount(defaultAccount);
    setRecFrequency("monthly");
    setRecNextDate("");
  };

  const startEditingRule = (rule: RecurringRule) => {
    setEditedRule(rule);
    setRecName(rule.name);
    setRecAmount(String(rule.amount).replace(".", ","));
    setRecType(rule.type);
    setRecCategory(rule.category);
    setRecAccount(rule.account || defaultAccount);
    setRecFrequency(rule.frequency);
    setRecNextDate(rule.nextDueDate);
    setIsFormOpen(true);
  };

  const handleTypeChange = (type: "expense" | "income") => {
    setRecType(type);
    setRecCategory(type === "income" ? incomeCategories[0] : expenseCategories[0]);
  };

  const handleSaveRecurringRule = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseAmountInput(recAmount);
    if (!recName.trim() || !recAccount.trim() || !recNextDate) {
      showToast("Uzupełnij nazwę, konto i termin.", "error");
      return;
    }
    if (amount === null || amount <= 0) {
      showToast("Kwota musi być większa od zera. O tym, czy to wydatek, decyduje pole „Rodzaj”.", "error");
      return;
    }
    const values = {
      name: recName.trim(),
      amount,
      type: recType,
      category: recCategory,
      categoryIcon: iconByCategory[recCategory] || "✨",
      account: recAccount.trim(),
      frequency: recFrequency,
      nextDueDate: recNextDate
    };
    if (editedRule) {
      onSaveRecurringRules(
        recurringRules.map((r) => {
          if (r.id !== editedRule.id) return r;
          // Nowy termin zaczyna liczenie od dziś, tak jak ponowne włączenie reguły.
          const generationStartDate = r.nextDueDate === recNextDate ? r.generationStartDate : undefined;
          return { ...r, ...values, generationStartDate };
        })
      );
    } else {
      onSaveRecurringRules([
        ...recurringRules,
        {
          ...values,
          id: `rec-rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          isActive: true,
          currency: currency || "PLN"
        }
      ]);
    }
    resetRecurringForm();
  };

  const handleDeleteRecurringRule = (id: string) => {
    onSaveRecurringRules(recurringRules.filter((r) => r.id !== id));
    setRuleToDelete(null);
    if (editedRule?.id === id) resetRecurringForm();
  };

  const handleToggleRecurringRule = (id: string) => {
    onSaveRecurringRules(
      // Ponowne włączenie zaczyna od dziś: bez dopisywania terminów z okresu, gdy reguła była wyłączona.
      recurringRules.map((r) => (r.id === id ? { ...r, isActive: !r.isActive, generationStartDate: undefined } : r))
    );
  };

  return (
    <div className="space-y-5">
      <SettingsCard
        id="settings-recurring-rules-card"
        title="Wpisy cykliczne"
        description="Saldo samo dopisze stały wpływ lub wydatek w podanym terminie, na przykład pensję albo abonament."
        action={
          !isFormOpen && (
            <button type="button" onClick={() => setIsFormOpen(true)} id="btn-open-recurring-form" className={secondaryButtonClass}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Dodaj wpis cykliczny
            </button>
          )
        }
      >
        {isFormOpen && (
          <form
            key={editedRule?.id ?? "new"}
            onSubmit={handleSaveRecurringRule}
            className="mb-4 space-y-4 rounded-xl border border-border/70 bg-surface-2/50 p-4"
            id="recurring-rule-form"
          >
            {editedRule && <h4 className="text-base font-semibold text-text-main">Edycja: {editedRule.name}</h4>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <label className="block sm:col-span-2">
                <span className={labelClass}>Nazwa</span>
                <input id="input-recurring-name" type="text" autoFocus={recurringRules.length > 0} value={recName} onChange={(e) => setRecName(e.target.value)} placeholder="np. Czynsz, Pensja" className={fieldClass} />
              </label>
              <label className="block">
                <span className={labelClass}>Kwota ({editedRule?.currency || currency})</span>
                <input id="input-recurring-amount" type="text" inputMode="decimal" value={recAmount} onChange={(e) => setRecAmount(e.target.value)} className={`${fieldClass} tabular-nums`} />
              </label>
              <label className="block">
                <span className={labelClass}>Rodzaj</span>
                <select id="select-recurring-type" value={recType} onChange={(e) => handleTypeChange(e.target.value as "expense" | "income")} className={fieldClass}>
                  <option value="expense">Wydatek</option>
                  <option value="income">Przychód</option>
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>Kategoria</span>
                <select id="select-recurring-category" value={recCategory} onChange={(e) => setRecCategory(e.target.value)} className={fieldClass}>
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {iconByCategory[cat] || "✨"} {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>Konto</span>
                {accounts.length > 0 ? (
                  <select id="recurring-account" value={recAccount} onChange={(e) => setRecAccount(e.target.value)} className={fieldClass}>
                    {accountOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input id="recurring-account" type="text" value={recAccount} onChange={(e) => setRecAccount(e.target.value)} className={fieldClass} />
                )}
              </label>
              <label className="block">
                <span className={labelClass}>Jak często</span>
                <select id="select-recurring-frequency" value={recFrequency} onChange={(e) => setRecFrequency(e.target.value as RecurringRule["frequency"])} className={fieldClass}>
                  {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={labelClass}>{editedRule ? "Najbliższy termin" : "Pierwszy termin"}</span>
                <input id="input-recurring-date" type="date" value={recNextDate} onChange={(e) => setRecNextDate(e.target.value)} className={fieldClass} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" id="btn-save-recurring" className={primaryButtonClass}>
                {editedRule ? "Zapisz zmiany" : "Zapisz wpis cykliczny"}
              </button>
              {(editedRule || recurringRules.length > 0) && (
                <button type="button" onClick={resetRecurringForm} className={secondaryButtonClass}>Anuluj</button>
              )}
            </div>
          </form>
        )}

        <ul className="divide-y divide-border/60">
          {recurringRules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <div className={`min-w-0 flex-1 basis-48 ${r.isActive ? "" : "opacity-60"}`}>
                <p className="break-words text-base font-medium text-text-main">
                  <span aria-hidden="true" className="mr-1.5">{r.categoryIcon}</span>
                  {r.name}
                </p>
                <p className="text-sm text-text-muted">
                  {[FREQUENCY_LABELS[r.frequency] || r.frequency, r.isActive ? `następny ${formatDate(r.nextDueDate)}` : "wstrzymany", r.account].filter(Boolean).join(" · ")}
                </p>
              </div>
              <p className={`whitespace-nowrap text-base font-semibold tabular-nums ${r.type === "income" ? "text-success" : "text-text-main"}`}>
                {r.type === "income" ? "+" : "-"}{formatMoney(r.amount, r.currency || currency)}
              </p>
              {ruleToDelete === r.id ? (
                <div className="ml-auto flex items-center gap-2" role="group" aria-label={`Usunąć regułę ${r.name}?`}>
                  <button type="button" autoFocus onClick={() => handleDeleteRecurringRule(r.id)} className={dangerButtonClass}>Usuń</button>
                  <button type="button" onClick={() => setRuleToDelete(null)} className={secondaryButtonClass}>Zostaw</button>
                </div>
              ) : (
                <div className="ml-auto flex items-center">
                  <button type="button" onClick={() => handleToggleRecurringRule(r.id)} className={`${secondaryButtonClass} mr-1`} aria-label={`${r.isActive ? "Wstrzymaj" : "Wznów"}: ${r.name}`}>
                    {r.isActive ? "Wstrzymaj" : "Wznów"}
                  </button>
                  <button type="button" onClick={() => startEditingRule(r)} aria-label={`Edytuj regułę cykliczną ${r.name}`} className={iconButtonClass}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setRuleToDelete(r.id)} aria-label={`Usuń regułę cykliczną ${r.name}`} className={iconButtonClass}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </SettingsCard>

      <TransactionRulesManager transactionRules={transactionRules} onSaveTransactionRules={onSaveTransactionRules} />

      <StatementFolderWatchCard />
    </div>
  );
}
