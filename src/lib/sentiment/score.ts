import { ANGER_WORDS, JOY_WORDS, SADNESS_WORDS } from "./lexicon";
import type { EmotionScores } from "./types";

function hitScore(title: string, words: Array<[string, number]>): number {
  let s = 0;
  for (const [w, wgt] of words) {
    if (!title.includes(w)) continue;
    // 반복 이모티콘·욕은 살짝만 가중
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    const n = title.match(re)?.length ?? 0;
    s += wgt * Math.min(2.2, 1 + (n - 1) * 0.35);
  }
  return s;
}

/** 제목 → 감정 점수 0~100 (여러 감정이 동시에 높을 수 있음) */
export function scoreTitle(raw: string): EmotionScores {
  const title = raw
    .toLowerCase()
    .replace(/&#x[0-9a-f]+;/gi, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const joyRaw = hitScore(title, JOY_WORDS);
  const sadnessRaw = hitScore(title, SADNESS_WORDS);
  const angerRaw = hitScore(title, ANGER_WORDS);

  // 로그 스케일로 0~100 압축 (한두 키워드만 있어도 의미 있게)
  const toPct = (n: number) => {
    if (n <= 0) return 0;
    return Math.min(100, Math.round((Math.log1p(n * 1.8) / Math.log1p(8)) * 1000) / 10);
  };

  return {
    joy: toPct(joyRaw),
    sadness: toPct(sadnessRaw),
    anger: toPct(angerRaw),
  };
}
