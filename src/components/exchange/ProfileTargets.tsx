import type { Dispatch, SetStateAction } from "react";
import type { Profile } from "../../types";
import { countEntries } from "../../utils/format";
import { fieldClass, labelClass } from "../settings/settingsUi";

/** Domyślne przypisanie profili: to samo id, ta sama nazwa albo jedyny profil. "" = trzeba wybrać. */
export function matchProfiles(sources: Profile[], options: Profile[]): Record<string, string> {
  return Object.fromEntries(sources.map((profile) => {
    const match = options.find((item) => item.id === profile.id)
      ?? options.find((item) => item.name.trim().toLowerCase() === profile.name.trim().toLowerCase())
      ?? (options.length === 1 ? options[0] : undefined);
    return [profile.id, match?.id ?? ""];
  }));
}

interface ProfileTargetsProps {
  sources: Profile[];
  options: Profile[];
  targets: Record<string, string>;
  onChange: Dispatch<SetStateAction<Record<string, string>>>;
  skipLabel: string;
  showCounts?: boolean;
}

/** Do których profili trafią wpisy z urządzenia, którego plan zostanie zastąpiony. */
export function ProfileTargets({ sources, options, targets, onChange, skipLabel, showCounts = true }: ProfileTargetsProps) {
  return sources.map((profile) => (
    <label key={profile.id} className="block text-left">
      <span className={labelClass}>{profile.name}{showCounts && ` (${countEntries(profile.transactions.length)})`}</span>
      <select value={targets[profile.id] ?? ""} onChange={(e) => onChange((current) => ({ ...current, [profile.id]: e.target.value }))} className={fieldClass}>
        <option value="">{skipLabel}</option>
        {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  ));
}
