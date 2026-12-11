import React, { useMemo, useState } from 'react';
import {
  BoundEstimatorId,
  BoundEstimatorInfo,
  ConvergencePoint,
  RootActionTelemetry,
} from '@/types/mcts';
import { formatNum, formatPct, getActionColor } from '@/lib/colors';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Eye, ShieldCheck, TrendingUp } from 'lucide-react';

interface Props {
  rootActions: RootActionTelemetry[];
  history: ConvergencePoint[];
  boundEstimator: BoundEstimatorId;
  boundEstimators: BoundEstimatorInfo[];
  onEstimatorChange: (id: BoundEstimatorId) => void;
  certifiedBest: string | null;
}

export const ConfidenceBoundsChart: React.FC<Props> = ({
  rootActions,
  history,
  boundEstimator,
  boundEstimators,
  onEstimatorChange,
  certifiedBest,
}) => {
  const [hiddenActions, setHiddenActions] = useState<Set<number>>(new Set());
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const toggleAction = (actionId: number) => {
    setHiddenActions((prev) => {
      const next = new Set(prev);
      if (next.has(actionId)) {
        next.delete(actionId);
      } else if (next.size < rootActions.length - 1) {
        next.add(actionId);
      }
      return next;
    });
  };

  // Compute leader LCB & best rival UCB for visual separation threshold
  const separationLine = useMemo(() => {
    const visited = rootActions.filter((a) => a.visits > 0);
    if (visited.length < 2) return null;
    const sorted = [...visited].sort((a, b) => b.visits - a.visits);
    const leader = sorted[0];
    const maxOtherUpper = Math.max(
      ...sorted.slice(1).map((a) => a.bounds[boundEstimator].upper)
    );
    return {
      leaderLabel: leader.shortLabel,
      leaderLower: leader.bounds[boundEstimator].lower,
      maxOtherUpper,
    };
  }, [rootActions, boundEstimator]);

  // Build SVG paths for real-time confidence ribbons across rollouts
  const W = 680;
  const H = 225;
  const PAD = { top: 14, right: 16, bottom: 26, left: 42 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const maxRollout = history.length > 0 ? Math.max(10, history[history.length - 1].rollout) : 100;
  const minRollout = history.length > 0 ? history[0].rollout : 1;

  const xScale = (r: number) => {
    if (maxRollout <= minRollout) return PAD.left + plotW;
    return PAD.left + ((r - minRollout) / (maxRollout - minRollout)) * plotW;
  };
  const yScale = (v: number) => PAD.top + (1 - Math.max(0, Math.min(1, v))) * plotH;

  const actionSeries = useMemo(() => {
    return rootActions.map((act, idx) => {
      const color = getActionColor(idx);
      const key = String(act.action);
      const pts: { x: number; meanY: number; loY: number; hiY: number; raw: ConvergencePoint }[] = [];

      for (const h of history) {
        const entry = h.actions[key];
        if (!entry || entry.visits <= 0) continue;
        const [lo, hi] = entry[boundEstimator] ?? entry.wilson;
        pts.push({
          x: xScale(h.rollout),
          meanY: yScale(entry.mean),
          loY: yScale(lo),
          hiY: yScale(hi),
          raw: h,
        });
      }

      let linePath = '';
      let areaPath = '';
      if (pts.length === 1) {
        const p = pts[0];
        linePath = `M ${p.x - 2} ${p.meanY} L ${p.x + 2} ${p.meanY}`;
      } else if (pts.length > 1) {
        linePath = pts
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.meanY.toFixed(1)}`)
          .join(' ');
        const upperStr = pts
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.hiY.toFixed(1)}`)
          .join(' ');
        const lowerStr = [...pts]
          .reverse()
          .map((p) => `L ${p.x.toFixed(1)} ${p.loY.toFixed(1)}`)
          .join(' ');
        areaPath = `${upperStr} ${lowerStr} Z`;
      }

      return {
        action: act.action,
        label: act.label,
        shortLabel: act.shortLabel,
        color,
        linePath,
        areaPath,
        hidden: hiddenActions.has(act.action),
      };
    });
  }, [rootActions, history, boundEstimator, hiddenActions, maxRollout, minRollout]);

  const activePoint =
    hoverIdx !== null && history[hoverIdx]
      ? history[hoverIdx]
      : history.length > 0
        ? history[history.length - 1]
        : null;

  const activeEstimatorMeta = boundEstimators.find((b) => b.id === boundEstimator);

  return (
    <div className="panel-glass rounded-xl p-4 flex flex-col gap-4">
      {/* Header & Estimator Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/30">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight">
                Real-Time Confidence & Uncertainty Bounds
              </h2>
              {certifiedBest && (
                <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] py-0 px-1.5">
                  <CheckCircle2 className="w-3 h-3 mr-1" />
                  95% Certified: {certifiedBest}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {activeEstimatorMeta?.description ||
                'Shaded 95% uncertainty envelopes contracting across MCTS rollouts'}
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-lg bg-secondary/80 p-0.5 border border-border">
          {boundEstimators.map((est) => (
            <button
              key={est.id}
              type="button"
              onClick={() => onEstimatorChange(est.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                boundEstimator === est.id
                  ? 'bg-purple-500/25 text-purple-200 border border-purple-400/50'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {est.id === 'wilson'
                ? 'Wilson 95%'
                : est.id === 'beta'
                  ? 'Beta Posterior'
                  : est.id === 'hoeffding'
                    ? 'Hoeffding/UCB'
                    : 'Welford ±SE'}
            </button>
          ))}
        </div>
      </div>

      {/* Action Legend Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-muted-foreground mr-1 flex items-center gap-1">
          <Eye className="w-3 h-3" /> Toggle Arms:
        </span>
        {rootActions.map((act, idx) => {
          const color = getActionColor(idx);
          const isHidden = hiddenActions.has(act.action);
          return (
            <button
              key={act.action}
              type="button"
              onClick={() => toggleAction(act.action)}
              className={`px-2 py-0.5 rounded-full text-[11px] font-mono border flex items-center gap-1.5 transition-opacity ${
                isHidden
                  ? 'opacity-35 border-border bg-secondary/30'
                  : 'border-white/15 bg-secondary/70'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
              <span>{act.shortLabel}</span>
              <span className="text-muted-foreground">({act.visits})</span>
            </button>
          );
        })}
      </div>

      {/* SVG Confidence Ribbon Trajectory Chart */}
      <div className="relative rounded-lg bg-slate-950/65 border border-border/70 p-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[215px] select-none overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            if (history.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * W;
            const ratio = Math.max(0, Math.min(1, (relX - PAD.left) / plotW));
            const targetRollout = minRollout + ratio * (maxRollout - minRollout);
            let bestI = 0;
            let bestDist = Infinity;
            history.forEach((pt, idx) => {
              const d = Math.abs(pt.rollout - targetRollout);
              if (d < bestDist) {
                bestDist = d;
                bestI = idx;
              }
            });
            setHoverIdx(bestI);
          }}
        >
          {/* Horizontal Win-Rate Gridlines */}
          {[0, 0.25, 0.5, 0.75, 1.0].map((tick) => {
            const y = yScale(tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={y}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.14)"
                  strokeDasharray={tick === 0.5 ? '4 4' : undefined}
                />
                <text
                  x={PAD.left - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  {(tick * 100).toFixed(0)}%
                </text>
              </g>
            );
          })}

          {/* Shaded 95% Uncertainty Envelopes */}
          {actionSeries.map(
            (s) =>
              !s.hidden &&
              s.areaPath && (
                <path
                  key={`area-${s.action}`}
                  d={s.areaPath}
                  fill={s.color}
                  fillOpacity={0.15}
                  stroke="none"
                />
              )
          )}

          {/* Mean Win-Rate Trajectories */}
          {actionSeries.map(
            (s) =>
              !s.hidden &&
              s.linePath && (
                <path
                  key={`line-${s.action}`}
                  d={s.linePath}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )
          )}

          {/* Hover Crosshair */}
          {activePoint && (
            <line
              x1={xScale(activePoint.rollout)}
              x2={xScale(activePoint.rollout)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="rgba(226, 232, 240, 0.35)"
              strokeDasharray="3 3"
            />
          )}

          {/* X-Axis Labels */}
          <text
            x={PAD.left}
            y={H - 6}
            textAnchor="start"
            className="fill-slate-400 font-mono text-[10px]"
          >
            Rollout {minRollout}
          </text>
          <text
            x={PAD.left + plotW / 2}
            y={H - 6}
            textAnchor="middle"
            className="fill-slate-500 font-mono text-[10px]"
          >
            MCTS Rollouts (Shaded = 95% Uncertainty Ribbon)
          </text>
          <text
            x={W - PAD.right}
            y={H - 6}
            textAnchor="end"
            className="fill-slate-400 font-mono text-[10px]"
          >
            Rollout {maxRollout}
          </text>
        </svg>

        {/* Crosshair Readout Strip */}
        {activePoint && (
          <div className="mt-1 pt-1.5 border-t border-border/50 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <span className="text-muted-foreground">
              @ Rollout <strong className="text-foreground">{activePoint.rollout}</strong>:
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {rootActions
                .filter((a) => !hiddenActions.has(a.action))
                .slice(0, 5)
                .map((act, idx) => {
                  const pt = activePoint.actions[String(act.action)];
                  if (!pt) return null;
                  const [lo, hi] = pt[boundEstimator] ?? pt.wilson;
                  return (
                    <span key={act.action} className="flex items-center gap-1">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: getActionColor(idx) }}
                      />
                      <span className="text-foreground/90">{act.shortLabel}:</span>
                      <span>{(pt.mean * 100).toFixed(1)}%</span>
                      <span className="text-muted-foreground">
                        [{(lo * 100).toFixed(0)},{(hi * 100).toFixed(0)}]
                      </span>
                    </span>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* Root Action Forest Plot (95% CI Whiskers + Variance + Visit Share) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-foreground/90 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            Root Action Uncertainty Forest Plot & Exploration Bonus
          </span>
          {separationLine && (
            <span className="text-[11px] font-mono text-muted-foreground">
              Leader LCB:{' '}
              <strong className="text-cyan-300">
                {(separationLine.leaderLower * 100).toFixed(1)}%
              </strong>{' '}
              vs Max Rival UCB:{' '}
              <strong className="text-amber-300">
                {(separationLine.maxOtherUpper * 100).toFixed(1)}%
              </strong>
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          {rootActions.map((act, idx) => {
            const color = getActionColor(idx);
            const b = act.bounds[boundEstimator];
            const leftPct = b.lower * 100;
            const widthPct = Math.max(1, (b.upper - b.lower) * 100);
            const meanPct = act.winRate * 100;

            return (
              <div
                key={act.action}
                className="grid grid-cols-[118px_1fr_175px] sm:grid-cols-[140px_1fr_215px] items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-secondary/40 border border-border/60"
              >
                {/* Action Name & Visit Share */}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-xs font-medium truncate" title={act.label}>
                      {act.label}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <div className="h-1 flex-1 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.round(act.visitShare * 100)}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {Math.round(act.visitShare * 100)}%
                    </span>
                  </div>
                </div>

                {/* Horizontal [0, 1] Confidence Whisker Bar */}
                <div className="relative h-6 rounded bg-slate-950/80 border border-white/5 flex items-center">
                  {/* 50% Midline */}
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-700/60" />

                  {/* Rival Upper Bound Threshold Line */}
                  {separationLine && (
                    <div
                      className="absolute top-0 bottom-0 w-px bg-emerald-400/50"
                      style={{ left: `${separationLine.leaderLower * 100}%` }}
                      title="Leader 95% Lower Bound"
                    />
                  )}

                  {act.visits > 0 && (
                    <>
                      {/* 95% Interval Band */}
                      <div
                        className="absolute h-2.5 rounded-full opacity-40"
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: color,
                        }}
                      />
                      {/* Whisker End Caps */}
                      <div
                        className="absolute h-3.5 w-0.5 rounded"
                        style={{ left: `${leftPct}%`, backgroundColor: color }}
                      />
                      <div
                        className="absolute h-3.5 w-0.5 rounded"
                        style={{ left: `${b.upper * 100}%`, backgroundColor: color }}
                      />
                      {/* Empirical Mean Point */}
                      <div
                        className="absolute w-2.5 h-2.5 -ml-1.25 rounded-full border-2 border-slate-950 shadow"
                        style={{ left: `${meanPct}%`, backgroundColor: '#ffffff' }}
                        title={`Mean Win Rate: ${formatPct(act.winRate)}`}
                      />
                    </>
                  )}
                </div>

                {/* Right Stats Readout */}
                <div className="flex items-center justify-end gap-2 font-mono text-[11px]">
                  <span title="Empirical Win Rate">
                    Q=<strong className="text-foreground">{formatPct(act.winRate, 1)}</strong>
                  </span>
                  <span
                    title="Online Welford Variance"
                    className={act.variance >= 0.16 ? 'text-amber-300' : 'text-muted-foreground'}
                  >
                    σ²={formatNum(act.variance, 2)}
                  </span>
                  <span title="Selection Score" className="text-cyan-300 hidden sm:inline">
                    U={act.ucbScore !== null ? act.ucbScore.toFixed(2) : '∞'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
