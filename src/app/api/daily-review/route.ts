import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function dayOk(day: string | null): day is string {
  return !!day && /^\d{4}-\d{2}-\d{2}$/.test(day);
}

/** GET /api/daily-review?day=YYYY-MM-DD */
export async function GET(req: NextRequest) {
  try {
    const day = req.nextUrl.searchParams.get("day");
    if (!dayOk(day)) {
      return NextResponse.json({ error: "day=YYYY-MM-DD 필요" }, { status: 400 });
    }
    const supabase = createSupabaseAdmin();
    const { data, error } = await supabase
      .from("daily_reviews")
      .select("day_key, body, created_at, updated_at")
      .eq("day_key", day)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({
      review: data ?? { day_key: day, body: "", created_at: null, updated_at: null },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** PUT /api/daily-review — { day, body } */
export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as { day?: string; body?: string };
    if (!dayOk(body.day ?? null)) {
      return NextResponse.json({ error: "day=YYYY-MM-DD 필요" }, { status: 400 });
    }
    const html = typeof body.body === "string" ? body.body : "";
    const supabase = createSupabaseAdmin();
    const { data, error } = await supabase
      .from("daily_reviews")
      .upsert(
        {
          day_key: body.day,
          body: html,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "day_key" }
      )
      .select("day_key, body, created_at, updated_at")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ review: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
