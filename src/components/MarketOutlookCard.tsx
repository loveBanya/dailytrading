"use client";

import type { MarketOutlook, OutlookVerdict } from "@/lib/market/outlook";

const VERDICT_STYLE: Record<OutlookVerdict, string> = {
  "상승 우위": "border-emerald-500/50 bg-emerald-500/10 text-emerald-200",
  "약한 상승": "border-emerald-500/30 bg-emerald-500/5 text-emerald-200/90",
  보합: "border-zinc-600 bg-zinc-800/40 text-zinc-200",
  "약한 하락": "border-rose-500/30 bg-rose-500/5 text-rose-200/90",
  "하락 우위": "border-rose-500/50 bg-rose-500/10 text-rose-200",
};

function signed(n: number, digits = 2): string {
  return `${n >= 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

function shortDay(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

function matchText(outlook: MarketOutlook): string {
  if (!outlook.target) return "";
  const said = outlook.score >= 0.25 ? 1 : outlook.score <= -0.25 ? -1 : 0;
  const was =
    outlook.target.changePct >= 0.25
      ? 1
      : outlook.target.changePct <= -0.25
        ? -1
        : 0;
  if (outlook.target.live) return "장중";
  if (said === 0) return "보합 판단";
  return said === was ? "판단 맞음" : "판단 빗나감";
}

export function MarketOutlookCard({
  title,
  blurb,
  outlook,
  targetName,
  footnote,
}: {
  title: string;
  blurb: string;
  outlook: MarketOutlook;
  /** 오른쪽 실제/지금 등락 라벨. 예: 코스피, 나스닥, BTC */
  targetName?: string;
  footnote?: string;
}) {
  return (
    <div className={`rounded-xl border p-4 ${VERDICT_STYLE[outlook.verdict]}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-400">{title}</p>
          <p className="mt-1 text-2xl font-semibold">{outlook.verdict}</p>
          <p className="mt-1 text-xs text-zinc-400">
            점수 {outlook.score >= 0 ? "+" : ""}
            {outlook.score.toFixed(2)}
            {outlook.usDate ? ` · ${shortDay(outlook.usDate)}` : ""} · {blurb}
          </p>
        </div>
        {outlook.target && (
          <div className="text-right">
            <p className="text-xs text-zinc-400">
              {shortDay(outlook.target.date)} {targetName ?? "대상"}{" "}
              {outlook.target.live ? "지금" : "실제"}
            </p>
            <p
              className={`text-xl font-semibold tabular-nums ${
                outlook.target.changePct >= 0
                  ? "text-emerald-300"
                  : "text-rose-300"
              }`}
            >
              {signed(outlook.target.changePct)}
            </p>
            <p className="text-[11px] text-zinc-500">{matchText(outlook)}</p>
          </div>
        )}
      </div>
      {footnote && (
        <p className="mt-2 text-[11px] text-zinc-500">{footnote}</p>
      )}
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {outlook.factors.map((f) => (
          <li
            key={f.label}
            className="flex items-center justify-between gap-2 rounded-md bg-zinc-950/40 px-2.5 py-1.5 text-xs"
          >
            <span className="min-w-0">
              <span className="text-zinc-200">{f.label}</span>
              <span className="ml-1.5 text-zinc-500">{f.note}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              <span
                className={
                  f.changePct >= 0 ? "text-emerald-300" : "text-rose-300"
                }
              >
                {signed(f.changePct)}
              </span>
              {f.reference ? (
                <span className="ml-2 text-[10px] text-zinc-500">참고</span>
              ) : (
                <span
                  className={`ml-2 ${
                    f.push >= 0.05
                      ? "text-emerald-400"
                      : f.push <= -0.05
                        ? "text-rose-400"
                        : "text-zinc-500"
                  }`}
                >
                  {f.push >= 0.05 ? "▲" : f.push <= -0.05 ? "▼" : "·"}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
