import React, { useState } from 'react';
import {
  BoundEstimatorId,
  HeatmapMetric,
  MCTSSnapshot,
  SimulationConfig,
} from '@/types/mcts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  BookOpen,
  ChevronRight,
  Compass,
  HelpCircle,
  Lightbulb,
  Play,
  Sparkles,
  X,
} from 'lucide-react';

export interface WalkthroughScenario {
  id: string;
  step: number;
  title: string;
  tag: string;
  plainSummary: string;
  whatToWatch: string;
  interviewTakeaway: string;
  heatmapMetric: HeatmapMetric;
  boundEstimator: BoundEstimatorId;
  configPatch: Partial<SimulationConfig>;
}

export const WALKTHROUGH_SCENARIOS: WalkthroughScenario[] = [
  {
    id: 'storm-variance',
    step: 1,
    title: 'Spot the Risky Shortcut (Variance Heatmap)',
    tag: 'GridWorld · UCB1',
    plainSummary:
      'The AI starts at bottom-left (S) and wants to reach top-right (Goal). Going North is shorter, but crosses turbulent Storm cells that randomly crash into hazards.',
    whatToWatch:
      'Look at the 8×8 Heatmap (set to Variance σ²): the top-left Storm corridor lights up purple/orange (unpredictable outcomes), while the bottom-right Safe Detour stays calm and wins ~69% of the time.',
    interviewTakeaway:
      'Average win-rate alone hides risk—streaming online Welford variance exposes branches that look good on lucky rollouts but fail unpredictably.',
    heatmapMetric: 'variance',
    boundEstimator: 'wilson',
    configPatch: {
      envId: 'gridworld',
      preset: 'risky_shortcut',
      selectionPolicy: 'ucb1',
      explorationC: 1.41,
      rolloutPolicy: 'heuristic',
      totalBudget: 750,
      customMoves: undefined,
    },
  },
  {
    id: 'variance-aware-ucb',
    step: 2,
    title: 'Variance-Aware Pruning (UCB-Tuned)',
    tag: 'GridWorld · UCB-Tuned',
    plainSummary:
      'Same maze, but now the AI uses UCB-Tuned—a smarter selection rule that shrinks exploration bonuses using each node’s measured variance.',
    whatToWatch:
      'Look at the Heatmap (set to Visits N) and the Forest Plot: East (→) rapidly captures ~80%+ of visits, and the green "95% Certified" badge locks in once its confidence ribbon separates from North.',
    interviewTakeaway:
      'UCB-Tuned (Audibert et al.) replaces worst-case Hoeffding bounds with empirical variance, saving search budget on stable branches.',
    heatmapMetric: 'visits',
    boundEstimator: 'wilson',
    configPatch: {
      envId: 'gridworld',
      preset: 'risky_shortcut',
      selectionPolicy: 'ucb_tuned',
      explorationC: 1.15,
      rolloutPolicy: 'heuristic',
      totalBudget: 750,
      customMoves: undefined,
    },
  },
  {
    id: 'connect4-squeeze',
    step: 3,
    title: 'Connect-4 Must-Block Squeeze (Uncertainty Collapse)',
    tag: 'Connect-4 · Minimax MCTS',
    plainSummary:
      'Amber (Player 2) already has 3 vertical discs stacked in Column 3! If Cyan (Player 1) plays anywhere else, Amber wins immediately on the next turn.',
    whatToWatch:
      'Watch the Confidence Ribbon chart: all 6 non-blocking columns plunge toward 0% win-rate as MCTS discovers the opponent’s winning reply, funneling visits straight into Col 3.',
    interviewTakeaway:
      'Two-player MCTS uses negamax backpropagation (flipping reward 1 − r at opponent turns) so the search tree naturally models adversarial refutations.',
    heatmapMetric: 'visits',
    boundEstimator: 'wilson',
    configPatch: {
      envId: 'connect4',
      preset: 'endgame_defense',
      selectionPolicy: 'ucb1',
      explorationC: 1.41,
      rolloutPolicy: 'heuristic',
      totalBudget: 800,
      customMoves: undefined,
    },
  },
  {
    id: 'deceptive-trap',
    step: 4,
    title: 'Escaping a Deceptive Trap (Shrinking 95% Ribbons)',
    tag: '5-Arm Benchmark · Beta Bounds',
    plainSummary:
      'A classic 5-branch benchmark tree: Branch A is a bimodal deceptive trap, Branch C is pure 50/50 noise, and Branch B hides a consistent 82% optimum at depth 6.',
    whatToWatch:
      'Watch the shaded Bayesian Beta 95% ribbons narrow as rollouts increase (width shrinks at rate 1/√N). Branch E is pruned almost immediately once its upper bound drops below Branch B.',
    interviewTakeaway:
      'Visualizing confidence envelopes makes sample complexity tangible—you can see the exact rollout count where the optimal action becomes statistically certified.',
    heatmapMetric: 'ciWidth',
    boundEstimator: 'beta',
    configPatch: {
      envId: 'deceptive_tree',
      preset: 'coquelin_munos',
      selectionPolicy: 'ucb_tuned',
      explorationC: 1.25,
      rolloutPolicy: 'heuristic',
      totalBudget: 850,
      customMoves: undefined,
    },
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  activeScenarioId: string | null;
  onSelectScenario: (scenario: WalkthroughScenario) => void;
  snapshot: MCTSSnapshot | null;
}

export const GuidedWalkthrough: React.FC<Props> = ({
  isOpen,
  onClose,
  activeScenarioId,
  onSelectScenario,
  snapshot,
}) => {
  const [showGlossary, setShowGlossary] = useState(false);

  if (!isOpen) return null;

  const currentScenario =
    WALKTHROUGH_SCENARIOS.find((s) => s.id === activeScenarioId) ??
    WALKTHROUGH_SCENARIOS[0];

  // Live plain-English interpretation of current snapshot
  const livePlainEnglish = (() => {
    if (!snapshot || snapshot.rollouts === 0) {
      return 'Pick any guided scenario below to launch a live annotated MCTS run.';
    }
    const leader = snapshot.diagnostics.leaderAction || 'the leading move';
    const winPct = Math.round((snapshot.diagnostics.leaderWinRate ?? snapshot.rootWinRate) * 100);
    const certified = snapshot.diagnostics.certifiedBestAction;
    if (certified) {
      return `After ${snapshot.rollouts} practice rollouts, the AI has statistically proven at 95% confidence that "${certified}" (~${winPct}% expected score) beats every alternative.`;
    }
    return `After ${snapshot.rollouts} practice rollouts, the AI currently favors "${leader}" (~${winPct}% expected score), while still testing rival branches whose 95% confidence ribbons overlap.`;
  })();

  return (
    <section className="panel-glass rounded-xl p-4 border-cyan-500/35 bg-gradient-to-r from-cyan-950/35 via-slate-900/90 to-purple-950/30 space-y-3.5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">
                Interactive Guided Walkthrough & Plain-English Explainer
              </h2>
              <Badge className="bg-cyan-500/20 text-cyan-200 border-cyan-400/40 text-[10px] py-0">
                Interview & Demo Ready
              </Badge>
            </div>
            <p className="text-xs text-cyan-100/80 mt-0.5">{livePlainEnglish}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowGlossary((v) => !v)}
            className="h-7 text-xs border-purple-400/40 text-purple-200 hover:bg-purple-500/15"
          >
            <HelpCircle className="w-3.5 h-3.5 mr-1" />
            {showGlossary ? 'Hide Cheat Sheet' : '60-Sec Concept Cheat Sheet'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
            title="Close Guided Walkthrough"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Optional Plain-English Cheat Sheet */}
      {showGlossary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-0.5">
          <div className="rounded-lg bg-slate-950/75 border border-border/80 p-2.5 text-xs space-y-1">
            <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" /> 1. MCTS Rollouts
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Fast simulated "what-if" playouts from the current state. Each rollout does 4 steps:{' '}
              <strong className="text-foreground">Select → Expand → Simulate → Backpropagate</strong>.
            </p>
          </div>
          <div className="rounded-lg bg-slate-950/75 border border-border/80 p-2.5 text-xs space-y-1">
            <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" /> 2. Node Visits (N)
            </div>
            <p className="text-muted-foreground leading-relaxed">
              How many rollouts passed through a cell or move. Brighter cyan = where the AI focuses its thinking budget.
            </p>
          </div>
          <div className="rounded-lg bg-slate-950/75 border border-border/80 p-2.5 text-xs space-y-1">
            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" /> 3. Win-Rate Variance (σ²)
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Measures outcome volatility using Welford's online algorithm. High σ² (orange/gold) flags risky boom-or-bust moves.
            </p>
          </div>
          <div className="rounded-lg bg-slate-950/75 border border-border/80 p-2.5 text-xs space-y-1">
            <div className="font-semibold text-purple-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" /> 4. 95% Confidence Bounds
            </div>
            <p className="text-muted-foreground leading-relaxed">
              Shaded ribbons showing the plausible true win-rate range. Ribbons shrink at rate{' '}
              <code className="font-mono text-foreground">1/√N</code> as evidence accumulates.
            </p>
          </div>
        </div>
      )}

      {/* 4 Interactive 1-Click Story Scenarios */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {WALKTHROUGH_SCENARIOS.map((sc) => {
          const isActive = currentScenario.id === sc.id && activeScenarioId !== null;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => onSelectScenario(sc)}
              className={`rounded-xl p-3 border text-left transition-all flex flex-col justify-between gap-2 ${
                isActive
                  ? 'bg-cyan-500/15 border-cyan-400/70 shadow-md shadow-cyan-500/10'
                  : 'bg-slate-950/55 border-border/80 hover:border-cyan-500/40 hover:bg-slate-900/80'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                    Demo {sc.step} · {sc.tag}
                  </span>
                  <Play className="w-3 h-3 text-cyan-400 shrink-0" />
                </div>
                <div className="text-xs font-semibold text-foreground leading-snug">
                  {sc.title}
                </div>
              </div>
              <div className="text-[11px] text-muted-foreground line-clamp-2">
                {sc.plainSummary}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Scenario Annotated Callout */}
      <div className="rounded-lg bg-slate-950/80 border border-cyan-500/25 p-3 grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
        <div className="space-y-1">
          <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> What’s Happening
          </div>
          <p className="text-foreground/85 leading-relaxed">{currentScenario.plainSummary}</p>
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
            <ChevronRight className="w-3.5 h-3.5" /> What to Watch on Screen
          </div>
          <p className="text-foreground/85 leading-relaxed">{currentScenario.whatToWatch}</p>
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-amber-300 flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5" /> Key Technical Takeaway
          </div>
          <p className="text-foreground/85 leading-relaxed">
            {currentScenario.interviewTakeaway}
          </p>
        </div>
      </div>
    </section>
  );
};
