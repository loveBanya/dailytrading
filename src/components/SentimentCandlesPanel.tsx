"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type {
  BoardSentimentResult,
  EmotionKey,
  MarketComparePoint,
  SentimentBoardId,
  SentimentCandle,
} from "@/lib/sentiment/types";
import { ZoomSafeChartBox } from "./ZoomSafeChartBox";

const EMOTIONS: { key: EmotionKey; label: string }[] = [
  { key: "joy", label: "기쁨" },
  { key: "sadness", label: "슬픔" },
  { key: "anger", label: "분노" },
];

function deltaText(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "0.0";
  return `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
}

function deltaClass(n: number): string {
  if (n > 0) return "text-rose-400";
  if (n < 0) return "text-sky-400";
  return "text-zinc-500";
}

function MarketCompareChart({
  btc = [],
  kospi = [],
  nasdaq = [],
  mood = [],
}: {
  btc?: MarketComparePoint[];
  kospi?: MarketComparePoint[];
  nasdaq?: MarketComparePoint[];
  mood?: MarketComparePoint[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    if (btc.length + kospi.length + nasdaq.length + mood.length === 0) return;

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#a1a1aa",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#27272a" },
        horzLines: { color: "#27272a" },
      },
      rightPriceScale: {
        borderColor: "#3f3f46",
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderColor: "#3f3f46",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: CrosshairMode.Normal },
    });

    const add = (
      data: MarketComparePoint[],
      color: string,
      title: string
    ) => {
      if (data.length === 0) return;
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        title,
        priceLineVisible: false,
        lastValueVisible: true,
      });
      s.setData(
        data.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.pct,
        }))
      );
    };

    add(btc, "#f59e0b", "BTC");
    add(nasdaq, "#34d399", "나스닥");
    add(kospi, "#38bdf8", "코스피");
    add(mood, "#a78bfa", "분위기(기쁨−분노)");
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
    };
  }, [btc, kospi, nasdaq, mood]);

  if (btc.length + kospi.length + nasdaq.length + mood.length === 0) {
    return (
      <p className="text-[12px] text-zinc-600">
        BTC·나스닥·코스피 비교 시세를 아직 못 불러왔습니다.
      </p>
    );
  }

  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium text-zinc-200">
          BTC · 나스닥 · 코스피 · 분위기 비교
        </h4>
        <p className="text-[11px] text-zinc-500">
          구간 시작=0% ·{" "}
          <span className="text-amber-300">BTC</span> ·{" "}
          <span className="text-emerald-300">나스닥</span> ·{" "}
          <span className="text-sky-300">코스피</span> ·{" "}
          <span className="text-violet-300">분위기</span>
        </p>
      </div>
      <ZoomSafeChartBox ref={boxRef} className="w-full" height={240} />
    </div>
  );
}

function EmotionChart({
  title,
  candles,
}: {
  title: string;
  candles: SentimentCandle[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [hover, setHover] = useState<SentimentCandle | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#a1a1aa",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#27272a" },
        horzLines: { color: "#27272a" },
      },
      rightPriceScale: {
        borderColor: "#3f3f46",
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: "#3f3f46",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: CrosshairMode.Normal },
    });
    const candlesSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#ef4444",
      downColor: "#3b82f6",
      borderUpColor: "#ef4444",
      borderDownColor: "#3b82f6",
      wickUpColor: "#ef4444",
      wickDownColor: "#3b82f6",
    });
    const vol = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    chartRef.current = chart;

    const byTime = new Map(candles.map((c) => [c.time, c]));
    chart.subscribeCrosshairMove((param) => {
      const t = param.time as number | undefined;
      if (t == null) {
        setHover(null);
        return;
      }
      setHover(byTime.get(t) ?? null);
    });

    candlesSeries.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );
    vol.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: "rgba(113,113,122,0.55)",
      }))
    );
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [candles]);

  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium text-zinc-200">{title}</h4>
        {hover ? (
          <p className="text-[11px] tabular-nums text-zinc-400">
            {hover.date} · 시 {hover.open} 고 {hover.high} 저 {hover.low} 종{" "}
            <span className="text-zinc-200">{hover.close}</span> · 평균{" "}
            {hover.avg} · 글 {hover.volume.toLocaleString()}
          </p>
        ) : (
          <p className="text-[11px] text-zinc-600">크로스헤어로 OHLC</p>
        )}
      </div>
      <ZoomSafeChartBox ref={boxRef} className="w-full" height={220} />
    </div>
  );
}

export function SentimentCandlesPanel() {
  const [board, setBoard] = useState<SentimentBoardId>("us");
  const [data, setData] = useState<BoardSentimentResult | null>(null);
  const [boards, setBoards] = useState<{ id: SentimentBoardId; label: string }[]>(
    [
      { id: "us", label: "미국주식갤" },
      { id: "kr", label: "국내주식갤" },
      { id: "chart", label: "차트갤" },
    ]
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deepRunning, setDeepRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pages, setPages] = useState(40);

  const load = useCallback(
    async (opts?: {
      refresh?: boolean;
      deep?: boolean;
      boardId?: SentimentBoardId;
    }) => {
      const b = opts?.boardId ?? board;
      const refresh = !!opts?.refresh;
      const deep = !!opts?.deep;
      if (deep) setDeepRunning(true);
      else if (refresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          board: b,
          pages: String(deep ? Math.max(pages, 80) : pages),
          ...(refresh || deep ? { refresh: "1" } : {}),
          ...(deep ? { deep: "1" } : {}),
        });
        const res = await fetch(`/api/sentiment/candles?${qs}`);
        const json = (await res.json()) as BoardSentimentResult & {
          boards?: { id: SentimentBoardId; label: string }[];
          error?: string;
        };
        if (!res.ok || (json.error && !json.candles)) {
          throw new Error(json.error || "불러오기 실패");
        }
        setData(json);
        if (json.boards?.length) setBoards(json.boards);
        if (json.error) setError(json.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : "실패");
      } finally {
        setLoading(false);
        setRefreshing(false);
        setDeepRunning(false);
      }
    },
    [board, pages]
  );

  useEffect(() => {
    void load({ boardId: board });
  }, [board]); // eslint-disable-line react-hooks/exhaustive-deps

  const latest = data?.latest;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-zinc-100">
              갤러리 감정 캔들
            </p>
            <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-zinc-500">
              미국주식갤·국내주식갤·차트갤 제목을 모아 기쁨/슬픔/분노를
              키워드 사전으로 점수화합니다. (참고 차트의 KoT5와 달리 로컬
              사전 기반) 새로고침할수록{" "}
              <span className="text-zinc-300">.data/sentiment</span>에 글이
              쌓여 기간이 길어집니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[20, 40, 80].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPages(p)}
                className={`rounded border px-2 py-0.5 text-[11px] ${
                  pages === p
                    ? "border-emerald-600/60 text-emerald-300"
                    : "border-zinc-700 text-zinc-500"
                }`}
              >
                {p}p
              </button>
            ))}
            <button
              type="button"
              disabled={refreshing || deepRunning || loading}
              onClick={() => void load({ refresh: true })}
              className="rounded border border-zinc-700 px-2.5 py-1 text-[12px] text-zinc-300 hover:text-zinc-100 disabled:opacity-40"
            >
              {refreshing ? "수집 중…" : "글 수집·갱신"}
            </button>
            <button
              type="button"
              disabled={refreshing || deepRunning || loading}
              onClick={() => void load({ deep: true })}
              className="rounded border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-1 text-[12px] text-emerald-200 hover:bg-emerald-950/50 disabled:opacity-40"
              title="과거 페이지 점프 + 폭락/떡상 등 키워드 검색으로 2~3주 샘플"
            >
              {deepRunning ? "과거 수집 중…(1~2분)" : "과거 깊게 (~3주)"}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {boards.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBoard(b.id)}
              className={`rounded-full border px-3 py-1 text-sm transition ${
                board === b.id
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                  : "border-zinc-700 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-amber-800/50 bg-amber-950/30 px-3 py-2 text-[13px] text-amber-200">
          {error}
        </p>
      ) : null}

      {loading && !data ? (
        <p className="py-10 text-center text-sm text-zinc-500">
          감정 데이터 준비 중… 첫 수집은 수십 초 걸릴 수 있습니다.
        </p>
      ) : null}

      {data ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-zinc-500">
            <span>
              {data.rangeStart && data.rangeEnd
                ? `${data.rangeStart} ~ ${data.rangeEnd}`
                : "기간 없음"}
            </span>
            <span>·</span>
            <span>{data.days}일</span>
            <span>·</span>
            <span>제목 {data.posts.toLocaleString()}건</span>
            <span className="text-zinc-600">· {data.sourceNote}</span>
          </div>

          {latest ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {(
                [
                  ["기쁨", latest.joy, latest.joyDelta, false],
                  ["슬픔", latest.sadness, latest.sadnessDelta, false],
                  ["분노", latest.anger, latest.angerDelta, false],
                  ["게시글 수", latest.volume, latest.volumeDelta, true],
                  [
                    "BTC",
                    data.market?.btcPrice ?? null,
                    data.market?.btcLastPct ?? null,
                    false,
                  ],
                  [
                    "나스닥",
                    data.market?.nasdaqPrice ?? null,
                    data.market?.nasdaqLastPct ?? null,
                    false,
                  ],
                  [
                    "코스피",
                    data.market?.kospiPrice ?? null,
                    data.market?.kospiLastPct ?? null,
                    false,
                  ],
                ] as const
              ).map(([label, value, delta, isCount]) => (
                <div
                  key={label}
                  className="rounded-md border border-zinc-800 bg-zinc-950/40 px-3 py-2"
                >
                  <p className="text-[11px] text-zinc-500">{label}</p>
                  <p className="mt-0.5 text-lg tabular-nums text-zinc-100">
                    {value == null
                      ? "—"
                      : isCount
                        ? value.toLocaleString()
                        : label === "BTC"
                          ? `$${Math.round(value).toLocaleString()}`
                          : label === "코스피" || label === "나스닥"
                            ? value.toLocaleString(undefined, {
                                maximumFractionDigits: 2,
                              })
                            : value.toFixed(1)}
                  </p>
                  <p
                    className={`text-[11px] tabular-nums ${
                      delta == null ? "text-zinc-600" : deltaClass(delta)
                    }`}
                  >
                    {delta == null
                      ? "—"
                      : isCount
                        ? `${delta > 0 ? "+" : ""}${delta}`
                        : label === "BTC" ||
                            label === "코스피" ||
                            label === "나스닥"
                          ? `${deltaText(delta)}% (구간)`
                          : deltaText(delta)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">
              아직 일봉을 만들 만큼 글이 없습니다. 「글 수집·갱신」을 눌러
              주세요.
            </p>
          )}

          {data.signal ? (
            <div className="rounded-md border border-zinc-800 bg-zinc-950/40 px-3 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-zinc-100">
                  유의미성 · {data.signal.verdict}
                </p>
                <p className="text-[11px] text-zinc-500">
                  일봉 표본 {data.signal.n}일 · Pearson r
                </p>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">
                {data.signal.detail}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
                {(
                  [
                    ["분위기↔BTC 당일", data.signal.corrBtcSame],
                    ["분위기→BTC 다음날", data.signal.corrBtcNext],
                    ["분위기↔나스닥 당일", data.signal.corrNasdaqSame],
                    ["분위기→나스닥 다음날", data.signal.corrNasdaqNext],
                    ["분위기↔코스피 당일", data.signal.corrKospiSame],
                    ["분위기→코스피 다음날", data.signal.corrKospiNext],
                    ["분노↔BTC", data.signal.corrAngerBtc],
                    ["기쁨↔BTC", data.signal.corrJoyBtc],
                  ] as const
                ).map(([label, r]) => (
                  <div
                    key={label}
                    className="rounded border border-zinc-800/80 px-2 py-1.5"
                  >
                    <p className="text-[10px] text-zinc-500">{label}</p>
                    <p
                      className={`mt-0.5 text-sm tabular-nums ${
                        r == null
                          ? "text-zinc-600"
                          : Math.abs(r) >= 0.35
                            ? "text-emerald-300"
                            : Math.abs(r) >= 0.2
                              ? "text-amber-200"
                              : "text-zinc-300"
                      }`}
                    >
                      {r == null ? "—" : r.toFixed(3)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {data.market ? (
            <MarketCompareChart
              btc={data.market.btc}
              kospi={data.market.kospi}
              nasdaq={data.market.nasdaq ?? []}
              mood={data.market.mood}
            />
          ) : null}

          <div className="space-y-3">
            {EMOTIONS.map(({ key, label }) => (
              <EmotionChart
                key={key}
                title={label}
                candles={data.candles[key]}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
