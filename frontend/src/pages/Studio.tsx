import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoundEstimatorId,
  CatalogData,
  HeatmapMetric,
  MCTSSnapshot,
  SavedRunSummary,
  SelectionPolicyId,
  SimulationConfig,
} from '@/types/mcts';
import { formatNum, formatPct } from '@/lib/colors';
import { SpatialAndDepthHeatmap } from '@/components/mcts/SpatialAndDepthHeatmap';
import { ConfidenceBoundsChart } from '@/components/mcts/ConfidenceBoundsChart';
import { SearchTreeExplorer } from '@/components/mcts/SearchTreeExplorer';
import { DiagnosticsAndPolicyLab } from '@/components/mcts/DiagnosticsAndPolicyLab';
import {
  GuidedWalkthrough,
  WalkthroughScenario,
} from '@/components/mcts/GuidedWalkthrough';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import {
  Activity,
  Compass,
  Cpu,
  FastForward,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  StepForward,
  Wifi,
  WifiOff,
} from 'lucide-react';

const DEFAULT_CUSTOM_CODE = `def selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25):
    # Risk-averse UCB: penalizes high-variance trap branches while exploring
    explore = c * sqrt(log(max(2, parent_visits)) / max(1, child_visits))
    risk_penalty = 0.45 * variance
    return win_rate - risk_penalty + explore
`;

const LOCAL_RUNS_STORAGE_KEY = 'mcts_studio_saved_runs_v2';
const MAX_CLIENT_SAVED_RUNS = 15;
const MAX_PUBLIC_ROLLOUTS = 1500;

interface LocalSavedRecord {
  summary: SavedRunSummary;
  snapshot: MCTSSnapshot;
}

