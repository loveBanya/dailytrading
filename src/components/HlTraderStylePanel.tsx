"use client";

import { useMemo } from "react";
import type { HlFill } from "@/lib/hyperliquid/types";
import {
  formatHoldMin,
  traderStyleFromFills,
  type HlHoldStyle,
} from "@/lib/hyperliquid/style";
import { formatPnl } from "@/lib/utils/format";

function styleTone(style: HlHoldStyle): string {
  switch (style) {
    case "scalp":
      return "border-amber-600/50 bg-amber-500/10 text-amber-200";
    case "day":
      return "border-sky-600/50 bg-sky-500/10 text-sky-200";
    case "swing":
      return "border-violet-600/50 bg-violet-500/10 text-violet-200";
    case "position":
      return "border-emerald-600/50 bg-emerald-500/10 text-emerald-200";
    default:
      return "border-zinc-700 text-zinc-400";
  }
}

function pnlTone(n: number): string {
  if (n > 0) return "text-emerald-400";
  if (n < 0) return "text-rose-400";
  return "text-zinc-400";
}

export function HlTraderStylePanel({
  fills,
  compact = false,
}: {
  fills: HlFill[];
  compact?: boolean;
}) {
  const profile = useMemo(() => traderStyleFromFills(fills), [fills]);
  if (!profile) return null;

  if (compact) {
    return (
      <p className="text-[11px] text-zinc-500">
        <span
          className={`mr-1.5 inline-flex rounded border px-1.5 py-0.5 ${styleTone(profile.style)}`}
        >
          {profile.styleLabel}
        </span>
        중앙 보유 {formatHoldMin(profile.medianHoldMin)}
        {profile.winRate != null ? (
          <span className="ml-1.5">
            · 승률 {(profile.winRate * 100).toFixed(0)}%
          </span>
        ) : null}
        {profile.longBias != null ? (
          <span className="ml-1.5">
            · 롱 {(profile.longBias * 100).toFixed(0)}%
          </span>
        ) : null}
      </p>
    );
  }

  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-zinc-200">매매 성향</p>
        <span
          className={`rounded border px-2 py-0.5 text-[11px] ${styleTone(profile.style)}`}
        >
          {profile.styleLabel}
        </span>
        <span className="text-[11px] text-zinc-600">{profile.sampleHint}</span>
      </div>
      {profile.rounds === 0 ? (
        <p className="text-[12px] text-zinc-500">
          최근 체결만으로는 완전 청산 구간을 잡기 어렵습니다. 히스토리를
          새로고침하거나 동기화 후 다시 보세요.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat
            label="중앙 보유"
            value={formatHoldMin(profile.medianHoldMin)}
          />
          <Stat
            label="평균 보유"
            value={formatHoldMin(profile.avgHoldMin)}
          />
          <Stat
            label="승률"
            value={
              profile.winRate != null
                ? `${(profile.winRate * 100).toFixed(0)}% (${profile.wins}/${profile.rounds})`
                : "—"
            }
          />
          <Stat
            label="롱/숏"
            value={`${profile.longN} / ${profile.shortN}`}
          />
          <Stat
            label="실현 PnL"
            value={formatPnl(profile.realizedPnl)}
            valueClass={pnlTone(profile.realizedPnl)}
            className="sm:col-span-2"
          />
          <p className="col-span-2 text-[11px] leading-relaxed text-zinc-600 sm:col-span-2">
            보유시간은 Open→Close(또는 플립) 기준. HL 최근 체결만 쓰므로
            초단·고빈도면 짧은 구간만 반영됩니다.
          </p>
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  valueClass,
  className = "",
}: {
  label: string;
  value: string;
  valueClass?: string;
  className?: string;
}) {
  return (
    <div className={`rounded border border-zinc-800/80 px-2.5 py-1.5 ${className}`}>
      <p className="text-[10px] text-zinc-500">{label}</p>
      <p className={`mt-0.5 text-sm tabular-nums text-zinc-200 ${valueClass ?? ""}`}>
        {value}
      </p>
    </div>
  );
}
