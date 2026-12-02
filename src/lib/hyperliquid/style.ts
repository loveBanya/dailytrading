import type { HlFill, HlSide } from "./types";

export type HlHoldStyle = "scalp" | "day" | "swing" | "position" | "unknown";

export interface HlClosedRound {
  coin: string;
  side: HlSide;
  openTime: number;
  closeTime: number;
  holdMs: number;
  closedPnl: number;
}

export interface HlTraderStyle {
  rounds: number;
  wins: number;
  losses: number;
  winRate: number | null;
  /** 중앙값 보유(분) */
  medianHoldMin: number | null;
  /** 평균 보유(분) */
  avgHoldMin: number | null;
  longN: number;
  shortN: number;
  longBias: number | null;
  realizedPnl: number;
  style: HlHoldStyle;
  styleLabel: string;
  /** 관측 구간(최근 체결 기준) */
  sampleHint: string;
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

function classifyHold(medianMin: number | null): {
  style: HlHoldStyle;
  styleLabel: string;
} {
  if (medianMin == null) return { style: "unknown", styleLabel: "성향 미상" };
  if (medianMin < 30)
    return { style: "scalp", styleLabel: "스캘프·초단" };
  if (medianMin < 6 * 60)
    return { style: "day", styleLabel: "데이트레이드" };
  if (medianMin < 3 * 24 * 60)
    return { style: "swing", styleLabel: "스윙" };
  return { style: "position", styleLabel: "포지션·중장기" };
}

function openSide(dir: string): HlSide | null {
  if (dir === "Open Long" || dir === "Short > Long") return "LONG";
  if (dir === "Open Short" || dir === "Long > Short") return "SHORT";
  return null;
}

function isCloseDir(dir: string): boolean {
  return dir === "Close Long" || dir === "Close Short";
}

function isFlipDir(dir: string): boolean {
  return dir === "Long > Short" || dir === "Short > Long";
}

/**
 * 최근 체결로 청산 라운드 복원 → 보유시간·승률·롱숏 성향.
 * HL userFills(최근 ~수천 건) 기준이라 초단매매자는 짧은 구간만 보일 수 있음.
 */
export function reconstructClosedRounds(fills: HlFill[]): HlClosedRound[] {
  const sorted = fills
    .filter((f) => f.coin && f.time > 0)
    .slice()
    .sort((a, b) => a.time - b.time || a.hash.localeCompare(b.hash));

  type Open = { side: HlSide; openTime: number };
  const open = new Map<string, Open>();
  const out: HlClosedRound[] = [];

  const closeRound = (
    coin: string,
    closeTime: number,
    closedPnl: number,
    expectSide?: HlSide
  ) => {
    const o = open.get(coin);
    if (!o) return;
    if (expectSide && o.side !== expectSide) return;
    out.push({
      coin,
      side: o.side,
      openTime: o.openTime,
      closeTime,
      holdMs: Math.max(0, closeTime - o.openTime),
      closedPnl,
    });
    open.delete(coin);
  };

  for (const f of sorted) {
    const dir = f.dir ?? "";
    if (dir === "Open Long" || dir === "Open Short") {
      const side = openSide(dir)!;
      // 이미 열려 있으면 증액으로 보고 오픈시각 유지
      if (!open.has(f.coin)) {
        open.set(f.coin, { side, openTime: f.time });
      }
      continue;
    }
    if (isCloseDir(dir)) {
      const expect: HlSide = dir === "Close Long" ? "LONG" : "SHORT";
      // startPosition 있으면 잔량 0일 때만 완전 청산으로 처리
      const sp = f.startPosition;
      const fullyFlat =
        sp == null ||
        (Number.isFinite(sp) && Math.abs(sp) - f.sz <= 1e-8);
      if (fullyFlat) {
        closeRound(f.coin, f.time, f.closedPnl, expect);
      }
      continue;
    }
    if (isFlipDir(dir)) {
      const closing: HlSide = dir === "Long > Short" ? "LONG" : "SHORT";
      const opening: HlSide = dir === "Long > Short" ? "SHORT" : "LONG";
      closeRound(f.coin, f.time, f.closedPnl, closing);
      open.set(f.coin, { side: opening, openTime: f.time });
    }
  }

  return out;
}

export function traderStyleFromFills(fills: HlFill[]): HlTraderStyle | null {
  if (fills.length === 0) return null;
  const rounds = reconstructClosedRounds(fills);
  const holds = rounds.map((r) => r.holdMs / 60_000);
  const medianHoldMin = median(holds);
  const avgHoldMin =
    holds.length > 0
      ? holds.reduce((s, n) => s + n, 0) / holds.length
      : null;
  const wins = rounds.filter((r) => r.closedPnl > 0).length;
  const losses = rounds.filter((r) => r.closedPnl < 0).length;
  const longN = rounds.filter((r) => r.side === "LONG").length;
  const shortN = rounds.filter((r) => r.side === "SHORT").length;
  const n = rounds.length;
  const { style, styleLabel } = classifyHold(medianHoldMin);
  const times = fills.map((f) => f.time).filter((t) => t > 0);
  const spanMs =
    times.length >= 2 ? Math.max(...times) - Math.min(...times) : 0;
  const spanH = spanMs / 3600_000;
  const sampleHint =
    n === 0
      ? `체결 ${fills.length}건 · 완전청산 라운드 없음`
      : spanH >= 48
        ? `최근 약 ${Math.round(spanH / 24)}일 · 청산 ${n}회`
        : spanH >= 1
          ? `최근 약 ${Math.round(spanH)}시간 · 청산 ${n}회`
          : `최근 체결 구간 · 청산 ${n}회`;

  return {
    rounds: n,
    wins,
    losses,
    winRate: n > 0 ? wins / n : null,
    medianHoldMin,
    avgHoldMin,
    longN,
    shortN,
    longBias: n > 0 ? longN / n : null,
    realizedPnl: rounds.reduce((s, r) => s + r.closedPnl, 0),
    style,
    styleLabel,
    sampleHint,
  };
}

export function formatHoldMin(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return "—";
  if (min < 1) return `${Math.round(min * 60)}초`;
  if (min < 60) return `${Math.round(min)}분`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h < 48) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d}일 ${rh}시간` : `${d}일`;
}
