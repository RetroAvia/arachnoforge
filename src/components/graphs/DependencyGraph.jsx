// =====================================================================
// ArachnoForge — src/components/graphs/DependencyGraph.jsx (V60)
// Grafo interattivo SVG con pan (drag), zoom (+/- / Fit / Ctrl+Wheel),
// highlight dipendenze, accessibilità tastiera e contrasto Paper Lab.
// =====================================================================
import React, { useMemo, useRef, useState } from 'react';
import { Icon } from '../Icons.jsx';
import { BTN_GHOST, BTN_SECONDARY, BTN_SM } from '../../utils/designSystem.js';

const STATUS_STYLE = {
  PASSED: {
    label: 'Completato',
    stroke: '#10b981',
    dot: 'bg-emerald-400',
    fillOpacity: 0.14
  },
  IN_PROGRESS: {
    label: 'In corso',
    stroke: 'rgb(var(--af-defend-rgb))',
    dot: 'bg-secondary',
    fillOpacity: 0.16
  },
  REVIEW: {
    label: 'Da ripassare',
    stroke: 'rgb(var(--af-decay-rgb))',
    dot: 'bg-accent',
    fillOpacity: 0.16
  },
  UNLOCKED: {
    label: 'Sbloccato',
    stroke: 'rgb(var(--af-text-muted-rgb) / 0.65)',
    dot: 'bg-slate-400',
    fillOpacity: 0.08
  },
  BLOCKED: {
    label: 'Bloccato',
    stroke: 'rgb(var(--af-attack-rgb) / 0.75)',
    dot: 'bg-primary',
    fillOpacity: 0.08
  }
};

