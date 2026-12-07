import React, { useState } from 'react';

export interface MonthlyPoint {
  month: string;
  hazardous: number;
  nonHazardous: number;
  cost: number;
}

export const MonthlyGenerationLineChart: React.FC<{ data: MonthlyPoint[] }> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 640;
  const height = 240;
  const pad = { top: 20, right: 20, bottom: 32, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    10,
    ...data.map((d) => Math.max(d.hazardous, d.nonHazardous))
  );
  const niceMax = Math.ceil(maxVal / 5) * 5;

  const xPos = (i: number) =>
    pad.left + (i / Math.max(1, data.length - 1)) * plotW;
  const yPos = (v: number) => pad.top + plotH - (v / niceMax) * plotH;

  const makePath = (vals: number[]) =>
    vals
      .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(v).toFixed(1)}`)
      .join(' ');

  const hazPath = makePath(data.map((d) => d.hazardous));
  const nonHazPath = makePath(data.map((d) => d.nonHazardous));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(niceMax * f));

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {yTicks.map((tick) => {
          const y = yPos(tick);
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="#E5EBE8"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#5C706A] text-[10px] font-mono"
              >
                {tick}t
              </text>
            </g>
          );
        })}

        <path d={nonHazPath} fill="none" stroke="#239B62" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={hazPath} fill="none" stroke="#E65B50" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {data.map((d, i) => {
          const cx = xPos(i);
          const isHov = hoveredIdx === i;
          return (
            <g
              key={d.month}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={cx - plotW / 24}
                y={pad.top}
                width={plotW / 12}
                height={plotH}
                fill="transparent"
              />
              {isHov && (
                <line
                  x1={cx}
                  x2={cx}
                  y1={pad.top}
                  y2={pad.top + plotH}
                  stroke="#176B50"
                  strokeOpacity="0.25"
                  strokeWidth="1.5"
                />
              )}
              <circle
                cx={cx}
                cy={yPos(d.nonHazardous)}
                r={isHov ? 5 : 3}
                fill="#239B62"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <circle
                cx={cx}
                cy={yPos(d.hazardous)}
                r={isHov ? 5 : 3}
                fill="#E65B50"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className="fill-[#5C706A] text-[10px] font-medium"
              >
                {d.month}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredIdx !== null && data[hoveredIdx] && (
        <div className="mt-2 flex items-center justify-between rounded-lg border border-[#E2E8E5] bg-[#F7F9F8] px-3 py-1.5 text-xs">
          <span className="font-semibold text-[#153D35]">
            {data[hoveredIdx].month}
          </span>
          <div className="flex items-center gap-4 font-mono tabular-nums">
            <span className="text-[#E65B50]">
              Hazardous: {data[hoveredIdx].hazardous.toFixed(1)} t
            </span>
            <span className="text-[#239B62]">
              Non-Hazardous: {data[hoveredIdx].nonHazardous.toFixed(1)} t
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export const DonutChart: React.FC<{
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
  unit?: string;
}> = ({ slices, centerLabel, centerValue, unit = 't' }) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const total = slices.reduce((acc, s) => acc + s.value, 0);
  const size = 168;
  const radius = 58;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EDF2EF"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            slices.map((slice, idx) => {
              if (slice.value <= 0) return null;
              const pct = slice.value / total;
              const dashLength = pct * circumference;
              const dashOffset = -cumulative * circumference;
              cumulative += pct;
              const isActive = activeIdx === idx;
              return (
                <circle
                  key={slice.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                  className="transition-all duration-150 cursor-pointer"
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4">
          <span className="text-[11px] font-medium text-[#5C706A] truncate max-w-full">
            {activeIdx !== null && slices[activeIdx] ? slices[activeIdx].label : centerLabel}
          </span>
          <span className="text-lg font-semibold font-mono tabular-nums text-[#153D35]">
            {activeIdx !== null && slices[activeIdx]
              ? `${slices[activeIdx].value.toFixed(1)}${unit}`
              : centerValue}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {slices.map((slice, idx) => {
          const pct = total > 0 ? (slice.value / total) * 100 : 0;
          return (
            <div
              key={slice.label}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className="flex items-center justify-between text-xs py-1 px-2 rounded-md hover:bg-[#F7F9F8] transition-colors cursor-default"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="text-[#153D35] truncate">{slice.label}</span>
              </div>
              <div className="flex items-center gap-2 font-mono tabular-nums shrink-0 ml-2">
                <span className="text-[#153D35] font-medium">
                  {slice.value.toFixed(1)} {unit}
                </span>
                <span className="text-[#5C706A] w-11 text-right">
                  {pct.toFixed(0)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CircularProgressRing: React.FC<{
  percentage: number;
  label: string;
  sublabel: string;
  color?: string;
}> = ({ percentage, label, sublabel, color = '#16A34A' }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const size = 152;
  const radius = 56;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#E7EFEA"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold font-mono tabular-nums text-[#153D35]">
            {clamped.toFixed(1)}%
          </span>
          <span className="text-[11px] font-medium text-[#5C706A]">{label}</span>
        </div>
      </div>
      <p className="mt-2 text-xs text-[#5C706A] text-center">{sublabel}</p>
    </div>
  );
};

export const MonthlyCostsBarChart: React.FC<{ data: MonthlyPoint[] }> = ({ data }) => {
  const maxCost = Math.max(1000, ...data.map((d) => d.cost));

  return (
    <div className="w-full">
      <div className="grid grid-cols-12 gap-1.5 items-end h-36 pt-4">
        {data.map((d) => {
          const heightPct = Math.max(4, (d.cost / maxCost) * 100);
          return (
            <div key={d.month} className="flex flex-col items-center h-full justify-end group">
              <div className="relative w-full flex justify-center items-end flex-1">
                <div
                  className="w-full max-w-[22px] rounded-t-sm bg-[#F59E0B]/85 group-hover:bg-[#F59E0B] transition-colors"
                  style={{ height: `${heightPct}%` }}
                  title={`${d.month}: €${d.cost.toLocaleString()}`}
                />
              </div>
              <span className="mt-1.5 text-[10px] text-[#5C706A] font-medium">
                {d.month}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-[#5C706A] border-t border-[#E2E8E5] pt-2">
        <span>Monthly Treatment & Transport Spend</span>
        <span className="font-mono tabular-nums font-medium text-[#153D35]">
          Total: €{data.reduce((a, b) => a + b.cost, 0).toLocaleString()}
        </span>
      </div>
    </div>
  );
};
