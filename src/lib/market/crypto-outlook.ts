import type { FearGreed, MarketTicker } from "@/lib/exchanges/market";
import {
  verdictOf,
  type MarketOutlook,
  type OutlookFactor,
} from "@/lib/market/outlook";

const MAJOR = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"] as const;

/**
 * 주요 코인 24h 등락 + 공포·탐욕으로 본 코인 시장 방향 참고값.
 * 위험선호(탐욕↑·코인↑)를 상승으로 본다.
 */
export function cryptoOutlook(
  tickers: MarketTicker[],
  fearGreed: FearGreed | null,
  now = Date.now()
): MarketOutlook | null {
  const by = new Map(tickers.map((t) => [t.symbol.toUpperCase(), t]));
  const factors: OutlookFactor[] = [];

  const add = (symbol: string, weight: number, label: string, note: string) => {
    const t = by.get(symbol);
    if (!t) return;
    factors.push({
      label,
      changePct: t.change24h,
      push: t.change24h * weight,
      note,
    });
  };

  add("BTCUSDT", 0.4, "BTC", "코인 시장 기준 자산");
  add("ETHUSDT", 0.2, "ETH", "알트 대형");
  add("SOLUSDT", 0.1, "SOL", "고베타 알트");
  add("BNBUSDT", 0.08, "BNB", "거래소 토큰");
  add("XRPUSDT", 0.07, "XRP", "대형 알트");

  const majors = MAJOR.map((s) => by.get(s)).filter(
    (t): t is MarketTicker => t != null
  );
  if (majors.length >= 3) {
    const avg =
      majors.reduce((s, t) => s + t.change24h, 0) / majors.length;
    factors.push({
      label: "주요 코인 평균",
      changePct: avg,
      push: avg * 0.15,
      note: `${majors.length}종 24h 평균`,
    });
  }

  if (fearGreed && Number.isFinite(fearGreed.value)) {
    // 50=중립. 탐욕(+)은 위험선호↑, 공포(-)는 위험회피
    const mood = (fearGreed.value - 50) / 10;
    factors.push({
      label: "공포·탐욕",
      changePct: fearGreed.value - 50,
      push: mood * 0.25,
      note: `${fearGreed.value} · ${fearGreed.classification}`,
    });
  }

  // 바이낸스 TradFi 반도체(있으면) 참고만
  const soxl = by.get("SOXLUSDT") ?? by.get("SOXL");
  if (soxl) {
    factors.push({
      label: "SOXL (바이낸스)",
      changePct: soxl.change24h,
      push: 0,
      note: "반도체 위험선호 참고",
      reference: true,
    });
  }

  if (factors.length === 0) return null;

  const btc = by.get("BTCUSDT");
  const score = factors.reduce((s, f) => s + f.push, 0);
  const day = new Date(now).toLocaleDateString("en-CA", {
    timeZone: "Asia/Seoul",
  });

  return {
    score,
    verdict: verdictOf(score),
    factors,
    usDate: day,
    target: btc
      ? {
          date: day,
          changePct: btc.change24h,
          live: true,
        }
      : null,
  };
}
