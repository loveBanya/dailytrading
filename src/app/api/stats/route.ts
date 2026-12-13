import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase/client";
import {
  computeDailyPnl,
  computeHourlyStats,
  computeMonthlyStats,
  computeOverallStats,
} from "@/lib/stats/compute";
import {
  filterByExitDay,
  kstDayStartIso,
  shiftIsoDate,
} from "@/lib/stats/range";
import type { Trade } from "@/lib/exchanges/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readDay(value: string | null): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("날짜는 YYYY-MM-DD 형식이어야 합니다.");
  }
  return value;
}

async function fetchAllTrades(
  from: string | null,
  to: string | null
): Promise<Trade[]> {
  const supabase = createSupabaseAdmin();
  const pageSize = 1000;
  const all: Trade[] = [];

  for (let fromIdx = 0; ; fromIdx += pageSize) {
    let query = supabase
      .from("trades")
      .select("*")
      .order("exit_time", { ascending: false })
      .range(fromIdx, fromIdx + pageSize - 1);

    // DB에서 대략 자르고, 최종은 청산일(KST)로 한 번 더 필터
    if (from) query = query.gte("exit_time", kstDayStartIso(from));
    if (to) query = query.lt("exit_time", kstDayStartIso(shiftIsoDate(to, 1)));

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const chunk = (data ?? []) as Trade[];
    all.push(...chunk);
    if (chunk.length < pageSize) break;
  }

  return filterByExitDay(all, from, to);
}

/** GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD — 청산일(KST) 구간 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const from = readDay(searchParams.get("from"));
    const to = readDay(searchParams.get("to"));

    const trades = await fetchAllTrades(from, to);
    return NextResponse.json({
      overall: computeOverallStats(trades),
      monthly: computeMonthlyStats(trades),
      daily: computeDailyPnl(trades),
      hourly: computeHourlyStats(trades),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
