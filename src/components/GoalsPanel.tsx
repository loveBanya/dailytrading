"use client";

import { useEffect, useState } from "react";
import type { WalletOverview } from "@/lib/exchanges/wallet";
import type { GoalChallengePrefs } from "@/lib/prefs";
import type { DailyPnl } from "@/lib/stats/compute";
import { formatDisplayMoney, type DisplayCurrency } from "@/lib/display-money";
import { fetchFxRate } from "@/lib/fx/client";
import {
  followedEquity,
  normalizeWalletFollow,
  walletFollowLabel,
  walletFollowOptions,
} from "@/lib/wallet-follow";
import { CurrencyToggle } from "./CurrencyToggle";
import { MonthHitCalendar } from "./GoalChallengePanel";
import {
  addDaysKst,
  buildDayMilestones,
  buildMonthMilestones,
  buildWeekMilestones,
  cmpDate,
  compoundDailyRate,
  daysLeftInclusive,
  measurePace,
  monthEnd,
  shortDate,
  type Milestone,
  type PaceMode,
} from "./HorizonGoalPanel";

interface GoalsPanelProps {
  wallet: WalletOverview | null;
  walletLoading?: boolean;
  daily: DailyPnl[];
  prefs: GoalChallengePrefs;
  onPrefsChange: (
    prefs: GoalChallengePrefs | ((p: GoalChallengePrefs) => GoalChallengePrefs)
  ) => void;
  /** 자산 그래프의 노란 선. 이번 달 월말 목표 자산 */
  onGoalUsdtChange?: (goalUsdt: number | null) => void;
}

function kstToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
}

function daysInMonth(yyyyMm: string): number {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

function pct(rate: number, digits = 2): string {
  return `${(rate * 100).toFixed(digits)}%`;
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, n));
}

