import { isPairedPhone } from "../services/exchange/phone";
import React, { useState, useEffect, useRef } from "react";
import { getRatesInfo } from "../services/currencyService";
import { useScrollLock } from "../hooks/useScrollLock";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { motion } from "motion/react";
import { useApp } from "../app/providers/AppContext";
import { expenseCategories, incomeCategories, iconByCategory, getLocalDateIso, parseAmountInput, TRANSFER_CATEGORY } from "../utils";
import { OUTSIDE_ACCOUNT } from "../services/accountBalances";
import { checkDuplicate } from "../services/duplicateDetector";
import { autoCategorizeDetailed } from "../services/autoCategorizer";
import type { SplitPart } from "../services/transactionSplit";
import { categoriesForType, FALLBACK_CATEGORY } from "../utils/categories";
import { SplitDraft, SplitEditor, toSplitParts } from "./transactions/SplitEditor";
import { ChevronDown, Sparkles, X } from "lucide-react";
import { generateSmartRuleSuggestion, getActiveWordRules, SmartRuleSuggestion } from "../services/smartRules";
import { backdropMotion, dialogMotion } from "./ui/dialogMotion";

export interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProfile?: any;
  initialData?: any;
  onSave: (data: {
    name: string;
    amount: number;
    category: string;
    categoryIcon?: string;
    account: string;
    type: import("../types").Transaction["type"];
    toAccount?: string;
    isoDate: string;
    tags?: string[];
    debtId?: string;
    paidBy?: "me" | "partner" | "joint";
    splitMode?: "none" | "equal";
    currency?: import("../types").SupportedCurrency;
  }, splitParts?: SplitPart[]) => void;
  /** Usunięcie edytowanego wpisu. */
  onDelete?: () => void;
  onAddSmartRule?: (ruleData: Omit<import("../types").SmartRule, "id" | "createdAt">) => void;
  onShowToast?: (msg: string, type?: "success" | "error" | "info") => void;
  /** Wpis tylko do podglądu; tekst mówi, czemu nie można go zmienić. */
  lockedReason?: string;
}

