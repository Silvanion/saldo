
import { getLocalDateIso } from "../utils";
import { useScrollLock } from "../hooks/useScrollLock";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { buildCalendarReminder } from "../services/localParsers";
import React, { useState, useEffect, useRef } from "react";
import { motion } from "motion/react";
import { Payment } from "../types";
import { Calendar, Clock, Bell, AlertCircle, Check, Loader2, X } from "lucide-react";
import { validateCalendarEventInput } from "../services/calendarValidation";
import { formatMoney } from "../utils/format";
import { shareOrDownloadBlob } from "../utils/csv";
import { buildIcsEvent, icsFileName } from "../services/icsExport";

interface CalendarReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  payment: Payment | null;
  onSaved?: (message: string) => void;
}

export function CalendarReminderModal({
  isOpen,
  onClose,
  payment,
  onSaved
}: CalendarReminderModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useScrollLock(isOpen);
  useFocusTrap(modalRef, isOpen, onClose);

  // Suggested event fields
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("10:00");
  const [isAllDay, setIsAllDay] = useState(false);
  const [recurrence, setRecurrence] = useState("none");
  const [reminders, setReminders] = useState<number[]>([1440, 120]); // default: 1 day, 2 hours

  // Status & loading
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Fetch suggestions when an existing payment is provided
  useEffect(() => {
    if (isOpen && payment) {
      fetchEventSuggestion(payment);
    } else if (isOpen) {
      // Clean up fields if opened without payment
      setSummary("");
      setDescription("");
      setEventDate(getLocalDateIso());
      setEventTime("10:00");
      setIsAllDay(false);
      setRecurrence("none");
      setReminders([1440, 120]);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isOpen, payment]);

  if (!isOpen || !payment) return null;

  // Treść przypomnienia powstaje lokalnie — natychmiast, offline i bez limitów zapytań.
  const fetchEventSuggestion = (p: Payment) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const draft = buildCalendarReminder(p, getLocalDateIso());

    setSummary(draft.summary);
    setDescription(draft.description);
    setEventDate(p.dueDate || getLocalDateIso());
    setEventTime(draft.suggestedTime.slice(0, 5));
    setReminders(draft.reminders);
  };

  const handleSubmitToCalendar = async () => {
    const validation = validateCalendarEventInput({
      summary,
      description,
      eventDate,
      eventTime,
      reminders,
      isAllDay
    });

    if (!validation.isValid) {
      setErrorMsg(validation.error || "Wprowadzono nieprawidłowe dane wydarzenia.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const ics = buildIcsEvent({
        summary,
        description,
        date: eventDate,
        time: eventTime,
        isAllDay,
        recurrence: recurrence === "monthly" || recurrence === "yearly" ? recurrence : "none",
        reminders,
        uid: payment.id
      });
      const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      const result = await shareOrDownloadBlob(blob, icsFileName(summary, eventDate), summary.trim());
      if (result.cancelled) return;
      const message = result.savedTo
        ? `Zapisano plik kalendarza: ${result.savedTo}. Otwórz go, aby dodać wydarzenie.`
        : "Plik kalendarza gotowy. Otwórz go, aby dodać wydarzenie do swojego kalendarza.";
      setSuccessMsg(message);
      onSaved?.(message);
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      console.error("Calendar file error:", err);
      setErrorMsg(err instanceof Error ? err.message : "Nie udało się przygotować pliku kalendarza.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleReminder = (mins: number) => {
    setReminders(prev => {
      if (prev.includes(mins)) {
        return prev.filter(m => m !== mins);
      }
      if (prev.length >= 5) {
        setErrorMsg("Możesz wybrać maksymalnie 5 powiadomień.");
        return prev;
      }
      setErrorMsg(null);
      return [...prev, mins].sort((a,b)=>b-a);
    });
  };

  const availableReminders = [
    { label: "W dniu wydarzenia", value: 0 },
    { label: "1 godzina przed", value: 60 },
    { label: "2 godziny przed", value: 120 },
    { label: "1 dzień przed", value: 1440 },
    { label: "2 dni przed", value: 2880 },
    { label: "1 tydzień przed", value: 10080 }
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 sm:p-6 backdrop-blur-xs"
    >
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="bg-bg-base/95 backdrop-blur-2xl border border-border/70 rounded-xl w-full max-w-lg shadow-lg overflow-hidden flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-modal-title"
       ref={modalRef}>
        {/* Header */}
        <div className="shrink-0 px-6 py-5 border-b border-border/70 flex items-center justify-between bg-bg-base/95 backdrop-blur-2xl relative z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-surface-2 text-text-muted flex items-center justify-center shadow-xs border border-border/70 shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="calendar-modal-title" className="text-lg font-bold text-text-main leading-tight truncate" title="Przypomnienie w Kalendarzu">Przypomnienie w Kalendarzu</h2>
              <p className="text-xs text-text-muted font-medium truncate" title="Zarządzaj terminami łatwo">Zarządzaj terminami łatwo</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            aria-label="Zamknij"
            className="text-text-muted hover:text-text-main hover:bg-surface-2 p-2 rounded-xl transition cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
            id="btn-close-calendar-modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 p-6 overflow-y-auto custom-scrollbar bg-surface/50 space-y-6">
            <div className="space-y-6">
              
              {(
                <div className="space-y-4 p-5 bg-bg-base/95 backdrop-blur-2xl border border-border rounded-2xl shadow-sm animate-fade-in relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-brand"></div>
                  <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-brand" />
                      <span className="text-xs font-medium text-text-muted">Szczegóły przypomnienia w Kalendarzu</span>
                    </div>
                  </div>

                  {/* Event Summary */}
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1.5">Tytuł wydarzenia</label>
                    <input
                      required
                      type="text"
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface p-2.5 text-sm font-bold text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring transition"
                      id="input-event-summary"
                    />
                  </div>

                  {/* Event Description */}
                  <div>
                    <label className="block text-xs font-medium text-text-muted mb-1.5">Opis</label>
                    <textarea
                      required
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface p-2.5 text-xs text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring transition leading-relaxed"
                      id="input-event-description"
                    />
                  </div>

                  {/* Date & Time */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-text-muted mb-1.5">Data</label>
                      <div className="relative">
                        <Calendar className="w-4 h-4 text-brand absolute left-3 top-2.5" />
                        <input
                          required
                          type="date"
                          value={eventDate}
                          onChange={(e) => setEventDate(e.target.value)}
                          className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-3 text-sm font-bold text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring transition cursor-pointer"
                          id="input-event-date"
                        />
                      </div>
                    </div>
                    {!isAllDay && (
                      <div>
                        <label className="block text-xs font-medium text-text-muted mb-1.5">Godzina</label>
                        <div className="relative">
                          <Clock className="w-4 h-4 text-brand absolute left-3 top-2.5" />
                          <input
                            required
                            type="time"
                            value={eventTime}
                            onChange={(e) => setEventTime(e.target.value)}
                            className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-3 text-sm font-bold text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring transition cursor-pointer"
                            id="input-event-time"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* All Day & Recurrence */}
                  <div className="flex items-center gap-4 bg-surface p-4 rounded-xl border border-border/70">
                    <label className="flex items-center gap-2 cursor-pointer group flex-1">
                      <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${isAllDay ? 'bg-brand border-brand text-text-inverse' : 'border-border/70 bg-surface-2 group-hover:border-brand/50'}`}>
                        {isAllDay && <Check className="w-3.5 h-3.5" />}
                      </div>
                      <input 
                        type="checkbox" 
                        checked={isAllDay} 
                        onChange={(e) => setIsAllDay(e.target.checked)} 
                        className="hidden" 
                      />
                      <span className="text-xs font-medium text-text-main group-hover:text-brand transition-colors">Całodniowe</span>
                    </label>
                    <div className="w-px h-6 bg-border/70"></div>
                    <div className="flex-1 flex items-center gap-2">
                       <span className="text-xs font-medium text-text-muted shrink-0">Powtarzaj:</span>
                       <select
                          value={recurrence}
                          onChange={(e) => setRecurrence(e.target.value)}
                          className="w-full bg-surface-2 border border-border/70 rounded-xl px-2.5 py-2 text-xs text-text-main outline-none focus:border-brand"
                       >
                         <option value="none">Nigdy</option>
                         <option value="monthly">Co miesiąc</option>
                         <option value="yearly">Co rok</option>
                       </select>
                    </div>
                  </div>

                  {/* Reminders Toggles */}
                  <div className="pt-2 border-t border-border">
                    <label className="block text-xs font-medium text-text-muted mb-2 flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5" />
                      Powiadomienia w Kalendarzu
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {availableReminders.map((rem) => {
                        const isSelected = reminders.includes(rem.value);
                        return (
                          <button
                            key={rem.value}
                            type="button"
                            onClick={() => toggleReminder(rem.value)}
                            className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition-all focus-visible:ring-2 focus-visible:ring-focus-ring ${
                              isSelected
                                ? "bg-brand text-text-inverse border-brand shadow-sm scale-105"
                                : "bg-surface text-text-muted border-border hover:bg-surface-2"
                            }`}
                          >
                            {rem.label} {isSelected && "✓"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Error / Success feedback inside modal */}
              {errorMsg && (
                <div className="p-3.5 bg-danger-subtle border border-danger/20 rounded-xl text-danger text-xs flex gap-2">
                  <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              
              {successMsg && (
                <div className="p-4 bg-brand-subtle border border-brand/20 rounded-xl text-brand text-xs flex gap-3">
                  <div className="w-5 h-5 rounded-full bg-brand/10 text-brand flex items-center justify-center font-bold shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <span>{successMsg}</span>
                </div>
              )}
            </div>
        </div>

        {/* Bottom Actions - extracted to footer */}
        {(
          <div className="shrink-0 flex items-center gap-3 p-6 pt-4 border-t border-border bg-bg-base/95 backdrop-blur-2xl rounded-b-3xl">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl bg-surface border border-border py-3 text-xs font-bold text-text-main hover:bg-surface-2 transition cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-cancel-calendar"
            >
              Anuluj
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmitToCalendar}
              className="flex-2 rounded-xl bg-brand border border-brand hover:bg-brand-hover py-3 text-xs font-bold text-text-inverse shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-confirm-calendar"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span className="truncate">Przygotowywanie...</span>
                </>
              ) : (
                <>
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span className="truncate">Pobierz plik do kalendarza (.ics)</span>
                </>
              )}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

