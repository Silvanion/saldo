import type { DebtItem, OwnedAsset, OwnedAssetType, Profile, SupportedCurrency } from "../types";

export const OWNED_ASSET_LABELS: Record<OwnedAssetType, string> = {
  property: "Nieruchomość",
  vehicle: "Pojazd",
  other: "Inna rzecz"
};

export interface OwnedAssetRow {
  id: string;
  name: string;
  type: OwnedAssetType;
  value: number;
  currency: SupportedCurrency;
  valueDate?: string;
  /** Wpis z listy majątku. Brak = wartość pochodzi z pola nieruchomości w kredycie. */
  asset?: OwnedAsset;
  debt?: DebtItem;
}

/**
 * Rzeczy liczone do majątku: wpisy z listy oraz nieruchomości podane przy czynnych kredytach.
 * Wpis powiązany z kredytem zastępuje wartość z kredytu, żeby jedno mieszkanie nie liczyło się dwa razy.
 */
export function listOwnedAssets(profile: Profile): OwnedAssetRow[] {
  const assets = profile.ownedAssets || [];
  const debts = Array.isArray(profile.debts) ? profile.debts : [];
  const linkedDebtIds = new Set(assets.map((asset) => asset.debtId).filter(Boolean));

  return [
    ...assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      type: asset.type,
      value: Number(asset.value) || 0,
      currency: asset.currency || profile.currency,
      valueDate: asset.valueDate,
      asset,
      debt: debts.find((debt) => debt.id === asset.debtId)
    })),
    ...debts
      .filter((debt) => debt.status !== "closed" && Number(debt.propertyValue) > 0 && !linkedDebtIds.has(debt.id))
      .map((debt) => ({
        id: `debt-${debt.id}`,
        name: "Nieruchomość z kredytu",
        type: "property" as const,
        value: Number(debt.propertyValue) || 0,
        currency: debt.currency || profile.currency,
        debt
      }))
  ];
}
