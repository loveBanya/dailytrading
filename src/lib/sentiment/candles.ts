import { kstDateKey } from "@/lib/utils/format";
import { scoreTitle } from "./score";
import type {
  BoardSentimentResult,
  EmotionKey,
  SentimentCandle,
  SentimentPost,
} from "./types";

function mean(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}

function dayBucket(posts: SentimentPost[]): Map<string, SentimentPost[]> {
  const m = new Map<string, SentimentPost[]>();
  for (const p of posts) {
    const key = kstDateKey(p.createdAt);
    if (!key) continue;
    const list = m.get(key);
    if (list) list.push(p);
    else m.set(key, [p]);
  }
  for (const [, list] of m) {
    list.sort((a, b) => a.createdAt - b.createdAt);
  }
  return m;
}

function emotionCandle(
  dayPosts: SentimentPost[],
  key: EmotionKey,
  date: string
): SentimentCandle {
  const scored = dayPosts.map((p) => scoreTitle(p.title)[key]);
  const n = scored.length;
  const first = scored.slice(0, Math.max(1, Math.ceil(n * 0.2)));
  const last = scored.slice(Math.max(0, n - Math.max(1, Math.ceil(n * 0.2))));
  // 시간대별 평균으로 high/low
  const hours = new Map<number, number[]>();
  dayPosts.forEach((p, i) => {
    const h = new Date(p.createdAt).getUTCHours(); // rough; OK for relative HL
    const arr = hours.get(h) ?? [];
    arr.push(scored[i]!);
    hours.set(h, arr);
  });
  const hourMeans = [...hours.values()].map((a) => mean(a));
  const open = mean(first);
  const close = mean(last);
  const avg = mean(scored);
  const high = Math.max(open, close, ...hourMeans, avg);
  const low = Math.min(open, close, ...hourMeans, avg);
  return {
    date,
    time: Math.floor(new Date(`${date}T00:00:00+09:00`).getTime() / 1000),
    open: round1(open),
    high: round1(high),
    low: round1(Math.max(0, low)),
    close: round1(close),
    avg: round1(avg),
    volume: n,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** KST 기준 고정 간격 버킷 (ms) */
function intervalBucket(
  posts: SentimentPost[],
  intervalMs: number
): Map<string, SentimentPost[]> {
  const m = new Map<string, SentimentPost[]>();
  for (const p of posts) {
    // Asia/Seoul offset +09:00
    const shifted = p.createdAt + 9 * 3600_000;
    const slot = Math.floor(shifted / intervalMs) * intervalMs - 9 * 3600_000;
    const key = new Date(slot).toISOString();
    const list = m.get(key);
    if (list) list.push(p);
    else m.set(key, [p]);
  }
  for (const [, list] of m) list.sort((a, b) => a.createdAt - b.createdAt);
  return m;
}

function pickBuckets(posts: SentimentPost[]): {
  buckets: Map<string, SentimentPost[]>;
  mode: "day" | "intraday";
  intervalMs: number;
} {
  const dayBuckets = dayBucket(posts);
  const dayKeys = [...dayBuckets.keys()];
  if (dayKeys.length >= 3) {
    return { buckets: dayBuckets, mode: "day", intervalMs: 86_400_000 };
  }
  const times = posts.map((p) => p.createdAt);
  const span =
    times.length > 0 ? Math.max(...times) - Math.min(...times) : 0;
  const intervalMs =
    span < 4 * 3600_000
      ? 10 * 60_000
      : span < 24 * 3600_000
        ? 30 * 60_000
        : 60 * 60_000;
  return {
    buckets: intervalBucket(posts, intervalMs),
    mode: "intraday",
    intervalMs,
  };
}

export function buildBoardResult(
  board: { id: BoardSentimentResult["board"]; label: string },
  posts: SentimentPost[],
  sourceNote: string,
  error?: string
): BoardSentimentResult {
  const dayBuckets = dayBucket(posts);
  const dayKeys = [...dayBuckets.keys()].sort();
  const { buckets, mode, intervalMs } = pickBuckets(posts);
  const dates = [...buckets.keys()].sort();
  const joy: SentimentCandle[] = [];
  const sadness: SentimentCandle[] = [];
  const anger: SentimentCandle[] = [];

  for (const date of dates) {
    const dayPosts = buckets.get(date)!;
    if (dayPosts.length < 3) continue; // 너무 적으면 노이즈
    const slotStart = new Date(date).getTime();
    const label =
      mode === "day"
        ? kstDateKey(slotStart)
        : new Intl.DateTimeFormat("ko-KR", {
            timeZone: "Asia/Seoul",
            month: "numeric",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(new Date(slotStart));
    const time = Math.floor(slotStart / 1000) as number;
    const j = emotionCandle(dayPosts, "joy", label);
    const s = emotionCandle(dayPosts, "sadness", label);
    const a = emotionCandle(dayPosts, "anger", label);
    j.time = time;
    s.time = time;
    a.time = time;
    joy.push(j);
    sadness.push(s);
    anger.push(a);
  }

  const last = joy.length > 0 ? joy[joy.length - 1]! : null;
  const prev = joy.length > 1 ? joy[joy.length - 2]! : null;
  const lastS = sadness[sadness.length - 1];
  const prevS = sadness.length > 1 ? sadness[sadness.length - 2] : null;
  const lastA = anger[anger.length - 1];
  const prevA = anger.length > 1 ? anger[anger.length - 2] : null;

  return {
    board: board.id,
    label: board.label,
    posts: posts.length,
    analyzed: posts.length,
    rangeStart:
      mode === "day"
        ? (dayKeys[0] ?? null)
        : joy[0]?.date ?? null,
    rangeEnd:
      mode === "day"
        ? (dayKeys[dayKeys.length - 1] ?? null)
        : joy[joy.length - 1]?.date ?? null,
    days: Math.max(1, dayKeys.length),
    latest: last
      ? {
          joy: last.close,
          sadness: lastS?.close ?? 0,
          anger: lastA?.close ?? 0,
          volume: last.volume,
          joyDelta: prev ? round1(last.close - prev.close) : 0,
          sadnessDelta: prevS && lastS ? round1(lastS.close - prevS.close) : 0,
          angerDelta: prevA && lastA ? round1(lastA.close - prevA.close) : 0,
          volumeDelta: prev ? last.volume - prev.volume : 0,
        }
      : null,
    candles: { joy, sadness, anger },
    sourceNote:
      mode === "intraday"
        ? `${sourceNote} · 기간이 짧아 ${Math.round(intervalMs / 60000)}분봉`
        : sourceNote,
    fetchedAt: Date.now(),
    error,
  };
}
