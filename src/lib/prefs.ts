import type { StrategyId, ScanFilters, WatchAsset } from "@/lib/screener/types";
import { STRATEGY_LABELS, DEFAULT_FILTERS } from "@/lib/screener/types";
import { DEFAULT_WATCH_ASSETS } from "@/lib/screener/watchlist";

export const ALL_STRATEGY_IDS = Object.keys(STRATEGY_LABELS) as StrategyId[];

const TAB_KEY = "dailytrading.ui.tab.v1";
const SCREENER_FILTERS_KEY = "dailytrading.screener.filters.v1";
const WATCH_ASSETS_KEY = "dailytrading.screener.watch.v1";
const SCREENER_UNIVERSE_KEY = "dailytrading.screener.universe.v1";

/** 스크리너 유니버스·전략 표시 설정 (필터 선택과 별개 — 아예 제외) */
export interface ScreenerUniversePrefs {
  /** 코인 선물 포함 */
  includeCrypto: boolean;
  /** 토큰화 주식·TradFi 포함 */
  includeStock: boolean;
  /** 필터 UI에 노출할 전략. 비어 있으면 전체 */
  visibleStrategies: StrategyId[];
}

export const DEFAULT_SCREENER_UNIVERSE: ScreenerUniversePrefs = {
  includeCrypto: true,
  includeStock: true,
  visibleStrategies: [],
};

export function loadScreenerUniverse(): ScreenerUniversePrefs {
  if (typeof window === "undefined") return { ...DEFAULT_SCREENER_UNIVERSE };
  try {
    const raw = localStorage.getItem(SCREENER_UNIVERSE_KEY);
    if (!raw) return { ...DEFAULT_SCREENER_UNIVERSE };
    const saved = JSON.parse(raw) as Partial<ScreenerUniversePrefs>;
    const visible = Array.isArray(saved.visibleStrategies)
      ? (saved.visibleStrategies.filter((id) =>
          ALL_STRATEGY_IDS.includes(id as StrategyId)
        ) as StrategyId[])
      : [];
    return {
      includeCrypto: saved.includeCrypto !== false,
      includeStock: saved.includeStock !== false,
      visibleStrategies: visible,
    };
  } catch {
    return { ...DEFAULT_SCREENER_UNIVERSE };
  }
}

