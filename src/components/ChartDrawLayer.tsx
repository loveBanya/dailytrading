"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  loadChartStrokes,
  saveChartStrokes,
  type ChartDrawPoint,
  type ChartDrawStroke,
} from "@/lib/chart-draw";
import { CLOUD_SYNC_EVENT } from "@/lib/cloud/prefsSync";

type Point = ChartDrawPoint;
type Stroke = ChartDrawStroke;

type Tool = "off" | "pen" | "line" | "eraser";

const COLORS = ["#f87171", "#60a5fa", "#fbbf24", "#34d399", "#e4e4e7"] as const;

function redraw(
  ctx: CanvasRenderingContext2D,
  strokes: Stroke[],
  w: number,
  h: number,
  draft?: Stroke | null
) {
  ctx.clearRect(0, 0, w, h);
  const all = draft ? [...strokes, draft] : strokes;
  for (const s of all) {
    if (s.points.length < 1) continue;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (s.tool === "line" && s.points.length >= 2) {
      const a = s.points[0]!;
      const b = s.points[s.points.length - 1]!;
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.stroke();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(s.points[0]!.x * w, s.points[0]!.y * h);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i]!.x * w, s.points[i]!.y * h);
    }
    ctx.stroke();
  }
}

interface ChartDrawLayerProps {
  storageKey: string;
}

export function ChartDrawLayer({ storageKey }: ChartDrawLayerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>("off");
  const [color, setColor] = useState<string>(COLORS[0]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [ready, setReady] = useState(false);
  const drawing = useRef(false);
  const draft = useRef<Stroke | null>(null);

  useEffect(() => {
    setReady(false);
    setStrokes(loadChartStrokes(storageKey));
    setTool("off");
    draft.current = null;
    setReady(true);
  }, [storageKey]);

  useEffect(() => {
    const onSync = () => setStrokes(loadChartStrokes(storageKey));
    window.addEventListener(CLOUD_SYNC_EVENT, onSync);
    return () => window.removeEventListener(CLOUD_SYNC_EVENT, onSync);
  }, [storageKey]);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw(ctx, strokes, w, h, draft.current);
  }, [strokes]);

  useEffect(() => {
    paint();
  }, [paint]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => paint());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [paint]);

  useEffect(() => {
    if (!ready) return;
    saveChartStrokes(storageKey, strokes);
  }, [storageKey, strokes, ready]);

  function normPoint(e: ReactPointerEvent): Point | null {
    const wrap = wrapRef.current;
    if (!wrap) return null;
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  }

  function hitStroke(p: Point, s: Stroke, thresh = 0.02): boolean {
    if (s.tool === "line" && s.points.length >= 2) {
      const a = s.points[0]!;
      const b = s.points[s.points.length - 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1e-9;
      let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
      t = Math.min(1, Math.max(0, t));
      const cx = a.x + t * dx;
      const cy = a.y + t * dy;
      return Math.hypot(p.x - cx, p.y - cy) < thresh;
    }
    return s.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < thresh);
  }

  function onPointerDown(e: ReactPointerEvent) {
    if (tool === "off") return;
    const p = normPoint(e);
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "eraser") {
      setStrokes((prev) => prev.filter((s) => !hitStroke(p, s)));
      return;
    }
    drawing.current = true;
    draft.current = {
      tool: tool === "line" ? "line" : "pen",
      color,
      width: tool === "line" ? 2 : 2.5,
      points: [p],
    };
    paint();
  }

  function onPointerMove(e: ReactPointerEvent) {
    if (!drawing.current || !draft.current) return;
    const p = normPoint(e);
    if (!p) return;
    if (draft.current.tool === "line") {
      draft.current = {
        ...draft.current,
        points: [draft.current.points[0]!, p],
      };
    } else {
      const last = draft.current.points[draft.current.points.length - 1]!;
      if (Math.hypot(p.x - last.x, p.y - last.y) < 0.004) return;
      draft.current = {
        ...draft.current,
        points: [...draft.current.points, p],
      };
    }
    paint();
  }

  function onPointerUp() {
    if (!drawing.current) return;
    drawing.current = false;
    const done = draft.current;
    draft.current = null;
    if (done && done.points.length >= 2) {
      setStrokes((prev) => [...prev, done]);
    } else {
      paint();
    }
  }

  const active = tool !== "off";

  return (
    <div ref={wrapRef} className="pointer-events-none absolute inset-0 z-10">
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 h-full w-full touch-none ${
          active ? "pointer-events-auto cursor-crosshair" : "pointer-events-none"
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />

      <div className="pointer-events-auto absolute bottom-2 left-2 flex flex-wrap items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-950/85 p-1 shadow-lg backdrop-blur-sm">
        {(
          [
            ["off", "보기"],
            ["pen", "펜"],
            ["line", "선"],
            ["eraser", "지우개"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTool(id)}
            className={`rounded px-2 py-1 text-[11px] ${
              tool === id
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
        <span className="mx-0.5 h-3 w-px bg-zinc-700" />
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            title="색상"
            onClick={() => {
              setColor(c);
              if (tool === "off" || tool === "eraser") setTool("pen");
            }}
            className={`h-4 w-4 rounded-full border ${
              color === c ? "border-white scale-110" : "border-zinc-600"
            }`}
            style={{ background: c }}
          />
        ))}
        <span className="mx-0.5 h-3 w-px bg-zinc-700" />
        <button
          type="button"
          disabled={strokes.length === 0}
          onClick={() => setStrokes((prev) => prev.slice(0, -1))}
          className="rounded px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 disabled:opacity-30"
        >
          실행취소
        </button>
        <button
          type="button"
          disabled={strokes.length === 0}
          onClick={() => {
            if (confirm("이 차트 그림을 모두 지울까요?")) setStrokes([]);
          }}
          className="rounded px-2 py-1 text-[11px] text-zinc-400 hover:text-rose-300 disabled:opacity-30"
        >
          전체삭제
        </button>
      </div>
    </div>
  );
}
