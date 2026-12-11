import { HeatmapMetric } from '@/types/mcts';

export const ACTION_COLORS = [
  '#22d3ee', // Cyan
  '#a855f7', // Purple
  '#34d399', // Emerald
  '#f59e0b', // Amber
  '#f43f5e', // Rose
  '#60a5fa', // Blue
  '#e879f9', // Fuchsia
];

export function getActionColor(index: number): string {
  return ACTION_COLORS[index % ACTION_COLORS.length];
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
}

function interpolateStops(stops: [number, number, number][], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const localT = scaled - idx;
  const [r1, g1, b1] = stops[idx];
  const [r2, g2, b2] = stops[idx + 1];
  return `rgb(${lerp(r1, r2, localT)}, ${lerp(g1, g2, localT)}, ${lerp(b1, b2, localT)})`;
}

// Perceptually distinct scientific colormaps
const VISIT_STOPS: [number, number, number][] = [
  [16, 23, 42],    // Deep slate
  [14, 74, 110],   // Ocean blue
  [6, 182, 212],   // Electric cyan
  [165, 243, 252], // Luminous ice
];

const VARIANCE_STOPS: [number, number, number][] = [
  [18, 24, 41],    // Quiet slate (0.00)
  [76, 29, 149],   // Deep violet (0.07)
  [217, 70, 239],  // Magenta (0.15)
  [249, 115, 22],  // Hot amber-orange (0.21)
  [253, 224, 71],  // High-turbulence gold (0.25+)
];

const CI_WIDTH_STOPS: [number, number, number][] = [
  [6, 95, 70],     // Tight certified emerald
  [14, 116, 144],  // Moderate teal
  [217, 119, 6],   // Wide amber
  [225, 29, 72],   // Unresolved crimson
];

const WINRATE_STOPS: [number, number, number][] = [
  [190, 18, 60],   // Loss crimson (0.0)
  [71, 85, 105],   // Even neutral slate (0.5)
  [16, 185, 129],  // Winning emerald (0.8)
  [52, 211, 153],  // Dominant mint (1.0)
];

export function getHeatmapCellColor(
  metric: HeatmapMetric,
  cell: {
    visits: number;
    visitIntensity: number;
    winRate: number | null;
    variance: number | null;
    ciWidth: number | null;
  }
): string {
  if (!cell.visits || cell.visits <= 0) {
    return 'rgba(15, 23, 42, 0.55)';
  }

  switch (metric) {
    case 'visits':
      return interpolateStops(VISIT_STOPS, cell.visitIntensity);
    case 'variance': {
      // Max Bernoulli variance on [0,1] is 0.25
      const normVar = Math.min(1, Math.max(0, (cell.variance ?? 0) / 0.25));
      return interpolateStops(VARIANCE_STOPS, normVar);
    }
    case 'ciWidth': {
      const normWidth = Math.min(1, Math.max(0, (cell.ciWidth ?? 1) / 0.75));
      return interpolateStops(CI_WIDTH_STOPS, normWidth);
    }
    case 'winRate':
    default: {
      const wr = Math.min(1, Math.max(0, cell.winRate ?? 0.5));
      return interpolateStops(WINRATE_STOPS, wr);
    }
  }
}

export function getMetricLegend(metric: HeatmapMetric): {
  title: string;
  minLabel: string;
  maxLabel: string;
  gradient: string;
} {
  switch (metric) {
    case 'visits':
      return {
        title: 'Node Visit Density log(1 + N)',
        minLabel: '0 visits',
        maxLabel: 'Peak N(s)',
        gradient: 'linear-gradient(90deg, rgb(16,23,42), rgb(14,74,110), rgb(6,182,212), rgb(165,243,252))',
      };
    case 'variance':
      return {
        title: 'Empirical Win-Rate Variance (σ²)',
        minLabel: '0.00 (Deterministic)',
        maxLabel: '0.25 (Max Turbulence)',
        gradient: 'linear-gradient(90deg, rgb(18,24,41), rgb(76,29,149), rgb(217,70,239), rgb(249,115,22), rgb(253,224,71))',
      };
    case 'ciWidth':
      return {
        title: '95% Wilson Uncertainty Width (ΔCI)',
        minLabel: '0.02 (Tight Bound)',
        maxLabel: '0.75+ (Uncertain)',
        gradient: 'linear-gradient(90deg, rgb(6,95,70), rgb(14,116,144), rgb(217,119,6), rgb(225,29,72))',
      };
    case 'winRate':
    default:
      return {
        title: 'Expected Win / Return Rate (Q̂)',
        minLabel: '0.00 (Loss)',
        maxLabel: '1.00 (Win)',
        gradient: 'linear-gradient(90deg, rgb(190,18,60), rgb(71,85,105), rgb(16,185,129), rgb(52,211,153))',
      };
  }
}

export function formatPct(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return `${(val * 100).toFixed(digits)}%`;
}

export function formatNum(val: number | null | undefined, digits = 3): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return val.toFixed(digits);
}