export function saveScreenerUniverse(prefs: ScreenerUniversePrefs): void {
  try {
    localStorage.setItem(SCREENER_UNIVERSE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

/** 유니버스 설정 → 스캔용 assetKind */
export function assetKindFromUniverse(
  prefs: ScreenerUniversePrefs
): "all" | "crypto" | "stock" {
  if (prefs.includeCrypto && prefs.includeStock) return "all";
  if (prefs.includeCrypto) return "crypto";
  if (prefs.includeStock) return "stock";
  return "crypto"; // 둘 다 끄면 코인만 폴백
}

export function loadSavedTab<T extends string>(fallback: T, allowed: T[]): T {
  if (typeof window === "undefined") return fallback;
  try {
    const v = localStorage.getItem(TAB_KEY);
    if (v && (allowed as string[]).includes(v)) return v as T;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function saveTab(tab: string): void {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {
    /* ignore */
  }
}

export function defaultScreenerFilters(): ScanFilters {
  return {
    ...DEFAULT_FILTERS,
    topN: 40,
    strategies: [...ALL_STRATEGY_IDS],
  };
}

export function loadScreenerFilters(): ScanFilters {
  const base = defaultScreenerFilters();
  if (typeof window === "undefined") return base;
  try {
    const raw = localStorage.getItem(SCREENER_FILTERS_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<ScanFilters>;
    const strategies = Array.isArray(saved.strategies)
      ? (saved.strategies.filter((id) =>
          ALL_STRATEGY_IDS.includes(id as StrategyId)
        ) as StrategyId[])
      : base.strategies;
    return {
      ...base,
      ...saved,
      strategies,
    };
  } catch {
    return base;
  }
}

export function saveScreenerFilters(filters: ScanFilters): void {
  try {
    localStorage.setItem(SCREENER_FILTERS_KEY, JSON.stringify(filters));
  } catch {
    /* ignore */
  }
}

export function loadWatchAssets(): WatchAsset[] {
  if (typeof window === "undefined") return [...DEFAULT_WATCH_ASSETS];
  try {
    const raw = localStorage.getItem(WATCH_ASSETS_KEY);
    if (!raw) return [...DEFAULT_WATCH_ASSETS];
    const saved = JSON.parse(raw) as WatchAsset[];
    if (!Array.isArray(saved) || saved.length === 0) {
      return [...DEFAULT_WATCH_ASSETS];
    }
    return saved.filter(
      (a) =>
        a &&
        typeof a.symbol === "string" &&
        (a.exchange === "binance" ||
          a.exchange === "bybit" ||
          a.exchange === "yahoo")
    );
  } catch {
    return [...DEFAULT_WATCH_ASSETS];
  }
}

export function saveWatchAssets(assets: WatchAsset[]): void {
  try {
    localStorage.setItem(WATCH_ASSETS_KEY, JSON.stringify(assets));
  } catch {
    /* ignore */
  }
}

export interface GoalChallengePrefs {
  /** 이번 달 수익 목표 (USDT) — manual 모드에서 사용 */
  monthlyTargetUsdt: number;
  /** 월 목표: manual=직접 입력, horizon=기한 목표 경로에서 산출 */
  monthlyTargetMode: "manual" | "horizon";
  /** 최종 목표 (원) — 1억 등, 하단 참고용 */
  targetKrw: number;
  deadline: string; // YYYY-MM-DD
  fxRate: number; // KRW per 1 USDT
  startDate: string;
  /** 이번 달 키 YYYY-MM — 월초 자산 스냅샷용 */
  monthKey: string;
  /** 해당 월 시작 시점 자산(USDT) — 월말 목표선용. 자동 스냅 */
  monthStartEquity: number | null;
  /**
   * 챌린지 초기 시드 (USDT). 직접 정한 값이며 입금·수익으로 자동 변경되지 않는다.
   * null이면 아직 미설정(월초/지갑으로 한 번 채움).
   */
  goalSeedUsdt: number | null;
  /** 날짜(YYYY-MM-DD) → 일일 목표 달성 여부 (자동) */
  dailyHits: Record<string, boolean>;
  /** 기한 목표 금액 (USDT) — 예: 12월까지 */
  horizonTargetUsdt: number;
  /** 기한 목표용 현재 금액 (USDT). null이면 지갑 자산 사용 */
  horizonCurrentUsdt: number | null;
  /** 기한 목표 시작 (YYYY-MM-DD). 비어 있으면 계산만 오늘부터(날짜칸에는 표시하지 않음) */
  horizonStart: string;
  /** 기한 (YYYY-MM-DD) */
  horizonDeadline: string;
  /** 기한 목표 입력/표시 통화 */
  horizonCurrency: "usdt" | "krw";
  /** 월간 목표 배분: flat=균등 금액, rate=복리 수익률 */
  monthlyPaceMode: "flat" | "rate";
  /** 기한 목표 배분: flat=균등 금액, rate=복리 수익률 */
  horizonPaceMode: "flat" | "rate";
  /** 따라갈 지갑. all 또는 binance:USDT */
  walletFollow: string;
  /** 2부터는 바낸 USDC 를 USDT 로 한 번 옮긴 뒤 */
  walletFollowRev: number;
  /** 월초 스냅샷을 잡은 지갑. 바꾸면 월초 자산을 다시 잡는다 */
  monthStartFollow: string;
  /** 복리 추적 시작 시드 (USDT). 새 시작 기본은 200 */
  trackSeedUsdt: number;
  /** 복리 추적 시작일. 비어 있으면 화면에서 오늘로 잡는다 */
  trackStart: string;
  /** 하루 목표 복리 수익률 (%) */
  trackDailyRatePct: number;
  /** 날짜 → 실제 보유액. 없는 오늘은 지갑을 본다 */
  trackActual: Record<string, number>;
  /** 첫 복리 챌린지 말고 따로 굴리는 챌린지들 */
  extraTracks: ExtraTrack[];
  /** 매매 복기: 하루/건당 과한 손실로 볼 한도 (USDT) */
  gameLossLimitUsdt: number;
  /** 거래당 리스크 (%). 현재 자산 × 이 비율 = 1R */
  tradeRiskPct: number;
}

export interface ExtraTrack {
  id: string;
  name: string;
  trackSeedUsdt: number;
  trackStart: string;
  trackDailyRatePct: number;
  trackActual: Record<string, number>;
  walletFollow: string;
}

const GOAL_KEY = "dailytrading.goal.challenge.v1";

export const DEFAULT_GOAL_CHALLENGE: GoalChallengePrefs = {
  monthlyTargetUsdt: 500,
  monthlyTargetMode: "horizon",
  targetKrw: 100_000_000,
  deadline: "2026-12-31",
  fxRate: 1350,
  startDate: "2026-08-11",
  monthKey: "",
  monthStartEquity: null,
  goalSeedUsdt: null,
  dailyHits: {},
  horizonTargetUsdt: 10_000,
  horizonCurrentUsdt: null,
  horizonStart: "",
  horizonDeadline: "2026-12-31",
  horizonCurrency: "krw",
  monthlyPaceMode: "flat",
  horizonPaceMode: "rate",
  walletFollow: "binance:USDT",
  walletFollowRev: 2,
  monthStartFollow: "",
  trackSeedUsdt: 200,
  trackStart: "",
  trackDailyRatePct: 2,
  trackActual: {},
  extraTracks: [],
  gameLossLimitUsdt: 15,
  tradeRiskPct: 2,
};

export function loadGoalChallenge(): GoalChallengePrefs {
  if (typeof window === "undefined") return { ...DEFAULT_GOAL_CHALLENGE, dailyHits: {} };
  try {
    const raw = localStorage.getItem(GOAL_KEY);
    if (!raw) return { ...DEFAULT_GOAL_CHALLENGE, dailyHits: {} };
    const saved = JSON.parse(raw) as Partial<GoalChallengePrefs>;
    return {
      ...DEFAULT_GOAL_CHALLENGE,
      ...saved,
      monthlyTargetUsdt:
        Number(saved.monthlyTargetUsdt) ||
        DEFAULT_GOAL_CHALLENGE.monthlyTargetUsdt,
      monthlyTargetMode:
        (saved as { monthlyTargetMode?: string }).monthlyTargetMode === "manual"
          ? "manual"
          : "horizon",
      targetKrw: Number(saved.targetKrw) || DEFAULT_GOAL_CHALLENGE.targetKrw,
      fxRate: Number(saved.fxRate) || DEFAULT_GOAL_CHALLENGE.fxRate,
      deadline: saved.deadline || DEFAULT_GOAL_CHALLENGE.deadline,
      startDate: saved.startDate || DEFAULT_GOAL_CHALLENGE.startDate,
      monthKey: saved.monthKey || "",
      monthStartEquity:
        saved.monthStartEquity == null || saved.monthStartEquity === undefined
          ? null
          : Number(saved.monthStartEquity),
      goalSeedUsdt: (() => {
        const rawSeed = (saved as { goalSeedUsdt?: unknown }).goalSeedUsdt;
        if (rawSeed != null && Number(rawSeed) > 0) return Number(rawSeed);
        // 기존 사용자: 월초 스냅이 있으면 그걸 초기 시드로 승격
        if (
          saved.monthStartEquity != null &&
          Number(saved.monthStartEquity) > 0
        ) {
          return Number(saved.monthStartEquity);
        }
        return null;
      })(),
      dailyHits:
        saved.dailyHits && typeof saved.dailyHits === "object"
          ? saved.dailyHits
          : {},
      horizonTargetUsdt:
        Number(saved.horizonTargetUsdt) ||
        DEFAULT_GOAL_CHALLENGE.horizonTargetUsdt,
      horizonCurrentUsdt:
        saved.horizonCurrentUsdt == null ||
        saved.horizonCurrentUsdt === undefined
          ? null
          : Number(saved.horizonCurrentUsdt),
      horizonStart:
        typeof saved.horizonStart === "string" ? saved.horizonStart : "",
      horizonDeadline:
        saved.horizonDeadline || DEFAULT_GOAL_CHALLENGE.horizonDeadline,
      horizonCurrency:
        saved.horizonCurrency === "usdt" || saved.horizonCurrency === "krw"
          ? saved.horizonCurrency
          : DEFAULT_GOAL_CHALLENGE.horizonCurrency,
      monthlyPaceMode:
        saved.monthlyPaceMode === "rate" || saved.monthlyPaceMode === "flat"
          ? saved.monthlyPaceMode
          : DEFAULT_GOAL_CHALLENGE.monthlyPaceMode,
      horizonPaceMode:
        saved.horizonPaceMode === "rate" || saved.horizonPaceMode === "flat"
          ? saved.horizonPaceMode
          : DEFAULT_GOAL_CHALLENGE.horizonPaceMode,
      walletFollow:
        typeof saved.walletFollow !== "string" || !saved.walletFollow
          ? DEFAULT_GOAL_CHALLENGE.walletFollow
          : !(Number(saved.walletFollowRev) >= 2) &&
              saved.walletFollow === "binance:USDC"
            ? "binance:USDT"
            : saved.walletFollow,
      walletFollowRev: 2,
      monthStartFollow:
        typeof saved.monthStartFollow === "string" ? saved.monthStartFollow : "",
      trackSeedUsdt:
        Number(saved.trackSeedUsdt) > 0
          ? Number(saved.trackSeedUsdt)
          : DEFAULT_GOAL_CHALLENGE.trackSeedUsdt,
      trackStart: typeof saved.trackStart === "string" ? saved.trackStart : "",
      trackDailyRatePct:
        Number(saved.trackDailyRatePct) > 0
          ? Number(saved.trackDailyRatePct)
          : DEFAULT_GOAL_CHALLENGE.trackDailyRatePct,
      trackActual: readTrackActual(saved.trackActual),
      extraTracks: readExtraTracks(saved.extraTracks),
      gameLossLimitUsdt:
        Number(saved.gameLossLimitUsdt) > 0
          ? Number(saved.gameLossLimitUsdt)
          : DEFAULT_GOAL_CHALLENGE.gameLossLimitUsdt,
      tradeRiskPct: (() => {
        const n = Number((saved as { tradeRiskPct?: unknown }).tradeRiskPct);
        if (Number.isFinite(n) && n > 0 && n <= 20) return n;
        return DEFAULT_GOAL_CHALLENGE.tradeRiskPct;
      })(),
    };
  } catch {
    return { ...DEFAULT_GOAL_CHALLENGE, dailyHits: {} };
  }
}

function readExtraTracks(raw: unknown): ExtraTrack[] {
  if (!Array.isArray(raw)) return [];
  const out: ExtraTrack[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<ExtraTrack>;
    if (typeof row.id !== "string" || !row.id) continue;
    out.push({
      id: row.id,
      name: typeof row.name === "string" ? row.name : "챌린지",
      trackSeedUsdt: Number(row.trackSeedUsdt) > 0 ? Number(row.trackSeedUsdt) : 200,
      trackStart: typeof row.trackStart === "string" ? row.trackStart : "",
      trackDailyRatePct:
        Number(row.trackDailyRatePct) > 0 ? Number(row.trackDailyRatePct) : 3,
      trackActual: readTrackActual(row.trackActual),
      walletFollow:
        typeof row.walletFollow === "string" && row.walletFollow
          ? row.walletFollow
          : DEFAULT_GOAL_CHALLENGE.walletFollow,
    });
  }
  return out;
}

function readTrackActual(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const amount = Number(value);
    if (Number.isFinite(amount)) out[key] = amount;
  }
  return out;
}

export function saveGoalChallenge(prefs: GoalChallengePrefs): void {
  try {
    localStorage.setItem(GOAL_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

/** 한눈에 탭 섹션 순서 */
export type OverviewSectionId =
  | "monthly_goal"
  | "equity"
  | "pnl"
  | "cash"
  | "risk_calc";

export const OVERVIEW_SECTION_LABELS: Record<OverviewSectionId, string> = {
  monthly_goal: "목표",
  equity: "자산 그래프",
  pnl: "All-time PNL",
  cash: "현금 입출금",
  risk_calc: "리스크 계산기",
};

export const DEFAULT_OVERVIEW_ORDER: OverviewSectionId[] = [
  "monthly_goal",
  "risk_calc",
  "equity",
  "pnl",
  "cash",
];

const OVERVIEW_ORDER_KEY = "dailytrading.overview.order.v1";

export function loadOverviewOrder(): OverviewSectionId[] {
  if (typeof window === "undefined") return [...DEFAULT_OVERVIEW_ORDER];
  try {
    const raw = localStorage.getItem(OVERVIEW_ORDER_KEY);
    if (!raw) return [...DEFAULT_OVERVIEW_ORDER];
    const saved = JSON.parse(raw) as string[];
    if (!Array.isArray(saved)) return [...DEFAULT_OVERVIEW_ORDER];
    const valid = saved.filter((id): id is OverviewSectionId =>
      (DEFAULT_OVERVIEW_ORDER as string[]).includes(id)
    );
    const missing = DEFAULT_OVERVIEW_ORDER.filter((id) => !valid.includes(id));
    const merged = [...valid];
    for (const id of missing) {
      if (id === "risk_calc") {
        const after = merged.indexOf("monthly_goal");
        merged.splice(after >= 0 ? after + 1 : 0, 0, id);
      } else {
        merged.push(id);
      }
    }
    return merged;
  } catch {
    return [...DEFAULT_OVERVIEW_ORDER];
  }
}

export function saveOverviewOrder(order: OverviewSectionId[]): void {
  try {
    localStorage.setItem(OVERVIEW_ORDER_KEY, JSON.stringify(order));
  } catch {
    /* ignore */
  }
}
