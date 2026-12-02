import type { BoardDef } from "./boards";
import type { SentimentPost } from "./types";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function decodeHtml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(parseInt(h, 16))
    )
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'");
}

function stripTags(s: string): string {
  return decodeHtml(s.replace(/<[^>]+>/g, " "))
    .replace(/\[[0-9]+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
      Accept: "text/html,application/xhtml+xml",
      ...(referer ? { Referer: referer } : {}),
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": referer ? "same-origin" : "none",
      "Upgrade-Insecure-Requests": "1",
    },
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return text;
}

function parseDcList(html: string, board: BoardDef): SentimentPost[] {
  const parts = html.split(/(<tr[^>]*class="[^"]*ub-content[^"]*"[^>]*>)/i);
  const out: SentimentPost[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const open = parts[i] ?? "";
    const body = parts[i + 1] ?? "";
    if (/data-type="icon_notice"/i.test(open)) continue;
    if (/data-type="icon_survey"/i.test(open)) continue;
    const num = body.match(/class="gall_num"[^>]*>([^<]*)</)?.[1]?.trim();
    if (!num || !/^\d+$/.test(num)) continue;
    const titleRaw = body.match(
      /class="gall_tit[^"]*"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/
    )?.[1];
    if (!titleRaw) continue;
    const title = stripTags(titleRaw);
    if (!title || title.length < 2) continue;
    const dateStr = body.match(/class="gall_date"[^>]*title="([^"]+)"/)?.[1];
    if (!dateStr) continue;
    const createdAt = new Date(dateStr.replace(" ", "T") + "+09:00").getTime();
    if (!Number.isFinite(createdAt)) continue;
    const href =
      body.match(
        /class="gall_tit[^"]*"[\s\S]*?<a[^>]*href="([^"]+)"/
      )?.[1] ?? "";
    const url = href.startsWith("http")
      ? href
      : href.startsWith("/")
        ? `https://gall.dcinside.com${href}`
        : undefined;
    out.push({
      id: `${board.id}:${num}`,
      board: board.id,
      title,
      createdAt,
      url,
    });
  }
  return out;
}

const SEARCH_KEYWORDS = [
  "폭락",
  "떡상",
  "익절",
  "물렸",
  "존버",
  "급등",
  "손절",
  "반등",
];

function oldestMs(posts: Iterable<SentimentPost>): number | null {
  let min: number | null = null;
  for (const p of posts) {
    if (min == null || p.createdAt < min) min = p.createdAt;
  }
  return min;
}

function searchUrl(board: BoardDef, keyword: string, page: number): string {
  const kw = encodeURIComponent(keyword);
  return `https://gall.dcinside.com/mgallery/board/lists/?id=${board.sourceId}&s_type=search_subject&s_keyword=${kw}&page=${page}`;
}

/**
 * 최근 페이지 + 과거 페이지 점프 + 감정 키워드 검색으로
 * 며칠~몇 주 치를 빠르게 샘플링.
 */
export async function crawlBoardPages(
  board: BoardDef,
  pages: number,
  onProgress?: (page: number, got: number) => void,
  opts?: { deep?: boolean; targetDays?: number }
): Promise<{ posts: SentimentPost[]; error?: string }> {
  const byId = new Map<string, SentimentPost>();
  let error: string | undefined;
  const deep = !!opts?.deep;
  const targetDays = opts?.targetDays ?? (deep ? 21 : 3);
  const targetMs = Date.now() - targetDays * 86_400_000;

  const head = deep
    ? Math.min(20, Math.max(8, Math.floor(pages * 0.25)))
    : Math.max(1, Math.min(120, pages));
  const maxRequests = deep
    ? Math.min(160, Math.max(40, pages + 40))
    : Math.max(1, Math.min(120, pages));

  let requests = 0;

  const ingest = async (url: string): Promise<number> => {
    const html = await fetchHtml(url);
    const batch = parseDcList(html, board);
    for (const p of batch) byId.set(p.id, p);
    requests += 1;
    onProgress?.(requests, byId.size);
    await sleep(200);
    return batch.length;
  };

  try {
    // 1) 최근 연속 페이지
    for (let page = 1; page <= head && requests < maxRequests; page++) {
      const n = await ingest(board.listUrl(page));
      if (n === 0 && page === 1) {
        error = "목록이 비었습니다.";
        break;
      }
    }

    // 2) 과거로 페이지 점프 (미주갤은 하루에 수천 페이지)
    if (deep && !error) {
      const jumpPages = [
        40, 80, 150, 250, 400, 600, 900, 1300, 1800, 2500, 3500, 5000, 7000,
        10000, 14000, 20000,
      ];
      for (const page of jumpPages) {
        if (requests >= maxRequests) break;
        const oldest = oldestMs(byId.values());
        if (oldest != null && oldest <= targetMs) break;
        await ingest(board.listUrl(page));
      }
    }

    // 3) 감정 키워드 검색으로 과거 샘플 보강
    if (deep && !error) {
      for (const kw of SEARCH_KEYWORDS) {
        if (requests >= maxRequests) break;
        for (const page of [1, 2, 5, 10, 20]) {
          if (requests >= maxRequests) break;
          try {
            await ingest(searchUrl(board, kw, page));
          } catch {
            /* 검색 실패는 무시 */
          }
        }
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "수집 실패";
  }

  const posts = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
  if (posts.length === 0 && !error) error = "글을 못 모았습니다.";

  return { posts, error };
}