export function TransactionModal({
  isOpen,
  onClose,
  activeProfile,
  initialData,
  onSave,
  onDelete,
  lockedReason,
  onAddSmartRule,
  onShowToast,
}: TransactionModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useScrollLock(isOpen);
  useFocusTrap(modalRef, isOpen, onClose);
  const [type, setType] = useState<import("../types").Transaction["type"]>("expense");
  const [amount, setAmount] = useState("");
  const appContext = useApp?.();
  const state = appContext?.state;
  const handleAddSmartRule = appContext?.handleAddSmartRule;
  const showToast = appContext?.showToast;
  const defaultAccount = activeProfile?.accounts?.[0]?.name || "Konto główne";
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [categoryIcon, setCategoryIcon] = useState("🛒");
  const [account, setAccount] = useState(defaultAccount);
  const [toAccount, setToAccount] = useState("");
  const [date, setDate] = useState(getLocalDateIso());
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [debtId, setDebtId] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingSuggestion, setPendingSuggestion] = useState<SmartRuleSuggestion | null>(null);
  
  // Podpowiedź kategorii działa do pierwszego ręcznego wyboru.
  const [isCategoryChosen, setIsCategoryChosen] = useState(false);
  const [isCategorySuggested, setIsCategorySuggested] = useState(false);
  const [splitDrafts, setSplitDrafts] = useState<SplitDraft[]>([]);

  const [paidBy, setPaidBy] = useState<"me" | "partner" | "joint">("me");
  const [splitMode, setSplitMode] = useState<"none" | "equal">("equal");
  const [currency, setCurrency] = useState<import("../types").SupportedCurrency>("PLN");
  // Waluta idzie za kontem do pierwszego ręcznego wyboru; płatność kartą w innej walucie zostaje taka, jak ją wpisano.
  const [isCurrencyChosen, setIsCurrencyChosen] = useState(false);
  const currencyOf = (accountName: string): import("../types").SupportedCurrency =>
    activeProfile?.accounts?.find((acc: any) => acc.name === accountName)?.currency || activeProfile?.currency || "PLN";
  
  useEffect(() => {
    if (type === "income") {
      setSplitMode("none");
    } else {
      setSplitMode("equal");
    }
  }, [type]);

  // Edycją jest wyłącznie wpis z identyfikatorem; payload bez "id" tylko wypełnia formularz.
  const isEditing = !!(initialData && typeof initialData === "object" && initialData.id);
  // Przy edycji sekcja „Więcej” jest otwarta tylko wtedy, gdy coś w niej ustawiono.
  const hasDetails = Boolean(isEditing && (initialData.tags?.length || initialData.debtId));
  const hasPrefill = !!(initialData && typeof initialData === "object" && !("nativeEvent" in initialData));

  useEffect(() => {
    if (isOpen) {
      setIsSubmitting(false);
      setPendingSuggestion(null);
      setIsCategoryChosen(Boolean(hasPrefill && initialData.category));
      setIsCategorySuggested(false);
      setSplitDrafts([]);
      if (hasPrefill) {
        // Payload może być częściowy (wypełnienie wstępne), więc każde pole ma wartość zapasową.
        setType(initialData.type === "income" || initialData.type === "transfer" ? initialData.type : "expense");
        setAmount(
          typeof initialData.amount === "number" && Number.isFinite(initialData.amount) && initialData.amount > 0
            ? String(initialData.amount)
            : ""
        );
        setName(initialData.name || "");
        if (initialData.category) setCategory(initialData.category);
        setCategoryIcon(initialData.categoryIcon || "✨");
        setAccount(initialData.account || defaultAccount);
        setToAccount(initialData.toAccount || "");
        setDate(initialData.isoDate || getLocalDateIso());
        setTags(initialData.tags || []);
        setDebtId(initialData.debtId || "");
        if (activeProfile?.kind === "shared" && "paidBy" in initialData) {
          setPaidBy(initialData.paidBy as "me" | "partner" | "joint" || "me");
          setSplitMode(initialData.splitMode as "none" | "equal" || "equal");
        }
        setIsCurrencyChosen(Boolean(initialData.currency || initialData.id));
        setCurrency(initialData.currency || (initialData.id ? activeProfile?.currency || "PLN" : currencyOf(initialData.account || defaultAccount)));
      } else {
        // defaults
        setType("expense");
        setAmount("");
        setName("");
        setAccount(defaultAccount);
        setToAccount("");
        setDate(getLocalDateIso());
        setTags([]);
        setDebtId("");
        setPaidBy("me");
        setSplitMode("equal");
        setIsCurrencyChosen(false);
        setCurrency(currencyOf(defaultAccount));
      }
    }
    // Tylko id profilu: zapis zmienia cały profil, a to czyściłoby formularz i pytanie o regułę.
  }, [isOpen, initialData, activeProfile?.id]);

  useEffect(() => {
    if (type === "transfer") return; // Kategorię przelewu własnego ustawia zapis
    if (hasPrefill && initialData.category && initialData.category !== TRANSFER_CATEGORY) return; // Nie nadpisuj kategorii z payloadu
    const defaultCats = type === "income" ? incomeCategories : expenseCategories;
    const initialCat = defaultCats[0];
    setCategory(initialCat);
    setCategoryIcon(iconByCategory[initialCat] || "✨");
  }, [type, initialData]);

  useEffect(() => {
    if (!isOpen || isCategoryChosen || type === "transfer") return;
    const suggested = autoCategorizeDetailed(name, {
      rules: getActiveWordRules(activeProfile),
      history: activeProfile?.transactions || [],
      type
    });
    const isUsable = suggested.category !== FALLBACK_CATEGORY && categoriesForType(type).includes(suggested.category);
    setIsCategorySuggested(isUsable);
    if (!isUsable) return;
    setCategory(suggested.category);
    setCategoryIcon(suggested.categoryIcon);
  }, [isOpen, name, type, isCategoryChosen, activeProfile]);

  const duplicateWarning = React.useMemo(() => {
    if (!isOpen) return null;
    const numAmt = parseAmountInput(amount);
    if (numAmt === null || numAmt <= 0 || !name || !date) return null;
    const res = checkDuplicate(
      { name, amount: numAmt, category, categoryIcon, account, toAccount, type, isoDate: date, tags, currency },
      (activeProfile?.transactions || []).filter((t: any) => !isEditing || t.id !== initialData.id)
    );
    return res.isLikelyDuplicate ? res : null;
  }, [name, amount, type, date, category, currency, account, toAccount, activeProfile, isOpen]);

  if (!isOpen) return null;

  const accountOptions: { value: string; label: string }[] =
    activeProfile?.accounts?.length > 0
      ? activeProfile.accounts.map((acc: any) => ({
          value: acc.name,
          label: `${acc.name}${acc.bankName ? ` (${acc.bankName})` : ""}`
        }))
      : [
          { value: "Konto główne", label: "Konto główne" },
          { value: "Gotówka", label: "Gotówka" },
          { value: "Konto oszczędnościowe", label: "Oszczędnościowe" }
        ];
  const withCurrent = (value: string) =>
    value && !accountOptions.some((o) => o.value === value) ? [...accountOptions, { value, label: value }] : accountOptions;
  const canBeOutside = type !== "transfer" && activeProfile?.kind === "shared" && paidBy === "partner";
  const sourceOptions = canBeOutside
    ? [{ value: OUTSIDE_ACCOUNT, label: OUTSIDE_ACCOUNT }, ...accountOptions, ...(account !== OUTSIDE_ACCOUNT ? withCurrent(account).slice(accountOptions.length) : [])]
    : withCurrent(account);
  const targetOptions = withCurrent(toAccount).filter((o) => o.value !== account);
  const isTransferValid = Boolean(toAccount) && toAccount !== account;

  // Spłata długu zmienia jego saldo jedną kwotą, więc takiego wpisu nie dzielimy.
  const canSplit = type === "income" || (type === "expense" && !debtId);
  const totalAmount = parseAmountInput(amount) ?? 0;
  const splitParts = splitDrafts.length > 0 ? toSplitParts(splitDrafts, totalAmount) : [];

  const handleAccountChange = (next: string) => {
    setAccount(next);
    if (!isCurrencyChosen) setCurrency(currencyOf(next));
  };

  // Partner zwykle płaci ze swojego konta, którego w Saldo nie ma. Kto je tu prowadzi, wybiera je z listy.
  const handlePaidByChange = (next: typeof paidBy) => {
    setPaidBy(next);
    if (next === "partner") handleAccountChange(OUTSIDE_ACCOUNT);
    else if (account === OUTSIDE_ACCOUNT) handleAccountChange(defaultAccount);
  };

  const handleTypeChange = (next: typeof type) => {
    if (next === "transfer" && account === OUTSIDE_ACCOUNT) handleAccountChange(defaultAccount);
    // Gotowa nazwa, żeby przelew własny dało się zapisać samą kwotą i kontami.
    if (next === "transfer" && !name.trim()) setName(TRANSFER_CATEGORY);
    if (next !== "transfer" && name === TRANSFER_CATEGORY) setName("");
    setType(next);
    setSplitDrafts([]);
  };

  const handleCategoryChange = (newCat: string) => {
    setIsCategoryChosen(true);
    setIsCategorySuggested(false);
    setCategory(newCat);
    setCategoryIcon(iconByCategory[newCat] || "✨");
  };

  const handleAddTag = (text: string) => {
    const clean = text.trim().toLowerCase();
    if (clean && !tags.includes(clean)) {
      setTags([...tags, clean]);
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleTagInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const trimmed = tagInput.replace(",", "").trim();
      if (trimmed) {
        handleAddTag(trimmed);
        setTagInput("");
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const numAmt = parseAmountInput(amount);
    if (numAmt === null || numAmt <= 0) return;
    if (type === "transfer" && !isTransferValid) return;
    if (canSplit && !splitParts) return;
    setIsSubmitting(true);
    if (type === "transfer") {
      onSave({
        name,
        amount: numAmt,
        category: TRANSFER_CATEGORY,
        categoryIcon: iconByCategory[TRANSFER_CATEGORY],
        account,
        toAccount,
        type,
        isoDate: date,
        tags,
        currency,
        // Przy zmianie wydatku na przelew zdejmujemy dane, które go nie dotyczą.
        debtId: undefined,
        paidBy: undefined,
        splitMode: undefined
      });
      onClose();
      return;
    }
    const payload: any = { name, amount: numAmt, category, categoryIcon, account, type, isoDate: date, tags, currency };
    if (isEditing) payload.toAccount = undefined;
    if (debtId && type === "expense") {
      payload.debtId = debtId;
    } else if (isEditing) {
      payload.debtId = undefined;
    }
    if (activeProfile?.kind === "shared") {
      payload.paidBy = paidBy;
      payload.splitMode = splitMode;
    }
    if (canSplit && splitParts && splitParts.length > 0) {
      onSave(payload, splitParts);
      onClose();
      return;
    }
    onSave(payload);

    // Pytamy tylko wtedy, gdy kategoria jest wyborem użytkownika, a Saldo samo podpowiedziałoby inną.
    const automatic = autoCategorizeDetailed(name, {
      rules: getActiveWordRules(activeProfile),
      history: (activeProfile?.transactions || []).filter((tx: any) => tx.id !== initialData?.id),
      type
    });
    const suggestion = !isCategoryChosen || (state && isPairedPhone(state)) || automatic.category === category ? null : generateSmartRuleSuggestion(
      {
        name,
        category,
        initialCategory: isEditing ? initialData?.category : undefined,
        isEditing: !!isEditing,
      },
      activeProfile?.smartRules || state?.smartRules || [],
      activeProfile?.transactionRules || state?.transactionRules || []
    );

    if (suggestion) {
      setPendingSuggestion(suggestion);
    } else {
      onClose();
      // Reset form
      setAmount("");
      setName("");
      setType("expense");
      setAccount("Konto główne");
      setDate(getLocalDateIso());
      setTags([]);
      setTagInput("");
      setPaidBy("me");
      setSplitMode("equal");
      setCurrency(activeProfile?.currency || "PLN");
    }
  };

  const listedCategories = type === "income" ? incomeCategories : expenseCategories;
  // Kategoria spoza listy (np. usunięta) zostaje widoczna przy edycji.
  const categories = listedCategories.includes(category) ? listedCategories : [...listedCategories, category];
  const suggestions = ["wakacje", "remont", "rozrywka", "prezent", "zakupy", "dom", "hobby", "zdrowie"];

  const availableIcons = [
    "🛒", "🏠", "🚗", "❤️", "🎬", "✨", "🍕", "☕", "🍺", "🍏",
    "🔑", "💡", "🔌", "🚲", "✈️", "🩺", "💊", "🎮", "🍿", "🛍️",
    "💰", "💼", "🎁", "↩️", "📈", "💵", "💳", "📱", "🎓", "🧱"
  ];

  if (pendingSuggestion) {
    return (
      <motion.div
        {...backdropMotion}
        className="dialog-backdrop z-[100]"
        id="tx-rule-suggestion-backdrop"
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-rule-suggestion-title"
          {...dialogMotion}
          className="dialog-panel relative max-w-md bg-bg-base flex flex-col overflow-hidden border border-border/70"
          ref={modalRef}
        >
          {/* Header */}
          <div className="p-6 pb-4 border-b border-border/70 flex items-center justify-between bg-bg-base/95">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-brand-subtle text-brand border border-brand/20 flex items-center justify-center shrink-0 shadow-xs">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 id="tx-rule-suggestion-title" className="text-xl font-semibold text-text-main">
                  Utworzyć regułę dla podobnych wpisów?
                </h2>
                <p className="text-sm text-text-muted">
                  Transakcja została pomyślnie zapisana.
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              aria-label="Zamknij podpowiedź"
              className="text-text-muted hover:text-text-main p-2 rounded-full hover:bg-surface-offset transition cursor-pointer"
              id="btn-close-smart-rule-suggestion"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-4 text-xs">
            <p className="text-text-muted leading-relaxed">
              Saldo może automatycznie podpowiadać kategorię dla podobnych transakcji w przyszłości:
            </p>

            <div className="p-4 bg-surface-2 border border-border rounded-2xl flex items-center justify-between gap-3 shadow-xs">
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold text-text-faint block mb-0.5">Słowo kluczowe</span>
                <span className="font-bold text-text-main font-mono text-xs truncate block" id="suggested-rule-keyword">
                  "{pendingSuggestion.keyword}"
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] uppercase font-bold text-text-faint block mb-0.5">Kategoria</span>
                <span className="inline-flex items-center gap-1 bg-brand-subtle text-brand px-2.5 py-1 rounded-lg border border-brand/20 font-bold text-xs">
                  <span>{categoryIcon || "✨"}</span>
                  <span>{category}</span>
                </span>
              </div>
            </div>

            <p className="text-[11px] text-text-faint italic">
              Reguła będzie stosowana wyłącznie do nowych lub importowanych transakcji.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="p-4 sm:p-5 border-t border-border bg-surface-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-border text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface active:bg-surface-3 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-dismiss-smart-rule-suggestion"
            >
              Nie teraz
            </button>
            <button
              type="button"
              onClick={() => {
                if (onAddSmartRule) {
                  onAddSmartRule(pendingSuggestion.rule);
                } else if (handleAddSmartRule) {
                  handleAddSmartRule(pendingSuggestion.rule);
                }
                const toastFn = onShowToast || showToast;
                if (toastFn) {
                  toastFn(`Utworzono regułę dla "${pendingSuggestion.keyword}"`, "success");
                }
                onClose();
              }}
              className="px-4 py-2.5 rounded-xl bg-brand text-text-inverse hover:bg-brand-hover active:scale-[0.98] transition-all text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-accept-smart-rule-suggestion"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Utwórz regułę</span>
            </button>
          </div>
        </motion.div>
      </motion.div>
    );
  }

  return (
    <motion.div
      {...backdropMotion}
      className="dialog-backdrop z-[100]"
      id="tx-modal"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        {...dialogMotion}
        className="dialog-panel relative max-w-md bg-bg-base flex flex-col overflow-hidden border border-border/70"
       ref={modalRef}>
        <div className="shrink-0 p-6 pb-4 border-b border-border/70 relative bg-bg-base sticky top-0 z-20">
          <button onClick={onClose} aria-label="Zamknij" className="absolute top-5 right-5 text-text-muted hover:text-text-main hover:bg-surface-offset p-2 rounded-xl transition-colors active:scale-95 shrink-0 w-10 h-10 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer" id="close-tx-modal">
            <X className="w-5 h-5" />
          </button>
          <h2 id="tx-modal-title" className="text-xl font-semibold pr-12 text-text-main">
            {lockedReason ? "Wpis" : isEditing ? "Edytuj wpis" : "Dodaj wpis"}
          </h2>
        </div>
        
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 min-w-0">
          <div className="flex-1 overflow-y-auto min-w-0 p-6 space-y-4 custom-scrollbar">
          {lockedReason && <p role="note" className="rounded-xl bg-surface-2 p-3 text-sm text-text-main">{lockedReason}</p>}
          <fieldset disabled={Boolean(lockedReason)} className="contents">
          <div className="flex rounded-xl bg-surface-2 p-1 border border-border">
            <button
              type="button"
              className={`flex-1 rounded-md py-2 text-sm font-bold transition-all active:scale-[0.98] ${
                type === "expense" ? "bg-danger-subtle text-danger border border-danger/20 shadow-sm" : "text-text-muted hover:text-text-main hover:bg-surface-offset"
              }`}
              onClick={() => handleTypeChange("expense")}
              id="btn-type-expense"
            >
              Wydatek
            </button>
            <button
              type="button"
              className={`flex-1 rounded-md py-2 text-sm font-bold transition-all active:scale-[0.98] ${
                type === "income" ? "bg-brand-subtle text-brand border border-brand/20 shadow-sm" : "text-text-muted hover:text-text-main hover:bg-surface-offset"
              }`}
              onClick={() => handleTypeChange("income")}
              id="btn-type-income"
            >
              Przychód
            </button>
            <button
              type="button"
              className={`flex-1 rounded-md py-2 text-sm font-bold transition-all active:scale-[0.98] ${
                type === "transfer" ? "bg-surface text-text-main border border-border shadow-sm" : "text-text-muted hover:text-text-main hover:bg-surface-offset"
              }`}
              onClick={() => handleTypeChange("transfer")}
              id="btn-type-transfer"
            >
              Przelew własny
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="input-tx-amount">Kwota</label>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0,00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-border p-2.5 focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface text-text-main placeholder:text-text-faint transition-colors"
                id="input-tx-amount"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="select-tx-currency">Waluta</label>
              <select
                value={currency}
                onChange={(e) => {
                  setIsCurrencyChosen(true);
                  setCurrency(e.target.value as any);
                }}
                className="w-full rounded-xl border border-border p-2.5 bg-surface text-text-main placeholder:text-text-faint focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
                id="select-tx-currency"
              >
                <option value="PLN">PLN</option>
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="CHF">CHF</option>
              </select>
              {currency !== (activeProfile?.currency || "PLN") && (() => {
                const info = getRatesInfo();
                return (
                  <p className="text-[10px] text-text-muted mt-1 leading-snug" id="tx-rate-info">
                    {info.source === "nbp" && info.effectiveDate
                      ? `Przeliczenie po średnim kursie NBP z ${new Date(info.effectiveDate).toLocaleDateString("pl-PL")} (tabela ${info.tableNo}).`
                      : "Kurs przybliżony: brak pobranej tabeli NBP (offline)."}
                  </p>
                );
              })()}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="input-tx-name">Opis transakcji</label>
            <input
              required
              maxLength={120}
              placeholder="np. Zakupy Biedronka"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-border p-2.5 focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface text-text-main placeholder:text-text-faint"
              id="input-tx-name"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {type !== "transfer" && (
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="select-tx-category">Kategoria</label>
                <select
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-xl border border-border p-2.5 bg-surface text-text-main placeholder:text-text-faint focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
                  id="select-tx-category"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                {isCategorySuggested && (
                  <p className="mt-1 text-xs text-text-muted" id="tx-category-suggested">Podpowiedź na podstawie opisu</p>
                )}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="select-tx-account">
                {type === "transfer" ? "Z konta" : "Konto / Portfel"}
              </label>
              <select
                value={account}
                onChange={(e) => handleAccountChange(e.target.value)}
                className="w-full rounded-xl border border-border p-2.5 bg-surface text-text-main placeholder:text-text-faint focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
                id="select-tx-account"
              >
                {sourceOptions.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            {type === "transfer" && (
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="select-tx-to-account">Na konto</label>
                <select
                  required
                  value={toAccount === account ? "" : toAccount}
                  onChange={(e) => setToAccount(e.target.value)}
                  className="w-full rounded-xl border border-border p-2.5 bg-surface text-text-main placeholder:text-text-faint focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
                  id="select-tx-to-account"
                >
                  <option value="" disabled>Wybierz konto</option>
                  {targetOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {canBeOutside && account === OUTSIDE_ACCOUNT && (
            <p className="text-xs text-text-muted" id="tx-outside-hint">
              Ten wpis nie zmieni stanu żadnego konta, ale policzy się w budżecie i w rozliczeniu z partnerem.
            </p>
          )}

          {type === "transfer" && (
            <p className="text-xs text-text-muted" id="tx-transfer-hint">
              {targetOptions.length === 0
                ? "Przelew własny wymaga dwóch kont. Dodaj drugie w Ustawieniach, w sekcji kont."
                : "Przelew między własnymi kontami nie jest wydatkiem ani przychodem i nie zmienia łącznego salda."}
            </p>
          )}

          {canSplit && (
            <SplitEditor
              drafts={splitDrafts}
              onChange={setSplitDrafts}
              total={totalAmount}
              currency={currency}
              mainCategory={category}
              categories={categories}
            />
          )}

          <div>
            <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="input-tx-date">Data</label>
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-border p-2.5 focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface text-text-main placeholder:text-text-faint"
              id="input-tx-date"
            />
          </div>

          {activeProfile?.kind === "shared" && type !== "transfer" && (
            <div className="border-t border-border pt-3">
              {!activeProfile.partnerName ? (
                <div className="text-xs text-text-muted bg-surface-2 border border-border rounded p-3 text-center font-medium">
                  Uzupełnij imię partnera w ustawieniach profilu, by dzielić koszty.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1">Kto {type === 'expense' ? 'zapłacił' : 'otrzymał'}?</label>
                    <select
                      value={paidBy}
                      onChange={(e) => handlePaidByChange(e.target.value as any)}
                      className="w-full rounded-xl border border-border p-2 text-sm focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface transition-colors"
                      id="select-transaction-paidby"
                    >
                      <option value="me">Ja ({activeProfile.name})</option>
                      <option value="partner">Partner ({activeProfile.partnerName})</option>
                      <option value="joint">Wspólne konto</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1">Dzielimy 50/50?</label>
                    <select
                      value={splitMode}
                      onChange={(e) => setSplitMode(e.target.value as any)}
                      className="w-full rounded-xl border border-border p-2 text-sm focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface transition-colors"
                      id="select-transaction-splitmode"
                    >
                      <option value="equal">Tak</option>
                      <option value="none">Nie</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <details className="group border-t border-border pt-1" open={hasDetails} id="tx-details">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between rounded-lg text-sm font-medium text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring">
              {type === "transfer" ? "Więcej: tagi" : "Więcej: ikona, tagi"}{type === "expense" && activeProfile?.debts?.length ? ", kredyt lub dług" : ""}
              <ChevronDown className="h-4 w-4 text-text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-4 pb-1">
              {type !== "transfer" && (
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1">Ikona kategorii</label>
                  <div className="flex items-start gap-3 p-2.5 border border-border rounded-xl">
                    <span className="text-2xl w-10 h-10 flex items-center justify-center bg-surface text-text-main rounded-xl border border-border font-bold shrink-0">
                      {categoryIcon}
                    </span>
                    <div className="flex-1 flex flex-wrap gap-1.5 p-1 min-w-0 max-h-28 overflow-y-auto custom-scrollbar">
                      {availableIcons.map((ico) => (
                        <button
                          key={ico}
                          type="button"
                          onClick={() => setCategoryIcon(ico)}
                          aria-label={`Wybierz ikonę kategorii ${ico}`}
                          className={`text-lg p-1 w-8 h-8 flex items-center justify-center rounded-xl hover:bg-surface-2 transition shrink-0 focus-visible:ring-2 focus-visible:ring-focus-ring ${
                            categoryIcon === ico ? "bg-surface-2 border-2 border-text-main" : "border border-transparent"
                          }`}
                        >
                          {ico}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tagowanie wydatków */}
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1" htmlFor="input-tx-tag">Tagi (opcjonalnie)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Dodaj tag (np. wakacje) i wciśnij Enter"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleTagInputKeyDown}
                    className="flex-1 rounded-xl border border-border p-2 text-xs focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface text-text-main placeholder:text-text-faint transition-colors"
                    id="input-tx-tag"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (tagInput.trim()) {
                        handleAddTag(tagInput);
                        setTagInput("");
                      }
                    }}
                    className="rounded-xl bg-surface-offset px-3 py-2 text-xs font-semibold text-text-main hover:bg-border active:scale-[0.98] transition-all"
                    id="btn-tx-add-tag"
                  >
                    Dodaj
                  </button>
                </div>

                {/* Wybrane tagi */}
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2" id="tx-tags-list">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-text-main border border-border/60"
                      >
                        #{t}
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(t)}
                          aria-label={`Usuń tag #${t}`}
                          className="text-xs font-medium text-text-muted hover:text-text-muted cursor-pointer"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Sugerowane tagi */}
                <div className="mt-2.5">
                  <p className="text-xs font-medium text-text-muted mb-1">Szybkie sugestie:</p>
                  <div className="flex flex-wrap gap-1">
                    {suggestions.map((sug) => {
                      const isSelected = tags.includes(sug);
                      return (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => isSelected ? handleRemoveTag(sug) : handleAddTag(sug)}
                          className={`text-xs font-medium px-2 py-0.5 rounded-full border transition-all active:scale-[0.98] ${
                            isSelected
                              ? "bg-surface text-brand border-brand/30 shadow-sm"
                              : "bg-surface text-text-muted border-border hover:bg-surface-offset hover:text-text-main"
                          }`}
                        >
                          +{sug}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Opcjonalne powiązanie z długiem */}
              {activeProfile?.debts && activeProfile.debts.some((d: any) => d.status !== "closed") && type === "expense" && (
                <div className="space-y-1.5">
                  <label htmlFor="select-transaction-debt" className="block text-xs font-semibold text-text-main">
                    Powiązany kredyt lub dług
                  </label>
                  <select
                    id="select-transaction-debt"
                    aria-label="Powiąż z długiem"
                    value={debtId}
                    onChange={(e) => setDebtId(e.target.value)}
                    className="w-full rounded-xl border border-border p-2 text-xs font-medium text-text-main bg-surface focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
                  >
                    <option value="">Brak powiązania</option>
                    {activeProfile.debts
                      .filter((d: any) => d.status !== "closed")
                      .map((d: any) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.institution || "Dług"}) — Saldo: {d.balance} {d.currency || "PLN"}
                        </option>
                      ))}
                  </select>
                  {debtId && (
                    <p className="text-[10px] text-text-muted mt-1 leading-relaxed" id="tx-linked-debt-badge">
                      Saldo zobowiązania zmniejszy się o kapitał z tej wpłaty.
                    </p>
                  )}
                </div>
              )}

              {initialData?.rawSource && (
                <p className="break-words text-sm text-text-muted">Opis z wyciągu: {initialData.rawSource}</p>
              )}
            </div>
          </details>

          {duplicateWarning && (
            <div className="bg-warning-subtle border border-warning/20 rounded-xl p-3 flex items-start gap-2">
              <span className="text-xl mt-0.5">⚠️</span>
              <div>
                <p className="text-xs font-semibold text-warning">Prawdopodobny duplikat</p>
                <p className="text-xs text-text-muted">{duplicateWarning.reason}</p>
              </div>
            </div>
          )}

          </fieldset>
          </div>

          {!lockedReason && <div className="shrink-0 p-6 pt-4 border-t border-border bg-bg-base">
            {isEditing ? (
              <div className="mb-3 flex gap-3">
                {onDelete && (
                  <button
                    type="button"
                    onClick={onDelete}
                    id="btn-tx-delete"
                    className="flex-1 bg-surface border border-danger/30 text-danger hover:bg-danger-subtle active:scale-[0.98] transition-all font-bold py-3.5 px-4 rounded-xl focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    Usuń
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="flex-1 bg-surface border border-border text-text-main hover:bg-surface-2 active:scale-[0.98] transition-all font-bold py-3.5 px-4 rounded-xl focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  Anuluj
                </button>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={!amount || !name || isSubmitting || (canSplit && !splitParts) || (type === "transfer" && !isTransferValid)}
              className="w-full bg-brand text-text-inverse hover:bg-brand-hover active:scale-[0.98] transition-all font-bold py-3.5 px-4 rounded-xl shadow-md flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-tx-submit"
            >
              <span className="truncate" title={isSubmitting ? "Zapisywanie..." : isEditing ? "Zapisz zmiany" : duplicateWarning ? "Dodaj mimo to" : "Dodaj transakcję"}>
                {isSubmitting ? "Zapisywanie..." : isEditing ? "Zapisz zmiany" : duplicateWarning ? "Dodaj mimo to" : "Dodaj transakcję"}
              </span>
            </button>
          </div>}
        </form>
      </motion.div>
    </motion.div>
  );
}
