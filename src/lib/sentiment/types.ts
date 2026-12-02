export type SentimentBoardId = "us" | "kr" | "chart";

export type EmotionKey = "joy" | "sadness" | "anger";

export interface SentimentPost {
  id: string;
  board: SentimentBoardId;
  title: string;
  createdAt: number;
  url?: string;
}

export interface EmotionScores {
  joy: number;
  sadness: number;
  anger: number;
}

export interface SentimentCandle {
  /** YYYY-MM-DD (KST) */
  date: string;
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  avg: number;
  volume: number;
}

export interface MarketComparePoint {
  time: number;
  close: number;
  pct: number;
}

export interface BoardSentimentResult {
  board: SentimentBoardId;
  label: string;
  posts: number;
  analyzed: number;
  rangeStart: string | null;
  rangeEnd: string | null;
  days: number;
  latest: {
    joy: number;
    sadness: number;
    anger: number;
    volume: number;
    joyDelta: number;
    sadnessDelta: number;
    angerDelta: number;
    volumeDelta: number;
  } | null;
  candles: {
    joy: SentimentCandle[];
    sadness: SentimentCandle[];
    anger: SentimentCandle[];
  };
  market?: {
    btc: MarketComparePoint[];
    kospi: MarketComparePoint[];
    nasdaq: MarketComparePoint[];
    /** 기쁨-분노 점수 변화율(%) */
    mood: MarketComparePoint[];
    btcLastPct: number | null;
    kospiLastPct: number | null;
    nasdaqLastPct: number | null;
    btcPrice: number | null;
    kospiPrice: number | null;
    nasdaqPrice: number | null;
  };
  signal?: {
    n: number;
    corrBtcSame: number | null;
    corrBtcNext: number | null;
    corrKospiSame: number | null;
    corrKospiNext: number | null;
    corrNasdaqSame: number | null;
    corrNasdaqNext: number | null;
    corrAngerBtc: number | null;
    corrJoyBtc: number | null;
    verdict: string;
    detail: string;
  };
  sourceNote: string;
  fetchedAt: number;
  error?: string;
}
