import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Focus, LocateFixed, Maximize, Minimize, Minus, Plus } from 'lucide-react';
import { Background, BaseEdge, Handle, MiniMap, Position, ReactFlow, useReactFlow } from '@xyflow/react';
import type { Edge, EdgeProps, MiniMapNodeProps, Node, NodeProps, ReactFlowInstance } from '@xyflow/react';
import { formatDuration } from '../overview/data';
import { roadOffset, roadPath, stationHeight, stationPosition, stationWidth } from './layout';
import './journey.css';

export type CanvasItem = { key: string; title: string; date?: string; preview?: string; evidence?: string[]; concepts?: string[]; count: number; minutes: number | null };
type SelectStation = (key: string, button: HTMLButtonElement) => void;
type StationNode = Node<CanvasItem & { index: number; current: boolean; first: boolean; selected: boolean; number?: number; open: SelectStation }, 'station'>;
const readingZoom = 1;
const evidenceLabels: Record<string, string> = { work: 'Sessions', learning: 'Learning', challenge: 'Challenges' };

function Station({ data, positionAbsoluteX, positionAbsoluteY }: NodeProps<StationNode>) {
  const flow = useReactFlow();
  const below = Math.abs(data.index % 2) === 1;
  const offset = roadOffset(data.index);
  return <div className="journey-stop" data-below={below}>
    <Handle type="target" position={Position.Left} isConnectable={false} style={{ top: offset }} />
    <button type="button" className="journey-station surface nodrag" aria-expanded={data.selected} style={{ width: stationWidth }}
      onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) void flow.setCenter(positionAbsoluteX + stationWidth / 2,
          positionAbsoluteY + stationHeight / 2, { zoom: Math.max(readingZoom, flow.getZoom()) });
      }}
      onClick={event => data.open(data.key, event.currentTarget)}>
      {(data.current || data.first) && <span className="journey-current">{data.first && data.current ? 'Start · Current position' : data.current ? 'Current position' : 'Start'}</span>}
      <span className="journey-station-meta">{data.date && <span>{data.date}</span>}
        <span>{data.count} {data.count === 1 ? 'session' : 'sessions'}{data.minutes === null ? '' : ' · ' + formatDuration(data.minutes)}</span></span>
      <strong>{data.title}</strong>
      {data.preview && !data.concepts?.length && <span className="journey-station-preview">{data.preview}</span>}
      <span className="journey-station-chips">
        {data.evidence?.filter(kind => evidenceLabels[kind]).map(kind => <span key={kind} data-kind={kind}>{evidenceLabels[kind]}</span>)}
        {data.concepts?.map(concept => <span key={concept}>{concept}</span>)}
      </span>
    </button>
    <Handle type="source" position={Position.Right} isConnectable={false} style={{ top: offset }} />
    <span aria-hidden="true" className={'station-marker' + (data.current ? ' current-marker' : '')}
      style={{ top: offset + (below ? 8 : -13) }}>
      {data.number?.toString().padStart(2, '0')}
    </span>
  </div>;
}

function Road({ id, sourceX, sourceY, targetX, targetY }: EdgeProps) {
  const gradient = useId();
  const path = roadPath(sourceX, sourceY, targetX, targetY);
  return <g aria-hidden="true">
    <defs><linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={sourceX} x2={targetX} y1={sourceY} y2={targetY}>
      <stop stopColor="var(--color-chart)" /><stop offset=".55" stopColor="var(--color-accent)" /><stop offset="1" stopColor="var(--color-chart)" />
    </linearGradient></defs>
    <path d={path} className="journey-road-halo" />
    <BaseEdge id={id} path={path} style={{ stroke: `url(#${gradient})` }} className="journey-road" />
    <path d={path} className="road-centerline" /></g>;
}

const nodeTypes = { station: Station };
const edgeTypes = { road: Road };

