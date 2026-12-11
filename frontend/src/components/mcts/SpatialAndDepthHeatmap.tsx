import React, { useMemo, useState } from 'react';
import {
  DepthActionCell,
  DepthActionHeatmapData,
  HeatmapMetric,
  SpatialCell,
  SpatialHeatmapData,
} from '@/types/mcts';
import {
  formatNum,
  formatPct,
  getHeatmapCellColor,
  getMetricLegend,
} from '@/lib/colors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Compass,
  Flame,
  Grid3X3,
  Layers,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';

interface Props {
  envId: string;
  spatial: SpatialHeatmapData;
  depthAction: DepthActionHeatmapData;
  lastRolloutCells: number[][];
  metric: HeatmapMetric;
  onMetricChange: (m: HeatmapMetric) => void;
  onPlayConnect4Column?: (col: number) => void;
  onResetConnect4Moves?: () => void;
  hasCustomMoves?: boolean;
}

const METRIC_OPTIONS: { id: HeatmapMetric; label: string; short: string }[] = [
  { id: 'visits', label: 'Node Visits (log N)', short: 'Visits N' },
  { id: 'variance', label: 'Win-Rate Variance (σ²)', short: 'Variance σ²' },
  { id: 'ciWidth', label: '95% Bound Width (ΔCI)', short: '95% ΔCI' },
  { id: 'winRate', label: 'Expected Win Rate (Q̂)', short: 'Win Rate Q̂' },
];

