/** 복기 차트 그림 — localStorage 블롭 + 클라우드 prefs 동기화 */

export type ChartDrawPoint = { x: number; y: number };

export type ChartDrawStroke = {
  tool: "pen" | "line";
  color: string;
  width: number;
  points: ChartDrawPoint[];
};

export const CHART_DRAW_KEY = "dailytrading.chart.draw.v1";
const LEGACY_PREFIX = "chart-draw:";

export type ChartDrawMap = Record<string, ChartDrawStroke[]>;

function migrateLegacyInto(map: ChartDrawMap): boolean {
  if (typeof window === "undefined") return false;
  let changed = false;
  const toRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith(LEGACY_PREFIX)) continue;
    const id = k.slice(LEGACY_PREFIX.length);
    toRemove.push(k);
    if (map[id]) continue;
    try {
      const parsed = JSON.parse(localStorage.getItem(k) ?? "[]") as ChartDrawStroke[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        map[id] = parsed;
        changed = true;
      }
    } catch {
      /* ignore */
    }
  }
  for (const k of toRemove) {
    localStorage.removeItem(k);
    changed = true;
  }
  return changed;
}

export function loadChartDrawMap(): ChartDrawMap {
  if (typeof window === "undefined") return {};
  let map: ChartDrawMap = {};
  try {
    const raw = localStorage.getItem(CHART_DRAW_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ChartDrawMap;
      if (parsed && typeof parsed === "object") map = { ...parsed };
    }
  } catch {
    map = {};
  }
  if (migrateLegacyInto(map)) {
    try {
      localStorage.setItem(CHART_DRAW_KEY, JSON.stringify(map));
    } catch {
      /* ignore */
    }
  }
  return map;
}

export function loadChartStrokes(tradeId: string): ChartDrawStroke[] {
  const list = loadChartDrawMap()[tradeId];
  return Array.isArray(list) ? list : [];
}

export function saveChartStrokes(
  tradeId: string,
  strokes: ChartDrawStroke[]
): void {
  if (typeof window === "undefined") return;
  try {
    const map = loadChartDrawMap();
    if (strokes.length === 0) delete map[tradeId];
    else map[tradeId] = strokes;
    localStorage.setItem(CHART_DRAW_KEY, JSON.stringify(map));
  } catch {
    /* quota 등 무시 */
  }
}
