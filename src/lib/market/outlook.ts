/** 클라이언트·서버 공용. fetch/시세 코드와 분리해 번들 꼬임을 막는다. */

export interface OutlookFactor {
  label: string;
  changePct: number;
  /** 방향 점수에 더하는 값. +는 상승 쪽 */
  push: number;
  note: string;
  /** 보여 주기만 하고 점수에는 넣지 않는 줄 */
  reference?: boolean;
}

export type OutlookVerdict =
  | "상승 우위"
  | "약한 상승"
  | "보합"
  | "약한 하락"
  | "하락 우위";

export interface MarketOutlook {
  score: number;
  verdict: OutlookVerdict;
  factors: OutlookFactor[];
  /** 기준 날짜 (있으면 표시) */
  usDate: string | null;
  /** 판단 대상이 이미 움직였으면 그 등락 */
  target: { date: string; changePct: number; live: boolean } | null;
}

/** 기존 코스피 호출 호환 */
export type KospiOutlook = MarketOutlook;

export function verdictOf(score: number): OutlookVerdict {
  if (score >= 0.8) return "상승 우위";
  if (score >= 0.25) return "약한 상승";
  if (score > -0.25) return "보합";
  if (score > -0.8) return "약한 하락";
  return "하락 우위";
}
