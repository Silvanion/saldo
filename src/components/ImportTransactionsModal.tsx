
import { countEntries, formatMoney, transactionSign } from "../utils/format";
import { useScrollLock } from "../hooks/useScrollLock";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { parseStatementText } from "../services/localParsers";
import { useApp } from "../app/providers/AppContext";
import { createPortal } from "react-dom";
import React, { useState, useRef, useEffect } from "react";
import { motion } from "motion/react";
import { SupportedCurrency, Transaction } from "../types";
import { expenseCategories, incomeCategories, iconByCategory, getLocalDateIso } from "../utils";
import {
  UploadCloud,
  FileText,
  Loader2,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  CheckSquare,
  Square,
  Globe,
  Check,
  Sparkles
} from "lucide-react";
import { DelayedTooltip } from "./dashboard/DelayedTooltip";
import { autoCategorizeDetailed } from "../services/autoCategorizer";
import { checkDuplicate, DuplicateCheckResult } from "../services/duplicateDetector";
import { findAutoRecorded, findManualMatches, findRecordedSplit, findRecordedTransfer, mergeManualEntry } from "../services/transactionReview";
import { calculateAccountBalance, keepStatedBalances, withBalanceDate, type StatedBalance } from "../services/accountBalances";
import { ManualMatchQuestions, type ManualMatchItem } from "./transactions/ManualMatchQuestions";
import { StatedBalanceQuestion } from "./transactions/StatedBalanceQuestion";
import { getActiveWordRules } from "../services/smartRules";
import { categoriesForType, FALLBACK_CATEGORY } from "../utils/categories";
import type { ImportHint } from "../services/aliorImport";
import {
  BANK_PRESETS,
  BankPreset,
  parseAndMapCsv,
  autoDetectBankColumns,
  cleanCsvBomAndEncoding,
  detectCsvSeparator,
  RejectedCsvRow
} from "../services/parseCsv";
import { backupFileAccept } from "../utils/nativeFileSave";
import { decodeBankFile } from "../utils/bankFileEncoding";
import { detectStatementFormat, parseStatementFile, StatementFileResult, StatementFormat } from "../services/parseStatementFile";
import { extractPdfText, parsePdfTransactions } from "../services/parsePdf";
import { MBANK_GOALS_ACCOUNT } from "../services/bankLayouts";
import { backdropMotion, dialogMotion } from "./ui/dialogMotion";

// Android nie zna części tych rozszerzeń i wyszarza pliki, więc tam filtr obejmuje wszystko.
const STATEMENT_FILE_ACCEPT = backupFileAccept(".csv,.sta,.mt940,.940,.txt,.xml,.ofx,.qfx");

interface ImportTransactionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** `confirmed`: ręczne wpisy rozpoznane na wyciągu, uzupełnione jego danymi. */
  onImport: (transactions: Transaction[], confirmed: Transaction[], stated?: StatedBalance) => void;
  onBeforeImport?: () => void;
  // Pre-supplied file (dropped on the OS window/Dock icon, or opened via
  // "Open with Saldo") to process automatically as soon as the modal mounts,
  // instead of waiting for the user to pick/drop a file in the dropzone.
  initialFile?: File | null;
  onConsumeInitialFile?: () => void;
}

