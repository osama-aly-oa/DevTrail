import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Focus, LocateFixed, Maximize, Minimize, Minus, Plus } from 'lucide-react';
import { Background, BaseEdge, Handle, MiniMap, PanOnScrollMode, Position, ReactFlow, useReactFlow } from '@xyflow/react';
import type { Edge, EdgeProps, Node, NodeProps, ReactFlowInstance } from '@xyflow/react';
import { formatDuration } from '../overview/data';
import { stationHeight, stationPosition, stationWidth } from './layout';
import './journey.css';

export type CanvasItem = { key: string; title: string; preview?: string; count: number; minutes: number | null };
type SelectStation = (key: string, button: HTMLButtonElement) => void;
type StationNode = Node<CanvasItem & { current: boolean; first: boolean; selected: boolean; open: SelectStation }, 'station'>;
const readingZoom = .9;

function Station({ data, positionAbsoluteX, positionAbsoluteY }: NodeProps<StationNode>) {
  const flow = useReactFlow();
  return <>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <button type="button" className="journey-station surface nodrag" aria-expanded={data.selected} style={{ width: stationWidth, height: stationHeight }}
      onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) void flow.setCenter(positionAbsoluteX + stationWidth / 2,
          positionAbsoluteY + stationHeight / 2, { zoom: Math.max(readingZoom, flow.getZoom()) });
      }}
      onClick={event => data.open(data.key, event.currentTarget)}>
      {(data.current || data.first) && <span className="journey-current">{data.first && data.current ? 'Start · Current position' : data.current ? 'Current position' : 'Start'}</span>}
      <strong>{data.title}</strong>
      {data.preview && <span className="journey-station-preview">{data.preview}</span>}
      <span className="journey-station-meta">{data.count} {data.count === 1 ? 'session' : 'sessions'}{data.minutes === null ? '' : ' · ' + formatDuration(data.minutes)}</span>
    </button>
    <Handle type="source" position={Position.Right} isConnectable={false} />
    <span aria-hidden="true" className={'station-marker' + (data.current ? ' current-marker' : '')} />
  </>;
}

function Road({ id, sourceX, sourceY, targetX, targetY }: EdgeProps) {
  const clearance = stationWidth / 2 + 5;
  const left = sourceX + clearance;
  const right = targetX - clearance;
  const middle = (left + right) / 2;
  const path = `M ${sourceX},${sourceY} H ${left} C ${middle},${sourceY} ${middle},${targetY} ${right},${targetY} H ${targetX}`;
  return <g aria-hidden="true"><path d={path} className="journey-road-halo" />
    <BaseEdge id={id} path={path} className="journey-road" />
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
  const trigger = useRef<HTMLButtonElement>(null);
  const nodes = useMemo<StationNode[]>(() => items.map((item, index) => ({
    id: item.key, type: 'station', position: stationPosition(firstIndex + index), width: stationWidth, height: stationHeight,
    data: { ...item, first: item.key === first, current: item.key === current, selected: item.key === selected, open: onSelect },
    draggable: false, focusable: false, selectable: false,
  })), [items, firstIndex, first, current, selected, onSelect]);
  const edges = useMemo<Edge[]>(() => items.flatMap((item, index) => {
    const previous = items[index - 1];
    return previous ? [{ id: previous.key + '/' + item.key, source: previous.key, target: item.key,
      type: 'road', focusable: false, selectable: false }] : [];
  }), [items]);

  useEffect(() => {
    if (!flow || !center) return;
    const frame = requestAnimationFrame(() => {
      const target = flow.getNode(center.key);
      if (target) void flow.setCenter(target.position.x + stationWidth / 2, target.position.y + stationHeight / 2, { zoom: readingZoom });
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, center]);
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
    <div className="journey-body">
      <div className="journey-flow">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={setFlow}
          onViewportChange={view => setZoom(view.zoom)}
          minZoom={.01} maxZoom={1.6} panOnScroll panOnScrollMode={PanOnScrollMode.Horizontal} zoomOnScroll={false}
          defaultViewport={{ x: 20, y: -8, zoom: readingZoom }} nodesConnectable={false} nodesDraggable={false}
          elementsSelectable={false} deleteKeyCode={null}>
          <Background gap={24} size={1.4} color="var(--color-line)" />
          <MiniMap pannable zoomable ariaLabel="Journey minimap" style={{ width: 148, height: 68 }} nodeBorderRadius={24}
            nodeColor={node => node.id === current ? 'var(--color-positive)' : 'var(--color-chart)'}
            maskColor="color-mix(in srgb, var(--color-accent) 13%, transparent)" maskStrokeColor="var(--color-accent)" maskStrokeWidth={1} />
        </ReactFlow>
      </div>
      {inspector}
    </div>
    {pagination}
  </section>;
}
