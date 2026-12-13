'use client';

import React, { useId, useMemo, useState } from 'react';

export type SparklineTimeFrame = '7D' | '14D' | '30D';

export interface SparklinePoint {
  label: string;
  value: number;
  formatted?: string;
}

export interface InteractiveSparklineProps {
  data: SparklinePoint[];
  color?: string;
  height?: number;
  unit?: string;
  className?: string;
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(2)} ${p0.y.toFixed(2)}, ${cx.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

export function InteractiveSparkline({
  data,
  color = '#2b61e6',
  height = 34,
  unit = '',
  className = '',
}: InteractiveSparklineProps) {
  const gradId = useId().replace(/:/g, '');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const width = 160;
  const padX = 3;
  const padY = 4;

  const { points, linePath, areaPath } = useMemo(() => {
    if (!data.length) return { points: [], linePath: '', areaPath: '' };
    const vals = data.map((d) => d.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const pts = data.map((d, idx) => {
      const x =
        data.length === 1
          ? width / 2
          : padX + (idx / (data.length - 1)) * innerW;
      const y = padY + (1 - (d.value - min) / span) * innerH;
      return { ...d, x, y };
    });

    const line = buildSmoothPath(pts);
    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x.toFixed(2)} ${height} L ${pts[0].x.toFixed(2)} ${height} Z`
        : '';

    return { points: pts, linePath: line, areaPath: area };
  }, [data, height]);

  if (!data.length) return null;

  const active = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div
      className={`sparkline-wrap ${className}`}
      style={{ height }}
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="sparkline-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.map((pt, idx) => (
          <g key={pt.label}>
            <rect
              x={Math.max(0, pt.x - width / Math.max(points.length * 2, 2))}
              y={0}
              width={width / Math.max(points.length, 1)}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoveredIdx(idx)}
            />
            {hoveredIdx === idx && (
              <>
                <line
                  x1={pt.x}
                  y1={0}
                  x2={pt.x}
                  y2={height}
                  stroke={color}
                  strokeOpacity="0.35"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={3.2}
                  fill={color}
                  stroke="var(--surface)"
                  strokeWidth="1.5"
                />
              </>
            )}
          </g>
        ))}
      </svg>
      {active && (
        <div
          className="sparkline-tip"
          style={{
            left: `${Math.min(Math.max((active.x / width) * 100, 14), 86)}%`,
          }}
        >
          <span>{active.label}</span>
          <strong>
            {active.formatted ?? `${active.value}${unit}`}
          </strong>
        </div>
      )}
    </div>
  );
}

/**
 * Deterministic sparkline series anchored at `currentValue` so every KPI card
 * reflects live workspace state with realistic recent movement.
 */
export function buildTrendSeries(
  currentValue: number,
  seed: number,
  labels: string[],
  isPercent = false,
): SparklinePoint[] {
  const n = labels.length;
  return labels.map((label, i) => {
    if (i === n - 1) {
      return {
        label,
        value: currentValue,
        formatted: isPercent ? `${currentValue}%` : currentValue.toLocaleString(),
      };
    }
    const wave = Math.sin((i + 1) * 1.15 + seed * 0.7) * 0.08;
    const drift = ((i + 1) / n - 1) * 0.06;
    const raw =
      currentValue === 0
        ? 0
        : Math.max(0, Math.round(currentValue * (1 + wave + drift)));
    const val = isPercent ? Math.min(100, raw) : raw;
    return {
      label,
      value: val,
      formatted: isPercent ? `${val}%` : val.toLocaleString(),
    };
  });
}

export function ChartTooltip({
  active,
  payload,
  label,
  suffix = '',
}: {
  active?: boolean;
  payload?: readonly {
    name?: string;
    value?: string | number;
    color?: string;
  }[];
  label?: string | number;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      {label !== undefined && label !== '' && (
        <strong style={{ display: 'block', marginBottom: 4 }}>{label}</strong>
      )}
      {payload.map((item, idx) => (
        <div
          key={`${item.name}-${idx}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginTop: idx > 0 ? 2 : 0,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <i
              style={{
                display: 'inline-block',
                width: 7,
                height: 7,
                borderRadius: 99,
                background: item.color ?? '#2b61e6',
              }}
            />
            {item.name}
          </span>
          <strong style={{ color: 'var(--heading)' }}>
            {typeof item.value === 'number'
              ? item.value.toLocaleString()
              : item.value}
            {suffix}
          </strong>
        </div>
      ))}
    </div>
  );
}

export const chartAxisTick = { fontSize: 10.5, fill: '#7a8ba3' };
