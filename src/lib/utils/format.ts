import { createHmac } from "crypto";

export function hmacSha256(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return "-";
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${m}m`;
  return `${h}h${m.toString().padStart(2, "0")}m`;
}

export function formatPnl(pnl: number): string {
  const sign = pnl >= 0 ? "+" : "";
  return `${sign}$${pnl.toFixed(2)}`;
}

export function formatPrice(price: number): string {
  if (price >= 1000) return price.toFixed(2);
  if (price >= 1) return price.toFixed(4);
  return price.toFixed(6);
}

export function baseAssetFromSymbol(symbol: string): string {
  return symbol
    .replace(/USDT$/i, "")
    .replace(/USDC$/i, "")
    .replace(/PERP$/i, "")
    .replace(/-$/, "");
}

/** 진입/청산 가격 + PnL로 TP/SL 추정 */
export function inferStatus(
  side: "LONG" | "SHORT",
  entry: number,
  exit: number,
  pnl: number
): "TP" | "SL" | "CLOSED" {
  if (Math.abs(pnl) < 0.01) return "CLOSED";
  // 수수료 때문에 가격 방향과 PnL이 어긋날 수 있음 → PnL 우선
  return pnl > 0 ? "TP" : "SL";
}

export function durationMinutes(entry: Date, exit: Date): number {
  return Math.max(0, Math.round((exit.getTime() - entry.getTime()) / 60_000));
}

export function formatUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

/** 한국 시간(Asia/Seoul) 표시 */
export function formatKst(
  value: string | number | Date,
  options?: Intl.DateTimeFormatOptions
): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...options,
  });
}

/** KST 기준 YYYY-MM-DD (정렬·그룹 키) */
export function kstDateKey(value: string | number | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
}

/** KST 요일 포함 날짜 라벨 — 예: 12월 2일 (화) */
export function formatKstDayLabel(value: string | number | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const today = kstDateKey(Date.now());
  const key = kstDateKey(d);
  const base = d.toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  });
  if (key === today) return `오늘 · ${base}`;
  const yest = new Date(Date.now() - 24 * 3600_000);
  if (key === kstDateKey(yest)) return `어제 · ${base}`;
  return base;
}

/** KST 시:분만 — 예: 15:31 */
export function formatKstClock(value: string | number | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** 항목을 KST 날짜별 그룹으로 (최신 날짜·시각 순) */
export function groupByKstDate<T>(
  items: T[],
  timeOf: (item: T) => number | string | Date
): { key: string; label: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = kstDateKey(timeOf(item));
    if (!key) continue;
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([key, group]) => ({
      key,
      label: formatKstDayLabel(key + "T12:00:00+09:00"),
      items: group.slice().sort((a, b) => {
        const ta = new Date(timeOf(a)).getTime();
        const tb = new Date(timeOf(b)).getTime();
        return tb - ta;
      }),
    }));
}

