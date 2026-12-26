import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Profile, SupportedCurrency } from "../../types";
import { AvatarPicker } from "../avatar/AvatarPicker";
import { ModernAvatar } from "../avatar/ModernAvatar";
import { ConfirmModal } from "../ConfirmModal";
import { SettingsCard, fieldClass, iconButtonClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";
import { DEFAULT_AVATAR_ICON, DEFAULT_AVATAR_COLOR } from "../../constants/avatars";

interface SettingsProfileSectionProps {
  profiles: Profile[];
  activeProfileId: string | null;
  onSelectProfile: (profileId: string) => void;
  onUpdateProfile: (
    profileId: string,
    data: {
      name: string;
      kind: "personal" | "shared";
      partnerName: string;
      avatar: string;
      color: string;
      currency: SupportedCurrency;
    }
  ) => void;
  onDeleteProfile: (profileId: string) => void;
  onOpenProfileModal: () => void;
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
}

export function SettingsProfileSection({
  profiles,
  activeProfileId,
  onSelectProfile,
  onUpdateProfile,
  onDeleteProfile,
  onOpenProfileModal,
  showToast
}: SettingsProfileSectionProps) {
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [editProfileData, setEditProfileData] = useState<{
    name: string;
    kind: "personal" | "shared";
    partnerName: string;
    avatar: string;
    color: string;
    currency: SupportedCurrency;
  } | null>(null);
  const [profileToDelete, setProfileToDelete] = useState<string | null>(null);

  const startEditingProfile = (profile: Profile) => {
    setEditingProfileId(profile.id);
    setEditProfileData({
      name: profile.name,
      kind: profile.kind,
      partnerName: profile.partnerName || "",
      avatar: profile.avatar || DEFAULT_AVATAR_ICON,
      color: profile.color || DEFAULT_AVATAR_COLOR,
      currency: profile.currency || "PLN"
    });
  };

  const cancelEditingProfile = () => {
    setEditingProfileId(null);
    setEditProfileData(null);
  };

  const handleSaveEditedProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfileId || !editProfileData) return;
    if (!editProfileData.name.trim()) return;
    if (editProfileData.kind === "shared" && !editProfileData.partnerName.trim()) {
      showToast("Proszę podać imię partnera dla profilu wspólnego.", "error");
      return;
    }

    onUpdateProfile(editingProfileId, {
      name: editProfileData.name.trim(),
      kind: editProfileData.kind,
      partnerName: editProfileData.kind === "shared" ? editProfileData.partnerName.trim() : "",
      avatar: editProfileData.avatar,
      color: editProfileData.color,
      currency: editProfileData.currency
    });
    setEditingProfileId(null);
    setEditProfileData(null);
  };

  const profileToDeleteName = profiles.find((p) => p.id === profileToDelete)?.name;

  return (
    <>
      <SettingsCard
        id="settings-profiles-card"
        title="Profile"
        description="Każdy profil ma osobne konta, wpisy, budżet i cele. Osobno możesz prowadzić na przykład budżet własny i domowy."
        action={
          <button type="button" onClick={onOpenProfileModal} id="btn-add-profile-settings" className={secondaryButtonClass}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nowy profil
          </button>
        }
      >
        <ul className="divide-y divide-border/60" id="profiles-grid">
          {profiles.map((p) => {
            const isActive = p.id === activeProfileId;
            const isShared = p.kind === "shared";
            const isEditing = editingProfileId === p.id;

            if (isEditing && editProfileData) {
              return (
                <li key={p.id} className="py-4">
                  <h4 className="mb-4 text-base font-semibold text-text-main">Edycja: {p.name}</h4>
                  <form onSubmit={handleSaveEditedProfile} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block">
                          <span className={labelClass}>Nazwa profilu</span>
                          <input
                            type="text"
                            value={editProfileData.name}
                            onChange={(e) => setEditProfileData(prev => prev ? { ...prev, name: e.target.value } : null)}
                            className={fieldClass}
                            required
                          />
                        </label>
                      </div>

                      <AvatarPicker
                        label="Ikona profilu"
                        iconId={editProfileData.avatar}
                        colorId={editProfileData.color}
                        onChange={(iconId, colorId) => setEditProfileData(prev => prev ? { ...prev, avatar: iconId, color: colorId } : null)}
                      />
                    </div>

                    <div>
                      <label className="block">
                        <span className={labelClass}>Rodzaj profilu</span>
                        <select
                          value={editProfileData.kind}
                          onChange={(e) => setEditProfileData(prev => prev ? { ...prev, kind: e.target.value as "personal" | "shared" } : null)}
                          className={fieldClass}
                        >
                          <option value="personal">Osobisty</option>
                          <option value="shared">Wspólny, z partnerem</option>
                        </select>
                      </label>
                    </div>

                    <div>
                      <label className="block">
                        <span className={labelClass}>Waluta</span>
                        <select
                          value={editProfileData.currency}
                          onChange={(e) => setEditProfileData(prev => prev ? { ...prev, currency: e.target.value as SupportedCurrency } : null)}
                          className={fieldClass}
                        >
                          <option value="PLN">PLN (Polski Złoty)</option>
                          <option value="EUR">EUR (Euro)</option>
                          <option value="USD">USD (Dolar amerykański)</option>
                          <option value="GBP">GBP (Funt brytyjski)</option>
                          <option value="CHF">CHF (Frank szwajcarski)</option>
                        </select>
                      </label>
                      {editProfileData.currency !== (p.currency || "PLN") && (
                        <p className="mt-1.5 text-sm text-text-muted" role="status">
                          Limity budżetu zostaną przeliczone po zapisanym kursie NBP. Transakcje, konta, cele i kredyty zachowają swoje waluty, a sumy pokażemy w {editProfileData.currency}.
                        </p>
                      )}
                    </div>

                    {editProfileData.kind === "shared" && (
                      <div>
                        <label className="block">
                          <span className={labelClass}>Imię partnera</span>
                          <input
                            type="text"
                            value={editProfileData.partnerName}
                            onChange={(e) => setEditProfileData(prev => prev ? { ...prev, partnerName: e.target.value } : null)}
                            className={fieldClass}
                            placeholder="np. Anna"
                            required
                            pattern=".*\S+.*"
                            title="Imię partnera nie może składać się z samych spacji"
                          />
                        </label>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-border/30">
                      <button
                        type="button"
                        onClick={cancelEditingProfile}
                        className={secondaryButtonClass}
                      >
                        Anuluj
                      </button>
                      <button
                        type="submit"
                        disabled={
                          editProfileData.name === p.name &&
                          editProfileData.kind === p.kind &&
                          editProfileData.partnerName === (p.partnerName || "") &&
                          editProfileData.avatar === (p.avatar || DEFAULT_AVATAR_ICON) &&
                          editProfileData.color === (p.color || DEFAULT_AVATAR_COLOR) &&
                          editProfileData.currency === (p.currency || "PLN")
                        }
                        className={primaryButtonClass}
                      >
                        Zapisz zmiany
                      </button>
                    </div>
                  </form>
                </li>
              );
            }

            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <ModernAvatar iconId={p.avatar} colorId={p.color} size="md" className="border border-border/70" />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="flex flex-wrap items-center gap-2 text-base font-medium text-text-main">
                    <span className="min-w-0 break-words">{p.name}</span>
                    {isActive && <span className="rounded-full bg-brand-subtle px-2 py-0.5 text-sm font-medium text-brand">Otwarty</span>}
                  </p>
                  <p className="text-sm text-text-muted">
                    {isShared ? `Wspólny, ${p.partnerName || "z partnerem"}` : "Osobisty"} · {p.currency || "PLN"}
                  </p>
                </div>
                <div className="ml-auto flex items-center">
                  {!isActive && (
                    <button type="button" onClick={() => onSelectProfile(p.id)} className={`${secondaryButtonClass} mr-1`} id={`btn-select-profile-${p.id}`}>
                      Otwórz
                    </button>
                  )}
                  <button type="button" onClick={() => startEditingProfile(p)} className={iconButtonClass} title="Edytuj profil" aria-label={`Edytuj profil ${p.name}`}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setProfileToDelete(p.id)}
                    disabled={profiles.length <= 1}
                    className={iconButtonClass}
                    title={profiles.length <= 1 ? "Nie możesz usunąć jedynego profilu" : "Usuń profil"}
                    aria-label={`Usuń profil ${p.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </SettingsCard>

      <ConfirmModal
        isOpen={profileToDelete !== null}
        onClose={() => setProfileToDelete(null)}
        payload={
          profileToDelete
            ? {
                title: `Usunąć profil „${profileToDeleteName}”?`,
                message: "Znikną wszystkie jego konta, wpisy, cele i płatności. Bez zapisanej kopii nie da się ich odzyskać.",
                confirmLabel: "Usuń profil",
                cancelLabel: "Anuluj",
                tone: "danger",
                onConfirm: () => {
                  onDeleteProfile(profileToDelete);
                  setProfileToDelete(null);
                }
              }
            : null
        }
      />
    </>
  );
}