export const SpatialAndDepthHeatmap: React.FC<Props> = ({
  envId,
  spatial,
  depthAction,
  lastRolloutCells,
  metric,
  onMetricChange,
  onPlayConnect4Column,
  onResetConnect4Moves,
  hasCustomMoves,
}) => {
  const [viewMode, setViewMode] = useState<'spatial' | 'depth'>('spatial');
  const [showRolloutTrace, setShowRolloutTrace] = useState(true);
  const [selectedSpatial, setSelectedSpatial] = useState<SpatialCell | null>(null);
  const [selectedDepth, setSelectedDepth] = useState<DepthActionCell | null>(null);

  const activeRolloutSet = useMemo(() => {
    const s = new Set<string>();
    if (showRolloutTrace && lastRolloutCells) {
      for (const [r, c] of lastRolloutCells) {
        s.add(`${r}:${c}`);
      }
    }
    return s;
  }, [lastRolloutCells, showRolloutTrace]);

  const legend = getMetricLegend(metric);

  const renderMetricText = (cell: {
    visits: number;
    winRate: number | null;
    variance: number | null;
    ciWidth: number | null;
  }) => {
    if (!cell.visits) return '';
    switch (metric) {
      case 'visits':
        return cell.visits >= 1000 ? `${(cell.visits / 1000).toFixed(1)}k` : `${cell.visits}`;
      case 'variance':
        return cell.variance !== null ? cell.variance.toFixed(2) : '';
      case 'ciWidth':
        return cell.ciWidth !== null ? `±${(cell.ciWidth / 2).toFixed(2)}` : '';
      case 'winRate':
        return cell.winRate !== null ? `${Math.round(cell.winRate * 100)}%` : '';
    }
  };

  return (
    <div className="panel-glass rounded-xl p-4 flex flex-col gap-3.5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
            <Grid3X3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight">
              Interactive MCTS Uncertainty Heatmap
            </h2>
            <p className="text-xs text-muted-foreground">
              Live node-visit density & empirical win-rate variance across search rollouts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg bg-secondary/80 p-0.5 border border-border">
            <button
              type="button"
              onClick={() => setViewMode('spatial')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                viewMode === 'spatial'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              {envId === 'connect4'
                ? 'Board Heatmap'
                : envId === 'deceptive_tree'
                  ? 'Branch × Layer'
                  : '8×8 Spatial Grid'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('depth')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                viewMode === 'depth'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Depth × Action
            </button>
          </div>

          {viewMode === 'spatial' && (
            <button
              type="button"
              onClick={() => setShowRolloutTrace((v) => !v)}
              title="Highlight last rollout trajectory"
              className={`px-2 py-1 rounded-md text-xs border transition-colors flex items-center gap-1 ${
                showRolloutTrace
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-secondary/60 text-muted-foreground border-border'
              }`}
            >
              <Zap className="w-3 h-3" />
              Trace
            </button>
          )}
        </div>
      </div>

      {/* Metric Selector Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {METRIC_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onMetricChange(opt.id)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border text-left transition-all ${
              metric === opt.id
                ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200 shadow-sm'
                : 'bg-secondary/40 border-border/70 text-muted-foreground hover:text-foreground hover:bg-secondary/70'
            }`}
          >
            {opt.short}
          </button>
        ))}
      </div>

      {/* Connect-4 Interactive Column Play Bar */}
      {viewMode === 'spatial' && envId === 'connect4' && spatial.cells && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span
                className={`inline-block w-2.5 h-2.5 rounded-full ${
                  spatial.rootPlayer === 1 ? 'bg-cyan-400' : 'bg-amber-400'
                }`}
              />
              Root Decision Maker:{' '}
              <strong className="text-foreground">
                Player {spatial.rootPlayer ?? 1} ({spatial.rootPlayer === 1 ? 'Cyan' : 'Amber'})
              </strong>{' '}
              — click any column to advance board & re-run MCTS
            </span>
            {hasCustomMoves && onResetConnect4Moves && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onResetConnect4Moves}
                className="h-6 px-2 text-xs text-cyan-300 hover:text-cyan-100"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                Reset Preset
              </Button>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 7 }).map((_, colIdx) => {
              const colFull = spatial.cells?.[0]?.[colIdx]?.piece !== 0;
              return (
                <button
                  key={colIdx}
                  type="button"
                  disabled={colFull}
                  onClick={() => onPlayConnect4Column?.(colIdx)}
                  className="py-1 rounded-md text-[11px] font-mono font-medium bg-secondary/70 hover:bg-cyan-500/20 hover:text-cyan-200 hover:border-cyan-500/50 border border-border/80 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                >
                  ▼ C{colIdx + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Heatmap Matrix */}
      {viewMode === 'spatial' && spatial.supported && spatial.cells ? (
        <div className="space-y-2">
          {spatial.colLabels && (
            <div
              className="grid gap-1.5 pl-14"
              style={{ gridTemplateColumns: `repeat(${spatial.cols || 5}, minmax(0, 1fr))` }}
            >
              {spatial.colLabels.map((lbl, idx) => (
                <div
                  key={idx}
                  className="text-[11px] font-mono text-center text-muted-foreground truncate"
                >
                  {lbl}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            {spatial.cells.map((rowCells, rIdx) => (
              <div key={rIdx} className="flex items-center gap-1.5">
                {spatial.rowLabels && (
                  <div className="w-12 text-[11px] font-mono text-muted-foreground text-right pr-1 shrink-0">
                    {spatial.rowLabels[rIdx]}
                  </div>
                )}
                <div
                  className="grid gap-1.5 flex-1"
                  style={{
                    gridTemplateColumns: `repeat(${rowCells.length}, minmax(0, 1fr))`,
                  }}
                >
                  {rowCells.map((cell) => {
                    const isWall = cell.terrain === 'wall';
                    const isHazard = cell.terrain === 'hazard';
                    const isStorm = cell.terrain === 'storm';
                    const isStart = cell.terrain === 'start';
                    const isGoal = cell.terrain === 'goal';
                    const isBeacon = cell.terrain === 'beacon';
                    const onTrace = activeRolloutSet.has(`${cell.row}:${cell.col}`);
                    const isSelected =
                      selectedSpatial?.row === cell.row && selectedSpatial?.col === cell.col;

                    const bg = isWall
                      ? 'rgb(10, 14, 24)'
                      : getHeatmapCellColor(metric, cell);

                    return (
                      <button
                        key={`${cell.row}-${cell.col}`}
                        type="button"
                        onMouseEnter={() => setSelectedSpatial(cell)}
                        onClick={() => setSelectedSpatial(cell)}
                        style={{ backgroundColor: bg }}
                        className={`relative aspect-square min-h-[42px] rounded-lg border flex flex-col items-center justify-center p-1 transition-transform hover:scale-[1.04] focus:outline-none ${
                          isWall
                            ? 'border-slate-800/80 opacity-65 cursor-default'
                            : isSelected
                              ? 'border-white ring-2 ring-cyan-400/70 z-10'
                              : onTrace
                                ? 'border-emerald-400/90 shadow-[0_0_10px_rgba(52,211,153,0.35)]'
                                : 'border-white/10'
                        }`}
                      >
                        {/* Connect-4 Piece Overlay */}
                        {spatial.kind === 'connect4' && cell.piece ? (
                          <div
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 shadow-inner flex items-center justify-center font-mono text-[10px] font-bold ${
                              cell.piece === 1
                                ? 'bg-cyan-400/90 border-cyan-200 text-slate-950'
                                : 'bg-amber-400/90 border-amber-200 text-slate-950'
                            }`}
                          >
                            P{cell.piece}
                          </div>
                        ) : (
                          <>
                            {/* Top Corner Terrain Badge */}
                            <div className="absolute top-0.5 left-1 flex items-center gap-0.5">
                              {isStart && (
                                <span className="text-[9px] font-bold px-1 rounded bg-cyan-500 text-slate-950">
                                  S
                                </span>
                              )}
                              {isGoal && (
                                <span className="text-[9px] font-bold px-1 rounded bg-emerald-400 text-slate-950 flex items-center">
                                  <Target className="w-2.5 h-2.5" />
                                </span>
                              )}
                              {isHazard && (
                                <span
                                  title="Abyss Hazard (Terminal Loss)"
                                  className="text-rose-400"
                                >
                                  <ShieldAlert className="w-3 h-3" />
                                </span>
                              )}
                              {isStorm && (
                                <span
                                  title={`Storm Turbulence (${Math.round((cell.stormRisk || 0) * 100)}% slip risk)`}
                                  className="text-amber-300"
                                >
                                  <Flame className="w-3 h-3" />
                                </span>
                              )}
                              {isBeacon && (
                                <span title="Efficiency Beacon" className="text-purple-300">
                                  <Sparkles className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>

                            {/* Dominant MCTS Policy Arrow in GridWorld */}
                            {cell.dominantArrow && !isGoal && !isHazard && !isWall && (
                              <span className="absolute top-0.5 right-1 text-[10px] font-bold text-white/85 drop-shadow">
                                {cell.dominantArrow}
                              </span>
                            )}

                            {/* Center Metric Value */}
                            {isWall ? (
                              <span className="text-[10px] font-mono text-slate-600">WALL</span>
                            ) : (
                              <span className="font-mono text-[11px] font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] mt-1">
                                {renderMetricText(cell)}
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* GridWorld Terrain Key */}
          {spatial.kind === 'gridworld' && (
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="px-1 rounded bg-cyan-500 text-slate-950 font-bold text-[9px]">S</span>
                Start
              </span>
              <span className="flex items-center gap-1">
                <Target className="w-3 h-3 text-emerald-400" /> Goal (+1.0)
              </span>
              <span className="flex items-center gap-1">
                <Flame className="w-3 h-3 text-amber-300" /> Storm Turbulence (High σ²)
              </span>
              <span className="flex items-center gap-1">
                <ShieldAlert className="w-3 h-3 text-rose-400" /> Abyss Hazard
              </span>
              <span className="flex items-center gap-1 font-mono text-foreground/80">
                ↑→↓← Dominant MCTS Policy
              </span>
            </div>
          )}
        </div>
      ) : (
        /* Depth x Action Matrix View */
        <div className="space-y-1.5 overflow-x-auto">
          <div
            className="grid gap-1.5 pl-16"
            style={{ gridTemplateColumns: `repeat(${depthAction.slots}, minmax(44px, 1fr))` }}
          >
            {depthAction.colLabels.map((colLbl, idx) => (
              <div
                key={idx}
                className="text-[11px] font-mono text-muted-foreground text-center truncate"
              >
                {colLbl}
              </div>
            ))}
          </div>

          {depthAction.cells.map((row, dIdx) => (
            <div key={dIdx} className="flex items-center gap-1.5">
              <div className="w-14 text-[11px] font-mono text-muted-foreground text-right pr-1 shrink-0">
                {depthAction.rowLabels[dIdx]}
              </div>
              <div
                className="grid gap-1.5 flex-1"
                style={{ gridTemplateColumns: `repeat(${row.length}, minmax(44px, 1fr))` }}
              >
                {row.map((cell) => {
                  const bg = getHeatmapCellColor(metric, cell);
                  const isSelected =
                    selectedDepth?.depth === cell.depth && selectedDepth?.slot === cell.slot;
                  return (
                    <button
                      key={`${cell.depth}-${cell.slot}`}
                      type="button"
                      onMouseEnter={() => setSelectedDepth(cell)}
                      onClick={() => setSelectedDepth(cell)}
                      style={{ backgroundColor: bg }}
                      className={`h-10 rounded-md border flex flex-col items-center justify-center px-1 transition-transform hover:scale-[1.03] ${
                        isSelected ? 'border-white ring-2 ring-cyan-400/70' : 'border-white/10'
                      }`}
                    >
                      <span className="font-mono text-[11px] font-semibold text-white drop-shadow">
                        {renderMetricText(cell) || '·'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Continuous Colorbar Legend */}
      <div className="pt-1 space-y-1">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{legend.minLabel}</span>
          <span className="font-medium text-foreground/90">{legend.title}</span>
          <span>{legend.maxLabel}</span>
        </div>
        <div
          className="h-2.5 w-full rounded-full border border-white/10"
          style={{ background: legend.gradient }}
        />
      </div>

      {/* Hovered / Selected Cell Statistical Inspector */}
      <div className="rounded-lg bg-secondary/55 border border-border/80 p-2.5 text-xs">
        {viewMode === 'spatial' && selectedSpatial ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono text-[11px] border-cyan-500/40 text-cyan-300">
                Cell ({selectedSpatial.row}, {selectedSpatial.col})
              </Badge>
              <span className="capitalize text-muted-foreground">
                {selectedSpatial.terrain}
                {selectedSpatial.stormRisk
                  ? ` · ${Math.round(selectedSpatial.stormRisk * 100)}% gust risk`
                  : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span>
                N=<strong className="text-cyan-300">{selectedSpatial.visits}</strong>
              </span>
              <span>
                Q̂=<strong className="text-emerald-300">{formatPct(selectedSpatial.winRate)}</strong>
              </span>
              <span>
                σ²=<strong className="text-amber-300">{formatNum(selectedSpatial.variance)}</strong>
              </span>
              <span>
                95% CI=
                <strong className="text-foreground">
                  {selectedSpatial.ciLower !== null
                    ? `[${selectedSpatial.ciLower.toFixed(2)}, ${selectedSpatial.ciUpper?.toFixed(2)}]`
                    : '—'}
                </strong>
              </span>
            </div>
          </div>
        ) : viewMode === 'depth' && selectedDepth ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="outline" className="font-mono text-[11px] border-cyan-500/40 text-cyan-300">
              {selectedDepth.label}
            </Badge>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span>
                N=<strong className="text-cyan-300">{selectedDepth.visits}</strong>
              </span>
              <span>
                Q̂=<strong className="text-emerald-300">{formatPct(selectedDepth.winRate)}</strong>
              </span>
              <span>
                σ²=<strong className="text-amber-300">{formatNum(selectedDepth.variance)}</strong>
              </span>
              <span>
                95% CI=
                <strong className="text-foreground">
                  {selectedDepth.ciLower !== null
                    ? `[${selectedDepth.ciLower.toFixed(2)}, ${selectedDepth.ciUpper?.toFixed(2)}]`
                    : '—'}
                </strong>
              </span>
            </div>
          </div>
        ) : (
          <span className="text-muted-foreground">
            Hover or click any heatmap cell to inspect exact online Welford variance (σ²), visit share, and 95% Wilson confidence bounds.
          </span>
        )}
      </div>
    </div>
  );
};