function loadLocalSavedRecords(): LocalSavedRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_RUNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalSavedRecords(records: LocalSavedRecord[]) {
  try {
    localStorage.setItem(
      LOCAL_RUNS_STORAGE_KEY,
      JSON.stringify(records.slice(0, MAX_CLIENT_SAVED_RUNS))
    );
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
  return `${base}${path}`;
}

function resolveWsUrl(): string {
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  if (envUrl) {
    return envUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/api/ws/mcts';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/ws/mcts`;
}

function prefersServerlessHttp(): boolean {
  return window.location.hostname.endsWith('.vercel.app');
}

const SPEED_MODES = {
  diagnostic: { label: 'Diagnostic (Slow)', batchSize: 6, delayMs: 75 },
  balanced: { label: 'Live Stream', batchSize: 20, delayMs: 35 },
  turbo: { label: 'Turbo', batchSize: 60, delayMs: 16 },
} as const;

type SpeedModeKey = keyof typeof SPEED_MODES;
type TransportMode = 'ws' | 'http';

const Studio: React.FC = () => {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [savedRecords, setSavedRecords] = useState<LocalSavedRecord[]>(() =>
    loadLocalSavedRecords()
  );
  const [transportMode, setTransportMode] = useState<TransportMode>(() =>
    prefersServerlessHttp() ? 'http' : 'ws'
  );
  const [connected, setConnected] = useState<boolean>(() => prefersServerlessHttp());
  const [isRunning, setIsRunning] = useState(false);
  const [snapshot, setSnapshot] = useState<MCTSSnapshot | null>(null);
  const [comparisonSnapshot, setComparisonSnapshot] = useState<MCTSSnapshot | null>(null);
  const [comparisonTitle, setComparisonTitle] = useState<string | null>(null);

  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>('visits');
  const [boundEstimator, setBoundEstimator] = useState<BoundEstimatorId>('wilson');
  const [speedMode, setSpeedMode] = useState<SpeedModeKey>('balanced');
  const [walkthroughOpen, setWalkthroughOpen] = useState(true);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);

  const [config, setConfig] = useState<SimulationConfig>({
    envId: 'gridworld',
    preset: 'risky_shortcut',
    selectionPolicy: 'ucb1',
    explorationC: 1.41,
    rolloutPolicy: 'heuristic',
    totalBudget: 750,
    batchSize: SPEED_MODES.balanced.batchSize,
    delayMs: SPEED_MODES.balanced.delayMs,
    customPolicyCode: DEFAULT_CUSTOM_CODE,
    customMoves: undefined,
  });

  const wsRef = useRef<WebSocket | null>(null);
  const httpAbortRef = useRef<AbortController | null>(null);
  const initialStartedRef = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const transportRef = useRef(transportMode);
  transportRef.current = transportMode;

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // Stateless HTTPS NDJSON streaming runner (used automatically on Vercel Serverless)
  const runHttpStream = useCallback(
    async (
      runCfg: SimulationConfig,
      opts: { seed?: number; fastForwardTo?: number; targetBudget?: number } = {}
    ) => {
      httpAbortRef.current?.abort();
      const controller = new AbortController();
      httpAbortRef.current = controller;

      const seed = opts.seed ?? Math.floor(Math.random() * 900_000) + 1;
      const fastForwardTo = opts.fastForwardTo ?? 0;
      const totalBudget = Math.min(
        MAX_PUBLIC_ROLLOUTS,
        opts.targetBudget ?? runCfg.totalBudget
      );

      setIsRunning(true);
      setConnected(true);

      try {
        const res = await fetch(apiUrl('/api/simulate/stream'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            envId: runCfg.envId,
            preset: runCfg.preset,
            selectionPolicy: runCfg.selectionPolicy,
            explorationC: runCfg.explorationC,
            rolloutPolicy: runCfg.rolloutPolicy,
            totalBudget,
            batchSize: runCfg.batchSize,
            delayMs: Math.min(90, runCfg.delayMs),
            fastForwardTo,
            customPolicyCode:
              runCfg.selectionPolicy === 'custom' ? runCfg.customPolicyCode : undefined,
            customMoves: runCfg.customMoves,
            seed,
          }),
        });

        if (!res.ok) {
          let errMsg = `Request failed (${res.status})`;
          try {
            const errJson = await res.json();
            errMsg = errJson.detail || errMsg;
          } catch {
            // ignore
          }
          setIsRunning(false);
          toast.error(errMsg);
          return;
        }

        if (!res.body) {
          setIsRunning(false);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const msg = JSON.parse(trimmed);
              if (msg.type === 'frame') {
                setSnapshot(msg.snapshot);
                setIsRunning(Boolean(msg.isRunning));
              }
            } catch {
              // ignore partial line
            }
          }
        }

        if (buffer.trim()) {
          try {
            const msg = JSON.parse(buffer.trim());
            if (msg.type === 'frame') {
              setSnapshot(msg.snapshot);
              setIsRunning(Boolean(msg.isRunning));
            }
          } catch {
            // ignore
          }
        }
        setIsRunning(false);
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          setIsRunning(false);
          return;
        }
        setIsRunning(false);
        setConnected(false);
        toast.error('Connection interrupted while streaming rollouts.');
      }
    },
    []
  );

  const launchSimulation = useCallback(
    (override?: Partial<SimulationConfig>, startPaused = false) => {
      const merged: SimulationConfig = {
        ...configRef.current,
        ...override,
        totalBudget: Math.min(
          MAX_PUBLIC_ROLLOUTS,
          override?.totalBudget ?? configRef.current.totalBudget
        ),
      };
      setConfig(merged);

      if (transportRef.current === 'ws') {
        const ok = sendWs({
          action: 'start',
          config: {
            ...merged,
            startPaused,
          },
        });
        if (!ok) {
          // Seamlessly fall back to HTTPS streaming
          setTransportMode('http');
          transportRef.current = 'http';
          void runHttpStream(merged);
        }
      } else {
        void runHttpStream(merged);
      }
    },
    [runHttpStream, sendWs]
  );

  // Fetch static catalog on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(apiUrl('/api/catalog'));
        if (res.ok) {
          const data: CatalogData = await res.json();
          setCatalog(data);
          setConnected(true);
          if (data.policyTemplates?.length > 0) {
            setConfig((prev) => ({
              ...prev,
              customPolicyCode: data.policyTemplates[0].code,
            }));
          }
        }
      } catch {
        toast.error('Could not reach MCTS backend API.');
      }
    })();
  }, []);

  // Transport initialization: WebSocket locally, automatic HTTPS stream on Vercel
  useEffect(() => {
    if (prefersServerlessHttp()) {
      setTransportMode('http');
      setConnected(true);
      if (!initialStartedRef.current) {
        initialStartedRef.current = true;
        void runHttpStream(configRef.current);
      }
      return () => {
        httpAbortRef.current?.abort();
      };
    }

    let cancelled = false;
    let openedOnce = false;

    const ws = new WebSocket(resolveWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      if (cancelled) return;
      openedOnce = true;
      setTransportMode('ws');
      setConnected(true);
      if (!initialStartedRef.current) {
        initialStartedRef.current = true;
        ws.send(
          JSON.stringify({
            action: 'start',
            config: configRef.current,
          })
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'frame') {
          setIsRunning(Boolean(msg.isRunning));
          setSnapshot(msg.snapshot);
        } else if (msg.type === 'error') {
          setIsRunning(false);
          toast.error(msg.message || 'Simulation error');
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (cancelled) return;
      if (!openedOnce) {
        // WebSocket endpoint unavailable (e.g. custom Vercel domain) -> seamlessly switch to HTTPS stream
        setTransportMode('http');
        transportRef.current = 'http';
        setConnected(true);
        if (!initialStartedRef.current) {
          initialStartedRef.current = true;
          void runHttpStream(configRef.current);
        }
      } else {
        setConnected(false);
        setIsRunning(false);
      }
    };

    return () => {
      cancelled = true;
      httpAbortRef.current?.abort();
      ws.close();
    };
  }, [runHttpStream]);

  const activeEnvInfo = useMemo(
    () => catalog?.environments.find((e) => e.id === config.envId),
    [catalog, config.envId]
  );

  const activePolicyInfo = useMemo(
    () => catalog?.selectionPolicies.find((p) => p.id === config.selectionPolicy),
    [catalog, config.selectionPolicy]
  );

  const handlePause = () => {
    if (transportMode === 'ws') {
      sendWs({ action: 'pause' });
    } else {
      httpAbortRef.current?.abort();
      setIsRunning(false);
    }
  };

  const handleResume = () => {
    const snap = snapshotRef.current;
    if (transportMode === 'ws') {
      if (snap && snap.rollouts < snap.totalBudget) {
        sendWs({ action: 'resume' });
      } else {
        launchSimulation();
      }
    } else {
      if (snap && snap.rollouts > 0 && snap.rollouts < MAX_PUBLIC_ROLLOUTS) {
        const nextTarget =
          snap.rollouts < config.totalBudget
            ? config.totalBudget
            : Math.min(MAX_PUBLIC_ROLLOUTS, snap.rollouts + 200);
        void runHttpStream(configRef.current, {
          seed: snap.seed,
          fastForwardTo: snap.rollouts,
          targetBudget: nextTarget,
        });
      } else {
        launchSimulation();
      }
    }
  };

  const handleStep = (count: number) => {
    const snap = snapshotRef.current;
    if (!snap) return;
    if (snap.rollouts >= MAX_PUBLIC_ROLLOUTS) {
      toast.info(`Public run cap (${MAX_PUBLIC_ROLLOUTS} rollouts) reached. Click Restart Run.`);
      return;
    }

    if (transportMode === 'ws') {
      sendWs({ action: 'step', count });
    } else {
      const target = Math.min(MAX_PUBLIC_ROLLOUTS, snap.rollouts + count);
      void runHttpStream(
        { ...configRef.current, batchSize: count, delayMs: 0 },
        {
          seed: snap.seed,
          fastForwardTo: snap.rollouts,
          targetBudget: target,
        }
      );
    }
  };

  const handleEnvironmentChange = (newEnvId: string) => {
    const envMeta = catalog?.environments.find((e) => e.id === newEnvId);
    const firstPreset = envMeta?.presets[0]?.id || '';
    launchSimulation({
      envId: newEnvId,
      preset: firstPreset,
      customMoves: undefined,
    });
  };

  const handlePresetChange = (newPreset: string) => {
    launchSimulation({
      preset: newPreset,
      customMoves: undefined,
    });
  };

  const handlePolicyChange = (newPolicy: SelectionPolicyId) => {
    launchSimulation({ selectionPolicy: newPolicy });
  };

  const handleSpeedChange = (mode: SpeedModeKey) => {
    setSpeedMode(mode);
    const { batchSize, delayMs } = SPEED_MODES[mode];
    setConfig((prev) => ({ ...prev, batchSize, delayMs }));
    if (transportMode === 'ws') {
      sendWs({ action: 'update_speed', batchSize, delayMs });
    }
  };

  const handlePlayConnect4Column = (col: number) => {
    const existingMoves =
      config.customMoves ??
      snapshot?.spatialHeatmap.appliedMoves ??
      activeEnvInfo?.presets.find((p) => p.id === config.preset)?.moves ??
      [];
    if (existingMoves.length >= 42) return;
    const updatedMoves = [...existingMoves, col];
    launchSimulation({
      envId: 'connect4',
      customMoves: updatedMoves,
    });
  };

  const handleResetConnect4Moves = () => {
    launchSimulation({ customMoves: undefined });
  };

  const handleSelectWalkthroughScenario = (scenario: WalkthroughScenario) => {
    setActiveScenarioId(scenario.id);
    setHeatmapMetric(scenario.heatmapMetric);
    setBoundEstimator(scenario.boundEstimator);
    launchSimulation(scenario.configPatch);
  };

  // Per-browser isolated snapshot storage (safe against multi-user abuse & serverless cold starts)
  const handleSaveCurrentRun = () => {
    if (!snapshot) return;
    const id = Math.random().toString(36).slice(2, 10);
    const title = `${snapshot.envId} · ${snapshot.selectionPolicy.toUpperCase()} (c=${snapshot.explorationC.toFixed(2)}, N=${snapshot.rollouts})`;
    const summary: SavedRunSummary = {
      id,
      title,
      createdAt: new Date().toISOString(),
      envId: snapshot.envId,
      envName: snapshot.envName,
      preset: snapshot.preset,
      selectionPolicy: snapshot.selectionPolicy,
      explorationC: snapshot.explorationC,
      rolloutPolicy: snapshot.rolloutPolicy,
      rollouts: snapshot.rollouts,
      totalNodes: snapshot.totalNodes,
      leaderAction: snapshot.diagnostics.leaderAction,
      leaderWinRate: snapshot.diagnostics.leaderWinRate ?? snapshot.rootWinRate,
      visitEntropy: snapshot.diagnostics.visitEntropy,
      meanCiWidth: snapshot.diagnostics.meanCiWidth,
      weightedVariance: snapshot.diagnostics.weightedVariance,
      certifiedBest: snapshot.diagnostics.certifiedBestAction,
    };

    setSavedRecords((prev) => {
      const updated = [{ summary, snapshot }, ...prev].slice(0, MAX_CLIENT_SAVED_RUNS);
      persistLocalSavedRecords(updated);
      return updated;
    });
    toast.success(`Saved snapshot: ${title}`);
  };

  const handleLoadSavedRun = (runId: string, asComparison: boolean) => {
    const found = savedRecords.find((r) => r.summary.id === runId);
    if (!found) {
      toast.error('Saved snapshot not found.');
      return;
    }
    if (asComparison) {
      setComparisonSnapshot(found.snapshot);
      setComparisonTitle(found.summary.title);
      toast.info(`Comparing active run against "${found.summary.title}"`);
    } else {
      handlePause();
      setSnapshot(found.snapshot);
      toast.success(`Loaded snapshot "${found.summary.title}"`);
    }
  };

  const handleDeleteSavedRun = (runId: string) => {
    setSavedRecords((prev) => {
      const updated = prev.filter((r) => r.summary.id !== runId);
      persistLocalSavedRecords(updated);
      return updated;
    });
    toast.info('Deleted saved snapshot.');
  };

  const savedRunsList = useMemo(
    () => savedRecords.map((r) => r.summary),
    [savedRecords]
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Scientific Telemetry Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-lg">
        <div className="max-w-[1640px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-purple-500 p-[1px] shadow-lg shadow-cyan-500/15">
              <div className="w-full h-full rounded-[11px] bg-slate-950 flex items-center justify-center">
                <Activity className="w-4 h-4 text-cyan-300" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight">
                  Uncertainty Visualizer
                </h1>
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono border-cyan-500/40 text-cyan-300 py-0"
                >
                  MCTS Rollout Diagnostics
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground hidden sm:block">
                Real-time confidence bounds, Welford win-rate variance & node-visit heatmaps
              </p>
            </div>
          </div>

          {/* Transport & Stream Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWalkthroughOpen((v) => !v)}
              className={`h-8 text-xs ${
                walkthroughOpen
                  ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                  : 'border-border text-muted-foreground'
              }`}
            >
              <Compass className="w-3.5 h-3.5 mr-1.5" />
              Guided Demo
            </Button>

            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono border ${
                connected
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
              title={
                transportMode === 'ws'
                  ? 'Connected via persistent WebSocket (/api/ws/mcts)'
                  : 'Connected via HTTPS NDJSON stream (/api/simulate/stream)'
              }
            >
              {connected ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{isRunning ? 'STREAMING' : 'READY'}</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>OFFLINE</span>
                </>
              )}
            </div>

            {isRunning ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handlePause}
                className="h-8 text-xs border-amber-500/40 text-amber-200 hover:bg-amber-500/15"
              >
                <Pause className="w-3.5 h-3.5 mr-1.5" />
                Pause
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={handleResume}
                className="h-8 text-xs border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/15"
              >
                <Play className="w-3.5 h-3.5 mr-1.5" />
                {snapshot && snapshot.rollouts > 0 && snapshot.rollouts < snapshot.totalBudget
                  ? 'Resume'
                  : 'Stream Rollouts'}
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleStep(1)}
              disabled={!snapshot || isRunning}
              title="Execute exactly 1 MCTS rollout"
              className="h-8 text-xs font-mono"
            >
              <StepForward className="w-3.5 h-3.5 mr-1" />
              +1
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleStep(25)}
              disabled={!snapshot || isRunning}
              title="Execute 25 MCTS rollouts"
              className="h-8 text-xs font-mono"
            >
              <FastForward className="w-3.5 h-3.5 mr-1" />
              +25
            </Button>

            <Button
              size="sm"
              onClick={() => launchSimulation()}
              className="h-8 text-xs bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Restart Run
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-[1640px] w-full mx-auto px-4 py-4 flex-1 flex flex-col gap-4">
        <GuidedWalkthrough
          isOpen={walkthroughOpen}
          onClose={() => setWalkthroughOpen(false)}
          activeScenarioId={activeScenarioId}
          onSelectScenario={handleSelectWalkthroughScenario}
          snapshot={snapshot}
        />

        {/* Simulation Parameter Control Strip */}
        <section className="panel-glass rounded-xl p-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 items-end">
            {/* 1. Environment */}
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                MCTS Domain
              </label>
              <select
                value={config.envId}
                onChange={(e) => handleEnvironmentChange(e.target.value)}
                className="w-full h-9 rounded-lg bg-input border border-border px-2.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-cyan-400"
              >
                {(catalog?.environments || []).map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Scenario Preset */}
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Diagnostic Scenario
              </label>
              <select
                value={config.preset}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full h-9 rounded-lg bg-input border border-border px-2.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-cyan-400"
              >
                {(activeEnvInfo?.presets || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Tree Selection Policy */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Selection Bound Policy
                </label>
                <span className="text-[10px] font-mono text-cyan-300 truncate max-w-[155px]">
                  {activePolicyInfo?.formula}
                </span>
              </div>
              <select
                value={config.selectionPolicy}
                onChange={(e) => handlePolicyChange(e.target.value as SelectionPolicyId)}
                className="w-full h-9 rounded-lg bg-input border border-border px-2.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-cyan-400"
              >
                {(catalog?.selectionPolicies || []).map((pol) => (
                  <option key={pol.id} value={pol.id}>
                    {pol.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 4. Exploration Constant c & Rollout Budget */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[11px] text-muted-foreground">Explore c</span>
                  <span className="font-mono text-cyan-300 font-semibold">
                    {config.explorationC.toFixed(2)}
                  </span>
                </div>
                <Slider
                  value={[config.explorationC]}
                  min={0.15}
                  max={3.5}
                  step={0.05}
                  onValueChange={([val]) =>
                    setConfig((prev) => ({ ...prev, explorationC: val }))
                  }
                  onValueCommit={([val]) => launchSimulation({ explorationC: val })}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[11px] text-muted-foreground">Rollouts</span>
                  <span className="font-mono text-purple-300 font-semibold">
                    {config.totalBudget}
                  </span>
                </div>
                <Slider
                  value={[config.totalBudget]}
                  min={150}
                  max={MAX_PUBLIC_ROLLOUTS}
                  step={50}
                  onValueChange={([val]) =>
                    setConfig((prev) => ({ ...prev, totalBudget: val }))
                  }
                  onValueCommit={([val]) => launchSimulation({ totalBudget: val })}
                />
              </div>
            </div>

            {/* 5. Rollout Heuristic & Stream Cadence */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Rollout Sim
                </label>
                <select
                  value={config.rolloutPolicy}
                  onChange={(e) =>
                    launchSimulation({
                      rolloutPolicy: e.target.value as 'heuristic' | 'random',
                    })
                  }
                  className="w-full h-9 rounded-lg bg-input border border-border px-2 text-xs font-medium"
                >
                  <option value="heuristic">Heuristic Guided</option>
                  <option value="random">Uniform Random</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Stream Speed
                </label>
                <select
                  value={speedMode}
                  onChange={(e) => handleSpeedChange(e.target.value as SpeedModeKey)}
                  className="w-full h-9 rounded-lg bg-input border border-border px-2 text-xs font-medium"
                >
                  {Object.entries(SPEED_MODES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Live Telemetry Summary Cards */}
        {snapshot && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="panel-glass rounded-xl p-3.5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Rollouts Streamed</span>
                <Gauge className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-mono font-bold">
                  {snapshot.rollouts.toLocaleString()}
                  <span className="text-xs font-normal text-muted-foreground">
                    {' '}
                    / {snapshot.totalBudget}
                  </span>
                </span>
                <span className="text-xs font-mono text-cyan-300">
                  {snapshot.throughputRps} r/s
                </span>
              </div>
              <Progress value={snapshot.progress * 100} className="h-1.5" />
            </div>

            <div className="panel-glass rounded-xl p-3.5 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Leading Root Action</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-xl font-bold truncate">
                {snapshot.diagnostics.leaderAction || '—'}
              </div>
              <div className="text-xs font-mono text-muted-foreground flex items-center justify-between">
                <span>Q̂={formatPct(snapshot.diagnostics.leaderWinRate)}</span>
                <span
                  className={
                    snapshot.diagnostics.confidenceSeparation > 0
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                  }
                >
                  Gap: {snapshot.diagnostics.confidenceSeparation > 0 ? '+' : ''}
                  {snapshot.diagnostics.confidenceSeparation.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="panel-glass rounded-xl p-3.5 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Root Value & Variance</span>
                <Activity className="w-4 h-4 text-amber-400" />
              </div>
              <div className="flex items-baseline gap-3">
                <span className="text-xl font-mono font-bold text-emerald-300">
                  {formatPct(snapshot.rootWinRate)}
                </span>
                <span className="text-sm font-mono text-amber-300">
                  σ²={formatNum(snapshot.rootVariance, 3)}
                </span>
              </div>
              <div className="text-xs font-mono text-muted-foreground">
                Last rollout return: {snapshot.lastRolloutReward.toFixed(2)}
              </div>
            </div>

            <div className="panel-glass rounded-xl p-3.5 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Search Tree Complexity</span>
                <Cpu className="w-4 h-4 text-purple-400" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-mono font-bold">
                  {snapshot.totalNodes.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-muted-foreground">nodes</span>
                </span>
                <span className="text-xs font-mono text-purple-300">
                  H={snapshot.diagnostics.visitEntropy.toFixed(2)}
                </span>
              </div>
              <div className="text-xs font-mono text-muted-foreground">
                Mean 95% Wilson ΔCI: {snapshot.diagnostics.meanCiWidth.toFixed(3)}
              </div>
            </div>
          </section>
        )}

        {/* Primary Two-Column Analytical Workspace */}
        {snapshot ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column (5 cols): Interactive Spatial & Depth-Action Heatmap */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <SpatialAndDepthHeatmap
                envId={snapshot.envId}
                spatial={snapshot.spatialHeatmap}
                depthAction={snapshot.depthActionHeatmap}
                lastRolloutCells={snapshot.lastRolloutCells}
                metric={heatmapMetric}
                onMetricChange={setHeatmapMetric}
                onPlayConnect4Column={handlePlayConnect4Column}
                onResetConnect4Moves={handleResetConnect4Moves}
                hasCustomMoves={Boolean(config.customMoves && config.customMoves.length > 0)}
              />

              <DiagnosticsAndPolicyLab
                diagnostics={snapshot.diagnostics}
                currentSnapshot={snapshot}
                policyTemplates={catalog?.policyTemplates || []}
                customCode={config.customPolicyCode}
                onCustomCodeChange={(code) =>
                  setConfig((prev) => ({ ...prev, customPolicyCode: code }))
                }
                onApplyCustomPolicy={(code) =>
                  launchSimulation({
                    selectionPolicy: 'custom',
                    customPolicyCode: code,
                  })
                }
                savedRuns={savedRunsList}
                comparisonSnapshot={comparisonSnapshot}
                comparisonTitle={comparisonTitle}
                onSaveCurrentRun={handleSaveCurrentRun}
                onLoadSavedRun={handleLoadSavedRun}
                onDeleteSavedRun={handleDeleteSavedRun}
                onClearComparison={() => {
                  setComparisonSnapshot(null);
                  setComparisonTitle(null);
                }}
              />
            </div>

            {/* Right Column (7 cols): Real-Time Confidence Bounds + Live Search Tree */}
            <div className="lg:col-span-7 flex flex-col gap-4">
              <ConfidenceBoundsChart
                rootActions={snapshot.rootActions}
                history={snapshot.convergenceHistory}
                boundEstimator={boundEstimator}
                boundEstimators={catalog?.boundEstimators || []}
                onEstimatorChange={setBoundEstimator}
                certifiedBest={snapshot.diagnostics.certifiedBestAction}
              />

              <SearchTreeExplorer
                root={snapshot.tree.root}
                totalNodes={snapshot.tree.totalNodes}
                colorMetric={heatmapMetric}
              />
            </div>
          </div>
        ) : (
          <div className="panel-glass rounded-xl p-12 text-center space-y-3">
            <Activity className="w-8 h-8 text-cyan-400 mx-auto animate-pulse" />
            <h2 className="text-base font-semibold">
              Initializing MCTS Rollout Stream...
            </h2>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Connecting to MCTS simulation telemetry engine...
            </p>
          </div>
        )}
      </main>
    </div>
  );
};

export default Studio;
