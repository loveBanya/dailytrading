import type { Trade } from "@/lib/exchanges/types";

/** 브라우저 IndexedDB — 한눈에/매매기록 즉시 표시용 (백그라운드에서 재검증) */
const DB_NAME = "dailytrading-cache";
const DB_VERSION = 1;
const STORE = "kv";
const TRADES_KEY = "trades_v1";

type TradesCachePayload = {
  savedAt: number;
  trades: Trade[];
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("indexedDB open failed"));
  });
}

function idbGet<T>(key: string): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error ?? new Error("idb get failed"));
        tx.oncomplete = () => db.close();
      })
  );
}

function idbSet(key: string, value: unknown): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("idb set failed"));
      })
  );
}

/** raw는 fillCount만 남겨 용량을 줄인다 */
export function slimTradeForCache(trade: Trade): Trade {
  const fillCount = trade.raw?.fillCount;
  const raw =
    fillCount != null && Number.isFinite(Number(fillCount))
      ? { fillCount: Number(fillCount) }
      : null;
  return { ...trade, raw };
}

export async function readTradesCache(): Promise<TradesCachePayload | null> {
  try {
    const row = await idbGet<TradesCachePayload>(TRADES_KEY);
    if (!row || !Array.isArray(row.trades) || row.trades.length === 0) {
      return null;
    }
    return row;
  } catch {
    return null;
  }
}

export async function writeTradesCache(trades: Trade[]): Promise<void> {
  if (typeof window === "undefined" || trades.length === 0) return;
  try {
    const payload: TradesCachePayload = {
      savedAt: Date.now(),
      trades: trades.map(slimTradeForCache),
    };
    await idbSet(TRADES_KEY, payload);
  } catch {
    /* quota / private mode — ignore */
  }
}
