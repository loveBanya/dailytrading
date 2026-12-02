import { NextRequest, NextResponse } from "next/server";
import { SENTIMENT_BOARDS, boardById } from "@/lib/sentiment/boards";
import { buildBoardResult } from "@/lib/sentiment/candles";
import { crawlBoardPages } from "@/lib/sentiment/crawl";
import {
  fetchMarketCompare,
  sentimentToPctSeries,
} from "@/lib/sentiment/marketCompare";
import { computeSignalQuality } from "@/lib/sentiment/signal";
import { loadPosts, mergePosts, savePosts } from "@/lib/sentiment/store";
import type { BoardSentimentResult, SentimentBoardId } from "@/lib/sentiment/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const boardId = (sp.get("board") ?? "us") as SentimentBoardId;
    const refresh = ["1", "true"].includes(sp.get("refresh") ?? "");
    const deep = ["1", "true"].includes(sp.get("deep") ?? "");
    const pages = Math.min(
      deep ? 120 : 100,
      Math.max(1, Number(sp.get("pages") ?? (deep ? 80 : refresh ? 40 : 12)) || 12)
    );

    const board = boardById(boardId);
    if (!board) {
      return NextResponse.json({ error: "unknown board" }, { status: 400 });
    }

    let posts = await loadPosts(board.id);
    let error: string | undefined;

    if (refresh || deep || posts.length < 80) {
      const crawled = await crawlBoardPages(board, pages, undefined, {
        deep,
        targetDays: deep ? 24 : 5,
      });
      if (crawled.error) error = crawled.error;
      if (crawled.posts.length > 0) {
        posts = mergePosts(posts, crawled.posts);
        await savePosts(board.id, posts);
      }
    }

    const note = deep
      ? `디시 ${board.sourceId} 과거 점프·키워드 검색 포함 · 키워드 감정 사전.`
      : `디시 ${board.sourceId} 제목 수집 · 키워드 감정 사전(기쁨/슬픔/분노). KoT5 아님.`;

    const result: BoardSentimentResult = buildBoardResult(
      board,
      posts,
      note,
      error
    );

    const joy = result.candles.joy;
    const anger = result.candles.anger;
    const moodCandles = joy.map((j, i) => ({
      time: j.time,
      close: Math.max(0, j.close - (anger[i]?.close ?? 0)),
    }));
    const times = joy.map((c) => c.time);
    const marketRaw = await fetchMarketCompare(times).catch(() => null);
    const market = marketRaw
      ? {
          btc: marketRaw.btc,
          kospi: marketRaw.kospi,
          nasdaq: marketRaw.nasdaq,
          mood: sentimentToPctSeries(moodCandles),
          btcLastPct: marketRaw.btcLastPct,
          kospiLastPct: marketRaw.kospiLastPct,
          nasdaqLastPct: marketRaw.nasdaqLastPct,
          btcPrice: marketRaw.btcPrice,
          kospiPrice: marketRaw.kospiPrice,
          nasdaqPrice: marketRaw.nasdaqPrice,
        }
      : undefined;

    const signal =
      market && joy.length > 0
        ? computeSignalQuality(
            joy,
            anger,
            market.btc,
            market.kospi,
            market.nasdaq
          )
        : null;

    return NextResponse.json({
      ...result,
      market,
      signal: signal ?? undefined,
      boards: SENTIMENT_BOARDS.map((b) => ({ id: b.id, label: b.label })),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "sentiment failed" },
      { status: 500 }
    );
  }
}