function truncateLabel(text, max = 24) {
  const s = String(text || '').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export default function DependencyGraph({
  graph,
  title = 'Mappa dipendenze',
  onNodeAction = null,
  actionLabel = 'Apri dettaglio',
  emptyMessage = 'Nessun elemento da visualizzare nel grafo.'
}) {
  const [scale, setScale] = useState(0.92);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef(null);
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);

  const nodeById = useMemo(
    () => new Map((graph?.nodes || []).map((n) => [n.id, n])),
    [graph?.nodes]
  );

  const activeId = hoveredId || selectedId;

  const connectedIds = useMemo(() => {
    if (!activeId || !graph?.edges) return null;
    const set = new Set([activeId]);
    graph.edges.forEach((e) => {
      if (e.from === activeId) set.add(e.to);
      if (e.to === activeId) set.add(e.from);
    });
    return set;
  }, [activeId, graph?.edges]);

  const selectedNode = selectedId ? nodeById.get(selectedId) || null : null;

  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    return (
      <div className="ds-well p-6 text-center text-sm text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  const handlePointerDown = (e) => {
    if (e.target.closest('[data-graph-node="true"]')) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
  };

  const handlePointerMove = (e) => {
    if (!dragging || !dragStartRef.current) return;
    setOffset({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    setScale((s) => Math.max(0.45, Math.min(1.85, Number((s + delta).toFixed(2)))));
  };

  const resetView = () => {
    setScale(0.92);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div className="ds-card !p-0 overflow-hidden space-y-0" aria-label={title}>
      {/* Toolbar */}
      <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name="map" className="w-4 h-4 text-secondary shrink-0" />
          <h3 className="text-sm font-semibold text-white truncate">{title}</h3>
          <span className="ds-badge ds-badge-slate ds-num">{graph.nodes.length} nodi</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.45, Number((s - 0.15).toFixed(2))))}
            className={`${BTN_GHOST} ${BTN_SM} !px-2`}
            aria-label="Riduci zoom"
          >
            <Icon name="zoomOut" className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] text-slate-400 ds-num min-w-[42px] text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(1.85, Number((s + 0.15).toFixed(2))))}
            className={`${BTN_GHOST} ${BTN_SM} !px-2`}
            aria-label="Aumenta zoom"
          >
            <Icon name="zoomIn" className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={resetView} className={`${BTN_GHOST} ${BTN_SM}`}>
            Adatta
          </button>
        </div>
      </div>

      {/* Viewport SVG */}
      <div
        className={`relative w-full h-[420px] sm:h-[480px] overflow-hidden bg-surface select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
      >
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${graph.width} ${graph.height}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full"
        >
          <g transform={`translate(${offset.x}, ${offset.y}) translate(${graph.width / 2}, ${graph.height / 2}) scale(${scale}) translate(${-graph.width / 2}, ${-graph.height / 2})`}>
            {/* Intestazioni colonna */}
            {(graph.columns || []).map((col) => (
              <text
                key={col.label}
                x={col.x}
                y={22}
                textAnchor="middle"
                fill="rgb(var(--af-text-muted-rgb))"
                fontSize="11"
                fontWeight="600"
                letterSpacing="0.08em"
              >
                {col.label.toUpperCase()}
              </text>
            ))}

            {/* Archi */}
            {(graph.edges || []).map((edge) => {
              const from = nodeById.get(edge.from);
              const to = nodeById.get(edge.to);
              if (!from || !to) return null;
              const x1 = from.x + from.width;
              const y1 = from.y + from.height / 2;
              const x2 = to.x;
              const y2 = to.y + to.height / 2;
              const cx = (x1 + x2) / 2;
              const d = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
              const highlighted = connectedIds ? edge.from === activeId || edge.to === activeId : edge.isCritical;
              const dimmed = connectedIds && !highlighted;
              const stroke = edge.kind === 'related'
                ? 'rgb(var(--af-decay-rgb))'
                : edge.isCritical && !connectedIds
                  ? 'rgb(var(--af-attack-rgb))'
                  : highlighted
                    ? 'rgb(var(--af-defend-rgb))'
                    : 'rgb(var(--af-text-muted-rgb) / 0.45)';
              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={highlighted ? 2.4 : 1.5}
                  strokeDasharray={edge.kind === 'related' ? '5 4' : undefined}
                  opacity={dimmed ? 0.16 : 0.9}
                />
              );
            })}

            {/* Nodi */}
            {graph.nodes.map((node) => {
              const st = STATUS_STYLE[node.status] || STATUS_STYLE.UNLOCKED;
              const isSelected = selectedId === node.id;
              const dimmed = connectedIds && !connectedIds.has(node.id);
              return (
                <g
                  key={node.id}
                  data-graph-node="true"
                  transform={`translate(${node.x}, ${node.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label} — ${st.label}`}
                  onClick={() => setSelectedId(node.id)}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(node.id);
                    }
                  }}
                  opacity={dimmed ? 0.3 : 1}
                  className="cursor-pointer outline-none"
                >
                  <rect
                    width={node.width}
                    height={node.height}
                    rx={10}
                    fill="rgb(var(--af-panel-rgb))"
                    stroke={isSelected ? 'rgb(var(--af-defend-rgb))' : node.isCritical ? 'rgb(var(--af-attack-rgb))' : st.stroke}
                    strokeWidth={isSelected ? 2.5 : node.isCritical ? 2 : 1.4}
                  />
                  <rect
                    x={0}
                    y={0}
                    width={4}
                    height={node.height}
                    rx={2}
                    fill={node.isCritical ? 'rgb(var(--af-attack-rgb))' : st.stroke}
                  />
                  <text
                    x={14}
                    y={26}
                    fill="rgb(var(--af-text-rgb))"
                    fontSize="12"
                    fontWeight="600"
                  >
                    {truncateLabel(node.label, 24)}
                  </text>
                  <text
                    x={14}
                    y={44}
                    fill="rgb(var(--af-text-muted-rgb))"
                    fontSize="10.5"
                  >
                    {truncateLabel(node.sublabel, 28)}
                  </text>
                  {node.progressPct > 0 && (
                    <rect
                      x={14}
                      y={53}
                      width={Math.round(((node.width - 28) * Math.min(100, node.progressPct)) / 100)}
                      height={4}
                      rx={2}
                      fill={st.stroke}
                    />
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Footer: Legenda & Dettaglio nodo selezionato */}
      <div className="px-4 py-3 border-t border-line flex flex-wrap items-center justify-between gap-3 bg-panel/60">
        {selectedNode ? (
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-white">{selectedNode.label}</p>
                <span className="ds-badge ds-badge-slate">{STATUS_STYLE[selectedNode.status]?.label || selectedNode.status}</span>
                {selectedNode.isCritical && <span className="ds-badge ds-badge-red">Critical path</span>}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {selectedNode.sublabel}
                {selectedNode.missingPrereqs?.length > 0 ? ` · Richiede: ${selectedNode.missingPrereqs.join(', ')}` : ''}
                {selectedNode.voto ? ` · Voto: ${selectedNode.voto}` : ''}
              </p>
            </div>
            {onNodeAction && (
              <button
                type="button"
                onClick={() => onNodeAction(selectedNode)}
                className={`${BTN_SECONDARY} ${BTN_SM} shrink-0`}
              >
                <Icon name="arrowRight" className="w-3.5 h-3.5" />
                {actionLabel}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            {Object.entries(STATUS_STYLE).map(([k, s]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                {s.label}
              </span>
            ))}
            {graph.kind === 'career' && (
              <span className="inline-flex items-center gap-1.5 text-primary">
                <span className="w-3 h-0.5 bg-primary inline-block" />
                Critical path
              </span>
            )}
            <span className="text-slate-500">· Trascina per spostarti, Ctrl+Rotella per zoom</span>
          </div>
        )}
      </div>
    </div>
  );
}
