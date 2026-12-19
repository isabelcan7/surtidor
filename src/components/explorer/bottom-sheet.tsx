"use client";

import { useRef, type ReactNode } from "react";

export type SheetSnap = "peek" | "half" | "full";

const HEIGHT: Record<SheetSnap, string> = { peek: "9.5rem", half: "52dvh", full: "calc(100dvh - 4.5rem)" };
const ORDER: SheetSnap[] = ["peek", "half", "full"];

type Props = {
  snap: SheetSnap;
  onSnap: (snap: SheetSnap) => void;
  header: ReactNode;
  children: ReactNode;
};

export function BottomSheet({ snap, onSnap, header, children }: Props) {
  const drag = useRef<{ y: number; t: number } | null>(null);
  const sheet = useRef<HTMLDivElement>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { y: e.clientY, t: Date.now() };
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    sheet.current.style.transform = `translateY(${Math.max(-40, e.clientY - drag.current.y)}px)`;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    const dy = e.clientY - drag.current.y;
    const fast = Math.abs(dy) / Math.max(1, Date.now() - drag.current.t) > 0.5;
    drag.current = null;
    sheet.current.style.transform = "";
    const i = ORDER.indexOf(snap);
    if (Math.abs(dy) < 8) onSnap(ORDER[(i + 1) % ORDER.length]);
    else if (dy < -40 || (fast && dy < 0)) onSnap(ORDER[Math.min(ORDER.length - 1, i + 1)]);
    else if (dy > 40 || (fast && dy > 0)) onSnap(ORDER[Math.max(0, i - 1)]);
  };

  return (
    <div
      ref={sheet}
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t bg-background shadow-[0_-8px_30px_rgba(0,0,0,0.08)] transition-[height,transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
      style={{ height: HEIGHT[snap] }}
    >
      <div
        className="shrink-0 cursor-grab touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
        <button
          type="button"
          className="sr-only"
          onClick={() => onSnap(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length])}
        >
          Cambiar tamaño del panel
        </button>
        {header}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  );
}