export function ImportTransactionsModal({ isOpen, onClose, onImport, onBeforeImport, initialFile, onConsumeInitialFile }: ImportTransactionsModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useScrollLock(isOpen);
  useFocusTrap(modalRef, isOpen, onClose);
  const { activeProfile, showToast } = useApp();
  const rules = React.useMemo(() => getActiveWordRules(activeProfile), [activeProfile]);
  const [tab, setTab] = useState<"csv" | "text" | "pdf">("csv");
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1: Input, 2: Mapping, 3: Preview

  // CSV State
  const [selectedPresetId, setSelectedPresetId] = useState<BankPreset["id"]>("generic");
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState<string[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [detectedDelimiter, setDetectedDelimiter] = useState<string>(";");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Mapping state
  const [mapName, setMapName] = useState("");
  const [mapAmount, setMapAmount] = useState("");
  const [mapDate, setMapDate] = useState("");
  const [mapCategory, setMapCategory] = useState("");
  const [mapCurrency, setMapCurrency] = useState("");
  const [mapDirection, setMapDirection] = useState("");
  const [mapBalance, setMapBalance] = useState("");
  const [defaultCategory, setDefaultCategory] = useState("Inne");
  const accountNames = (activeProfile?.accounts || []).map((acc) => acc.name);
  // Przy kilku kontach wybór jest obowiązkowy: domyślne konto po cichu psułoby salda pozostałych.
  const [chosenAccount, setChosenAccount] = useState("");
  const importAccount = accountNames.length > 1 ? chosenAccount : accountNames[0] || "Konto główne";
  /** Dzień stanu konta zmieniony w podglądzie, osobno dla każdego konta. */
  const [balanceDates, setBalanceDates] = useState<Record<string, string>>({});
  const [typeStrategy, setTypeStrategy] = useState<"auto" | "expense" | "income">("auto");

  // Stan zakładki "wklej tekst wyciągu"
  const [pastedText, setPastedText] = useState("");
  const [isTextProcessing, setIsTextProcessing] = useState(false);
  const [textError, setTextError] = useState("");
  const [pdfError, setPdfError] = useState("");
  const [csvError, setCsvError] = useState("");
  const [isPdfProcessing, setIsPdfProcessing] = useState(false);

  // Ostrzeżenia parsera (np. operacje na koncie kredytowym Aliora, przelewy własne). Id transakcji
  // są unikalne dla każdego przebiegu, więc stare wpisy po ponownym imporcie nic nie psują.
  const [importHintsById, setImportHintsById] = useState<Record<string, ImportHint>>({});

  // Wynik odczytu MT940, CAMT.053 lub OFX; przy CSV, tekście i PDF pusty.
  const [statement, setStatement] = useState<StatementFileResult | null>(null);

  const [sourceAccounts, setSourceAccounts] = useState<string[]>([]);

  const [mappedTransactions, setMappedTransactions] = useState<Transaction[]>([]);
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [rejectedRows, setRejectedRows] = useState<RejectedCsvRow[]>([]);
  const [showRejectedDetails, setShowRejectedDetails] = useState(false);

  const [importStats, setImportStats] = useState({
    invalidAmount: 0,
    invalidDate: 0,
    skippedEmpty: 0,
    tooMany: false,
    truncated: 0
  });

  // Waluty liczone z podglądu, więc każda ścieżka importu (CSV, PDF, tekst, pliki bankowe) pokazuje własne.
  const profileCurrency: SupportedCurrency = activeProfile?.currency || "PLN";
  // Plik bez kolumny waluty jest w walucie konta, z którego pochodzi.
  const importCurrency: SupportedCurrency = activeProfile?.accounts?.find((acc) => acc.name === importAccount)?.currency || profileCurrency;
  const detectedCurrencies = React.useMemo(() => {
    const counts: Partial<Record<SupportedCurrency, number>> = {};
    for (const tx of mappedTransactions) {
      const currency = tx.currency || profileCurrency;
      counts[currency] = (counts[currency] || 0) + 1;
    }
    return counts;
  }, [mappedTransactions, profileCurrency]);

  // Wynik jednego przebiegu checkDuplicate per transakcja, ustawiany razem z
  // mappedTransactions (patrz scanForDuplicates niżej). Trzymanie tego w stanie zamiast
  // przeliczania w useMemo na podstawie mappedTransactions+activeProfile eliminuje
  // podwójne skanowanie O(n * liczba_istniejących_transakcji) — dawniej ten sam
  // checkDuplicate biegł raz w handlerze (do zaznaczenia domyślnego) i drugi raz tutaj
  // (do wyświetlenia ostrzeżeń), za każdym razem gdy zmieniały się mappedTransactions.
  const [duplicateWarningsByTxId, setDuplicateWarningsByTxId] = useState<Record<string, DuplicateCheckResult>>({});

  // Wiersze, które mogą być ręcznie dodanymi wpisami. O każdym decyduje użytkownik, zanim cokolwiek się zapisze.
  const [manualMatches, setManualMatches] = useState<ManualMatchItem[]>([]);
  const manualMatchByRowId = new Map<string, ManualMatchItem>(manualMatches.map((match) => [match.rowId, match]));
  /** Wiersz czeka na odpowiedź albo zostanie połączony, więc nie może wejść jako nowa operacja. */
  const isHeldRow = (rowId: string) => {
    const match = manualMatchByRowId.get(rowId);
    return match !== undefined && match.answer !== "different";
  };
  const hasUnansweredMatch = manualMatches.some((match) => !match.answer);
  const confirmedMatches = manualMatches.filter((match) => match.answer === "same");
  const selectableRows = mappedTransactions.filter((tx) => !isHeldRow(tx.id));
  const isAllSelected = selectableRows.length > 0 && selectableRows.every((tx) => selectedTxIds.has(tx.id));

  const duplicateAnalysis = React.useMemo(() => {
    let duplicateCount = 0;
    const enriched = mappedTransactions.map((tx) => {
      const warning = duplicateWarningsByTxId[tx.id] || null;
      if (warning) duplicateCount++;
      return { tx, warning };
    });
    return { enriched, duplicateCount };
  }, [mappedTransactions, duplicateWarningsByTxId]);

  // Przelew własny z eksportu Saldo ma już oba konta, a przelew na cele mBanku tylko konto celów.
  // Pozostałe operacje trafiają na konto wybrane w oknie.
  const withImportAccount = (tx: Transaction, account = importAccount): Transaction => {
    if (tx.account === MBANK_GOALS_ACCOUNT) return { ...tx, toAccount: account };
    return tx.type === "transfer" && tx.toAccount !== MBANK_GOALS_ACCOUNT ? tx : { ...tx, account };
  };

  // Jedyne miejsce, w którym faktycznie biegnie checkDuplicate dla nowego zestawu
  // transakcji z importu. Zwraca zarówno mapę ostrzeżeń (do stanu/UI), jak i zbiór id
  // transakcji NIE będących duplikatami (do domyślnego zaznaczenia) — bez powtórnego skanu.
  const scanForDuplicates = (transactions: Transaction[], account = importAccount, takenEntryIds: string[] = []) => {
    const existing = activeProfile?.transactions || [];
    const warningsMap: Record<string, DuplicateCheckResult> = {};
    const nonDuplicateIds = new Set<string>();
    const checked = transactions.map((tx) => ({ tx, res: checkDuplicate(withImportAccount(tx, account), existing) }));
    // Jeden zapisany wpis odpowiada jednej operacji, więc drugi abonament o tej samej kwocie nie jest duplikatem.
    const matchedIds = new Set([
      ...takenEntryIds,
      ...checked.flatMap(({ res }) => (res.matchedTransactionId ? [res.matchedTransactionId] : []))
    ]);
    for (const { tx, res } of checked) {
      const recordedTransfer = findRecordedTransfer(tx, account, existing);
      const recordedSplit = findRecordedSplit(tx, account, existing);
      if (res.isLikelyDuplicate) {
        warningsMap[tx.id] = res;
      } else if (recordedTransfer) {
        warningsMap[tx.id] = {
          isLikelyDuplicate: true,
          matchedTransactionId: recordedTransfer.id,
          reason: `Ta operacja jest już zapisana jako przelew własny „${recordedTransfer.name}”.`
        };
      } else if (recordedSplit) {
        warningsMap[tx.id] = {
          isLikelyDuplicate: true,
          matchedTransactionId: recordedSplit.id,
          reason: `Ta operacja jest już zapisana i podzielona na kategorie: „${recordedSplit.name}”.`
        };
      } else {
        const autoRecorded = findAutoRecorded(tx, account, existing, matchedIds);
        if (autoRecorded) {
          matchedIds.add(autoRecorded.id);
          warningsMap[tx.id] = {
            isLikelyDuplicate: true,
            matchedTransactionId: autoRecorded.id,
            reason: `Ta kwota jest już zapisana jako ${autoRecorded.sourcePaymentId ? "opłacony rachunek" : "wpis cykliczny"} „${autoRecorded.name}” z ${autoRecorded.isoDate}.`
          };
        } else {
          nonDuplicateIds.add(tx.id);
        }
      }
    }
    const unmatchedRows = transactions.filter((tx) => nonDuplicateIds.has(tx.id));
    const matches: ManualMatchItem[] = findManualMatches(unmatchedRows, account, existing, matchedIds)
      .map(({ row, entry }) => ({ rowId: row.id, entry }));
    for (const { rowId } of matches) nonDuplicateIds.delete(rowId);
    return { warningsMap, nonDuplicateIds, matches };
  };

  const answerManualMatches = (rowIds: string[], answer: "same" | "different") => {
    const answered = new Set(rowIds);
    setManualMatches((matches) => matches.map((match) => (answered.has(match.rowId) ? { ...match, answer } : match)));
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      for (const id of rowIds) {
        if (answer === "different") next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  // Zapisany przelew własny lub podzielony wpis da się rozpoznać dopiero po wskazaniu konta, a konto można zmienić także w podglądzie.
  const handleAccountChange = (account: string) => {
    setChosenAccount(account);
    if (mappedTransactions.length === 0) return;
    const { warningsMap, matches } = scanForDuplicates(mappedTransactions, account);
    // Każda zmiana konta wskazuje inne wpisy, więc wcześniejsze odpowiedzi tracą ważność.
    const heldIds = new Set(matches.map((match) => match.rowId));
    const isFlagged = (id: string) => Boolean(warningsMap[id]) || heldIds.has(id);
    const wasFlagged = (id: string) => Boolean(duplicateWarningsByTxId[id]) || manualMatchByRowId.has(id);
    const isNewlyFlagged = (id: string) => heldIds.has(id) || (Boolean(warningsMap[id]) && !duplicateWarningsByTxId[id]);
    const isCleared = (id: string) => !isFlagged(id) && wasFlagged(id);
    setSelectedTxIds((prev) => {
      const kept = [...prev].filter((id) => !isNewlyFlagged(id));
      const restored = mappedTransactions.map((tx) => tx.id).filter((id) => isCleared(id) && importHintsById[id]?.kind !== "credit-line");
      return new Set([...kept, ...restored]);
    });
    setManualMatches(matches);
    setDuplicateWarningsByTxId(warningsMap);
  };

  // PKO BP ma kolumny bez nazw, a ING kilka o nazwie „Waluta”.
  const columnOptions = [...new Set(headers.filter(Boolean))];

  const hasManyAccounts = tab === "csv" && !statement && sourceAccounts.length > 1;
  const balanceErrorCount = hasManyAccounts
    ? 0
    : mappedTransactions.filter((tx) => tx.balanceContinuity === "BALANCE_CONTINUITY_ERROR").length;

  const goalTransferCount = mappedTransactions.filter(
    (tx) => tx.account === MBANK_GOALS_ACCOUNT || tx.toAccount === MBANK_GOALS_ACCOUNT
  ).length;

  const updateRow = (id: string, patch: Partial<Transaction>) =>
    setMappedTransactions((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const handleRowCategoryChange = (tx: Transaction, category: string) =>
    updateRow(tx.id, { category, categoryIcon: iconByCategory[category] || "✨" });

  const handleRowTypeChange = (tx: Transaction, type: "expense" | "income") => {
    const category = categoriesForType(type).includes(tx.category) ? tx.category : FALLBACK_CATEGORY;
    const updated = { ...tx, type, category, categoryIcon: iconByCategory[category] || "✨" };
    updateRow(tx.id, updated);
    const otherMatches = manualMatches.filter((match) => match.rowId !== tx.id);
    const { warningsMap, matches } = scanForDuplicates([updated], importAccount, otherMatches.map((match) => match.entry.id));
    setDuplicateWarningsByTxId(({ [tx.id]: _previous, ...others }) => ({ ...others, ...warningsMap }));
    setManualMatches([...otherMatches, ...matches]);
    if (matches.length > 0) {
      setSelectedTxIds((prev) => new Set([...prev].filter((id) => id !== tx.id)));
    } else if (isHeldRow(tx.id) && !warningsMap[tx.id]) {
      setSelectedTxIds((prev) => new Set([...prev, tx.id]));
    }
  };

  const uncategorizedCount = React.useMemo(
    () => mappedTransactions.filter((t) => t.category === "Inne").length,
    [mappedTransactions]
  );

  const [categorizedCountBanner, setCategorizedCountBanner] = useState<number | null>(null);

  const handleAutoCategorizeRows = () => {
    let matchedCount = 0;
    const history = activeProfile?.transactions || [];

    const updated = mappedTransactions.map((tx) => {
      if (!tx.category || tx.category === "Inne") {
        const catRes = autoCategorizeDetailed(tx.name, {
          rules,
          history,
          fallback: "Inne",
          type: tx.type
        });
        if (catRes.category !== "Inne") {
          matchedCount++;
          return {
            ...tx,
            category: catRes.category,
            categoryIcon: catRes.categoryIcon
          };
        }
      }
      return tx;
    });

    if (matchedCount > 0) {
      setMappedTransactions(updated);
      setCategorizedCountBanner(matchedCount);
    } else {
      setCategorizedCountBanner(0);
    }
  };

  const processStatement = (text: string, format: StatementFormat, name: string) => {
    try {
      const result = parseStatementFile(text, format, {
        currency: importCurrency,
        account: importAccount,
        rules,
        fileName: name
      });
      if (result.transactions.length === 0 && result.rejectedRows.length === 0) {
        throw new Error("Ten wyciąg nie zawiera żadnych operacji.");
      }

      setStatement(result);
      setMappedTransactions(result.transactions);
      setRejectedRows(result.rejectedRows);
      setImportHintsById({});
      const { warningsMap, nonDuplicateIds, matches } = scanForDuplicates(result.transactions);
      setDuplicateWarningsByTxId(warningsMap);
      setManualMatches(matches);
      setSelectedTxIds(nonDuplicateIds);
      setImportStats({
        invalidAmount: 0,
        invalidDate: 0,
        skippedEmpty: 0,
        tooMany: result.truncatedCount > 0,
        truncated: result.truncatedCount
      });
      setStep(3);
    } catch (err: any) {
      setCsvError(err?.message || "Nie udało się odczytać wyciągu.");
    }
  };

  const processRawCsvString = (text: string, name: string = "Wklejony tekst CSV") => {
    setFileName(name);
    setCsvError("");
    setStatement(null);

    const statementFormat = detectStatementFormat(text);
    if (statementFormat) {
      processStatement(text, statementFormat, name);
      return;
    }
    setCsvText(text);

    // Ta ścieżka nie miała żadnego zabezpieczenia: wyjątek z parsera leciał do
    // ErrorBoundary i wywalał cały modal.
    try {
      const cleaned = cleanCsvBomAndEncoding(text);
      const result = parseAndMapCsv({
        rawCsvText: cleaned,
        presetId: selectedPresetId,
        currency: importCurrency,
        rules
      });

      setHeaders(result.headers);
      setParsedRows(result.parsedRows);
      setDetectedDelimiter(result.detectedSeparator);

      const autoCols = autoDetectBankColumns(result.headers, selectedPresetId);
      setMapName(autoCols.mapName);
      setMapAmount(autoCols.mapAmount);
      setMapDate(autoCols.mapDate);
      setMapCategory(autoCols.mapCategory);
      setMapCurrency(autoCols.mapCurrency);
      setMapDirection(autoCols.mapDirection);
      setMapBalance(autoCols.mapBalance || "");

      setStep(2);
    } catch (err: any) {
      setCsvError(err?.message || "Nie udało się odczytać pliku CSV.");
    }
  };

  // --- CSV Handlers ---
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (file: File, targetTab: "csv" | "pdf" = tab === "pdf" ? "pdf" : "csv") => {
    if (targetTab === "pdf") {
      void handlePdfFile(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = decodeBankFile(e.target?.result as ArrayBuffer);
      processRawCsvString(text, file.name);
    };
    reader.readAsArrayBuffer(file);
  };

  // A file supplied from outside the dropzone (OS-level drag & drop onto the
  // window/Dock icon) — process it once, then let the parent clear the
  // signal so re-opening the modal later doesn't reprocess the same file.
  useEffect(() => {
    if (!initialFile) return;
    const targetTab = /\.pdf$/i.test(initialFile.name) ? "pdf" : "csv";
    setTab(targetTab);
    handleFile(initialFile, targetTab);
    onConsumeInitialFile?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  if (!isOpen) return null;

  const handlePdfFile = async (file: File) => {
    setIsPdfProcessing(true);
    setPdfError("");
    setFileName(file.name);
    try {
      const text = await extractPdfText(file);
      if (!text.trim()) {
        throw new Error("Ten PDF nie zawiera warstwy tekstowej (jest zeskanowanym obrazem). Pobierz plik CSV ze swojego banku lub PDF z warstwą tekstową.");
      }
      const result = parsePdfTransactions(text, {
        currency: importCurrency,
        account: importAccount,
        rules
      });
      if (!result.transactions.length) {
        throw new Error("Nie udało się rozpoznać transakcji w PDF. Sprawdź, czy to tekstowy wyciąg bankowy.");
      }
      setStatement(null);
      setMappedTransactions(result.transactions);
      setRejectedRows(result.rejectedRows);
      const pdfHints = result.importHints || {};
      setImportHintsById(pdfHints);
      const { warningsMap, nonDuplicateIds, matches } = scanForDuplicates(result.transactions);
      setDuplicateWarningsByTxId(warningsMap);
      setManualMatches(matches);
      setSelectedTxIds(new Set([...nonDuplicateIds].filter((id) => pdfHints[id]?.kind !== "credit-line")));
      setImportStats({
        invalidAmount: result.rejectedRows.filter((row) => row.reason.includes("kwoty")).length,
        invalidDate: result.rejectedRows.filter((row) => row.reason.includes("daty")).length,
        skippedEmpty: 0,
        tooMany: result.transactions.length >= 2000,
        truncated: 0
      });
      setStep(3);
    } catch (error: any) {
      setPdfError(error.message || "Nie udało się odczytać pliku PDF.");
    } finally {
      setIsPdfProcessing(false);
    }
  };

  const handleGenerateCsvPreview = () => {
    setCsvError("");

    // Bez tego zabezpieczenia każdy wyjątek parsera CSV kończył się wywaleniem
    // modala przez ErrorBoundary (ścieżka PDF miała try/catch, CSV nie).
    try {
      const result = parseAndMapCsv({
        rawCsvText: csvText,
        presetId: selectedPresetId,
        mapName,
        mapAmount,
        mapDate,
        mapCategory,
        mapCurrency,
        mapDirection,
        mapBalance,
        sourceFileName: fileName,
        defaultCategory,
        defaultAccount: importAccount,
        typeStrategy,
        currency: importCurrency,
        rules
      });

      // Struktury pliku nie da się rozpoznać — zostajemy w mapowaniu kolumn, żeby
      // użytkownik mógł wskazać kolumnę ręcznie, zamiast oglądać setki odrzuconych
      // wierszy z komunikatem "Nieprawidłowy format kwoty: puste".
      if (result.structureError) {
        setCsvError(result.structureError);
        setMappedTransactions([]);
        setManualMatches([]);
        setRejectedRows([]);
        setSelectedTxIds(new Set());
        setImportStats({ invalidAmount: 0, invalidDate: 0, skippedEmpty: 0, tooMany: false, truncated: 0 });
        return;
      }

      setMappedTransactions(result.transactions);
      setSourceAccounts(result.sourceAccounts || []);
      setRejectedRows(result.rejectedRows || []);

      // Pre-select all non-duplicate transactions by default (jeden skan, patrz scanForDuplicates)
      const { warningsMap, nonDuplicateIds, matches } = scanForDuplicates(result.transactions);
      setDuplicateWarningsByTxId(warningsMap);
      setManualMatches(matches);

      const hints = result.importHints || {};
      setImportHintsById(hints);
      // Operacje pomocnicze na koncie kredytowym dublują inne wiersze — domyślnie niezaznaczone.
      setSelectedTxIds(new Set([...nonDuplicateIds].filter((id) => hints[id]?.kind !== "credit-line")));

      setImportStats({
        invalidAmount: result.stats.invalidAmountCount,
        invalidDate: result.stats.invalidDateCount,
        skippedEmpty: result.stats.skippedEmptyCount,
        tooMany: result.stats.truncatedCount > 0,
        truncated: result.stats.truncatedCount
      });
      setStep(3);
    } catch (err: any) {
      setCsvError(
        err?.message || "Nie udało się przetworzyć pliku CSV. Sprawdź, czy to poprawny eksport z banku."
      );
    }
  };

  // --- Wklejony tekst wyciągu (parser lokalny, bez sieci) ---
  const handleTextProcess = () => {
    if (!pastedText.trim()) return;
    setIsTextProcessing(true);
    setTextError("");
    try {
      const { rows: parsed, rejectedRows: undated } = parseStatementText(
        pastedText,
        rules,
        importAccount
      );

      if (parsed.length === 0) {
        setTextError(undated.length > 0 ? "Żaden wiersz z kwotą nie ma daty. Skopiuj wyciąg razem z kolumną daty albo dopisz ją, np. 05.01.2026." : "Nie rozpoznano żadnej transakcji. Sprawdź, czy każdy wiersz zawiera opis i kwotę.");
        return;
      }

      const processed: Transaction[] = parsed.map((t, idx) => ({
        id: `tx-txt-${Date.now()}-${idx}`,
        name: t.name,
        amount: t.amount,
        type: t.type,
        isoDate: t.isoDate,
        category: t.category || defaultCategory,
        categoryIcon: t.categoryIcon || iconByCategory[t.category] || "✨",
        account: importAccount,
        currency: importCurrency
      }));

      setStatement(null);
      setMappedTransactions(processed);
      const { warningsMap, nonDuplicateIds, matches } = scanForDuplicates(processed);
      setDuplicateWarningsByTxId(warningsMap);
      setManualMatches(matches);
      setSelectedTxIds(nonDuplicateIds);
      setRejectedRows(undated);
      setStep(3);
    } catch (err: any) {
      setTextError(err.message || "Wystąpił problem podczas przetwarzania tekstu.");
    } finally {
      setIsTextProcessing(false);
    }
  };

  const handleToggleSelectAll = () => {
    setSelectedTxIds(new Set(isAllSelected ? [] : selectableRows.map((tx) => tx.id)));
  };

  const handleDeselectDuplicates = () => {
    const nonDuplicates = duplicateAnalysis.enriched
      .filter((item) => !item.warning && !isHeldRow(item.tx.id))
      .map((item) => item.tx.id);
    setSelectedTxIds(new Set(nonDuplicates));
  };

  const handleToggleRow = (txId: string) => {
    if (isHeldRow(txId)) return;
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      if (next.has(txId)) {
        next.delete(txId);
      } else {
        next.add(txId);
      }
      return next;
    });
  };

  const toImport = mappedTransactions
    .filter((tx) => selectedTxIds.has(tx.id))
    .map((tx) => ({
      ...withImportAccount(tx),
      ...(tx.type !== "transfer" && tx.category === FALLBACK_CATEGORY ? { needsReview: true } : {})
    }));
  const confirmed = confirmedMatches.flatMap(({ rowId, entry }) => {
    const row = mappedTransactions.find((tx) => tx.id === rowId);
    return row ? [mergeManualEntry({ row, entry })] : [];
  });

  // Konto z podanym stanem: operacje, które ten stan już obejmuje, nie mogą go zmienić drugi raz.
  const statedAccount = activeProfile?.accounts?.find((acc) => acc.name === importAccount && acc.openingBalance !== undefined);
  const balanceDate = statedAccount ? balanceDates[statedAccount.id] ?? statedAccount.balanceDate ?? "" : "";
  const isBalanceDateMissing = Boolean(statedAccount) && toImport.length > 0 && !balanceDate;
  const stated = statedAccount && balanceDate ? { account: statedAccount.name, balanceDate } : undefined;
  const getBalanceAfterImport = () => {
    if (!activeProfile || !statedAccount || !stated) return null;
    const confirmedById = new Map(confirmed.map((tx) => [tx.id, tx]));
    const current = activeProfile.transactions.map((tx) => confirmedById.get(tx.id) ?? tx);
    const after = { ...activeProfile, transactions: [...toImport, ...current], accounts: withBalanceDate(activeProfile.accounts, stated) };
    const account = keepStatedBalances(activeProfile, after)?.find((acc) => acc.id === statedAccount.id);
    return account ? calculateAccountBalance(after, account) : null;
  };

  const handleConfirmImport = () => {
    if (isBalanceDateMissing || !importAccount || hasUnansweredMatch || toImport.length + confirmed.length === 0) return;
    if (onBeforeImport) onBeforeImport();
    onImport(toImport, confirmed, stated);
    const summary = [`Zapisane operacje: ${toImport.length} (konto „${importAccount}”).`];
    if (confirmed.length > 0) summary.push(`Połączone z ręcznymi wpisami: ${confirmed.length}.`);
    const skippedCount = mappedTransactions.length - toImport.length - confirmed.length;
    if (skippedCount > 0) summary.push(`Pominięte: ${skippedCount}.`);
    if (rejectedRows.length > 0) summary.push(`Odrzucone wiersze: ${rejectedRows.length}.`);
    const uncategorized = [...toImport, ...confirmed].filter((tx) => tx.needsReview).length;
    if (uncategorized > 0) summary.push(`Bez kategorii: ${countEntries(uncategorized)} (zakładka „Do sprawdzenia”).`);
    showToast?.(summary.join(" "), "success");
    onClose();
  };

  const modalContent = (
    <motion.div
      {...backdropMotion}
      className="dialog-backdrop z-[100]"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        {...dialogMotion}
        className={`dialog-panel bg-bg-base ${step === 3 ? "max-w-5xl" : "max-w-3xl"} overflow-hidden flex flex-col`}
       ref={modalRef}>
        {/* HEADER */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0 bg-bg-base sticky top-0 z-20">
          <div>
            <h2 id="import-modal-title" className="text-xl font-semibold text-text-main flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-brand" />
              Import historii transakcji bankowych
            </h2>
            <p className="text-sm text-text-muted">Przed zapisem zobaczysz podgląd i ostrzeżenia o duplikatach.</p>
          </div>
          <button onClick={onClose} aria-label="Zamknij" className="text-text-muted hover:text-text-main hover:bg-surface-offset p-2 rounded-full transition-colors active:scale-95 shrink-0 w-10 h-10 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-focus-ring">
            &times;
          </button>
        </div>

        {/* TABS */}
        {step === 1 && (
          <div className="flex border-b border-border">
            <button
              onClick={() => setTab("csv")}
              className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 transition focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset ${
                tab === "csv" ? "text-brand border-b-2 border-brand bg-brand-subtle" : "text-text-muted hover:bg-surface-2"
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" /> Plik z banku
            </button>
            <button
              onClick={() => setTab("text")}
              className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 transition focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset ${
                tab === "text" ? "text-brand border-b-2 border-brand bg-brand-subtle" : "text-text-muted hover:bg-surface-2"
              }`}
            >
              <FileText className="w-4 h-4" /> Wklej tekst wyciągu
            </button>
            <button
              onClick={() => setTab("pdf")}
              className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 transition focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset ${
                tab === "pdf" ? "text-brand border-b-2 border-brand bg-brand-subtle" : "text-text-muted hover:bg-surface-2"
              }`}
            >
              <FileText className="w-4 h-4" /> Importuj PDF
            </button>
          </div>
        )}

        <div className="p-6 overflow-y-auto flex-1 custom-scrollbar min-w-0">
          {accountNames.length > 1 && (
            <div className="mb-4 space-y-1">
              <label className="text-xs font-semibold text-text-main block" htmlFor="select-import-account">
                Konto, z którego pochodzi wyciąg
              </label>
              <select
                id="select-import-account"
                value={chosenAccount}
                onChange={(e) => handleAccountChange(e.target.value)}
                required
                aria-describedby={chosenAccount ? undefined : "import-account-hint"}
                className="w-full text-sm rounded-xl border border-border p-2.5 bg-surface text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors cursor-pointer"
              >
                <option value="">Wybierz konto</option>
                {accountNames.map((accountName) => (
                  <option key={accountName} value={accountName}>
                    {accountName}
                  </option>
                ))}
              </select>
              {!chosenAccount && (
                <p id="import-account-hint" className="text-xs text-text-muted">
                  Bez wskazania konta nie da się zapisać operacji, bo zmieniłyby saldo niewłaściwego konta.
                </p>
              )}
            </div>
          )}
          {step === 1 && tab === "text" && (
            <div className="space-y-4">
              <div className="bg-brand-subtle p-4 rounded-xl border border-brand/20">
                <p className="text-sm text-brand font-medium mb-1 flex items-center gap-2">
                  <FileText className="w-4 h-4" /> <strong>Wklej tekst wyciągu</strong>
                </p>
                <p className="text-xs text-text-muted leading-relaxed">
                  Skopiuj historię transakcji ze strony banku lub maila i wklej ją poniżej. Kwoty, daty i kategorie
                  rozpoznawane są na Twoim urządzeniu — dane nigdzie nie są wysyłane i działa to również offline.
                </p>
              </div>
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Wklej historię transakcji z banku tutaj..."
                className="w-full h-48 p-4 border border-border rounded-xl text-sm focus-visible:ring-2 focus-visible:ring-focus-ring resize-none transition-colors"
              ></textarea>
              {textError && <p className="text-danger text-xs font-semibold">{textError}</p>}
              <button
                onClick={handleTextProcess}
                disabled={isTextProcessing || !pastedText.trim()}
                className="w-full bg-brand text-text-inverse font-bold py-3 px-6 rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 flex justify-center items-center gap-2 focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                {isTextProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
                {isTextProcessing ? "Przetwarzanie..." : "Rozpoznaj transakcje"}
              </button>
            </div>
          )}

          {step === 1 && tab === "csv" && (
            <div className="space-y-5">
              {/* Presets Selection Bar (Task D1 #1) */}
              <div className="bg-surface border border-border rounded-xl p-4 space-y-2">
                <label className="text-xs font-semibold text-text-main block">
                  1. Dla pliku CSV wybierz bank
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {BANK_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetId(preset.id)}
                      className={`p-3 rounded-xl border transition-all active:scale-[0.98] flex flex-col justify-between focus-visible:ring-2 focus-visible:ring-focus-ring ${
                        selectedPresetId === preset.id
                          ? "border-brand bg-brand-subtle shadow-sm ring-1 ring-brand"
                          : "border-border bg-bg-base hover:border-border hover:bg-surface-2"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-text-main">{preset.name}</span>
                        {selectedPresetId === preset.id && <CheckCircle2 className="w-4 h-4 text-brand" />}
                      </div>
                      <span className="text-xs text-text-muted mt-1">{preset.description}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Encoding & Security note (Task D1 #2 & #7) */}
              <div className="bg-brand-subtle p-3.5 rounded-xl border border-brand/20 flex items-start gap-2.5 text-xs text-text-main">
                <ShieldCheck className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-text-main">Plik zostaje na Twoim urządzeniu</p>
                  <p className="text-xs text-text-muted">
                    Saldo rozpoznaje pliki CSV, MT940 (.sta), CAMT.053 (.xml) i OFX. Trzy ostatnie nie wymagają wskazywania kolumn.
                  </p>
                </div>
              </div>

              {/* Drag & Drop File */}
              <div
                className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
                  dragActive ? "border-brand bg-brand-subtle" : "border-border bg-surface"
                }`}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
              >
                <FileText className={`w-8 h-8 mx-auto mb-2 ${dragActive ? "text-brand" : "text-text-muted"}`} />
                <p className="text-xs font-semibold text-text-main mb-0.5">2. Przeciągnij tu plik z banku</p>
                <p className="text-xs text-text-muted mb-3">CSV, MT940, CAMT.053 lub OFX</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={STATEMENT_FILE_ACCEPT}
                  className="hidden"
                  onChange={handleChange}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-surface border border-border text-text-main hover:bg-surface-2 active:scale-[0.98] transition-all font-bold py-2 px-5 rounded-xl text-xs shadow-xs focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  Wybierz plik
                </button>
                {csvError && <p role="alert" className="mt-3 text-sm font-medium text-danger">{csvError}</p>}
              </div>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-border"></div>
                <span className="flex-shrink mx-4 text-xs font-medium text-text-muted">albo wklej zawartość pliku CSV</span>
                <div className="flex-grow border-t border-border"></div>
              </div>

              <div className="space-y-2">
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="Tutaj możesz wkleić skopiowane wiersze z pliku CSV (np. z nagłówkiem: Data;Kwota;Tytuł)..."
                  className="w-full h-28 p-3 border border-border rounded-xl text-xs font-mono focus-visible:ring-2 focus-visible:ring-focus-ring resize-none transition-colors"
                ></textarea>
                <button
                  onClick={() => processRawCsvString(csvText, "Wklejony tekst CSV")}
                  disabled={!csvText.trim()}
                  className="w-full bg-brand text-text-inverse font-bold py-2.5 px-4 rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all shadow-xs text-xs disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  Przetwórz wklejony tekst CSV &rarr;
                </button>
              </div>
            </div>
          )}

          {step === 1 && tab === "pdf" && (
            <div className="space-y-4">
              <div className="bg-brand-subtle p-4 rounded-xl border border-brand/20">
                <p className="text-sm text-brand font-medium mb-1"><strong>Import tekstowego wyciągu PDF</strong></p>
                <p className="text-xs text-text-muted leading-relaxed">
                  Saldo odczyta tekstowe tabele z wyciągu, sprawdzi daty, kwoty i duplikaty, a następnie pokaże podgląd przed zapisem.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={handleChange}
              />
              <button
                type="button"
                disabled={isPdfProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full bg-brand text-text-inverse font-bold py-3 px-6 rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                {isPdfProcessing ? "Odczytywanie PDF..." : "Wybierz plik PDF"}
              </button>
              {pdfError && <p className="text-xs text-danger font-medium">{pdfError}</p>}
            </div>
          )}

          {step === 2 && tab === "csv" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-sm font-bold text-text-main">Mapowanie kolumn z {fileName}</h3>
                <span className="text-xs font-mono bg-surface-2 text-text-muted px-2.5 py-1 rounded-md">
                  Wykryty separator: <strong className="text-text-main">&quot;{detectedDelimiter}&quot;</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-text-muted">Kolumna tytułu/nazwy</label>
                  <select value={mapName} onChange={(e) => setMapName(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    <option value="">-- Wybierz --</option>
                    {columnOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-text-muted">Kolumna kwoty</label>
                  <select value={mapAmount} onChange={(e) => setMapAmount(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    <option value="">-- Wybierz --</option>
                    {columnOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-text-muted">Kolumna daty</label>
                  <select value={mapDate} onChange={(e) => setMapDate(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    <option value="">-- Wybierz --</option>
                    {columnOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-text-muted">Kolumna waluty (opcjonalnie)</label>
                  <select value={mapCurrency} onChange={(e) => setMapCurrency(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    <option value="">-- Domyślna ({activeProfile?.currency || "PLN"}) --</option>
                    {columnOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-text-muted">Kolumna kierunku (opcjonalnie)</label>
                  <select value={mapDirection} onChange={(e) => setMapDirection(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    <option value="">-- Wykryj automatycznie --</option>
                    {columnOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-text-muted mt-0.5">
                    Wskaż kolumnę, która mówi wprost, czy operacja jest wpływem czy wydatkiem.
                  </p>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-text-muted">Kolumna salda po operacji (opcjonalnie)</label>
                  <select value={mapBalance} onChange={(e) => setMapBalance(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    <option value="">-- Brak / Nie mapuj --</option>
                    {columnOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-text-muted mt-0.5">
                    Saldo po operacji zostanie zapisane osobno i nie wejdzie do sumy transakcji.
                  </p>
                </div>
                <div className="space-y-1 md:col-span-2">
                  <label className="text-xs font-semibold text-text-muted">Kategoria domyślna</label>
                  <select value={defaultCategory} onChange={(e) => setDefaultCategory(e.target.value)} className="w-full text-xs rounded-xl border border-border p-2 focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors">
                    {Array.from(new Set([...expenseCategories, ...incomeCategories])).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Categorization Rules Notice */}
              {rules.length > 0 && (
                <p className="text-xs text-text-main bg-surface-2 border border-border p-2.5 rounded-xl">
                  ✨ Szybka automatyzacja przypisze kategorie w tle (wykryto <strong>{rules.length} zapisanych reguł</strong>).
                </p>
              )}

              {csvError && (
                <p className="text-xs text-danger bg-danger-subtle border border-danger/30 p-2.5 rounded-xl flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{csvError}</span>
                </p>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-border">
                <button onClick={() => setStep(1)} className="bg-transparent text-text-muted hover:text-text-main hover:bg-surface-offset active:scale-[0.98] transition-colors rounded-xl px-4 py-2 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-focus-ring">
                  Wstecz
                </button>
                <button onClick={handleGenerateCsvPreview} className="bg-brand text-text-inverse font-bold py-2 px-5 rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all text-xs focus-visible:ring-2 focus-visible:ring-focus-ring">
                  Generuj podgląd &rarr;
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4 flex flex-col flex-1 overflow-hidden min-h-0">
              {/* Truncation notice — plik miał więcej wierszy niż limit importu na raz */}
              {importStats.truncated > 0 && (
                <p className="text-xs text-warning bg-warning-subtle border border-warning/30 p-2.5 rounded-xl flex items-start gap-2 shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Plik zawierał więcej wierszy niż limit jednorazowego importu — wczytano pierwsze{" "}
                    <strong>{mappedTransactions.length}</strong>, pominięto{" "}
                    <strong>{importStats.truncated}</strong> kolejnych. Podziel wyciąg na mniejsze części i
                    zaimportuj resztę osobno.
                  </span>
                </p>
              )}

              {/* 1. Pre-import Metrics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
                <div className="bg-surface border border-border p-3 rounded-xl flex flex-col justify-between">
                  <span className="text-[11px] font-semibold text-text-muted">Do zaimportowania</span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-lg font-black text-brand">{selectedTxIds.size + confirmedMatches.length}</span>
                    <span className="text-xs text-text-muted">/ {mappedTransactions.length}</span>
                  </div>
                </div>

                <div className={`border p-3 rounded-xl flex flex-col justify-between ${duplicateAnalysis.duplicateCount > 0 ? "bg-warning-subtle border-warning/30" : "bg-surface border-border"}`}>
                  <span className="text-[11px] font-semibold text-text-muted">Duplikaty</span>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className={`text-lg font-black ${duplicateAnalysis.duplicateCount > 0 ? "text-warning" : "text-text-muted"}`}>
                      {duplicateAnalysis.duplicateCount}
                    </span>
                    <span className="text-[10px] text-text-muted">w profilu</span>
                  </div>
                </div>

                <div className={`border p-3 rounded-xl flex flex-col justify-between ${rejectedRows.length > 0 ? "bg-danger-subtle border-danger/30" : "bg-surface border-border"}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-text-muted">Odrzucone</span>
                    {rejectedRows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowRejectedDetails(!showRejectedDetails)}
                        className="text-[10px] font-bold text-danger hover:underline flex items-center gap-0.5"
                      >
                        {showRejectedDetails ? "Ukryj" : "Szczegóły"}
                        {showRejectedDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className={`text-lg font-black ${rejectedRows.length > 0 ? "text-danger" : "text-text-muted"}`}>
                      {rejectedRows.length}
                    </span>
                    <span className="text-[10px] text-text-muted">błędnych</span>
                  </div>
                </div>

                <div className="bg-surface border border-border p-3 rounded-xl flex flex-col justify-between">
                  <span className="text-[11px] font-semibold text-text-muted flex items-center gap-1">
                    <Globe className="w-3 h-3 text-text-muted" /> Waluty
                  </span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(Object.entries(detectedCurrencies) as [SupportedCurrency, number][])
                      .filter(([_, count]) => count > 0)
                      .map(([curr, count]) => {
                        const isMismatch = curr !== (activeProfile?.currency || "PLN");
                        return (
                          <span
                            key={curr}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              isMismatch
                                ? "bg-warning-subtle text-warning border-warning/30"
                                : "bg-surface-2 text-text-main border-border"
                            }`}
                            title={isMismatch ? `Waluta inna niż waluta profilu (${activeProfile?.currency || "PLN"})` : "Waluta profilu"}
                          >
                            {curr}: {count}
                          </span>
                        );
                      })}
                  </div>
                </div>
              </div>

              {/* Currency Mismatch Notice */}
              {(Object.entries(detectedCurrencies) as [SupportedCurrency, number][]).some(([curr, count]) => count > 0 && curr !== (activeProfile?.currency || "PLN")) && (
                <div className="bg-warning-subtle px-3.5 py-2.5 rounded-xl border border-warning/20 flex items-start gap-2 text-xs text-text-main shrink-0">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-warning text-xs">Wykryto transakcje w innej walucie niż waluta profilu ({activeProfile?.currency || "PLN"})</p>
                    <p className="text-[11px] text-text-muted mt-0.5">Kwoty zostaną zapisane w ich walutach źródłowych bez automatycznego przeliczania kursów FX.</p>
                  </div>
                </div>
              )}

              {/* Rejection Details Drawer */}
              {showRejectedDetails && rejectedRows.length > 0 && (
                <div className="bg-danger-subtle p-3.5 rounded-xl border border-danger/20 text-xs shrink-0 max-h-40 overflow-y-auto custom-scrollbar">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-bold text-danger flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> Lista odrzuconych wierszy ({rejectedRows.length})
                    </h4>
                  </div>
                  <div className="space-y-1.5 font-mono text-[11px]">
                    {rejectedRows.map((rej, i) => (
                      <div key={i} className="bg-surface/80 p-2 rounded-lg border border-danger/10 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <span className="text-danger font-bold">Linia {rej.rowIndex}: {rej.reason}</span>
                        <span className="text-text-muted truncate max-w-xs">{rej.rawText}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Categorization notification banner */}
              {categorizedCountBanner !== null && (
                <div className={`p-2.5 rounded-xl text-xs flex items-center justify-between shrink-0 border ${
                  categorizedCountBanner > 0
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    : "bg-surface-2 border-border text-text-muted"
                }`}>
                  <span className="flex items-center gap-1.5 font-medium">
                    <Sparkles className="w-3.5 h-3.5 text-brand" />
                    {categorizedCountBanner > 0
                      ? `Dopasowano kategorie dla ${categorizedCountBanner} transakcji na podstawie reguł, historii i słownika.`
                      : "Wszystkie transakcje posiadają już przypisane kategorie."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCategorizedCountBanner(null)}
                    className="text-[10px] font-bold hover:underline cursor-pointer ml-2"
                  >
                    Zamknij
                  </button>
                </div>
              )}

              {mappedTransactions.length > 0 && duplicateAnalysis.duplicateCount === mappedTransactions.length && (
                <p className="text-xs text-text-main bg-warning-subtle border border-warning/30 p-2.5 rounded-xl flex items-start gap-2 shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                  <span>Wszystkie operacje z tego wyciągu wyglądają na już zapisane, więc żadna nie jest zaznaczona.</span>
                </p>
              )}

              {statement && (
                <p className="text-sm text-text-muted">
                  Format {statement.format}
                  {statement.accountEnding && (
                    <>
                      , rachunek kończący się na <strong className="text-text-main">{statement.accountEnding}</strong>
                    </>
                  )}
                  .
                </p>
              )}
              {statement?.balanceMismatch && (
                <p className="text-sm text-text-main bg-warning-subtle border border-warning/30 p-3 rounded-xl flex items-start gap-2 shrink-0">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  <span>Operacje z pliku nie sumują się do salda końcowego podanego przez bank. Plik może być niepełny, więc porównaj go z historią w banku.</span>
                </p>
              )}

              {hasManyAccounts && (
                <p className="text-sm text-text-main bg-warning-subtle border border-warning/30 p-3 rounded-xl flex items-start gap-2 shrink-0">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  <span>Ten plik zawiera operacje z {sourceAccounts.length} rachunków ({sourceAccounts.join(", ")}), a import zapisze wszystkie na jednym koncie. Aby salda się zgadzały, pobierz z banku osobny plik dla każdego rachunku.</span>
                </p>
              )}
              {goalTransferCount > 0 && (
                <p className="text-sm text-text-muted">
                  Przelewy na cele i z celów mBanku: {goalTransferCount}. Zapiszą się jako przelewy własne z kontem „{MBANK_GOALS_ACCOUNT}”, więc nie zmienią przychodów ani wydatków.
                </p>
              )}
              {balanceErrorCount > 0 && (
                <p className="text-sm text-text-main bg-warning-subtle border border-warning/30 p-3 rounded-xl flex items-start gap-2 shrink-0">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  <span>Miejsca, w których saldo w pliku nie zgadza się z kwotą operacji: {balanceErrorCount}. Porównaj oznaczone wiersze z wyciągiem przed zapisem.</span>
                </p>
              )}

              <ManualMatchQuestions matches={manualMatches} rows={mappedTransactions} onAnswer={answerManualMatches} />

              {statedAccount && toImport.length + confirmed.length > 0 && (
                <StatedBalanceQuestion
                  account={statedAccount}
                  currentBalance={activeProfile ? calculateAccountBalance(activeProfile, statedAccount) : 0}
                  balanceAfter={getBalanceAfterImport()}
                  currency={statedAccount.currency || profileCurrency}
                  balanceDate={balanceDate}
                  coveredCount={balanceDate ? toImport.filter((tx) => tx.isoDate <= balanceDate).length : 0}
                  onChange={(date) => setBalanceDates((dates) => ({ ...dates, [statedAccount.id]: date }))}
                />
              )}

              {/* 2. Selection Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="text-xs font-semibold text-text-muted hover:text-text-main px-2.5 py-1 rounded-lg hover:bg-surface-2 border border-border transition-colors flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-focus-ring"
                    id="btn-import-toggle-all"
                  >
                    {isAllSelected ? <CheckSquare className="w-3.5 h-3.5 text-brand" /> : <Square className="w-3.5 h-3.5" />}
                    {isAllSelected ? "Odznacz wszystkie" : "Zaznacz wszystkie"}
                  </button>

                  {uncategorizedCount > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoCategorizeRows}
                      className="text-xs font-semibold text-brand hover:text-brand px-2.5 py-1 rounded-lg bg-brand-subtle hover:bg-brand-subtle/80 border border-brand/20 transition-colors flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
                      id="btn-import-auto-categorize"
                      title="Dopasuj kategorie na podstawie reguł, historii i polskiego słownika"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-brand" /> Dopasuj kategorie ({uncategorizedCount})
                    </button>
                  )}

                  {duplicateAnalysis.duplicateCount > 0 && (
                    <button
                      type="button"
                      onClick={handleDeselectDuplicates}
                      className="text-xs font-semibold text-warning hover:text-warning px-2.5 py-1 rounded-lg bg-warning-subtle hover:bg-warning-subtle/80 border border-warning/20 transition-colors flex items-center gap-1 focus-visible:ring-2 focus-visible:ring-focus-ring"
                      id="btn-import-deselect-duplicates"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" /> Odznacz duplikaty ({duplicateAnalysis.duplicateCount})
                    </button>
                  )}
                </div>

                <div className="text-xs text-text-muted font-medium">
                  Zaznaczono: <strong className="text-text-main">{selectedTxIds.size}</strong> z {mappedTransactions.length}
                </div>
              </div>

              {/* 3. Transaction Preview Table with Row Checkboxes */}
              <div className="overflow-y-auto border border-border rounded-xl flex-1 max-h-[320px] custom-scrollbar min-h-0">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-surface border-b border-border font-bold text-text-muted sticky top-0 z-10">
                      <th className="py-2.5 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          id="chk-import-header-toggle"
                          checked={isAllSelected}
                          onChange={handleToggleSelectAll}
                          aria-label="Zaznacz lub odznacz wszystkie transakcje"
                          className="rounded border-border text-brand focus:ring-focus-ring cursor-pointer"
                        />
                      </th>
                      <th className="py-2.5 px-3">Opis</th>
                      <th className="hidden sm:table-cell py-2.5 px-3">Data</th>
                      <th className="py-2.5 px-3 text-right">Kwota</th>
                      <th className="py-2.5 px-3">Kategoria</th>
                      <th className="py-2.5 px-3">Rodzaj</th>
                      <th className="hidden md:table-cell py-2.5 px-3">Konto</th>
                      {mappedTransactions.some((t) => t.balanceAfter !== undefined) && (
                        <th className="py-2.5 px-3 text-right">Saldo po operacji</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-bg-base">
                    {duplicateAnalysis.enriched.map(({ tx, warning }, idx) => {
                      const isSelected = selectedTxIds.has(tx.id);
                      const importHint = importHintsById[tx.id];
                      const heldMatch = isHeldRow(tx.id) ? manualMatchByRowId.get(tx.id) : undefined;
                      return (
                        <tr
                          key={tx.id || idx}
                          onClick={() => handleToggleRow(tx.id)}
                          className={`transition-colors cursor-pointer select-none ${
                            warning || importHint
                              ? isSelected
                                ? "bg-warning-subtle hover:bg-warning-subtle/80"
                                : "bg-warning-subtle/40 opacity-70 hover:opacity-100"
                              : isSelected
                              ? "hover:bg-surface"
                              : "opacity-60 hover:opacity-100 bg-surface-2/30"
                          }`}
                        >
                          <td className="py-2 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              id={`chk-import-row-${idx}`}
                              checked={isSelected}
                              onChange={() => handleToggleRow(tx.id)}
                              disabled={heldMatch !== undefined}
                              aria-label={`Zaznacz transakcję ${tx.name}`}
                              className="rounded border-border text-brand focus:ring-focus-ring cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-text-main flex items-center gap-1.5 min-w-0">
                              {warning && (
                                <DelayedTooltip label={warning.reason}>
                                  <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
                                </DelayedTooltip>
                              )}
                              {importHint && (
                                <DelayedTooltip label={importHint.reason}>
                                  <AlertTriangle
                                    className="w-3.5 h-3.5 text-warning shrink-0"
                                    aria-label={importHint.kind === "credit-line" ? "Operacja na koncie kredytowym" : "Przelew własny"}
                                  />
                                </DelayedTooltip>
                              )}
                              <span className="truncate block max-w-[140px] sm:max-w-xs" title={tx.name}>
                                {tx.name}
                              </span>
                            </div>
                            {statement && tx.rawSource && (
                              <div className="truncate max-w-[140px] sm:max-w-xs text-text-muted" title={tx.rawSource}>{tx.rawSource}</div>
                            )}
                            {heldMatch && (
                              <div className="text-text-main">
                                {heldMatch.answer ? `Połączy się z wpisem „${heldMatch.entry.name}”` : "Czeka na odpowiedź powyżej"}
                              </div>
                            )}
                            <div className="text-text-muted sm:hidden">{tx.isoDate}</div>
                          </td>
                          <td className="hidden sm:table-cell py-2 px-3 text-text-muted whitespace-nowrap">{tx.isoDate}</td>
                          <td className={`py-2 px-3 text-right font-bold whitespace-nowrap ${tx.type === "income" ? "text-brand" : tx.type === "transfer" ? "text-text-muted" : "text-danger"}`}>
                            <span className="inline-flex items-center gap-1.5 justify-end">
                              {tx.validationStatus === "VALIDATION_ERROR" && (
                                <DelayedTooltip label="Błąd walidacji: niepoprawne lub uszkodzone dane rekordu">
                                  <AlertTriangle className="w-3.5 h-3.5 text-danger shrink-0" />
                                </DelayedTooltip>
                              )}
                              {transactionSign(tx.type)}{formatMoney(tx.amount, tx.currency || activeProfile?.currency || "PLN")}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            {heldMatch?.answer === "same" && heldMatch.entry.category !== FALLBACK_CATEGORY ? (
                              <span className="text-text-main">{heldMatch.entry.category}</span>
                            ) : tx.type === "transfer" ? (
                              <span className="text-text-muted">{tx.category}</span>
                            ) : (
                              <select
                                value={tx.category}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => handleRowCategoryChange(tx, e.target.value)}
                                aria-label={`Kategoria: ${tx.name}`}
                                className="min-h-[36px] w-36 cursor-pointer rounded-lg border border-border bg-surface px-2 text-sm text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring"
                              >
                                {/* Wyciąg może podać kategorię spoza listy Saldo. */}
                                {[...new Set([tx.category, ...categoriesForType(tx.type)])].map((category) => (
                                  <option key={category} value={category}>{category}</option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {tx.type === "transfer" ? (
                              <span className="text-text-muted">Przelew</span>
                            ) : (
                              <select
                                value={tx.type}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => handleRowTypeChange(tx, e.target.value as "expense" | "income")}
                                aria-label={`Rodzaj: ${tx.name}`}
                                className="min-h-[36px] cursor-pointer rounded-lg border border-border bg-surface px-2 text-sm text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring"
                              >
                                <option value="expense">Wydatek</option>
                                <option value="income">Przychód</option>
                              </select>
                            )}
                          </td>
                          <td className="hidden md:table-cell py-2 px-3 text-text-muted">{withImportAccount(tx).account || "—"}</td>
                          {mappedTransactions.some((t) => t.balanceAfter !== undefined) && (
                            <td className="py-2 px-3 text-right font-mono text-xs text-text-muted">
                              {tx.balanceAfter !== undefined ? (
                                <span className="inline-flex items-center gap-1 justify-end">
                                  {formatMoney(tx.balanceAfter, tx.currency || activeProfile?.currency || "PLN")}
                                  {tx.balanceContinuity === "BALANCE_CONTINUITY_ERROR" && (
                                    <DelayedTooltip label="Niespójność matematyczna salda w tym punkcie wyciągu">
                                      <AlertTriangle className="w-3 h-3 text-danger shrink-0" />
                                    </DelayedTooltip>
                                  )}
                                </span>
                              ) : (
                                <span className="text-text-muted/60" title="Brak salda (np. transakcja nierozliczona)">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* 4. Action Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border shrink-0">
                <button
                  type="button"
                  onClick={() => setStep(tab === "csv" && !statement ? 2 : 1)}
                  className="text-xs font-semibold text-text-muted hover:text-text-main px-3 py-2 rounded-xl hover:bg-surface-2 transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  &larr; Wróć i popraw
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="bg-surface border border-border text-text-main font-bold py-2.5 px-4 rounded-xl hover:bg-surface-2 active:scale-[0.98] transition-all text-xs focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    id="btn-confirm-import"
                    onClick={handleConfirmImport}
                    disabled={selectedTxIds.size + confirmedMatches.length === 0 || hasUnansweredMatch || isBalanceDateMissing || !importAccount}
                    className="bg-brand text-text-inverse font-bold py-2.5 px-6 rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all shadow-md text-xs disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    <Check className="w-4 h-4" />
                    <span>Zaimportuj wybrane ({selectedTxIds.size + confirmedMatches.length})</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
