import type { ClosedPosition } from "./types";
import {
  baseAssetFromSymbol,
  hmacSha256,
  inferStatus,
} from "@/lib/utils/format";

const BINANCE_BASE =
  process.env.BINANCE_BASE_URL ?? "https://fapi.binance.com";

interface BinanceIncome {
  symbol: string;
  incomeType: string;
  income: string;
  asset: string;
  info: string;
  time: number;
  tranId: number;
  tradeId: string;
}

interface BinanceUserTrade {
  symbol: string;
  id: number;
  orderId: number;
  side: "BUY" | "SELL";
  positionSide: "BOTH" | "LONG" | "SHORT";
  price: string;
  qty: string;
  realizedPnl: string;
  quoteQty: string;
  commission: string;
  commissionAsset: string;
  time: number;
  buyer: boolean;
  maker: boolean;
}

function signBinance(apiSecret: string, query: string): string {
  return hmacSha256(apiSecret, query);
}

export async function binanceGet<T>(
  path: string,
  params: Record<string, string | number> = {}
): Promise<T> {
  const apiKey = process.env.BINANCE_API_KEY;
  const apiSecret = process.env.BINANCE_API_SECRET;

  if (!apiKey || !apiSecret) {
    throw new Error(
      "BINANCE_API_KEY / BINANCE_API_SECRET 환경변수가 필요합니다."
    );
  }

  const timestamp = Date.now();
  const search = new URLSearchParams({
    ...Object.fromEntries(
      Object.entries(params).map(([k, v]) => [k, String(v)])
    ),
    timestamp: String(timestamp),
    recvWindow: "5000",
  });

  const query = search.toString();
  const signature = signBinance(apiSecret, query);

  const res = await fetch(`${BINANCE_BASE}${path}?${query}&signature=${signature}`, {
    headers: { "X-MBX-APIKEY": apiKey },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Binance API HTTP ${res.status}: ${await res.text()}`);
  }

  return (await res.json()) as T;
}

/** 같은 주문의 체결을 한 줄로 묶을 때 쓰는 저장 키 */
export function binanceOrderExternalId(
  symbol: string,
  orderId: number | string
): string {
  return `${symbol}-order-${orderId}`;
}

/**
 * Binance Futures 청산 주문. 한 주문이 여러 체결로 나뉘어도 한 포지션으로 합친다.
 * 주문이 다르면, 같은 초에 청산했어도 따로 둔다.
 */
export async function fetchBinanceClosedPositions(options?: {
  symbol?: string;
  startTime?: number;
  endTime?: number;
  limit?: number;
}): Promise<ClosedPosition[]> {
  // symbol이 없으면 실현손익으로 심볼을 고른 뒤 그 구간의 체결만 받는다.
  if (!options?.symbol) {
    return fetchFromIncomeAndTrades(options);
  }

  const trades = await fetchSymbolTrades(
    options.symbol,
    options.startTime,
    options.endTime,
    options.limit ?? 100
  );

  return groupClosingOrders(trades);
}

/**
 * startTime 이 있으면 그 시각부터 끝까지 페이지를 넘긴다.
 * 바이낸스는 이 경우 오래된 것부터 limit 개만 주고, 최근 청산은 뒤에 남는다.
 * startTime 이 없으면 최근 한 페이지만 받는다.
 */
async function fetchRealizedIncomes(options?: {
  startTime?: number;
  endTime?: number;
}): Promise<BinanceIncome[]> {
  const endTime = options?.endTime ?? Date.now();
  if (options?.startTime == null) {
    return binanceGet<BinanceIncome[]>("/fapi/v1/income", {
      incomeType: "REALIZED_PNL",
      limit: INCOME_PAGE,
    });
  }

  const seen = new Set<number>();
  const all: BinanceIncome[] = [];
  let cursor = options.startTime;
  let stuckAt = -1;

  for (let page = 0; page < 20 && cursor <= endTime; page++) {
    const rows = await binanceGet<BinanceIncome[]>("/fapi/v1/income", {
      incomeType: "REALIZED_PNL",
      startTime: cursor,
      endTime,
      limit: INCOME_PAGE,
    });
    if (rows.length === 0) break;

    for (const row of rows) {
      if (seen.has(row.tranId)) continue;
      seen.add(row.tranId);
      all.push(row);
    }

    const lastTime = rows[rows.length - 1]!.time;
    if (rows.length < INCOME_PAGE || lastTime >= endTime) break;
    const next = lastTime === stuckAt ? lastTime + 1 : lastTime;
    if (next <= cursor) break;
    stuckAt = lastTime;
    cursor = next;
  }

  return all;
}

async function fetchSymbolTrades(
  symbol: string,
  startTime?: number,
  endTime?: number,
  limit = TRADE_PAGE
): Promise<BinanceUserTrade[]> {
  if (startTime == null || endTime == null) {
    const params: Record<string, string | number> = {
      symbol,
      limit: Math.min(limit, TRADE_PAGE),
    };
    if (startTime != null) params.startTime = startTime;
    if (endTime != null) params.endTime = endTime;
    return binanceGet<BinanceUserTrade[]>("/fapi/v1/userTrades", params);
  }

  const seen = new Set<number>();
  const all: BinanceUserTrade[] = [];

  for (
    let windowStart = startTime;
    windowStart <= endTime;
    windowStart += TRADE_WINDOW_MS + 1
  ) {
    const windowEnd = Math.min(endTime, windowStart + TRADE_WINDOW_MS);
    let cursor = windowStart;
    let stuckAt = -1;

    for (let page = 0; page < 20 && cursor <= windowEnd; page++) {
      const rows = await binanceGet<BinanceUserTrade[]>("/fapi/v1/userTrades", {
        symbol,
        startTime: cursor,
        endTime: windowEnd,
        limit: TRADE_PAGE,
      });
      if (rows.length === 0) break;

      for (const row of rows) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        all.push(row);
      }

      const lastTime = rows[rows.length - 1]!.time;
      if (rows.length < TRADE_PAGE || lastTime >= windowEnd) break;
      const next = lastTime === stuckAt ? lastTime + 1 : lastTime;
      if (next <= cursor) break;
      stuckAt = lastTime;
      cursor = next;
    }
  }

  return all;
}

const INCOME_PAGE = 1000;
const TRADE_PAGE = 1000;
/** userTrades 한 번에 조회할 수 있는 최대 구간 */
const TRADE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000 - 60_000;
/** 청산 income 시각 기준으로 진입 체결을 찾기 위해 앞으로 더 가져오는 구간 */
const ENTRY_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

async function fetchFromIncomeAndTrades(options?: {
  startTime?: number;
  endTime?: number;
  limit?: number;
}): Promise<ClosedPosition[]> {
  const incomes = await fetchRealizedIncomes(options);

  const bySymbol = new Map<string, number[]>();
  for (const inc of incomes) {
    if (!inc.symbol) continue;
    const times = bySymbol.get(inc.symbol) ?? [];
    times.push(inc.time);
    bySymbol.set(inc.symbol, times);
  }

  const results: ClosedPosition[] = [];

  for (const [symbol, times] of bySymbol) {
    // 청산 income 전후로만 받으면 진입 체결이 빠져 entry_time=exit_time 이 된다.
    // 포지션 오픈 체결까지 포함하도록 앞쪽 룩백을 넉넉히 잡는다.
    const start = Math.min(...times) - ENTRY_LOOKBACK_MS;
    const end = Math.max(...times) + 60_000;
    const trades = await fetchSymbolTrades(symbol, start, end);
    results.push(...groupClosingOrders(trades));
  }

  // 동일 trade id 중복 제거
  const seen = new Set<string>();
  return results.filter((r) => {
    if (seen.has(r.externalId)) return false;
    seen.add(r.externalId);
    return true;
  });
}

type OpenLot = {
  time: number;
  qty: number;
  price: number;
  fee: number;
  tradeId: number;
};

function lotKey(symbol: string, side: "LONG" | "SHORT"): string {
  return `${symbol}|${side}`;
}

/** 이 체결이 해당 사이드 포지션을 여는 체결인지 */
function isOpeningFill(
  trade: BinanceUserTrade,
  side: "LONG" | "SHORT"
): boolean {
  if (Math.abs(Number(trade.realizedPnl)) > 1e-12) return false;
  if (trade.positionSide === "LONG" || trade.positionSide === "SHORT") {
    if (trade.positionSide !== side) return false;
    return side === "LONG" ? trade.side === "BUY" : trade.side === "SELL";
  }
  // one-way: 롱 오픈=BUY, 숏 오픈=SELL
  return side === "LONG" ? trade.side === "BUY" : trade.side === "SELL";
}

function isClosingFill(trade: BinanceUserTrade): boolean {
  return Math.abs(Number(trade.realizedPnl)) > 1e-12;
}

function closingSide(trade: BinanceUserTrade): "LONG" | "SHORT" {
  if (trade.positionSide === "LONG" || trade.positionSide === "SHORT") {
    return trade.positionSide;
  }
  // one-way: 실현손익 있는 체결의 반대가 원래 포지션
  // BUY로 청산 → 숏, SELL로 청산 → 롱
  return trade.side === "SELL" ? "LONG" : "SHORT";
}

/** FIFO로 진입 로트 소비 → 진입시각·평균가·진입수수료 */
function takeEntryLots(
  lots: OpenLot[],
  qtyNeeded: number
): { entryTime: number | null; entryPrice: number | null; entryFee: number; usedIds: number[] } {
  let left = qtyNeeded;
  let notional = 0;
  let takenQty = 0;
  let entryFee = 0;
  let entryTime: number | null = null;
  const usedIds: number[] = [];

  while (left > 1e-12 && lots.length > 0) {
    const lot = lots[0]!;
    const take = Math.min(lot.qty, left);
    if (entryTime == null || lot.time < entryTime) entryTime = lot.time;
    notional += lot.price * take;
    takenQty += take;
    entryFee += lot.qty > 0 ? (lot.fee * take) / lot.qty : 0;
    usedIds.push(lot.tradeId);
    lot.qty -= take;
    left -= take;
    if (lot.qty <= 1e-12) lots.shift();
  }

  return {
    entryTime,
    entryPrice: takenQty > 0 ? notional / takenQty : null,
    entryFee,
    usedIds,
  };
}

/**
 * 시간순으로 오픈 로트를 쌓고, 청산 주문별로 FIFO 매칭해 실제 진입 시각을 채운다.
 */
function groupClosingOrders(trades: BinanceUserTrade[]): ClosedPosition[] {
  const sorted = [...trades].sort(
    (a, b) => a.time - b.time || a.id - b.id
  );
  const lots = new Map<string, OpenLot[]>();
  const closeFills = new Map<string, BinanceUserTrade[]>();
  const closeOrder = new Map<string, number>(); // first fill time for sort

  for (const trade of sorted) {
    if (!isClosingFill(trade)) {
      // 오픈 로트 적재 (양 사이드 후보 — hedge면 positionSide로, one-way면 BUY/SELL로)
      for (const side of ["LONG", "SHORT"] as const) {
        if (!isOpeningFill(trade, side)) continue;
        const key = lotKey(trade.symbol, side);
        const list = lots.get(key) ?? [];
        list.push({
          time: trade.time,
          qty: Number(trade.qty),
          price: Number(trade.price),
          fee: Number(trade.commission) || 0,
          tradeId: trade.id,
        });
        lots.set(key, list);
      }
      continue;
    }

    const key = binanceOrderExternalId(trade.symbol, trade.orderId);
    const list = closeFills.get(key) ?? [];
    list.push(trade);
    closeFills.set(key, list);
    if (!closeOrder.has(key)) closeOrder.set(key, trade.time);
  }

  // 청산 주문을 시간순으로 처리해야 FIFO가 맞다
  const keys = [...closeFills.keys()].sort(
    (a, b) => (closeOrder.get(a) ?? 0) - (closeOrder.get(b) ?? 0)
  );

  const out: ClosedPosition[] = [];
  for (const key of keys) {
    const fills = closeFills.get(key)!;
    const first = fills[0]!;
    const side = closingSide(first);
    const qty = fills.reduce((sum, fill) => sum + Number(fill.qty), 0);
    const pnl = fills.reduce((sum, fill) => sum + Number(fill.realizedPnl), 0);
    const exitFee = fills.reduce(
      (sum, fill) => sum + (Number(fill.commission) || 0),
      0
    );
    const exitNotional = fills.reduce(
      (sum, fill) => sum + Number(fill.price) * Number(fill.qty),
      0
    );
    const exitPrice = qty > 0 ? exitNotional / qty : Number(first.price);
    const exitTimeMs = Math.max(...fills.map((fill) => fill.time));

    const pool = lots.get(lotKey(first.symbol, side)) ?? [];
    const matched = takeEntryLots(pool, qty);
    lots.set(lotKey(first.symbol, side), pool);

    // 매칭 실패 시 예전처럼 손익으로 진입가 역산, 시각은 청산과 동일(폴백)
    const entryPrice =
      matched.entryPrice != null && matched.entryPrice > 0
        ? matched.entryPrice
        : qty > 0
          ? side === "LONG"
            ? exitPrice - pnl / qty
            : exitPrice + pnl / qty
          : exitPrice;
    const entryTimeMs = matched.entryTime ?? exitTimeMs;
    const fee = exitFee + matched.entryFee;
    const notional = Math.abs(entryPrice * qty);
    const pnlPercent = notional > 0 ? (pnl / notional) * 100 : undefined;

    out.push({
      externalId: key,
      exchange: "binance",
      symbol: first.symbol,
      baseAsset: baseAssetFromSymbol(first.symbol),
      side,
      qty,
      entryPrice,
      exitPrice,
      pnl,
      pnlPercent,
      fee,
      status: inferStatus(side, entryPrice, exitPrice, pnl),
      entryTime: new Date(entryTimeMs),
      exitTime: new Date(exitTimeMs),
      raw: {
        orderId: first.orderId,
        fillCount: fills.length,
        tradeIds: fills.map((fill) => fill.id),
        entryTradeIds: matched.usedIds,
        entryMatched: matched.entryTime != null,
      },
    });
  }

  return out;
}