export function JourneyCanvas({ items, firstIndex = 0, first, current, selected, center, onSelect, onFirst, onLatest, inspector, pagination, busy }: {
  items: CanvasItem[]; first?: string | null; current: string | null; selected?: string; center?: { key: string };
  firstIndex?: number; onSelect: SelectStation; onFirst: () => void; onLatest: () => void;
  inspector?: ReactNode; pagination?: ReactNode; busy?: boolean;
}) {
  const [flow, setFlow] = useState<ReactFlowInstance<StationNode, Edge>>();
  const [focused, setFocused] = useState(false);
  const [zoom, setZoom] = useState(readingZoom);
  const hasInspector = Boolean(inspector);
  const trigger = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const nodes = useMemo<StationNode[]>(() => items.map((item, index) => ({
    id: item.key, type: 'station', position: stationPosition(firstIndex + index), width: stationWidth, height: stationHeight,
    data: { ...item, index: firstIndex + index, first: item.key === first, current: item.key === current, selected: item.key === selected,
      number: items[0]?.key === first ? index + 1 : undefined, open: onSelect },
    draggable: false, focusable: false, selectable: false,
  })), [items, firstIndex, first, current, selected, onSelect]);
  const edges = useMemo<Edge[]>(() => items.flatMap((item, index) => {
    const previous = items[index - 1];
    return previous ? [{ id: previous.key + '/' + item.key, source: previous.key, target: item.key,
      type: 'road', focusable: false, selectable: false }] : [];
  }), [items]);
  const MiniMapStation = useMemo(() => {
    const indexed = new Map(nodes.map((node, index) => [node.id, index]));
    return function MiniMapStation({ id, x, y, width, color }: MiniMapNodeProps) {
      const index = indexed.get(id) ?? 0;
      const cx = x + width / 2;
      const cy = y + roadOffset(firstIndex + index);
      const previous = nodes[index - 1]?.position;
      return <g>
        {previous && <path d={roadPath(previous.x + width / 2, previous.y + roadOffset(firstIndex + index - 1), cx, cy)}
          fill="none" stroke="var(--color-chart)" strokeWidth={13} />}
        <circle cx={cx} cy={cy} r={id === current ? 27 : 19} fill={color} />
      </g>;
    };
  }, [nodes, current, firstIndex]);

  useEffect(() => {
    if (!flow || !center) return;
    const frame = requestAnimationFrame(() => {
      const target = flow.getNode(center.key);
      if (target) void flow.setCenter(target.position.x + stationWidth / 2, target.position.y + stationHeight / 2, { zoom: readingZoom });
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, center]);
  useEffect(() => {
    const element = canvas.current;
    if (!flow || !hasInspector || !selected || !element) return;
    const observer = new ResizeObserver(([entry]) => {
      const node = flow.getNode(selected);
      if (!node || !entry) return;
      const view = flow.getViewport();
      const width = entry.contentRect.width;
      const leftAnchor = Math.max((stationWidth / 2 + 16) * view.zoom, width * .3);
      const x = Math.min(width / 2, leftAnchor) - (node.position.x + stationWidth / 2) * view.zoom;
      void flow.setViewport({ ...view, x });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [flow, hasInspector, selected]);
  useEffect(() => {
    if (!focused) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setFocused(false);
        trigger.current?.focus();
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [focused]);

  function pan(distance: number) {
    const view = flow?.getViewport();
    if (view) void flow?.setViewport({ ...view, x: view.x + distance }, { duration: 160 });
  }
  return <section className={'journey-display surface' + (focused ? ' journey-focused' : '')} aria-label="Journey canvas">
    <div className="journey-body">
      <div className="journey-flow" ref={canvas}>
        <header className="journey-tools">
      <div className="journey-tools-group" role="group" aria-label="Position">
        <button type="button" onClick={onFirst} disabled={busy}>Start</button>
        <button type="button" onClick={() => pan(320)} aria-label="Pan left"><ArrowLeft size={16} aria-hidden="true" /></button>
        <button type="button" onClick={() => pan(-320)} aria-label="Pan right"><ArrowRight size={16} aria-hidden="true" /></button>
        <button type="button" onClick={onLatest} disabled={busy}><LocateFixed size={16} aria-hidden="true" />Current position</button>
      </div>
      <div className="journey-tools-group" role="group" aria-label="View">
        <button type="button" onClick={() => void flow?.zoomOut()} aria-label="Zoom out"><Minus size={16} aria-hidden="true" /></button>
        <span className="journey-zoom" title="Canvas zoom">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => void flow?.zoomIn()} aria-label="Zoom in"><Plus size={16} aria-hidden="true" /></button>
        <button type="button" onClick={() => void flow?.fitView({ padding: .16, duration: 180 })}><Focus size={16} aria-hidden="true" />Fit to view</button>
        <button type="button" ref={trigger} aria-pressed={focused} aria-label="Focused view" title={focused ? 'Exit focused view' : 'Focused view'}
          onClick={() => setFocused(value => !value)}>{focused ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}</button>
      </div>
        </header>
        <div className="journey-viewport">
        <div className="journey-canvas-label"><span>Journey canvas</span><span>Drag to pan · Scroll to zoom</span></div>
        <div className="journey-minimap-label" aria-hidden="true"><span>Minimap</span><span>{items.length} stations</span></div>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={setFlow}
          onViewportChange={view => setZoom(view.zoom)}
          minZoom={.01} maxZoom={1.6} zoomOnScroll preventScrolling
          defaultViewport={{ x: 20, y: -8, zoom: readingZoom }} nodesConnectable={false} nodesDraggable={false}
          elementsSelectable={false} deleteKeyCode={null}>
          <Background gap={28} size={1.4} color="var(--color-line)" />
          <MiniMap pannable zoomable ariaLabel="Journey minimap" style={{ width: 204, height: 86 }} nodeComponent={MiniMapStation}
            nodeColor={node => node.id === current ? 'var(--color-positive)' : 'var(--color-chart)'}
            maskColor="color-mix(in srgb, var(--color-accent) 13%, transparent)" maskStrokeColor="var(--color-accent)" maskStrokeWidth={1} />
        </ReactFlow>
        </div>
      </div>
      {inspector}
    </div>
    {pagination}
  </section>;
}
