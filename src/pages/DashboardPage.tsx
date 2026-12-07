import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Minus,
} from 'lucide-react';
import {
  CircularProgressRing,
  DonutChart,
  MonthlyCostsBarChart,
  MonthlyGenerationLineChart,
  MonthlyPoint,
} from '../components/Charts.tsx';
import { NavPage, WorkspaceData } from '../types/wastetrack.ts';

interface DashboardPageProps {
  data: WorkspaceData;
  selectedSiteId: number | 'all';
  selectedYear: string;
  selectedMonth: string; // 'all' or '01'..'12'
  onSiteChange: (siteId: number | 'all') => void;
  onYearChange: (year: string) => void;
  onMonthChange: (month: string) => void;
  onNavigate: (page: NavPage) => void;
  onAddWaste: () => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TREATMENT_COLORS: Record<string, string> = {
  Recycling: '#16A34A',
  Reuse: '#0D9488',
  Regeneration: '#176B50',
  'Energy Recovery': '#3B82F6',
  Incineration: '#F59E0B',
  'Controlled Landfill': '#E65B50',
  Other: '#64748B',
};

function computeDelta(current: number, previous: number): {
  pctText: string;
  direction: 'up' | 'down' | 'flat';
} {
  if (previous === 0 && current === 0) return { pctText: '0.0% vs prior', direction: 'flat' };
  if (previous === 0) return { pctText: 'New activity vs prior', direction: 'up' };
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pct) < 0.1) return { pctText: '0.0% vs prior', direction: 'flat' };
  return {
    pctText: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}% vs prior`,
    direction: pct > 0 ? 'up' : 'down',
  };
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  data,
  selectedSiteId,
  selectedYear,
  selectedMonth,
  onSiteChange,
  onYearChange,
  onMonthChange,
  onNavigate,
  onAddWaste,
}) => {
  const availableYears = useMemo(() => {
    const yrs = new Set<string>(['2026', '2025']);
    data.wasteRecords.forEach((w) => {
      if (w.generationDate?.length >= 4) yrs.add(w.generationDate.slice(0, 4));
    });
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [data.wasteRecords]);

  const { prevYear, prevMonth } = useMemo(() => {
    if (selectedMonth === 'all') {
      return { prevYear: String(Number(selectedYear) - 1), prevMonth: 'all' };
    }
    const mNum = Number(selectedMonth);
    if (mNum === 1) {
      return { prevYear: String(Number(selectedYear) - 1), prevMonth: '12' };
    }
    return { prevYear: selectedYear, prevMonth: String(mNum - 1).padStart(2, '0') };
  }, [selectedYear, selectedMonth]);

  const matchesPeriod = (dateStr: string, yr: string, mo: string) => {
    if (!dateStr) return false;
    if (!dateStr.startsWith(yr)) return false;
    if (mo !== 'all' && dateStr.slice(5, 7) !== mo) return false;
    return true;
  };

  const matchesSite = (siteId: number) =>
    selectedSiteId === 'all' || siteId === selectedSiteId;

  const currentWaste = useMemo(
    () =>
      data.wasteRecords.filter(
        (w) => matchesSite(w.siteId) && matchesPeriod(w.generationDate, selectedYear, selectedMonth)
      ),
    [data.wasteRecords, selectedSiteId, selectedYear, selectedMonth]
  );

  const previousWaste = useMemo(
    () =>
      data.wasteRecords.filter(
        (w) => matchesSite(w.siteId) && matchesPeriod(w.generationDate, prevYear, prevMonth)
      ),
    [data.wasteRecords, selectedSiteId, prevYear, prevMonth]
  );

  const currentTreatments = useMemo(
    () =>
      data.treatments.filter(
        (t) => matchesSite(t.siteId) && matchesPeriod(t.treatmentDate, selectedYear, selectedMonth)
      ),
    [data.treatments, selectedSiteId, selectedYear, selectedMonth]
  );

  const previousTreatments = useMemo(
    () =>
      data.treatments.filter(
        (t) => matchesSite(t.siteId) && matchesPeriod(t.treatmentDate, prevYear, prevMonth)
      ),
    [data.treatments, selectedSiteId, prevYear, prevMonth]
  );

  // KPIs
  const hazTonnes = currentWaste
    .filter((w) => w.classification === 'Hazardous')
    .reduce((sum, w) => sum + w.quantityTonnes, 0);
  const prevHazTonnes = previousWaste
    .filter((w) => w.classification === 'Hazardous')
    .reduce((sum, w) => sum + w.quantityTonnes, 0);

  const nonHazTonnes = currentWaste
    .filter((w) => w.classification === 'Non-Hazardous')
    .reduce((sum, w) => sum + w.quantityTonnes, 0);
  const prevNonHazTonnes = previousWaste
    .filter((w) => w.classification === 'Non-Hazardous')
    .reduce((sum, w) => sum + w.quantityTonnes, 0);

  const recycledTonnes = currentTreatments
    .filter((t) => ['Recycling', 'Reuse', 'Regeneration'].includes(t.treatmentType))
    .reduce((sum, t) => sum + t.quantityTonnes, 0);
  const prevRecycledTonnes = previousTreatments
    .filter((t) => ['Recycling', 'Reuse', 'Regeneration'].includes(t.treatmentType))
    .reduce((sum, t) => sum + t.quantityTonnes, 0);

  const expensesEur = currentTreatments.reduce(
    (sum, t) => sum + t.treatmentCost + t.transportCost,
    0
  );
  const prevExpensesEur = previousTreatments.reduce(
    (sum, t) => sum + t.treatmentCost + t.transportCost,
    0
  );

  const revenueEur = currentTreatments.reduce((sum, t) => sum + t.salesRevenue, 0);
  const prevRevenueEur = previousTreatments.reduce((sum, t) => sum + t.salesRevenue, 0);

  const openAlerts = useMemo(
    () =>
      data.alerts.filter(
        (a) =>
          a.status !== 'Resolved' &&
          (selectedSiteId === 'all' || a.siteId === null || a.siteId === selectedSiteId)
      ),
    [data.alerts, selectedSiteId]
  );

  // Monthly 12-month series for selected year & site
  const monthlySeries: MonthlyPoint[] = useMemo(() => {
    return MONTH_NAMES.map((label, idx) => {
      const mStr = String(idx + 1).padStart(2, '0');
      const mWaste = data.wasteRecords.filter(
        (w) => matchesSite(w.siteId) && matchesPeriod(w.generationDate, selectedYear, mStr)
      );
      const mTreat = data.treatments.filter(
        (t) => matchesSite(t.siteId) && matchesPeriod(t.treatmentDate, selectedYear, mStr)
      );
      return {
        month: label,
        hazardous: mWaste
          .filter((w) => w.classification === 'Hazardous')
          .reduce((s, w) => s + w.quantityTonnes, 0),
        nonHazardous: mWaste
          .filter((w) => w.classification === 'Non-Hazardous')
          .reduce((s, w) => s + w.quantityTonnes, 0),
        cost: mTreat.reduce((s, t) => s + t.treatmentCost + t.transportCost, 0),
      };
    });
  }, [data.wasteRecords, data.treatments, selectedSiteId, selectedYear]);

  // Treatment distribution slices (6 core categories)
  const treatmentCategories = [
    'Recycling',
    'Reuse',
    'Regeneration',
    'Energy Recovery',
    'Incineration',
    'Controlled Landfill',
  ];
  const treatmentSlices = treatmentCategories.map((cat) => ({
    label: cat,
    value: currentTreatments
      .filter((t) => t.treatmentType === cat)
      .reduce((s, t) => s + t.quantityTonnes, 0),
    color: TREATMENT_COLORS[cat],
  }));

  const totalTreatedTonnes = currentTreatments.reduce((s, t) => s + t.quantityTonnes, 0);
  const recoveryPct =
    totalTreatedTonnes > 0 ? (recycledTonnes / totalTreatedTonnes) * 100 : 0;

  // Upcoming contract expirations
  const upcomingContracts = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return data.contracts
      .filter((c) => selectedSiteId === 'all' || c.siteId === null || c.siteId === selectedSiteId)
      .map((c) => {
        const diffDays = Math.ceil(
          (new Date(c.endDate).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
        );
        const provider = data.providers.find((p) => p.id === c.providerId);
        return { ...c, diffDays, providerName: provider?.name || 'Provider' };
      })
      .filter((c) => c.diffDays <= 90)
      .sort((a, b) => a.diffDays - b.diffDays);
  }, [data.contracts, data.providers, selectedSiteId]);

  const kpiCards = [
    {
      label: 'Hazardous Waste Generated',
      value: `${hazTonnes.toFixed(1)} t`,
      delta: computeDelta(hazTonnes, prevHazTonnes),
      accent: '#E65B50',
      invertGood: true,
    },
    {
      label: 'Non-Hazardous Waste',
      value: `${nonHazTonnes.toFixed(1)} t`,
      delta: computeDelta(nonHazTonnes, prevNonHazTonnes),
      accent: '#239B62',
      invertGood: false,
    },
    {
      label: 'Recycled & Recovered',
      value: `${recycledTonnes.toFixed(1)} t`,
      delta: computeDelta(recycledTonnes, prevRecycledTonnes),
      accent: '#16A34A',
      invertGood: false,
    },
    {
      label: 'Treatment & Transport Spend',
      value: `€${Math.round(expensesEur).toLocaleString()}`,
      delta: computeDelta(expensesEur, prevExpensesEur),
      accent: '#F59E0B',
      invertGood: true,
    },
    {
      label: 'Waste Sales Revenue',
      value: `€${Math.round(revenueEur).toLocaleString()}`,
      delta: computeDelta(revenueEur, prevRevenueEur),
      accent: '#0D9488',
      invertGood: false,
    },
    {
      label: 'Active Environmental Alerts',
      value: String(openAlerts.length),
      delta: {
        pctText: `${openAlerts.filter((a) => a.severity === 'Critical' || a.severity === 'High').length} high priority`,
        direction: openAlerts.length > 0 ? ('up' as const) : ('flat' as const),
      },
      accent: openAlerts.length > 0 ? '#E65B50' : '#3B82F6',
      invertGood: true,
    },
  ];

  const hasRecords = data.wasteRecords.length > 0;

  return (
    <div className="space-y-6">
      {/* Page Title & Period Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#153D35] tracking-tight">
            Environmental & Waste Operations Dashboard
          </h1>
          <p className="text-sm text-[#5C706A] mt-0.5">
            Period comparison against {prevMonth === 'all' ? `FY ${prevYear}` : `${MONTH_NAMES[Number(prevMonth) - 1]} ${prevYear}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedSiteId}
            onChange={(e) =>
              onSiteChange(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] focus:border-[#176B50] focus:outline-none"
          >
            <option value="all">All Industrial Sites</option>
            {data.sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={selectedMonth}
            onChange={(e) => onMonthChange(e.target.value)}
            className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] focus:border-[#176B50] focus:outline-none"
          >
            <option value="all">Full Year (Jan–Dec)</option>
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={String(idx + 1).padStart(2, '0')}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => onYearChange(e.target.value)}
            className="rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-mono font-medium text-[#153D35] focus:border-[#176B50] focus:outline-none"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!hasRecords && (
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-8 text-center space-y-3">
          <h3 className="text-base font-semibold text-[#153D35]">
            No Company Live Records Yet
          </h3>
          <p className="text-sm text-[#5C706A] max-w-lg mx-auto">
            Your Company Live workspace is cleanly separated from demonstration records. Import an Excel/CSV file or log your first waste generation record to populate live analytics.
          </p>
          <button
            type="button"
            onClick={onAddWaste}
            className="rounded-lg bg-[#176B50] px-4 py-2 text-sm font-medium text-white hover:bg-[#153D35]"
          >
            Log First Waste Record
          </button>
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[#E2E8E5] bg-white p-4 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#5C706A] leading-snug">
                {kpi.label}
              </span>
              <span
                className="w-2 h-2 rounded-sm shrink-0"
                style={{ backgroundColor: kpi.accent }}
              />
            </div>
            <div className="mt-3 text-2xl font-semibold font-mono tabular-nums text-[#153D35]">
              {kpi.value}
            </div>
            <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-[#5C706A]">
              {kpi.delta.direction === 'up' ? (
                <ArrowUpRight
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: kpi.invertGood ? '#E65B50' : '#16A34A' }}
                />
              ) : kpi.delta.direction === 'down' ? (
                <ArrowDownRight
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: kpi.invertGood ? '#16A34A' : '#E65B50' }}
                />
              ) : (
                <Minus className="h-3.5 w-3.5 shrink-0 text-[#5C706A]" />
              )}
              <span className="truncate">{kpi.delta.pctText}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-[#E2E8E5] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#153D35]">
                Monthly Waste Generation ({selectedYear})
              </h2>
              <p className="text-xs text-[#5C706A]">
                Hazardous vs Non-Hazardous tonnage generated across January–December
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-[#153D35]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#E65B50]" />
                Hazardous
              </span>
              <span className="flex items-center gap-1.5 text-[#153D35]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#239B62]" />
                Non-Hazardous
              </span>
            </div>
          </div>
          <MonthlyGenerationLineChart data={monthlySeries} />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#E2E8E5] bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#153D35]">
              Hazardous vs Non-Hazardous Split
            </h2>
            <p className="text-xs text-[#5C706A] mb-4">
              Selected period classification breakdown
            </p>
          </div>
          <DonutChart
            slices={[
              { label: 'Hazardous Waste', value: hazTonnes, color: '#E65B50' },
              { label: 'Non-Hazardous Waste', value: nonHazTonnes, color: '#239B62' },
            ]}
            centerLabel="Total Volume"
            centerValue={`${(hazTonnes + nonHazTonnes).toFixed(1)}t`}
          />
        </div>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-[#E2E8E5] bg-white p-5">
          <h2 className="text-base font-semibold text-[#153D35]">
            Treatment Pathway Distribution
          </h2>
          <p className="text-xs text-[#5C706A] mb-4">
            Tonnage routed by recovery & disposal method
          </p>
          <DonutChart
            slices={treatmentSlices}
            centerLabel="Treated"
            centerValue={`${totalTreatedTonnes.toFixed(1)}t`}
          />
        </div>

        <div className="lg:col-span-3 rounded-xl border border-[#E2E8E5] bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#153D35]">
              Material Recovery Rate
            </h2>
            <p className="text-xs text-[#5C706A] mb-3">
              Recycling, reuse & regeneration share
            </p>
          </div>
          <CircularProgressRing
            percentage={recoveryPct}
            label="Recovered"
            sublabel={`${recycledTonnes.toFixed(1)} t of ${totalTreatedTonnes.toFixed(1)} t treated`}
          />
        </div>

        <div className="lg:col-span-4 rounded-xl border border-[#E2E8E5] bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#153D35]">
              Monthly Treatment Costs ({selectedYear})
            </h2>
            <p className="text-xs text-[#5C706A]">
              Combined treatment & transport expenditure (€)
            </p>
          </div>
          <MonthlyCostsBarChart data={monthlySeries} />
        </div>
      </div>

      {/* Operational Intelligence: Contract Expirations & Environmental Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[#F59E0B]" />
              <h2 className="text-base font-semibold text-[#153D35]">
                Upcoming Contract Expirations
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('providers-contracts')}
              className="text-xs font-medium text-[#176B50] hover:underline"
            >
              Manage Contracts
            </button>
          </div>

          {upcomingContracts.length === 0 ? (
            <p className="text-sm text-[#5C706A] py-4">
              No contracts expiring within the next 90 days.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8E5]">
              {upcomingContracts.map((c) => (
                <div
                  key={c.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#153D35] truncate">
                      {c.reference} · {c.providerName}
                    </div>
                    <div className="text-[#5C706A] mt-0.5">
                      Ends {c.endDate} · {c.negotiatedPrice} {c.pricingUnit}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-1 rounded text-[11px] font-medium font-mono ${
                      c.diffDays < 0
                        ? 'bg-[#E65B50]/10 text-[#E65B50]'
                        : c.diffDays <= 30
                          ? 'bg-[#E65B50]/10 text-[#E65B50]'
                          : 'bg-[#F59E0B]/10 text-[#B45309]'
                    }`}
                  >
                    {c.diffDays < 0 ? `Expired ${Math.abs(c.diffDays)}d` : `${c.diffDays}d left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E8E5] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#E65B50]" />
              <h2 className="text-base font-semibold text-[#153D35]">
                Active Environmental & Compliance Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('providers-contracts')}
              className="text-xs font-medium text-[#176B50] hover:underline"
            >
              View All ({openAlerts.length})
            </button>
          </div>

          {openAlerts.length === 0 ? (
            <p className="text-sm text-[#5C706A] py-4">
              All compliance checks passed. Zero open environmental alerts.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8E5]">
              {openAlerts.slice(0, 5).map((alert) => (
                <div
                  key={alert.id}
                  className="py-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#153D35]">{alert.title}</div>
                    <div className="text-[#5C706A] mt-0.5 line-clamp-1">
                      {alert.description}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-medium ${
                      alert.severity === 'Critical' || alert.severity === 'High'
                        ? 'bg-[#E65B50]/10 text-[#E65B50]'
                        : 'bg-[#F59E0B]/10 text-[#B45309]'
                    }`}
                  >
                    {alert.severity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
