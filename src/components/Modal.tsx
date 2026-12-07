import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Props = { open: boolean; onClose: () => void; children: ReactNode; label: string; wide?: boolean };

const DISMISS_DISTANCE = 90;
/** Open sheets, onderste eerst. */
const stack: object[] = [];

/**
 * Glazen sheet van onderen op mobiel (veeg het grijpbalkje omlaag om te sluiten), gecentreerde dialoog op desktop.
 * Via een portal op <body>: een sheet in een sheet (bijv. herhaling vanuit een taak) wordt zo niet afgeknipt
 * door de blur of scroll van de bovenliggende sheet.
 */
export function Modal({ open, onClose, children, label, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number } | null>(null);
  const [dy, setDy] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Alleen afhankelijk van `open`: een nieuwe onClose bij elke render mag de volgorde in de stapel niet veranderen.
  useEffect(() => {
    if (!open) return;
    const token = {};
    stack.push(token);
    const onKey = (e: KeyboardEvent) => {
      // Alleen de bovenste sheet sluit; een sheet in een sheet laat de onderliggende staan.
      if (e.key === 'Escape' && stack[stack.length - 1] === token) {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(token), 1);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setDy(0);
  }, [open]);

  if (!open) return null;

  const onDown = (e: PointerEvent) => {
    drag.current = { y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => drag.current && setDy(Math.max(0, e.clientY - drag.current.y));
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dy > DISMISS_DISTANCE) onClose();
    setDy(0);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-start sm:pt-[12vh]" role="dialog" aria-modal aria-label={label}>
      <div className="absolute inset-0 bg-black/25 animate-fade dark:bg-black/50" onClick={onClose} />
      <div
        ref={ref}
        style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}
        className={`glass-strong relative w-full ${wide ? 'sm:max-w-xl' : 'sm:max-w-sm'} max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-[28px] pb-[env(safe-area-inset-bottom)] transition-transform animate-sheet sm:rounded-3xl`}
      >
        <div
          className="sticky top-0 z-10 flex h-6 cursor-grab touch-none justify-center pt-2 sm:hidden"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          aria-hidden="true"
        >
          <span className="h-[5px] w-9 rounded-full bg-zinc-300 dark:bg-zinc-600" />
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
