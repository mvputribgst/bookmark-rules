import { useMemo, useState } from 'react';
import { ArrowRight, GitCompareArrows, ListFilter, Network } from 'lucide-react';
import type {
  ConflictGraphData,
  ConflictGraphEdge,
  RuleValidationIssue,
} from '../engine/ruleValidator';

interface RuleConflictGraphProps {
  graph: ConflictGraphData;
  onQuickFix: (issue: RuleValidationIssue) => void;
}

export function RuleConflictGraph({ graph, onQuickFix }: RuleConflictGraphProps) {
  const [viewMode, setViewMode] = useState<'graph' | 'list'>('graph');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const activeEdge: ConflictGraphEdge | null = useMemo(() => {
    if (graph.edges.length === 0) return null;
    if (selectedEdgeId) {
      const found = graph.edges.find((e) => e.id === selectedEdgeId);
      if (found) return found;
    }
    return graph.edges[0];
  }, [graph.edges, selectedEdgeId]);

  const leftNodes = useMemo(() => {
    const ids = new Set(graph.edges.map((e) => e.fromRuleId));
    return graph.nodes.filter((n) => ids.has(n.ruleId));
  }, [graph]);

  const rightNodes = useMemo(() => {
    const ids = new Set(graph.edges.map((e) => e.toRuleId));
    return graph.nodes.filter((n) => ids.has(n.ruleId));
  }, [graph]);

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.ruleId, n])),
    [graph.nodes],
  );

  if (graph.edges.length === 0) {
    return null;
  }

  // Deterministic clean bipartite SVG layout (left = higher priority, right = conflicted lower priority)
  const SVG_WIDTH = 720;
  const NODE_W = 228;
  const NODE_H = 68;
  const ROW_GAP = 22;
  const PAD_Y = 20;
  const LEFT_X = 18;
  const RIGHT_X = SVG_WIDTH - NODE_W - 18;

  const maxRows = Math.max(leftNodes.length, rightNodes.length, 1);
  const svgHeight = PAD_Y * 2 + maxRows * NODE_H + (maxRows - 1) * ROW_GAP;

  const leftPos = new Map<string, { x: number; y: number }>();
  leftNodes.forEach((node, idx) => {
    leftPos.set(node.ruleId, {
      x: LEFT_X,
      y: PAD_Y + idx * (NODE_H + ROW_GAP),
    });
  });

  const rightPos = new Map<string, { x: number; y: number }>();
  rightNodes.forEach((node, idx) => {
    rightPos.set(node.ruleId, {
      x: RIGHT_X,
      y: PAD_Y + idx * (NODE_H + ROW_GAP),
    });
  });

  const getFixLabel = (issue: RuleValidationIssue) => {
    if (issue.suggestedAction === 'move_above_related') return 'Naikkan di Atas Aturan Konflik';
    if (issue.suggestedAction === 'fix_priority') return 'Rapikan Prioritas';
    return 'Nonaktifkan Aturan';
  };

  return (
    <section
      aria-label="Visualisasi graf dan daftar terfokus aturan bentrok"
      className="bg-white border border-amber-200 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <GitCompareArrows className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Peta Relasi &amp; Daftar Terfokus Aturan Bentrok
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Menampilkan {graph.nodes.length} aturan yang terlibat dalam {graph.edges.length}{' '}
              tumpang tindih logika. Klik garis atau simpul untuk memeriksa detail irisan kondisi.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Mode tampilan konflik aturan"
          className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 shrink-0 self-start sm:self-center"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'graph'}
            onClick={() => setViewMode('graph')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              viewMode === 'graph'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            Graf Relasi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              viewMode === 'list'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
            Daftar Terfokus ({graph.edges.length})
          </button>
        </div>
      </div>

      {viewMode === 'graph' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
          {/* Interactive SVG Directed Graph */}
          <div className="xl:col-span-7 p-4 bg-slate-50/50 overflow-x-auto">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 px-2 pb-2">
              <span>Prioritas Lebih Tinggi (Menang Lebih Dulu)</span>
              <span>Aturan Terdampak / Bentrok</span>
            </div>

            <svg
              viewBox={`0 0 ${SVG_WIDTH} ${svgHeight}`}
              className="w-full min-w-[540px] h-auto select-none"
              role="img"
              aria-label="Graf hubungan aturan bookmark yang saling tumpang tindih"
            >
              <defs>
                <marker
                  id="arrow-amber"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
                </marker>
                <marker
                  id="arrow-red"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
                </marker>
              </defs>

              {/* Directed Conflict Edges */}
              {graph.edges.map((edge) => {
                const start = leftPos.get(edge.fromRuleId);
                const end = rightPos.get(edge.toRuleId);
                if (!start || !end) return null;

                const x1 = start.x + NODE_W;
                const y1 = start.y + NODE_H / 2;
                const x2 = end.x - 4;
                const y2 = end.y + NODE_H / 2;
                const cx = (x1 + x2) / 2;
                const isSelected = activeEdge?.id === edge.id;
                const isRed = edge.code === 'contradictory_duplicate';
                const strokeColor = isRed ? '#dc2626' : '#d97706';

                return (
                  <g
                    key={edge.id}
                    onClick={() => setSelectedEdgeId(edge.id)}
                    className="cursor-pointer"
                  >
                    <path
                      d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="16"
                    />
                    <path
                      d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                      strokeDasharray={edge.code === 'overlapping_conflict' ? '6 4' : undefined}
                      opacity={isSelected ? 1 : 0.65}
                      markerEnd={isRed ? 'url(#arrow-red)' : 'url(#arrow-amber)'}
                    />
                    <rect
                      x={cx - 64}
                      y={(y1 + y2) / 2 - 11}
                      width="128"
                      height="22"
                      rx="4"
                      fill={isSelected ? '#fffbeb' : '#ffffff'}
                      stroke={isSelected ? strokeColor : '#cbd5e1'}
                      strokeWidth="1"
                    />
                    <text
                      x={cx}
                      y={(y1 + y2) / 2 + 4}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight={isSelected ? '600' : '500'}
                      fill={isRed ? '#b91c1c' : '#92400e'}
                    >
                      {edge.relationLabel.length > 20
                        ? `${edge.relationLabel.slice(0, 19)}…`
                        : edge.relationLabel}
                    </text>
                  </g>
                );
              })}

              {/* Left Column Nodes (Higher Priority) */}
              {leftNodes.map((node) => {
                const pos = leftPos.get(node.ruleId);
                if (!pos) return null;
                const isConnected = activeEdge?.fromRuleId === node.ruleId;
                return (
                  <g
                    key={`left-${node.ruleId}`}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => {
                      const edge = graph.edges.find((e) => e.fromRuleId === node.ruleId);
                      if (edge) setSelectedEdgeId(edge.id);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      width={NODE_W}
                      height={NODE_H}
                      rx="6"
                      fill="#ffffff"
                      stroke={isConnected ? '#2563eb' : '#cbd5e1'}
                      strokeWidth={isConnected ? 2 : 1}
                    />
                    <text x="12" y="21" fontSize="11" fontWeight="700" fill="#2563eb">
                      #{node.priorityRank} · Prioritas Utama
                    </text>
                    <text x="12" y="39" fontSize="12" fontWeight="600" fill="#0f172a">
                      {node.ruleName.length > 26
                        ? `${node.ruleName.slice(0, 25)}…`
                        : node.ruleName}
                    </text>
                    <text x="12" y="55" fontSize="10.5" fill="#64748b">
                      →{' '}
                      {node.targetFolderPath.length > 26
                        ? `${node.targetFolderPath.slice(0, 25)}…`
                        : node.targetFolderPath}
                    </text>
                  </g>
                );
              })}

              {/* Right Column Nodes (Blocked / Overlapping) */}
              {rightNodes.map((node) => {
                const pos = rightPos.get(node.ruleId);
                if (!pos) return null;
                const isConnected = activeEdge?.toRuleId === node.ruleId;
                return (
                  <g
                    key={`right-${node.ruleId}`}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => {
                      const edge = graph.edges.find((e) => e.toRuleId === node.ruleId);
                      if (edge) setSelectedEdgeId(edge.id);
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      width={NODE_W}
                      height={NODE_H}
                      rx="6"
                      fill={isConnected ? '#fffbeb' : '#ffffff'}
                      stroke={isConnected ? '#d97706' : '#fcd34d'}
                      strokeWidth={isConnected ? 2 : 1.25}
                    />
                    <text x="12" y="21" fontSize="11" fontWeight="700" fill="#b45309">
                      #{node.priorityRank} · Terdampak Konflik
                    </text>
                    <text x="12" y="39" fontSize="12" fontWeight="600" fill="#0f172a">
                      {node.ruleName.length > 26
                        ? `${node.ruleName.slice(0, 25)}…`
                        : node.ruleName}
                    </text>
                    <text x="12" y="55" fontSize="10.5" fill="#64748b">
                      →{' '}
                      {node.targetFolderPath.length > 26
                        ? `${node.targetFolderPath.slice(0, 25)}…`
                        : node.targetFolderPath}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Focused Pair Inspector */}
          <div className="xl:col-span-5 p-5 space-y-4">
            {activeEdge && (
              <>
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                    Detail Bentrokan Logika · {activeEdge.relationLabel}
                  </p>
                  <p className="text-sm font-semibold text-slate-900">
                    #{activeEdge.fromRank} {activeEdge.fromRuleName}{' '}
                    <span className="text-slate-400">vs</span> #{activeEdge.toRank}{' '}
                    {activeEdge.toRuleName}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 text-xs">
                  <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-semibold text-blue-700">
                      #{activeEdge.fromRank} {activeEdge.fromRuleName}
                    </p>
                    <p className="font-mono text-slate-600">
                      {nodeById.get(activeEdge.fromRuleId)?.conditionSummary}
                    </p>
                    <p className="text-slate-700">
                      Folder:{' '}
                      <span className="font-medium">
                        {nodeById.get(activeEdge.fromRuleId)?.targetFolderPath}
                      </span>
                    </p>
                  </div>

                  <div className="p-3 rounded-md bg-amber-50/70 border border-amber-200 space-y-1">
                    <p className="font-semibold text-amber-800">
                      #{activeEdge.toRank} {activeEdge.toRuleName}
                    </p>
                    <p className="font-mono text-slate-700">
                      {nodeById.get(activeEdge.toRuleId)?.conditionSummary}
                    </p>
                    <p className="text-slate-700">
                      Folder:{' '}
                      <span className="font-medium">
                        {nodeById.get(activeEdge.toRuleId)?.targetFolderPath}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <p className="font-medium text-slate-700">Irisan Kondisi Logika:</p>
                  <ul className="space-y-1 font-mono text-slate-600">
                    {activeEdge.sharedDimensions.map((dim) => (
                      <li key={dim}>· {dim}</li>
                    ))}
                  </ul>
                  <p className="pt-1 text-slate-600">{activeEdge.issue.suggestion}</p>
                </div>

                {activeEdge.issue.suggestedAction && (
                  <button
                    type="button"
                    onClick={() => onQuickFix(activeEdge.issue)}
                    className="w-full px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
                  >
                    {getFixLabel(activeEdge.issue)}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* Focused Conflict Pair List View */
        <div className="divide-y divide-slate-200">
          {graph.edges.map((edge) => {
            const fromNode = nodeById.get(edge.fromRuleId);
            const toNode = nodeById.get(edge.toRuleId);
            return (
              <div
                key={edge.id}
                className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-blue-700">
                      #{edge.fromRank} {edge.fromRuleName}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-amber-800">
                      #{edge.toRank} {edge.toRuleName}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-slate-700">{edge.relationLabel}</span>
                  </div>
                  <p className="font-mono text-xs text-slate-600">
                    Irisan: {edge.sharedDimensions.join(' · ')}
                  </p>
                  <p className="text-xs text-slate-600">
                    Folder bertabrakan:{' '}
                    <span className="font-medium text-slate-900">{fromNode?.targetFolderPath}</span>{' '}
                    vs{' '}
                    <span className="font-medium text-slate-900">{toNode?.targetFolderPath}</span>
                  </p>
                </div>

                {edge.issue.suggestedAction && (
                  <button
                    type="button"
                    onClick={() => onQuickFix(edge.issue)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0 self-start lg:self-center"
                  >
                    {getFixLabel(edge.issue)}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
