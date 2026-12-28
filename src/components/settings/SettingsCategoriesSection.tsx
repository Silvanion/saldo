import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { CustomCategory, Profile } from "../../types";
import { categoryNameError } from "../../services/customCategories";
import { getActiveWordRules } from "../../services/smartRules";
import { countEntries } from "../../utils/format";
import { generateEntityId } from "../../utils/id";
import { ConfirmModal } from "../ConfirmModal";
import { SettingsCard, fieldClass, iconButtonClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";

const ICONS = [
  "🍽️", "☕", "🐾", "👶", "🎓", "✈️", "👕", "💄", "🏋️", "🎮", "📚", "🎁",
  "💻", "📱", "🛠️", "🪴", "🏥", "💊", "⛽", "🚲", "🧾", "🙏", "💼", "🏷️"
];

const EMPTY: Omit<CustomCategory, "id"> = { name: "", icon: ICONS[0], type: "expense" };

interface SettingsCategoriesSectionProps {
  profile: Profile;
  onSaveCategories: (categories: CustomCategory[]) => void;
}

export function SettingsCategoriesSection({ profile, onSaveCategories }: SettingsCategoriesSectionProps) {
  const categories = profile.customCategories || [];
  /** null = formularz zamknięty, id puste = nowa kategoria. */
  const [draft, setDraft] = useState<CustomCategory | null>(null);
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState<CustomCategory | null>(null);

  const open = (category: CustomCategory) => {
    setDraft(category);
    setError("");
  };
  const update = (patch: Partial<CustomCategory>) => setDraft((current) => current && { ...current, ...patch });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const nameError = categoryNameError(categories, draft.name, draft.id);
    if (nameError) {
      setError(nameError);
      return;
    }
    const saved = { ...draft, name: draft.name.trim(), id: draft.id || generateEntityId("category") };
    onSaveCategories(draft.id ? categories.map((category) => (category.id === draft.id ? saved : category)) : [...categories, saved]);
    setDraft(null);
  };

  const describeDelete = ({ name }: CustomCategory) => {
    const entries = profile.transactions.filter((tx) => tx.category === name).length;
    const extras = [
      profile.budgets[name] > 0 && "limit",
      getActiveWordRules(profile).some((rule) => rule.category === name) && "reguły"
    ].filter(Boolean);
    return [
      "Zniknie z list wyboru.",
      extras.length > 0 && `Usuniemy też jej ${extras.join(" i ")}.`,
      entries > 0 && `Zapisane wpisy (${entries}) zachowają tę kategorię.`
    ].filter(Boolean).join(" ");
  };

  const form = draft && (
    <form onSubmit={save} id="category-form" className="space-y-4 rounded-xl border border-border/70 bg-surface-2/50 p-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={labelClass}>Nazwa</span>
          <input id="input-category-name" required autoFocus maxLength={40} value={draft.name} onChange={(e) => update({ name: e.target.value })} placeholder="np. Restauracje" className={fieldClass} />
        </label>
        {!draft.id && (
          <label className="block">
            <span className={labelClass}>Rodzaj</span>
            <select id="select-category-type" value={draft.type} onChange={(e) => update({ type: e.target.value as CustomCategory["type"] })} className={fieldClass}>
              <option value="expense">Wydatek</option>
              <option value="income">Przychód</option>
            </select>
          </label>
        )}
      </div>
      <fieldset>
        <legend className={labelClass}>Ikona</legend>
        <div className="flex flex-wrap gap-1">
          {ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              aria-label={`Ikona ${icon}`}
              aria-pressed={draft.icon === icon}
              onClick={() => update({ icon })}
              className={`h-11 w-11 cursor-pointer rounded-xl border text-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                draft.icon === icon ? "border-brand bg-brand-subtle" : "border-transparent hover:bg-surface-2"
              }`}
            >
              {icon}
            </button>
          ))}
        </div>
      </fieldset>
      {draft.type === "expense" && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text-main">
          <input id="checkbox-category-need" type="checkbox" checked={Boolean(draft.isNeed)} onChange={(e) => update({ isNeed: e.target.checked })} className="h-5 w-5 shrink-0 accent-brand" />
          To wydatek konieczny (liczy się do „Potrzeb” w podziale 50/30/20)
        </label>
      )}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" id="btn-save-category" className={primaryButtonClass}>Zapisz</button>
        <button type="button" onClick={() => setDraft(null)} className={secondaryButtonClass}>Anuluj</button>
      </div>
    </form>
  );

  return (
    <SettingsCard
      id="settings-categories-card"
      title="Własne kategorie"
      description="Pojawią się obok wbudowanych przy wpisach, imporcie, limitach, regułach i w raportach."
      action={
        !draft && (
          <button type="button" id="btn-add-category" onClick={() => open({ ...EMPTY, id: "" })} className={secondaryButtonClass}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Dodaj kategorię
          </button>
        )
      }
    >
      {draft && !draft.id && form}
      {categories.length === 0 && !draft && (
        <p className="text-sm text-text-muted">Nie masz jeszcze własnych kategorii. Możesz na przykład oddzielić restauracje od rozrywki.</p>
      )}
      {categories.length > 0 && (
        <ul className="divide-y divide-border/60">
          {categories.map((category) => (
            <li key={category.id} className="py-1">
              {draft?.id === category.id ? (
                form
              ) : (
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="text-xl">{category.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-base font-medium text-text-main">{category.name}</p>
                    <p className="text-sm text-text-muted">
                      {category.type === "income" ? "przychód" : category.isNeed ? "wydatek konieczny" : "wydatek"} ·{" "}
                      {countEntries(profile.transactions.filter((tx) => tx.category === category.name).length)}
                    </p>
                  </div>
                  <button type="button" onClick={() => open(category)} aria-label={`Edytuj kategorię ${category.name}`} className={iconButtonClass}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setToDelete(category)} aria-label={`Usuń kategorię ${category.name}`} className={iconButtonClass}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        payload={
          toDelete && {
            title: `Usunąć kategorię „${toDelete.name}”?`,
            message: describeDelete(toDelete),
            confirmLabel: "Usuń kategorię",
            cancelLabel: "Anuluj",
            tone: "danger",
            onConfirm: () => onSaveCategories(categories.filter((category) => category.id !== toDelete.id))
          }
        }
      />
    </SettingsCard>
  );
}
