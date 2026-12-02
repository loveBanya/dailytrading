import { kstDateKey } from "@/lib/utils/format";
import type { MarketComparePoint, SentimentCandle } from "./types";

export interface SignalQuality {
  n: number;
  /** 분위기 변화 vs 당일 BTC 수익률 */
  corrBtcSame: number | null;
  /** 분위기 변화 vs 다음날 BTC */
  corrBtcNext: number | null;
  corrKospiSame: number | null;
  corrKospiNext: number | null;
  corrNasdaqSame: number | null;
  corrNasdaqNext: number | null;
  corrAngerBtc: number | null;
  corrJoyBtc: number | null;
  verdict: string;
  detail: string;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 5) return null;
  const x = xs.slice(0, n);
  const y = ys.slice(0, n);
  const mx = x.reduce((s, v) => s + v, 0) / n;
  const my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i]! - mx;
    const dy = y[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx <= 0 || syy <= 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

function byDayClose(points: MarketComparePoint[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of points) {
    const key = kstDateKey(p.time * 1000);
    if (!key) continue;
    m.set(key, p.close);
  }
  return m;
}

function dayReturn(
  closes: Map<string, number>,
  from: string,
  to: string
): number | null {
  const a = closes.get(from);
  const b = closes.get(to);
  if (a == null || b == null || !(a > 0)) return null;
  return (b / a - 1) * 100;
}

function round3(n: number | null): number | null {
  if (n == null || !Number.isFinite(n)) return null;
  return Math.round(n * 1000) / 1000;
}

function dayKeyOf(c: SentimentCandle): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return c.date;
  return kstDateKey(c.time * 1000) || null;
}

export function computeSignalQuality(
  joy: SentimentCandle[],
  anger: SentimentCandle[],
  btc: MarketComparePoint[],
  kospi: MarketComparePoint[],
  nasdaq: MarketComparePoint[] = []
): SignalQuality | null {
  if (joy.length < 5) return null;

  const moodByDay = new Map<string, number>();
  const angerByDay = new Map<string, number>();
  const joyByDay = new Map<string, number>();
  for (let i = 0; i < joy.length; i++) {
    const j = joy[i]!;
    const key = dayKeyOf(j);
    if (!key) continue;
    moodByDay.set(key, j.close - (anger[i]?.close ?? 0));
    angerByDay.set(key, anger[i]?.close ?? 0);
    joyByDay.set(key, j.close);
  }

  const days = [...moodByDay.keys()].sort();
  if (days.length < 5) {
    return {
      n: days.length,
      corrBtcSame: null,
      corrBtcNext: null,
      corrKospiSame: null,
      corrKospiNext: null,
      corrNasdaqSame: null,
      corrNasdaqNext: null,
      corrAngerBtc: null,
      corrJoyBtc: null,
      verdict: "표본 부족",
      detail: `일봉 ${days.length}일뿐이라 상관을 보기엔 이릅니다. 「과거 깊게」로 2~3주를 채워 보세요.`,
    };
  }

  const btcClose = byDayClose(btc);
  const kospiClose = byDayClose(kospi);
  const nasdaqClose = byDayClose(nasdaq);

  const pairsMoodBtc: Array<[number, number]> = [];
  const pairsMoodBtcNext: Array<[number, number]> = [];
  const pairsMoodKospi: Array<[number, number]> = [];
  const pairsMoodKospiNext: Array<[number, number]> = [];
  const pairsMoodNasdaq: Array<[number, number]> = [];
  const pairsMoodNasdaqNext: Array<[number, number]> = [];
  const pairsAngerBtc: Array<[number, number]> = [];
  const pairsJoyBtc: Array<[number, number]> = [];

  for (let i = 1; i < days.length; i++) {
    const prev = days[i - 1]!;
    const cur = days[i]!;
    const next = days[i + 1];
    const md = moodByDay.get(cur)! - moodByDay.get(prev)!;
    const bRet = dayReturn(btcClose, prev, cur);
    const kRet = dayReturn(kospiClose, prev, cur);
    const nRet = dayReturn(nasdaqClose, prev, cur);
    if (bRet != null) {
      pairsMoodBtc.push([md, bRet]);
      pairsAngerBtc.push([angerByDay.get(cur) ?? 0, bRet]);
      pairsJoyBtc.push([joyByDay.get(cur) ?? 0, bRet]);
    }
    if (kRet != null) pairsMoodKospi.push([md, kRet]);
    if (nRet != null) pairsMoodNasdaq.push([md, nRet]);
    if (next) {
      const bN = dayReturn(btcClose, cur, next);
      const kN = dayReturn(kospiClose, cur, next);
      const nN = dayReturn(nasdaqClose, cur, next);
      if (bN != null) pairsMoodBtcNext.push([md, bN]);
      if (kN != null) pairsMoodKospiNext.push([md, kN]);
      if (nN != null) pairsMoodNasdaqNext.push([md, nN]);
    }
  }

  const corr = (pairs: Array<[number, number]>) =>
    pearson(
      pairs.map((p) => p[0]),
      pairs.map((p) => p[1])
    );

  const corrBtcSame = round3(corr(pairsMoodBtc));
  const corrBtcNext = round3(corr(pairsMoodBtcNext));
  const corrKospiSame = round3(corr(pairsMoodKospi));
  const corrKospiNext = round3(corr(pairsMoodKospiNext));
  const corrNasdaqSame = round3(corr(pairsMoodNasdaq));
  const corrNasdaqNext = round3(corr(pairsMoodNasdaqNext));
  const corrAngerBtc = round3(corr(pairsAngerBtc));
  const corrJoyBtc = round3(corr(pairsJoyBtc));

  const absMax = Math.max(
    0,
    ...[
      corrBtcSame,
      corrBtcNext,
      corrKospiSame,
      corrKospiNext,
      corrNasdaqSame,
      corrNasdaqNext,
      corrAngerBtc,
      corrJoyBtc,
    ]
      .filter((x): x is number => x != null)
      .map((x) => Math.abs(x))
  );

  let verdict = "약한 관계";
  let detail =
    "분위기·시세 상관이 작습니다. 키워드 사전 한계이거나 표본이 아직 짧을 수 있습니다.";
  if (days.length < 8) {
    verdict = "표본 짧음";
    detail = `일봉 ${days.length}일. 2~3주치가 모이면 상관이 더 믿을 만합니다.`;
  } else if (absMax >= 0.35) {
    verdict = "어느 정도 동행";
    detail =
      "분위기와 시세가 중간 이상 같이 움직입니다. 해석용 보조로는 쓸 만합니다(매매 신호 아님).";
  } else if (absMax >= 0.2) {
    verdict = "약한 동행";
    detail = "약한 상관이 보입니다. 참고용으로만 보세요.";
  }

  return {
    n: days.length,
    corrBtcSame,
    corrBtcNext,
    corrKospiSame,
    corrKospiNext,
    corrNasdaqSame,
    corrNasdaqNext,
    corrAngerBtc,
    corrJoyBtc,
    verdict,
    detail,
  };
}
