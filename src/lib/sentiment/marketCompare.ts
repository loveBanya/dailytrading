import { fetchKlines } from "@/lib/exchanges/klines";
import { withCache } from "@/lib/screener/cache";

export interface MarketPoint {
  time: number;
  close: number;
  /** 구간 첫 종가 대비 % */
  pct: number;
}

export interface MarketCompareSeries {
  btc: MarketPoint[];
  kospi: MarketPoint[];
  nasdaq: MarketPoint[];
  btcLastPct: number | null;
  kospiLastPct: number | null;
  nasdaqLastPct: number | null;
  btcPrice: number | null;
  kospiPrice: number | null;
  nasdaqPrice: number | null;
}

const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart";
const HEADERS: HeadersInit = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Accept: "application/json",
};

function toPct(closes: number[]): number[] {
  const base = closes.find((c) => c > 0);
  if (base == null || !(base > 0)) return closes.map(() => 0);
  return closes.map((c) => ((c / base - 1) * 100));
}

function pack(times: number[], closes: number[]): MarketPoint[] {
  const pcts = toPct(closes);
  const out: MarketPoint[] = [];
  for (let i = 0; i < times.length; i++) {
    const c = closes[i]!;
    if (!(c > 0)) continue;
    out.push({ time: times[i]!, close: c, pct: Math.round(pcts[i]! * 100) / 100 });
  }
  return out;
}

async function fetchYahooDaily(
  symbol: string,
  cacheKey: string,
  startMs: number,
  endMs: number
): Promise<MarketPoint[]> {
  return withCache(
    `sentiment:${cacheKey}:${Math.floor(startMs / 86_400_000)}:${Math.floor(endMs / 86_400_000)}`,
    5 * 60_000,
    async () => {
      const spanDays = Math.max(
        10,
        Math.ceil((endMs - startMs) / 86_400_000) + 5
      );
      const range =
        spanDays <= 30
          ? "1mo"
          : spanDays <= 90
            ? "3mo"
            : spanDays <= 200
              ? "6mo"
              : "1y";
      const url = `${YAHOO}/${encodeURIComponent(symbol)}?interval=1d&range=${range}`;
      const res = await fetch(url, { headers: HEADERS, cache: "no-store" });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ close?: Array<number | null> }> };
          }>;
        };
      };
      const result = data.chart?.result?.[0];
      if (!result?.timestamp?.length) return [];
      const closes = result.indicators?.quote?.[0]?.close ?? [];
      const times: number[] = [];
      const vals: number[] = [];
      const padStart = startMs - 3 * 86_400_000;
      const padEnd = endMs + 86_400_000;
      result.timestamp.forEach((sec, i) => {
        const ms = sec * 1000;
        const c = closes[i];
        if (c == null || !(c > 0)) return;
        if (ms < padStart || ms > padEnd) return;
        times.push(sec);
        vals.push(c);
      });
      return pack(times, vals);
    }
  );
}

async function fetchBtcBars(
  startMs: number,
  endMs: number,
  intraday: boolean
): Promise<MarketPoint[]> {
  const interval = intraday ? "60" : "D";
  const limit = intraday ? 500 : 400;
  const candles = await fetchKlines({
    symbol: "BTCUSDT",
    interval,
    start: startMs,
    end: endMs,
    limit,
    prefer: "binance",
  });
  const padSec = intraday ? 2 * 3600 : 2 * 86_400;
  const startSec = Math.floor(startMs / 1000) - padSec;
  const endSec = Math.floor(endMs / 1000) + padSec;
  const times: number[] = [];
  const vals: number[] = [];
  for (const c of candles) {
    if (c.time < startSec || c.time > endSec) continue;
    times.push(c.time);
    vals.push(c.close);
  }
  return pack(times, vals);
}

/** 감정 캔들 구간에 맞춰 BTC·나스닥·코스피 시계열 */
export async function fetchMarketCompare(
  sentimentTimes: number[]
): Promise<MarketCompareSeries> {
  const empty: MarketCompareSeries = {
    btc: [],
    kospi: [],
    nasdaq: [],
    btcLastPct: null,
    kospiLastPct: null,
    nasdaqLastPct: null,
    btcPrice: null,
    kospiPrice: null,
    nasdaqPrice: null,
  };
  if (sentimentTimes.length === 0) return empty;

  const startMs = Math.min(...sentimentTimes) * 1000;
  const endMs = Math.max(...sentimentTimes) * 1000;
  const span = endMs - startMs;
  const intraday = span > 0 && span < 3 * 86_400_000;

  const [btc, kospi, nasdaq] = await Promise.all([
    fetchBtcBars(startMs, endMs, intraday).catch(() => [] as MarketPoint[]),
    fetchYahooDaily("^KS11", "kospi", startMs, endMs).catch(
      () => [] as MarketPoint[]
    ),
    fetchYahooDaily("^IXIC", "nasdaq", startMs, endMs).catch(
      () => [] as MarketPoint[]
    ),
  ]);

  return {
    btc,
    kospi,
    nasdaq,
    btcLastPct: btc.length ? btc[btc.length - 1]!.pct : null,
    kospiLastPct: kospi.length ? kospi[kospi.length - 1]!.pct : null,
    nasdaqLastPct: nasdaq.length ? nasdaq[nasdaq.length - 1]!.pct : null,
    btcPrice: btc.length ? btc[btc.length - 1]!.close : null,
    kospiPrice: kospi.length ? kospi[kospi.length - 1]!.close : null,
    nasdaqPrice: nasdaq.length ? nasdaq[nasdaq.length - 1]!.close : null,
  };
}

/** 감정 점수 → 구간 내 % 변화 (시세와 같은 스케일로 겹치기) */
export function sentimentToPctSeries(
  candles: Array<{ time: number; close: number }>
): MarketPoint[] {
  if (candles.length === 0) return [];
  const closes = candles.map((c) => c.close);
  const pcts = toPct(closes);
  return candles.map((c, i) => ({
    time: c.time,
    close: c.close,
    pct: Math.round(pcts[i]! * 100) / 100,
  }));
}
