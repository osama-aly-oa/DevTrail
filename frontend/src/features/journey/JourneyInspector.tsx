import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export function JourneyInspector({ title, details, close, children }: {
  title: string; details: string; close: () => void; children: ReactNode;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  return <aside className="journey-inspector" aria-label="Station inspector" onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  }}>
    <header className="journey-inspector-header">
      <div><h2>{title}</h2><p>{details}</p></div>
      <button type="button" ref={closeButton} aria-label="Close inspector" onClick={close}><X size={19} aria-hidden="true" /></button>
    </header>
    {children}
  </aside>;
}
