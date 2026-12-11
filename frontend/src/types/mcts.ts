export type BoundEstimatorId = 'wilson' | 'beta' | 'hoeffding' | 'empirical';

export type HeatmapMetric = 'visits' | 'variance' | 'ciWidth' | 'winRate';

export type SelectionPolicyId = 'ucb1' | 'ucb_tuned' | 'puct' | 'thompson' | 'custom';

export interface BoundInterval {
  lower: number;
  upper: number;
  width: number;
  posteriorVariance?: number;
}

export interface ActionBoundsMap {
  wilson: BoundInterval;
  hoeffding: BoundInterval;
  beta: BoundInterval;
  empirical: BoundInterval;
}

export interface RootActionTelemetry {
  action: number;
  label: string;
  shortLabel: string;
  prior: number;
  visits: number;
  visitShare: number;
  winRate: number;
  variance: number;
  stdError: number;
  ucbScore: number | null;
  exploreBonus: number | null;
  bounds: ActionBoundsMap;
}

export interface SpatialCell {
  row: number;
  col: number;
  terrain: string;
  stormRisk?: number;
  piece?: number;
  label?: string;
  visits: number;
  visitShare?: number;
  visitIntensity: number;
  winRate: number | null;
  variance: number | null;
  ciLower: number | null;
  ciUpper: number | null;
  ciWidth: number | null;
  dominantAction: number | null;
  dominantArrow: string | null;
}

export interface SpatialHeatmapData {
  supported: boolean;
  kind?: 'gridworld' | 'connect4' | 'deceptive_tree';
  rows?: number;
  cols?: number;
  start?: [number, number];
  goal?: [number, number];
  rootPlayer?: number;
  appliedMoves?: number[];
  rowLabels?: string[];
  colLabels?: string[];
  maxVisits?: number;
  cells?: SpatialCell[][];
}

export interface DepthActionCell {
  depth: number;
  slot: number;
  label: string;
  visits: number;
  visitIntensity: number;
  winRate: number | null;
  variance: number | null;
  ciLower: number | null;
  ciUpper: number | null;
  ciWidth: number | null;
}

export interface DepthActionHeatmapData {
  depths: number;
  slots: number;
  rowLabels: string[];
  colLabels: string[];
  maxVisits: number;
  cells: DepthActionCell[][];
}

export interface TreeNodeSnapshot {
  id: number;
  depth: number;
  action: number | null;
  label: string;
  shortLabel: string;
  turn: 'Root' | 'Opponent';
  visits: number;
  visitShare: number;
  winRate: number;
  variance: number;
  ciLower: number;
  ciUpper: number;
  ciWidth: number;
  onLastRollout: boolean;
  hiddenChildren: number;
  children: TreeNodeSnapshot[];
}

export interface ConvergenceActionPoint {
  label: string;
  visits: number;
  share: number;
  mean: number;
  variance: number;
  wilson: [number, number];
  hoeffding: [number, number];
  beta: [number, number];
  empirical: [number, number];
}

export interface ConvergencePoint {
  rollout: number;
  rootMean: number;
  rootVariance: number;
  actions: Record<string, ConvergenceActionPoint>;
}

export interface DiagnosticInsight {
  severity: 'info' | 'warning' | 'success';
  title: string;
  detail: string;
}

export interface SearchDiagnostics {
  visitEntropy: number;
  effectiveBranching: number;
  meanCiWidth: number;
  weightedVariance: number;
  confidenceSeparation: number;
  certifiedBestAction: string | null;
  leaderAction: string | null;
  leaderWinRate?: number;
  leaderSwitches: number;
  insights: DiagnosticInsight[];
}

export interface MCTSSnapshot {
  envId: string;
  envName: string;
  preset: string;
  isTwoPlayer: boolean;
  selectionPolicy: SelectionPolicyId;
  explorationC: number;
  rolloutPolicy: string;
  seed: number;
  rollouts: number;
  totalBudget: number;
  progress: number;
  isComplete: boolean;
  throughputRps: number;
  totalNodes: number;
  rootWinRate: number;
  rootVariance: number;
  lastRolloutReward: number;
  lastRolloutCells: number[][];
  rootActions: RootActionTelemetry[];
  spatialHeatmap: SpatialHeatmapData;
  depthActionHeatmap: DepthActionHeatmapData;
  tree: {
    totalNodes: number;
    root: TreeNodeSnapshot;
  };
  convergenceHistory: ConvergencePoint[];
  diagnostics: SearchDiagnostics;
}

export interface EnvironmentPreset {
  id: string;
  name: string;
  description: string;
  moves?: number[];
}

export interface EnvironmentInfo {
  id: string;
  name: string;
  badge: string;
  description: string;
  presets: EnvironmentPreset[];
}

export interface PolicyInfo {
  id: SelectionPolicyId;
  name: string;
  formula: string;
  description: string;
}

export interface BoundEstimatorInfo {
  id: BoundEstimatorId;
  name: string;
  description: string;
}

export interface PolicyTemplate {
  id: string;
  name: string;
  description: string;
  code: string;
}

export interface CatalogData {
  environments: EnvironmentInfo[];
  selectionPolicies: PolicyInfo[];
  boundEstimators: BoundEstimatorInfo[];
  policyTemplates: PolicyTemplate[];
}

export interface SavedRunSummary {
  id: string;
  title: string;
  createdAt: string;
  envId: string;
  envName: string;
  preset: string;
  selectionPolicy: SelectionPolicyId;
  explorationC: number;
  rolloutPolicy: string;
  rollouts: number;
  totalNodes: number;
  leaderAction: string | null;
  leaderWinRate: number | null;
  visitEntropy: number | null;
  meanCiWidth: number | null;
  weightedVariance: number | null;
  certifiedBest: string | null;
}

export interface SimulationConfig {
  envId: string;
  preset: string;
  selectionPolicy: SelectionPolicyId;
  explorationC: number;
  rolloutPolicy: 'heuristic' | 'random';
  totalBudget: number;
  batchSize: number;
  delayMs: number;
  customPolicyCode: string;
  customMoves?: number[];
}
