import { NextResponse } from "next/server";
import { fetchInvestorFlows } from "@/lib/market/investor-flows";
import {
  fetchMarketStocks,
  kospiOutlook,
  semiOutlook,
  usNasdaqOutlook,
} from "@/lib/market/stocks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/market/stocks — 시세 + 코스피·나스닥·반도체 방향 참고 + 수급 */
export async function GET() {
  try {
    const [quotes, flows] = await Promise.all([
      fetchMarketStocks(),
      fetchInvestorFlows().catch(() => null),
    ]);
    return NextResponse.json({
      quotes,
      outlook: kospiOutlook(quotes),
      usOutlook: usNasdaqOutlook(quotes),
      semiOutlook: semiOutlook(quotes),
      flows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
