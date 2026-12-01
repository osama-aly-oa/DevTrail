import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Background, BaseEdge, getBezierPath, Handle, MiniMap, PanOnScrollMode, Position, ReactFlow, useReactFlow } from '@xyflow/react';
import type { Edge, EdgeProps, Node, NodeProps, ReactFlowInstance } from '@xyflow/react';
import { formatDuration } from '../overview/data';
import { stationPosition } from './layout';
import './journey.css';

export type CanvasItem = { key: string; title: string; count: number; minutes: number | null };
type StationNode = Node<CanvasItem & { current: boolean; first: boolean; selected: boolean; open: (key: string) => void }, 'station'>;

function Station({ data, positionAbsoluteX, positionAbsoluteY }: NodeProps<StationNode>) {
  const flow = useReactFlow();
  return <>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <button type="button" className="journey-station surface nodrag" aria-pressed={data.selected}
      onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) void flow.setCenter(positionAbsoluteX + 132, positionAbsoluteY + 50);
      }}
      onClick={() => data.open(data.key)}>
      {(data.current || data.first) && <span className="journey-current">{data.current ? 'Current position' : 'Start'}</span>}
      <strong>{data.title}</strong>
      <span>{data.count} {data.count === 1 ? 'session' : 'sessions'}{data.minutes === null ? '' : ' · ' + formatDuration(data.minutes)}</span>
    </button>
    <Handle type="source" position={Position.Right} isConnectable={false} />
    <span aria-hidden="true" className={'station-marker' + (data.current ? ' current-marker' : '')} />
  </>;
}

function Road({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }: EdgeProps) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return <g aria-hidden="true"><BaseEdge id={id} path={path} className="journey-road" />
    <path d={path} className="road-centerline" /></g>;
}

const nodeTypes = { station: Station };
const edgeTypes = { road: Road };

export function JourneyCanvas({ items, first, current, selected, center, onSelect, onFirst, onLatest, inspector }: {
  items: CanvasItem[]; first?: string | null; current: string | null; selected?: string; center?: { key: string };
  onSelect: (key: string) => void; onFirst: () => void; onLatest: () => void; inspector?: ReactNode;
}) {
  const [flow, setFlow] = useState<ReactFlowInstance<StationNode, Edge>>();
  const [focused, setFocused] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const nodes = useMemo<StationNode[]>(() => items.map((item, index) => ({
    id: item.key, type: 'station', position: stationPosition(index), width: 264, height: 105,
    data: { ...item, first: item.key === first, current: item.key === current, selected: item.key === selected, open: onSelect },
    draggable: false, focusable: false, selectable: false,
  })), [items, first, current, selected, onSelect]);
  const edges = useMemo<Edge[]>(() => items.flatMap((item, index) => {
    const previous = items[index - 1];
    return previous ? [{ id: previous.key + '/' + item.key, source: previous.key, target: item.key,
      type: 'road', focusable: false, selectable: false }] : [];
  }), [items]);

  useEffect(() => {
    if (!flow || !center) return;
    const target = flow.getNode(center.key);
    if (target) void flow.setCenter(target.position.x + 132, target.position.y + 50, { zoom: .9 });
  }, [flow, center]);
  useEffect(() => {
    if (!focused) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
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
    <div className="journey-tools">
      <button type="button" onClick={onFirst}>Start</button>
      <button type="button" onClick={() => pan(320)} aria-label="Pan left">←</button>
      <button type="button" onClick={() => pan(-320)} aria-label="Pan right">→</button>
      <button type="button" onClick={() => void flow?.zoomOut()} aria-label="Zoom out">−</button>
      <button type="button" onClick={() => void flow?.zoomIn()} aria-label="Zoom in">+</button>
      <button type="button" onClick={() => void flow?.fitView({ padding: 40 })}>Fit to view</button>
      <button type="button" onClick={onLatest}>Current position</button>
      <button type="button" ref={trigger} aria-pressed={focused} onClick={() => setFocused(value => !value)}>Focused view</button>
    </div>
    <div className="journey-body">
      <div className="journey-flow">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={setFlow}
          minZoom={.1} maxZoom={1.6} panOnScroll panOnScrollMode={PanOnScrollMode.Horizontal} zoomOnScroll={false}
          defaultViewport={{ x: 20, y: 15, zoom: .9 }} nodesConnectable={false} nodesDraggable={false}
          elementsSelectable={false} deleteKeyCode={null}>
          <Background gap={22} size={1} color="var(--color-line)" />
          <MiniMap pannable zoomable ariaLabel="Journey minimap" style={{ width: 148, height: 68 }}
            nodeColor="var(--color-chart)" maskColor="color-mix(in srgb, var(--color-accent) 16%, transparent)" />
        </ReactFlow>
      </div>
      {inspector}
    </div>
  </section>;
}
