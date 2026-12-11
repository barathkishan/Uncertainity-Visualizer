import React, { useState } from 'react';
import Editor from '@monaco-editor/react';
import {
  MCTSSnapshot,
  PolicyTemplate,
  SavedRunSummary,
  SearchDiagnostics,
} from '@/types/mcts';
import { formatNum, formatPct } from '@/lib/colors';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Code2,
  GitCompare,
  Info,
  Play,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface Props {
  diagnostics: SearchDiagnostics;
  currentSnapshot: MCTSSnapshot | null;
  policyTemplates: PolicyTemplate[];
  customCode: string;
  onCustomCodeChange: (code: string) => void;
  onApplyCustomPolicy: (code: string) => void;
  savedRuns: SavedRunSummary[];
  comparisonSnapshot: MCTSSnapshot | null;
  comparisonTitle: string | null;
  onSaveCurrentRun: () => void;
  onLoadSavedRun: (runId: string, asComparison: boolean) => void;
  onDeleteSavedRun: (runId: string) => void;
  onClearComparison: () => void;
}

export const DiagnosticsAndPolicyLab: React.FC<Props> = ({
  diagnostics,
  currentSnapshot,
  policyTemplates,
  customCode,
  onCustomCodeChange,
  onApplyCustomPolicy,
  savedRuns,
  comparisonSnapshot,
  comparisonTitle,
  onSaveCurrentRun,
  onLoadSavedRun,
  onDeleteSavedRun,
  onClearComparison,
}) => {
  const [validationState, setValidationState] = useState<{
    status: 'idle' | 'valid' | 'invalid';
    message: string;
  }>({ status: 'idle', message: '' });

  const handleValidate = async (andRun = false) => {
    try {
      const base = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
      const res = await fetch(`${base}/api/policies/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: customCode }),
      });
      const data = await res.json();
      if (data.valid) {
        setValidationState({
          status: 'valid',
          message: `AST verified · test score = ${data.sampleScore}`,
        });
        if (andRun) {
          onApplyCustomPolicy(customCode);
        }
      } else {
        setValidationState({
          status: 'invalid',
          message: data.error || 'Policy validation failed',
        });
      }
    } catch (err: any) {
      setValidationState({
        status: 'invalid',
        message: err.message || 'Backend unreachable',
      });
    }
  };

  return (
    <div className="panel-glass rounded-xl p-4 flex flex-col gap-3">
      <Tabs defaultValue="diagnostics" className="w-full">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3 mb-3">
          <TabsList className="bg-secondary/80 border border-border h-8">
            <TabsTrigger value="diagnostics" className="text-xs h-7 px-2.5">
              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-cyan-400" />
              Search Diagnostics
            </TabsTrigger>
            <TabsTrigger value="policy-lab" className="text-xs h-7 px-2.5">
              <Code2 className="w-3.5 h-3.5 mr-1.5 text-purple-400" />
              Python Policy Lab
            </TabsTrigger>
            <TabsTrigger value="runs" className="text-xs h-7 px-2.5">
              <GitCompare className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
              Saved Runs & Compare ({savedRuns.length})
            </TabsTrigger>
          </TabsList>

          <Button
            variant="outline"
            size="sm"
            onClick={onSaveCurrentRun}
            disabled={!currentSnapshot || currentSnapshot.rollouts === 0}
            className="h-7 text-xs border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/15"
          >
            <Save className="w-3.5 h-3.5 mr-1.5" />
            Save Run Snapshot
          </Button>
        </div>

        {/* TAB 1: Automated Search Behaviour Diagnostics */}
        <TabsContent value="diagnostics" className="mt-0 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div className="rounded-lg bg-secondary/45 border border-border/70 p-2.5">
              <div className="text-[11px] text-muted-foreground">Visit Policy Entropy H(π)</div>
              <div className="text-base font-mono font-semibold text-cyan-300 mt-0.5">
                {formatNum(diagnostics.visitEntropy, 3)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                Eff. branching: {diagnostics.effectiveBranching.toFixed(2)} arms
              </div>
            </div>

            <div className="rounded-lg bg-secondary/45 border border-border/70 p-2.5">
              <div className="text-[11px] text-muted-foreground">Mean 95% CI Width</div>
              <div className="text-base font-mono font-semibold text-purple-300 mt-0.5">
                {formatNum(diagnostics.meanCiWidth, 3)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                Visit-weighted Wilson width
              </div>
            </div>

            <div className="rounded-lg bg-secondary/45 border border-border/70 p-2.5">
              <div className="text-[11px] text-muted-foreground">Weighted Variance σ²</div>
              <div className="text-base font-mono font-semibold text-amber-300 mt-0.5">
                {formatNum(diagnostics.weightedVariance, 3)}
              </div>
              <div className="text-[10px] text-muted-foreground">
                Leader switches: {diagnostics.leaderSwitches}
              </div>
            </div>
          </div>

          {/* Automated Pathology & Convergence Insights */}
          <div className="space-y-2">
            {diagnostics.insights.map((ins, i) => {
              const Icon =
                ins.severity === 'success'
                  ? CheckCircle2
                  : ins.severity === 'warning'
                    ? AlertTriangle
                    : Info;
              const style =
                ins.severity === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : ins.severity === 'warning'
                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                    : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-100';

              return (
                <div
                  key={i}
                  className={`rounded-lg border p-3 flex items-start gap-2.5 ${style}`}
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="space-y-0.5 text-xs">
                    <div className="font-semibold">{ins.title}</div>
                    <div className="text-foreground/80 leading-relaxed">{ins.detail}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>

        {/* TAB 2: Custom Python Selection Policy Editor */}
        <TabsContent value="policy-lab" className="mt-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground mr-1">Presets:</span>
              {policyTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onCustomCodeChange(tpl.code);
                    setValidationState({ status: 'idle', message: '' });
                  }}
                  className="px-2 py-1 rounded-md text-[11px] bg-secondary/70 hover:bg-purple-500/20 hover:text-purple-200 border border-border/80 transition-colors"
                  title={tpl.description}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg overflow-hidden border border-border/80 h-44">
            <Editor
              height="100%"
              language="python"
              theme="vs-dark"
              value={customCode}
              onChange={(val) => onCustomCodeChange(val || '')}
              options={{
                fontSize: 12.5,
                fontFamily: 'JetBrains Mono, Menlo, monospace',
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                lineNumbers: 'on',
                padding: { top: 10, bottom: 10 },
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-mono">
              {validationState.status === 'valid' && (
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {validationState.message}
                </span>
              )}
              {validationState.status === 'invalid' && (
                <span className="text-rose-400 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {validationState.message}
                </span>
              )}
              {validationState.status === 'idle' && (
                <span className="text-muted-foreground">
                  Available math symbols: sqrt, log, exp, tanh, min, max, abs, pow
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleValidate(false)}
                className="h-7 text-xs"
              >
                Validate AST
              </Button>
              <Button
                size="sm"
                onClick={() => handleValidate(true)}
                className="h-7 text-xs bg-purple-600 hover:bg-purple-500 text-white"
              >
                <Play className="w-3 h-3 mr-1" />
                Stream Custom Policy
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* TAB 3: SQLite Saved Runs & Side-by-Side Comparison */}
        <TabsContent value="runs" className="mt-0 space-y-3">
          {comparisonSnapshot && currentSnapshot && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <GitCompare className="w-3.5 h-3.5" />
                  A/B Policy Comparison vs. {comparisonTitle}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onClearComparison}
                  className="h-6 px-2 text-xs"
                >
                  Clear
                </Button>
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs font-mono">
                <div className="text-muted-foreground">Metric</div>
                <div className="text-cyan-300">Active Run</div>
                <div className="text-purple-300">Baseline</div>
                <div className="text-emerald-300">Delta</div>

                <div className="text-muted-foreground">Leader Q̂</div>
                <div>{formatPct(currentSnapshot.diagnostics.leaderWinRate)}</div>
                <div>{formatPct(comparisonSnapshot.diagnostics.leaderWinRate)}</div>
                <div>
                  {(
                    ((currentSnapshot.diagnostics.leaderWinRate || 0) -
                      (comparisonSnapshot.diagnostics.leaderWinRate || 0)) *
                    100
                  ).toFixed(1)}
                  %
                </div>

                <div className="text-muted-foreground">Entropy H</div>
                <div>{formatNum(currentSnapshot.diagnostics.visitEntropy, 3)}</div>
                <div>{formatNum(comparisonSnapshot.diagnostics.visitEntropy, 3)}</div>
                <div>
                  {(
                    currentSnapshot.diagnostics.visitEntropy -
                    comparisonSnapshot.diagnostics.visitEntropy
                  ).toFixed(3)}
                </div>

                <div className="text-muted-foreground">95% ΔCI</div>
                <div>{formatNum(currentSnapshot.diagnostics.meanCiWidth, 3)}</div>
                <div>{formatNum(comparisonSnapshot.diagnostics.meanCiWidth, 3)}</div>
                <div>
                  {(
                    currentSnapshot.diagnostics.meanCiWidth -
                    comparisonSnapshot.diagnostics.meanCiWidth
                  ).toFixed(3)}
                </div>
              </div>
            </div>
          )}

          {savedRuns.length === 0 ? (
            <div className="rounded-lg bg-secondary/35 border border-border/60 p-6 text-center text-xs text-muted-foreground">
              <Archive className="w-6 h-6 mx-auto mb-2 opacity-60" />
              No saved snapshots yet. Click <strong>Save Run Snapshot</strong> to persist runs to local SQLite for A/B policy comparison.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {savedRuns.map((run) => (
                <div
                  key={run.id}
                  className="rounded-lg bg-secondary/45 border border-border/70 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{run.title}</div>
                    <div className="text-[11px] text-muted-foreground font-mono flex flex-wrap gap-2 mt-0.5">
                      <span>Leader: {run.leaderAction || '—'}</span>
                      <span>Q̂={formatPct(run.leaderWinRate)}</span>
                      <span>H={formatNum(run.visitEntropy, 2)}</span>
                      <span>ΔCI={formatNum(run.meanCiWidth, 2)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => onLoadSavedRun(run.id, false)}
                    >
                      Load
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px] border-emerald-500/40 text-emerald-300"
                      onClick={() => onLoadSavedRun(run.id, true)}
                    >
                      Compare
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-rose-400 hover:text-rose-300"
                      onClick={() => onDeleteSavedRun(run.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
};