/** 입력용 콤마 숫자. raw는 콤마 없는 숫자 문자열을 유지 */
function formatComma(raw: string, maxFrac = 0): string {
  if (raw === "" || raw === ".") return raw;
  const neg = raw.startsWith("-");
  const body = neg ? raw.slice(1) : raw;
  const [intPart, frac] = body.split(".");
  if (!/^\d*$/.test(intPart ?? "") || (frac != null && !/^\d*$/.test(frac))) {
    return raw;
  }
  const intFmt = (intPart || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const out =
    frac != null && maxFrac > 0
      ? `${intFmt}.${frac.slice(0, maxFrac)}`
      : frac != null && maxFrac === 0
        ? intFmt
        : body.includes(".") && maxFrac > 0
          ? `${intFmt}.`
          : intFmt;
  return neg ? `-${out}` : out;
}

function stripComma(raw: string): string {
  return raw.replace(/,/g, "");
}

function commaFromNumber(n: number, maxFrac = 0): string {
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString("en-US", {
    maximumFractionDigits: maxFrac,
    minimumFractionDigits: 0,
  });
}

export function GoalsPanel({
  wallet,
  walletLoading,
  daily,
  prefs,
  onPrefsChange,
  onGoalUsdtChange,
}: GoalsPanelProps) {
  const [paceTab, setPaceTab] = useState<"day" | "week" | "month">("month");
  const [showPath, setShowPath] = useState(false);
  const [paceInput, setPaceInput] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [fxUsdt, setFxUsdt] = useState("");
  const [fxKrw, setFxKrw] = useState("");
  const [fxLoading, setFxLoading] = useState(false);

  const today = kstToday();
  const monthKey = today.slice(0, 7);
  const fx = prefs.fxRate > 0 ? prefs.fxRate : 1350;
  const currency: DisplayCurrency =
    prefs.horizonCurrency === "usdt" ? "usdt" : "krw";
  const altCurrency: DisplayCurrency = currency === "krw" ? "usdt" : "krw";
  const paceMode: PaceMode = prefs.horizonPaceMode === "flat" ? "flat" : "rate";
  const followId = normalizeWalletFollow(prefs.walletFollow);
  const liveUsdt = followedEquity(wallet, followId);
  const followChoices = walletFollowOptions(wallet);

  const money = (n: number, signed = false) =>
    formatDisplayMoney(n, currency, fx, signed);
  const alt = (n: number) => formatDisplayMoney(n, altCurrency, fx);

  function update(patch: Partial<GoalChallengePrefs>) {
    onPrefsChange((p) => ({ ...p, ...patch }));
  }

  function inputValue(usdtAmt: number): number {
    if (currency === "krw") return Math.round(usdtAmt * fx);
    return Number(usdtAmt.toFixed(2));
  }

  function inputDisplay(usdtAmt: number): string {
    return commaFromNumber(inputValue(usdtAmt), currency === "krw" ? 0 : 2);
  }

  function parseInput(raw: string): number {
    const n = Math.max(0, Number(stripComma(raw)) || 0);
    return currency === "krw" ? n / fx : n;
  }

  // 월초 잔고 스냅(노란선용): 달 바뀌면 한 번. 초기 시드(goalSeed)는 여기서 건드리지 않는다.
  useEffect(() => {
    if (!wallet || walletLoading) return;
    onPrefsChange((p) => {
      const follow = normalizeWalletFollow(p.walletFollow);
      const amount = followedEquity(wallet, follow);
      if (!(amount > 0)) return p;
      const sameMonth = p.monthKey === monthKey && p.monthStartEquity != null;
      const seedReady = p.goalSeedUsdt != null && p.goalSeedUsdt > 0;
      if (sameMonth && seedReady) return p;
      return {
        ...p,
        monthKey,
        walletFollow: follow,
        ...(sameMonth ? {} : { monthStartEquity: amount, monthStartFollow: follow }),
        // 초기 시드는 비어 있을 때만 채운다
        ...(seedReady ? {} : { goalSeedUsdt: amount }),
      };
    });
  }, [wallet, walletLoading, monthKey, onPrefsChange]);

  // —— 이번 달 ——
  const monthPnl = daily
    .filter((d) => d.date.startsWith(monthKey))
    .reduce((s, d) => s + d.pnl, 0);
  const todayPnl = daily.find((d) => d.date === today)?.pnl ?? 0;
  const dim = daysInMonth(monthKey);
  const dayNum = Number(today.slice(8, 10));
  const monthDaysLeft = Math.max(1, dim - dayNum + 1);
  const goalSeed =
    prefs.goalSeedUsdt != null && prefs.goalSeedUsdt > 0
      ? prefs.goalSeedUsdt
      : null;
  const monthStart =
    prefs.monthKey === monthKey && prefs.monthStartEquity != null
      ? prefs.monthStartEquity
      : liveUsdt;
  // 일·월 계획의 기준 시드: 초기 시드 우선, 없으면 월초 스냅
  const planSeed = goalSeed ?? monthStart;
  const equityNow = liveUsdt > 0 ? liveUsdt : planSeed + monthPnl;

  const startSavedEarly =
    /^\d{4}-\d{2}-\d{2}$/.test(prefs.horizonStart) && prefs.horizonStart
      ? prefs.horizonStart
      : /^\d{4}-\d{2}-\d{2}$/.test(prefs.startDate) && prefs.startDate
        ? prefs.startDate
        : "";
  const startEarly = startSavedEarly || today;
  const deadlineEarly = prefs.horizonDeadline || "2026-12-31";
  const targetEarly = Math.max(0, prefs.horizonTargetUsdt);
  const usingWalletEarly = prefs.horizonCurrentUsdt == null;
  const currentEarly = usingWalletEarly
    ? liveUsdt
    : Number(prefs.horizonCurrentUsdt) || 0;
  const monthCutEarly =
    cmpDate(monthEnd(today), deadlineEarly) <= 0
      ? monthEnd(today)
      : deadlineEarly;
  const daysLeftEarly = daysLeftInclusive(today, deadlineEarly);
  const daysToCutEarly =
    cmpDate(today, monthCutEarly) <= 0
      ? daysLeftInclusive(today, monthCutEarly)
      : 0;
  const gapEarly = Math.max(0, targetEarly - currentEarly);
  // 기한 경로로 산출한 ‘이번 달 전체’ 몫 (이미 실현분 + 남은 일 필요분)
  const horizonMonthShare = (() => {
    if (daysToCutEarly <= 0) return Math.max(0, monthPnl);
    if (paceMode === "rate") {
      if (!(currentEarly > 0) || !(targetEarly > currentEarly) || daysLeftEarly <= 0) {
        return Math.max(0, prefs.monthlyTargetUsdt);
      }
      const r = compoundDailyRate(currentEarly, targetEarly, daysLeftEarly);
      const needRest = currentEarly * (Math.pow(1 + r, daysToCutEarly) - 1);
      return Math.max(0, monthPnl + needRest);
    }
    if (daysLeftEarly <= 0) return Math.max(0, monthPnl);
    return Math.max(0, monthPnl + (gapEarly / daysLeftEarly) * daysToCutEarly);
  })();

  const monthlyMode =
    prefs.monthlyTargetMode === "horizon" ? "horizon" : "manual";
  const monthlyTarget =
    monthlyMode === "horizon"
      ? Number(horizonMonthShare.toFixed(2))
      : Math.max(0, prefs.monthlyTargetUsdt);
  const monthEndTarget = planSeed + monthlyTarget;
  // 복리 일 목표: 초기/계획 시드 → (시드+월목표) 고정 경로
  const monthPlanRate =
    paceMode === "rate" && planSeed > 0 && monthEndTarget > planSeed
      ? compoundDailyRate(planSeed, monthEndTarget, dim)
      : 0;
  const dailyQuota =
    paceMode === "rate" && monthPlanRate > 0
      ? planSeed * Math.pow(1 + monthPlanRate, dayNum - 1) * monthPlanRate
      : monthlyTarget > 0
        ? monthlyTarget / dim
        : 0;
  const monthRate = monthPlanRate;
  const monthLeft = Math.max(0, monthlyTarget - monthPnl);
  const riskPct = Math.min(
    20,
    Math.max(0.1, Number(prefs.tradeRiskPct) || 2)
  );
  const riskBase = equityNow > 0 ? equityNow : planSeed;
  const riskUsdt = riskBase > 0 ? riskBase * (riskPct / 100) : 0;
  const todayHit =
    dailyQuota <= 0 ? todayPnl > 0 : todayPnl >= dailyQuota;

  function setTradeRiskPct(next: number) {
    const pct = Math.min(20, Math.max(0.1, next));
    const base = equityNow > 0 ? equityNow : planSeed;
    update({
      tradeRiskPct: pct,
      gameLossLimitUsdt:
        base > 0 ? Number((base * (pct / 100)).toFixed(2)) : prefs.gameLossLimitUsdt,
    });
  }

  function sanitizeAmount(raw: string, maxFrac: number): string | null {
    const cleaned = stripComma(raw);
    if (cleaned === "") return "";
    const re =
      maxFrac > 0 ? new RegExp(`^\\d*\\.?\\d{0,${maxFrac}}$`) : /^\d*$/;
    if (!re.test(cleaned)) return null;
    return cleaned;
  }
  function applyFxUsdt(raw: string) {
    const cleaned = sanitizeAmount(raw, 2);
    if (cleaned == null) return;
    setFxUsdt(cleaned);
    const n = Number(cleaned);
    if (cleaned === "" || !Number.isFinite(n)) {
      setFxKrw("");
      return;
    }
    setFxKrw(Math.round(n * fx).toString());
  }
  function applyFxKrw(raw: string) {
    const cleaned = sanitizeAmount(raw, 0);
    if (cleaned == null) return;
    setFxKrw(cleaned);
    const n = Number(cleaned);
    if (cleaned === "" || !Number.isFinite(n) || !(fx > 0)) {
      setFxUsdt("");
      return;
    }
    setFxUsdt((n / fx).toFixed(2));
  }
  async function refreshFx() {
    setFxLoading(true);
    const quote = await fetchFxRate();
    setFxLoading(false);
    if (!quote) return;
    update({ fxRate: quote.rate });
    const u = Number(fxUsdt);
    if (Number.isFinite(u) && fxUsdt !== "") {
      setFxKrw(Math.round(u * quote.rate).toString());
    }
  }

  /** 현재 자산 − 실현손익으로 시드 역산 */
  function reverseSeedFromPnl(scope: "month" | "challenge") {
    const baseEquity = equityNow > 0 ? equityNow : liveUsdt;
    if (!(baseEquity > 0)) return;
    const pnl =
      scope === "month"
        ? monthPnl
        : daily
            .filter((d) => d.date >= startEarly && d.date <= today)
            .reduce((s, d) => s + d.pnl, 0);
    const seed = Number((baseEquity - pnl).toFixed(2));
    if (!(seed > 0)) return;
    if (scope === "month") {
      update({
        monthKey,
        monthStartEquity: seed,
        monthStartFollow: followId,
      });
    } else {
      update({ goalSeedUsdt: seed });
    }
  }

  const todayProgress =
    dailyQuota > 0 ? (todayPnl / dailyQuota) * 100 : todayPnl > 0 ? 100 : 0;
  const monthProgress =
    monthlyTarget > 0 ? (monthPnl / monthlyTarget) * 100 : monthPnl > 0 ? 100 : 0;

  useEffect(() => {
    onPrefsChange((p) => {
      if (p.dailyHits[today] === todayHit) return p;
      return { ...p, dailyHits: { ...p.dailyHits, [today]: todayHit } };
    });
  }, [today, todayHit, onPrefsChange]);

  useEffect(() => {
    onGoalUsdtChange?.(
      Number.isFinite(monthEndTarget) && monthlyTarget > 0
        ? monthEndTarget
        : null
    );
  }, [monthEndTarget, monthlyTarget, onGoalUsdtChange]);

  const hitRows = Object.entries(prefs.dailyHits).filter(([d]) =>
    d.startsWith(monthKey)
  );
  const hitsThisMonth = {
    ok: hitRows.filter(([, v]) => v).length,
    total: hitRows.length,
  };

  // —— 기한 ——
  // 시작일은 저장된 값만 쓴다. 비어 있을 때만 startDate(챌린지 시작) → 최후 today.
  // 입력 value에 today를 넣으면 날짜를 고른 것처럼 보이며 매일 당겨진다.
  const startSaved =
    /^\d{4}-\d{2}-\d{2}$/.test(prefs.horizonStart) && prefs.horizonStart
      ? prefs.horizonStart
      : /^\d{4}-\d{2}-\d{2}$/.test(prefs.startDate) && prefs.startDate
        ? prefs.startDate
        : "";
  const start = startSaved || today;
  const usingWallet = prefs.horizonCurrentUsdt == null;
  const current = usingWallet
    ? liveUsdt
    : Number(prefs.horizonCurrentUsdt) || 0;
  const target = Math.max(0, prefs.horizonTargetUsdt);
  const deadline = prefs.horizonDeadline || "2026-12-31";
  const spanOk = cmpDate(start, deadline) <= 0;
  const spanDays = spanOk ? daysLeftInclusive(start, deadline) : 0;
  const daysLeft = daysLeftInclusive(today, deadline);
  const gap = Math.max(0, target - current);
  const done = target > 0 && gap <= 0;
  const canRate = current > 0 && target > current && spanDays > 0;
  const flatDaily = spanDays > 0 ? gap / spanDays : gap;
  const pathRate = canRate ? compoundDailyRate(current, target, spanDays) : 0;
  const horizonDailyNeed = paceMode === "rate" ? current * pathRate : flatDaily;
  const horizonProgress =
    target > 0 ? (current / target) * 100 : current > 0 ? 100 : 0;

  const monthCut = monthCutEarly;
  const stretchMonthShare = horizonMonthShare;

  const showMilestones =
    spanOk && !done && (paceMode === "flat" ? spanDays > 0 : canRate);
  const pathArgs = [start, deadline, today, current, paceMode, pathRate, flatDaily] as const;
  const milestones: Milestone[] = !showMilestones || !showPath
    ? []
    : paceTab === "day"
      ? buildDayMilestones(...pathArgs)
      : paceTab === "week"
        ? buildWeekMilestones(...pathArgs)
        : buildMonthMilestones(...pathArgs);

  const measuredFrom =
    cmpDate(start, today) < 0 ? start : addDaysKst(today, -13);
  const measured = measurePace(daily, measuredFrom, today, current);
  const typedPace = paceInput.trim() === "" ? null : Number(paceInput);
  const typedOk = typedPace != null && Number.isFinite(typedPace);
  const paceRate = typedOk ? typedPace / 100 : (measured?.rate ?? null);
  const ahead =
    cmpDate(today, deadline) >= 0
      ? 0
      : daysLeftInclusive(addDaysKst(today, 1), deadline);
  const projected =
    paceRate != null && current > 0
      ? current * Math.pow(1 + paceRate, ahead)
      : null;

  const inputCls =
    "mt-1 block rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-sm text-zinc-100";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="text-xs text-zinc-500">배분</span>
        {(
          [
            ["flat", "균등 금액"],
            ["rate", "수익률(복리)"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() =>
              update({ horizonPaceMode: id, monthlyPaceMode: id })
            }
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
              paceMode === id
                ? "border-sky-500/50 bg-sky-500/15 text-sky-200"
                : "border-zinc-700 text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {label}
          </button>
        ))}
        <span className="mx-0.5 hidden text-zinc-700 sm:inline">|</span>
        <CurrencyToggle
          value={currency}
          onChange={(next) => update({ horizonCurrency: next })}
        />
        <span className="mx-0.5 hidden text-zinc-700 sm:inline">|</span>
        <span className="text-xs text-zinc-500">월 목표</span>
        {(
          [
            ["horizon", "최종 목표 기준"],
            ["manual", "직접"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => update({ monthlyTargetMode: id })}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
              monthlyMode === id
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-100"
                : "border-zinc-700 text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {label}
          </button>
        ))}
        <span className="mx-0.5 hidden text-zinc-700 sm:inline">|</span>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-zinc-500">환율</span>
          <input
            type="text"
            inputMode="decimal"
            value={formatComma(fxUsdt, 2)}
            placeholder="USDT"
            onChange={(e) => applyFxUsdt(e.target.value)}
            className="w-[5.5rem] rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs tabular-nums text-zinc-100 placeholder:text-zinc-600"
          />
          <span className="text-[11px] text-zinc-600">↔</span>
          <input
            type="text"
            inputMode="numeric"
            value={formatComma(fxKrw, 0)}
            placeholder="원"
            onChange={(e) => applyFxKrw(e.target.value)}
            className="w-28 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs tabular-nums text-zinc-100 placeholder:text-zinc-600"
          />
          <button
            type="button"
            onClick={() => void refreshFx()}
            disabled={fxLoading}
            title="업비트 USDT 환율 새로고침"
            className="rounded-md border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
          >
            {fxLoading ? "…" : `${fx.toLocaleString("ko-KR")}원`}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <Tier
          title="오늘"
          tone={todayHit ? "good" : "warn"}
          badge={todayHit ? "달성 ✓" : "미달"}
          headline={money(todayPnl, true)}
          headlineTone={todayPnl >= 0 ? "up" : "down"}
          line={`목표 ${dailyQuota > 0 ? money(dailyQuota) : "—"}${
            paceMode === "rate" && monthRate > 0 ? ` (${pct(monthRate)})` : ""
          }`}
          sub={alt(todayPnl)}
          progress={todayProgress}
        />
        <Tier
          title={`${Number(monthKey.slice(5))}월`}
          tone={monthProgress >= 100 ? "good" : "neutral"}
          badge={`${hitsThisMonth.ok}일 달성 · ${monthlyMode === "horizon" ? "최종기준" : "직접"}`}
          headline={money(monthPnl, true)}
          headlineTone={monthPnl >= 0 ? "up" : "down"}
          line={`목표 ${money(monthlyTarget)} · 남은 ${money(monthLeft)} · ${monthDaysLeft}일`}
          sub={`초기 시드 ${money(planSeed)} → 월말 목표 ${money(monthEndTarget)}`}
          progress={monthProgress}
        />
        <Tier
          title={`기한 ${shortDate(deadline)}`}
          tone={done ? "good" : "neutral"}
          badge={spanOk ? `남은 ${daysLeft}일` : "날짜 확인"}
          headline={money(current)}
          headlineTone="flat"
          line={`목표 ${money(target)} · 남은 ${money(gap)}`}
          sub={
            done
              ? "목표 달성"
              : paceMode === "rate"
                ? canRate
                  ? `하루 ${pct(pathRate)} · 오늘 ≈ ${money(horizonDailyNeed)}`
                  : "지금 금액이 있어야 수익률을 계산합니다"
                : `하루 ${money(horizonDailyNeed)}`
          }
          progress={horizonProgress}
        />
        <Tier
          title="거래당 리스크"
          tone="neutral"
          badge={`${riskPct}% · 1R`}
          headline={riskUsdt > 0 ? money(riskUsdt) : "—"}
          headlineTone="flat"
          line={`현재 ${money(riskBase)} × ${riskPct}%`}
          sub={alt(riskUsdt)}
          progress={Math.min(100, (riskPct / 5) * 100)}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2">
        <span className="text-[11px] text-zinc-500">1R %</span>
        {([1, 1.5, 2, 2.5, 3] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setTradeRiskPct(p)}
            className={`rounded-md border px-2.5 py-1 text-xs tabular-nums transition ${
              Math.abs(riskPct - p) < 0.05
                ? "border-amber-500/50 bg-amber-500/15 text-amber-100"
                : "border-zinc-700 text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {p}%
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          직접
          <input
            type="number"
            min={0.1}
            max={20}
            step={0.1}
            value={riskPct}
            onChange={(e) => setTradeRiskPct(Number(e.target.value) || 2)}
            className="w-16 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs tabular-nums text-zinc-200"
          />
          %
        </label>
        <span className="text-[11px] text-zinc-600">
          → 손절 한도 {money(riskUsdt)} ({alt(riskUsdt)})
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2">
        <p className="text-[12px] leading-relaxed text-zinc-500">
          <span className="text-zinc-300">초기 {money(planSeed)}</span>
          <span className="text-zinc-700"> · </span>
          <span className="text-zinc-300">
            월 +{money(monthlyTarget)}
            {monthlyMode === "horizon" ? "(최종)" : "(직접)"}
          </span>
          <span className="text-zinc-700"> · </span>
          <span className="text-zinc-300">최종 {money(target)}</span>
          <span className="text-zinc-700"> · </span>
          <span className="text-zinc-300">
            {shortDate(start)} → {shortDate(deadline)}
          </span>
          <span className="text-zinc-700"> · </span>
          <span className="text-zinc-400">{walletFollowLabel(followId)}</span>
          <span className="text-zinc-700"> · </span>
          <span className="text-amber-200/80">
            1R {riskPct}% = {money(riskUsdt)}
          </span>
        </p>
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className={`rounded-md border px-3 py-1.5 text-xs transition ${
            showSettings
              ? "border-zinc-500 bg-zinc-800 text-zinc-100"
              : "border-zinc-700 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          {showSettings ? "설정 닫기" : "설정 수정"}
        </button>
      </div>

      {showSettings && (
        <>
          {monthlyMode === "manual" &&
            !done &&
            target > 0 &&
            spanOk &&
            stretchMonthShare > 0 && (
              <p className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-4 py-2.5 text-[12px] leading-relaxed text-zinc-500">
                지금은 월 목표를 직접 쓰고 있습니다 ({money(monthlyTarget)}).
                최종 목표 기준으로 잡으면 이번 달 몫은 약{" "}
                {money(stretchMonthShare)}입니다. 위 「최종 목표 기준」을 켜면
                그 값으로 따라갑니다.
              </p>
            )}
          {monthlyMode === "horizon" && (
            <p className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5 text-[12px] leading-relaxed text-zinc-400">
              월 목표는 최종 목표 경로 기준입니다 → {money(monthlyTarget)} (
              {shortDate(monthCut)}까지, 실현 {money(monthPnl, true)} 포함).
              숫자만 고정하려면 「직접」으로 바꾸세요.
            </p>
          )}

          <div className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs text-zinc-500">
              초기 시드 ({currency === "krw" ? "원" : "USDT"})
              <input
                type="text"
                inputMode="decimal"
                value={inputDisplay(goalSeed ?? planSeed)}
                onChange={(e) => {
                  const cleaned = sanitizeAmount(
                    e.target.value,
                    currency === "krw" ? 0 : 2
                  );
                  if (cleaned == null) return;
                  if (cleaned === "") return;
                  update({ goalSeedUsdt: parseInput(cleaned) });
                }}
                className={`${inputCls} w-full border-violet-500/30 tabular-nums`}
              />
              <span className="mt-0.5 block text-[11px] text-zinc-600">
                ≈ {alt(goalSeed ?? planSeed)} · 직접 고정(입금·수익과 무관)
              </span>
            </label>

            <label className="text-xs text-zinc-500">
              최종 목표 금액 ({currency === "krw" ? "원" : "USDT"})
              <input
                type="text"
                inputMode="decimal"
                value={inputDisplay(prefs.horizonTargetUsdt)}
                onChange={(e) => {
                  const cleaned = sanitizeAmount(
                    e.target.value,
                    currency === "krw" ? 0 : 2
                  );
                  if (cleaned == null) return;
                  if (cleaned === "") return;
                  update({
                    monthlyTargetMode: "horizon",
                    horizonTargetUsdt: parseInput(cleaned),
                  });
                }}
                className={`${inputCls} w-full border-sky-500/30 tabular-nums`}
              />
              <span className="mt-0.5 block text-[11px] text-zinc-600">
                ≈ {alt(target)} · 바꾸면 이번 달 목표도 최종 경로로 맞춤
              </span>
            </label>

            <label className="text-xs text-zinc-500">
              이번 달 목표 수익 ({currency === "krw" ? "원" : "USDT"})
              <input
                type="text"
                inputMode="decimal"
                disabled={monthlyMode === "horizon"}
                value={
                  monthlyMode === "horizon"
                    ? inputDisplay(monthlyTarget)
                    : inputDisplay(prefs.monthlyTargetUsdt)
                }
                onChange={(e) => {
                  const cleaned = sanitizeAmount(
                    e.target.value,
                    currency === "krw" ? 0 : 2
                  );
                  if (cleaned == null) return;
                  if (cleaned === "") return;
                  update({
                    monthlyTargetMode: "manual",
                    monthlyTargetUsdt: parseInput(cleaned),
                  });
                }}
                className={`${inputCls} w-full border-emerald-500/30 tabular-nums disabled:opacity-50`}
              />
              <span className="mt-0.5 block text-[11px] text-zinc-600">
                ≈ {alt(monthlyTarget)} · {dim}일 ·{" "}
                {monthlyMode === "horizon"
                  ? "최종 목표 경로 자동"
                  : "직접 입력(자산 변동과 무관)"}
              </span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-zinc-500">
                시작
                <input
                  type="date"
                  value={
                    /^\d{4}-\d{2}-\d{2}$/.test(prefs.horizonStart)
                      ? prefs.horizonStart
                      : startSaved
                  }
                  max={deadline}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
                    update({ horizonStart: v, startDate: v });
                  }}
                  className={`${inputCls} w-full`}
                />
                <span className="mt-0.5 block text-[11px] text-zinc-600">
                  지정하면 고정됩니다 · 현재 {start}
                </span>
              </label>
              <label className="text-xs text-zinc-500">
                기한
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => update({ horizonDeadline: e.target.value })}
                  className={`${inputCls} w-full`}
                />
              </label>
            </div>

            <label className="text-xs text-zinc-500">
              따라갈 지갑
              <select
                value={followId}
                onChange={(e) => {
                  const next = normalizeWalletFollow(e.target.value);
                  update({ walletFollow: next });
                }}
                className={`${inputCls} w-full`}
              >
                {followChoices.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                    {choice.amount > 0 ? ` · $${choice.amount.toFixed(2)}` : ""}
                  </option>
                ))}
                {!followChoices.some((choice) => choice.id === followId) && (
                  <option value={followId}>
                    {walletFollowLabel(followId)}
                  </option>
                )}
              </select>
              <span className="mt-0.5 block text-[11px] text-zinc-600">
                {walletLoading
                  ? "지갑 불러오는 중…"
                  : usingWallet
                    ? `지금 금액 = ${walletFollowLabel(followId)} ${money(liveUsdt)}`
                    : `지금 금액은 직접 입력 ${money(current)}`}
              </span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                if (!wallet) return;
                const amount = followedEquity(wallet, followId);
                update({
                  monthKey,
                  monthStartEquity: amount,
                  monthStartFollow: followId,
                });
              }}
              disabled={!wallet || walletLoading}
              className="rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
              title="그래프 월말 목표선용. 초기 시드는 바꾸지 않습니다."
            >
              이번 달 월초 잔고만 다시 잡기
            </button>
            <button
              type="button"
              onClick={() => {
                if (!wallet) return;
                const amount = followedEquity(wallet, followId);
                if (
                  !window.confirm(
                    `초기 시드를 지금 지갑 ${money(amount)}로 바꿀까요?`
                  )
                ) {
                  return;
                }
                update({ goalSeedUsdt: amount });
              }}
              disabled={!wallet || walletLoading}
              className="rounded-md border border-violet-500/40 px-3 py-1.5 text-violet-200/90 hover:bg-violet-500/10 disabled:opacity-40"
            >
              지금 지갑 → 초기 시드
            </button>
            <button
              type="button"
              onClick={() => {
                const seed = equityNow - monthPnl;
                if (
                  !window.confirm(
                    `이번 달 수익 역산\n현재 ${money(equityNow)} − 실현 ${money(monthPnl, true)} = 월초 ${money(seed)}\n월초 잔고로 넣을까요?`
                  )
                ) {
                  return;
                }
                reverseSeedFromPnl("month");
              }}
              disabled={!(equityNow > 0)}
              className="rounded-md border border-sky-500/40 px-3 py-1.5 text-sky-100/90 hover:bg-sky-500/10 disabled:opacity-40"
            >
              이번 달 수익으로 월초 역산
            </button>
            <button
              type="button"
              onClick={() => {
                const pnlSince = daily
                  .filter((d) => d.date >= startEarly && d.date <= today)
                  .reduce((s, d) => s + d.pnl, 0);
                const seed = equityNow - pnlSince;
                if (
                  !window.confirm(
                    `챌린지 수익 역산\n현재 ${money(equityNow)} − ${shortDate(startEarly)}~오늘 실현 ${money(pnlSince, true)} = 초기 ${money(seed)}\n초기 시드로 넣을까요?`
                  )
                ) {
                  return;
                }
                reverseSeedFromPnl("challenge");
              }}
              disabled={!(equityNow > 0)}
              className="rounded-md border border-sky-500/40 px-3 py-1.5 text-sky-100/90 hover:bg-sky-500/10 disabled:opacity-40"
            >
              시작일~오늘 수익으로 초기 시드 역산
            </button>
            {usingWallet ? (
              <label className="flex items-center gap-1.5 text-zinc-500">
                지금 금액 직접
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={inputDisplay(liveUsdt)}
                  onBlur={(e) => {
                    if (e.target.value.trim() === "") return;
                    update({ horizonCurrentUsdt: parseInput(e.target.value) });
                    e.target.value = "";
                  }}
                  className="w-28 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 tabular-nums text-zinc-200"
                />
              </label>
            ) : (
              <button
                type="button"
                onClick={() => update({ horizonCurrentUsdt: null })}
                className="rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-400 hover:text-zinc-200"
              >
                지금 금액을 지갑으로
              </button>
            )}
          </div>
        </>
      )}

      {!spanOk && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-100/90">
          시작일이 기한보다 늦습니다. 시작을 기한과 같거나 이르게 맞추세요.
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <MonthHitCalendar
          monthKey={monthKey}
          hits={prefs.dailyHits}
          today={today}
          daily={daily}
          dailyQuota={dailyQuota}
        />
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-400">
                지금 페이스로 {shortDate(deadline)}까지 쌓으면
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-50">
                {projected == null ? "—" : money(projected)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {projected == null
                  ? "매매가 쌓인 날이 부족합니다. 하루 수익률을 넣어 보세요."
                  : `하루 ${pct(paceRate ?? 0)}를 ${ahead}일 · 목표의 ${
                      target > 0 ? ((projected / target) * 100).toFixed(0) : "—"
                    }%`}
              </p>
            </div>
            <label className="text-xs text-zinc-500">
              하루 수익률 %
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={paceInput}
                placeholder={measured ? (measured.rate * 100).toFixed(2) : "직접"}
                onChange={(e) => setPaceInput(e.target.value)}
                className="mt-1 block w-24 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-sm tabular-nums text-zinc-200"
              />
            </label>
          </div>
        </div>
      </div>

      {showMilestones && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPath((v) => !v)}
              className="text-sm font-medium text-zinc-300 hover:text-zinc-100"
            >
              기한까지 중간 목표 {showPath ? "▲" : "▼"}
            </button>
            {showPath &&
              (
                [
                  ["day", "일"],
                  ["week", "주"],
                  ["month", "월"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPaceTab(id)}
                  className={`rounded-md border px-2.5 py-1 text-xs ${
                    paceTab === id
                      ? "border-sky-500/40 bg-sky-500/10 text-sky-200"
                      : "border-zinc-800 text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {label}
                </button>
              ))}
          </div>
          {showPath && (
            <div className="max-h-[24rem] overflow-auto rounded-xl border border-zinc-800">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="sticky top-0 border-b border-zinc-800 bg-zinc-950/95 text-[11px] text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">시점</th>
                    <th className="px-3 py-2 font-medium">도달 목표</th>
                    <th className="px-3 py-2 font-medium">구간 증가</th>
                    <th className="px-3 py-2 font-medium">구간 수익률</th>
                    <th className="px-3 py-2 font-medium">누적 %</th>
                  </tr>
                </thead>
                <tbody>
                  {milestones.map((m) => (
                    <tr
                      key={`${paceTab}-${m.date}-${m.label}`}
                      className={`border-b border-zinc-800/80 ${
                        m.date === today ? "bg-sky-500/10" : ""
                      }`}
                    >
                      <td className="px-3 py-2 text-zinc-300">{m.label}</td>
                      <td className="px-3 py-2 tabular-nums text-zinc-100">
                        {money(m.expectedUsdt)}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-sky-300/90">
                        {money(m.deltaUsdt, true)}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-amber-200/90">
                        {pct(m.deltaPct)}
                      </td>
                      <td className="px-3 py-2 text-xs text-zinc-500">
                        {target > 0
                          ? Math.min(100, (m.expectedUsdt / target) * 100).toFixed(0)
                          : 0}
                        %
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Tier({
  title,
  tone,
  badge,
  headline,
  headlineTone,
  line,
  sub,
  progress,
}: {
  title: string;
  tone: "good" | "warn" | "neutral";
  badge: string;
  headline: string;
  headlineTone: "up" | "down" | "flat";
  line: string;
  sub: string;
  progress: number;
}) {
  const box =
    tone === "good"
      ? "border-emerald-500/40 bg-emerald-500/5"
      : tone === "warn"
        ? "border-amber-500/30 bg-amber-500/5"
        : "border-zinc-800 bg-zinc-950/40";
  const bar =
    tone === "good"
      ? "bg-emerald-500"
      : tone === "warn"
        ? "bg-amber-400"
        : "bg-sky-400/90";
  const color =
    headlineTone === "up"
      ? "text-emerald-300"
      : headlineTone === "down"
        ? "text-rose-300"
        : "text-zinc-50";
  return (
    <div className={`min-w-0 rounded-xl border p-3 sm:p-4 ${box}`}>
      <div className="flex items-center justify-between gap-1.5">
        <p className="truncate text-xs font-medium text-zinc-400">{title}</p>
        <span className="shrink-0 rounded-full border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 sm:px-2">
          {badge}
        </span>
      </div>
      <p className={`mt-1 truncate text-lg font-semibold tabular-nums sm:text-2xl ${color}`}>
        {headline}
      </p>
      <p className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 sm:text-xs">{line}</p>
      <p className="truncate text-[10px] tabular-nums text-zinc-600 sm:text-[11px]">{sub}</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-800">
        <div
          className={`h-2 rounded-full transition-all ${bar}`}
          style={{ width: `${clamp(progress)}%` }}
        />
      </div>
      <p className="mt-1 text-right text-[10px] tabular-nums text-zinc-500">
        {Number.isFinite(progress) ? `${Math.round(progress)}%` : "—"}
      </p>
    </div>
  );
}
