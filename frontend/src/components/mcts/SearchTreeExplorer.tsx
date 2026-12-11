import React, { useMemo, useState } from 'react';
import { HeatmapMetric, TreeNodeSnapshot } from '@/types/mcts';
import { formatNum, formatPct, getHeatmapCellColor } from '@/lib/colors';
import { Badge } from '@/components/ui/badge';
import { GitBranch, Network } from 'lucide-react';

interface Props {
  root: TreeNodeSnapshot;
  totalNodes: number;
  colorMetric: HeatmapMetric;
}

interface PositionedNode {
  node: TreeNodeSnapshot;
  x: number;
  y: number;
  parentX?: number;
  parentY?: number;
}

export const SearchTreeExplorer: React.FC<Props> = ({
  root,
  totalNodes,
  colorMetric,
}) => {
  const [selectedNode, setSelectedNode] = useState<TreeNodeSnapshot | null>(null);

  const W = 760;
  const H = 270;
  const LEVEL_Y = [34, 108, 184, 246];

  const { nodes, maxVisits } = useMemo(() => {
    const out: PositionedNode[] = [];
    const maxV = Math.max(1, root.visits);

    // Compute leaf slot weights for clean non-overlapping horizontal layout
    function countLeaves(n: TreeNodeSnapshot): number {
      if (!n.children || n.children.length === 0) return 1;
      return n.children.reduce((acc, ch) => acc + countLeaves(ch), 0);
    }

    function place(
      n: TreeNodeSnapshot,
      xStart: number,
      xEnd: number,
      parentPos?: { x: number; y: number }
    ) {
      const x = 0.5 * (xStart + xEnd);
      const y = LEVEL_Y[Math.min(LEVEL_Y.length - 1, n.depth)];
      out.push({
        node: n,
        x,
        y,
        parentX: parentPos?.x,
        parentY: parentPos?.y,
      });

      if (!n.children || n.children.length === 0) return;
      const totalLeaves = countLeaves(n);
      let cursor = xStart;
      for (const ch of n.children) {
        const w = ((xEnd - xStart) * countLeaves(ch)) / Math.max(1, totalLeaves);
        place(ch, cursor, cursor + w, { x, y });
        cursor += w;
      }
    }

    place(root, 32, W - 32);
    return { nodes: out, maxVisits: maxV };
  }, [root]);

  const activeInspect = selectedNode ?? root;

  return (
    <div className="panel-glass rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <Network className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight">
              Live MCTS Search Tree Topology (Top-Visited Frontier)
            </h2>
            <p className="text-xs text-muted-foreground">
              Node radius ∝ log N · Edge thickness ∝ visit share · Cyan glow = latest rollout traversal
            </p>
          </div>
        </div>

        <Badge variant="outline" className="font-mono text-xs border-border">
          <GitBranch className="w-3 h-3 mr-1 text-cyan-400" />
          {totalNodes.toLocaleString()} Expanded Nodes
        </Badge>
      </div>

      {/* SVG Tree */}
      <div className="rounded-lg bg-slate-950/70 border border-border/70 p-1.5 overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px] h-[255px] select-none">
          {/* Depth Guide Labels */}
          {LEVEL_Y.map((ly, d) => (
            <g key={d}>
              <line
                x1={14}
                x2={W - 14}
                y1={ly}
                y2={ly}
                stroke="rgba(148,163,184,0.08)"
                strokeDasharray="2 4"
              />
              <text
                x={12}
                y={ly - 10}
                className="fill-slate-500 font-mono text-[9px]"
              >
                D{d}
              </text>
            </g>
          ))}

          {/* Edges */}
          {nodes.map((item) => {
            if (item.parentX === undefined || item.parentY === undefined) return null;
            const active = item.node.onLastRollout;
            const strokeW = Math.max(1.1, Math.min(5.5, 1 + item.node.visitShare * 6));
            const midY = 0.5 * (item.parentY + item.y);
            const d = `M ${item.parentX} ${item.parentY} C ${item.parentX} ${midY}, ${item.x} ${midY}, ${item.x} ${item.y}`;
            return (
              <path
                key={`edge-${item.node.id}`}
                d={d}
                fill="none"
                stroke={active ? '#22d3ee' : 'rgba(148, 163, 184, 0.34)'}
                strokeWidth={active ? Math.max(2.2, strokeW) : strokeW}
                strokeOpacity={active ? 0.95 : 0.75}
              />
            );
          })}

          {/* Nodes */}
          {nodes.map(({ node, x, y }) => {
            const intensity =
              Math.log1p(node.visits) / Math.max(1e-6, Math.log1p(maxVisits));
            const fill = getHeatmapCellColor(colorMetric, {
              visits: node.visits,
              visitIntensity: intensity,
              winRate: node.winRate,
              variance: node.variance,
              ciWidth: node.ciWidth,
            });
            const radius = node.depth === 0 ? 15 : Math.max(8, Math.min(14.5, 7.5 + intensity * 7));
            const isSelected = activeInspect.id === node.id;

            return (
              <g
                key={`node-${node.id}`}
                transform={`translate(${x}, ${y})`}
                onClick={() => setSelectedNode(node)}
                className="cursor-pointer"
              >
                {node.onLastRollout && (
                  <circle
                    r={radius + 4}
                    fill="none"
                    stroke="#22d3ee"
                    strokeOpacity={0.55}
                    strokeWidth={1.5}
                  />
                )}
                <circle
                  r={radius}
                  fill={fill}
                  stroke={
                    isSelected
                      ? '#ffffff'
                      : node.onLastRollout
                        ? '#22d3ee'
                        : 'rgba(255,255,255,0.28)'
                  }
                  strokeWidth={isSelected ? 2.2 : 1.3}
                />
                <text
                  y={3}
                  textAnchor="middle"
                  className="fill-white font-mono text-[8.5px] font-semibold pointer-events-none"
                >
                  {node.depth === 0 ? 'ROOT' : node.shortLabel.slice(0, 4)}
                </text>
                {node.depth <= 2 && (
                  <text
                    y={radius + 10}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[8px] pointer-events-none"
                  >
                    N={node.visits}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Tree Node Inspector */}
      <div className="rounded-lg bg-secondary/55 border border-border/80 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono text-[11px] border-emerald-500/40 text-emerald-300">
            Node #{activeInspect.id} · Depth {activeInspect.depth}
          </Badge>
          <span className="font-medium">{activeInspect.label}</span>
          <span className="text-muted-foreground text-[11px]">
            ({activeInspect.turn} to act)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          <span>
            Visits=<strong className="text-cyan-300">{activeInspect.visits}</strong> (
            {Math.round(activeInspect.visitShare * 100)}%)
          </span>
          <span>
            Q̂=<strong className="text-emerald-300">{formatPct(activeInspect.winRate)}</strong>
          </span>
          <span>
            σ²=<strong className="text-amber-300">{formatNum(activeInspect.variance)}</strong>
          </span>
          <span>
            95% CI=
            <strong>
              [{activeInspect.ciLower.toFixed(2)}, {activeInspect.ciUpper.toFixed(2)}]
            </strong>
          </span>
        </div>
      </div>
    </div>
  );
};
