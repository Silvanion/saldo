import React, { useMemo } from "react";
import { Profile, SupportedCurrency } from "../../types";
import { calculateNetWorthSummary } from "../../services/netWorthCalculations";
import { formatMoney } from "../../utils";
import { WidgetCard } from "./WidgetCard";

export interface NetWorthWidgetProps {
  profile: Profile;
  currency?: SupportedCurrency;
  onOpenNetWorthModal?: () => void;
}

export function NetWorthWidget({ profile, currency = "PLN", onOpenNetWorthModal }: NetWorthWidgetProps) {
  const summary = useMemo(() => calculateNetWorthSummary(profile), [profile]);
  const cur = profile.currency || currency;

  const totalAssets = summary.assets.totalAssets;
  const totalLiabilities = summary.liabilities.totalLiabilities;
  const totalGross = totalAssets + totalLiabilities;
  const assetsPercent = totalGross > 0 ? Math.round((totalAssets / totalGross) * 100) : 100;
  const change = summary.momChange;

  const rows = [
    { label: "Aktywa", value: formatMoney(totalAssets, cur) },
    { label: "Zobowiązania", value: formatMoney(totalLiabilities, cur) },
    { label: "Zobowiązania do aktywów", value: `${formatDecimal(summary.debtToAssetsRatio)}%` },
    {
      label: "Poduszka finansowa",
      value: summary.liquidRunwayMonths >= 99 ? "Bez limitu" : `${formatDecimal(summary.liquidRunwayMonths)} mies.`,
    },
  ];

  return (
    <WidgetCard
      id="dashboard-net-worth-widget"
      title="Majątek netto"
      linkLabel="Szczegóły"
      linkAriaLabel="Otwórz szczegóły majątku netto"
      linkId="btn-open-net-worth-modal"
      onLinkClick={onOpenNetWorthModal}
    >
      <div className="border-t border-border pt-4" data-testid="net-worth-widget">
        <div className="flex items-baseline gap-x-3 gap-y-1 flex-wrap">
          <span
            className={`text-3xl font-semibold tracking-tight tabular-nums ${summary.netWorth >= 0 ? "text-text-main" : "text-danger"}`}
            data-testid="net-worth-value"
          >
            {formatMoney(summary.netWorth, cur)}
          </span>
          {change.absolute !== 0 && (
            <span className={`text-sm font-medium ${change.absolute > 0 ? "text-success" : "text-danger"}`}>
              {change.absolute > 0 ? "+" : ""}
              {formatDecimal(change.percentage)}% od zeszłego miesiąca
            </span>
          )}
        </div>

        <div className="h-2.5 w-full rounded-full overflow-hidden flex gap-0.5 mt-4" aria-hidden="true">
          <div className="bg-brand" style={{ width: `${assetsPercent}%` }} />
          <div className="bg-danger flex-1" />
        </div>

        <dl className="mt-3 divide-y divide-border">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="text-sm text-text-muted">{row.label}</dt>
              <dd className="font-semibold text-text-main tabular-nums whitespace-nowrap">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </WidgetCard>
  );
}

function formatDecimal(value: number) {
  return value.toLocaleString("pl-PL", { maximumFractionDigits: 1 });
}
