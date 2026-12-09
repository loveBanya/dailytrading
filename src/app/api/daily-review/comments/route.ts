import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface DailyReviewComment {
  id: string;
  day_key: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

function dayOk(day: string | null): day is string {
  return !!day && /^\d{4}-\d{2}-\d{2}$/.test(day);
}

async function ensureReview(day: string) {
  const supabase = createSupabaseAdmin();
  await supabase.from("daily_reviews").upsert(
    { day_key: day, body: "" },
    { onConflict: "day_key", ignoreDuplicates: true }
  );
}

/** GET /api/daily-review/comments?day=YYYY-MM-DD */
export async function GET(req: NextRequest) {
  try {
    const day = req.nextUrl.searchParams.get("day");
    if (!dayOk(day)) {
      return NextResponse.json({ error: "day=YYYY-MM-DD 필요" }, { status: 400 });
    }
    const supabase = createSupabaseAdmin();
    const { data, error } = await supabase
      .from("daily_review_comments")
      .select("*")
      .eq("day_key", day)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({
      comments: (data ?? []) as DailyReviewComment[],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** POST — { day, body, parentId? } */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      day?: string;
      body?: string;
      parentId?: string | null;
    };
    if (!dayOk(body.day ?? null) || !body.body?.trim()) {
      return NextResponse.json(
        { error: "day, body가 필요합니다" },
        { status: 400 }
      );
    }
    await ensureReview(body.day!);
    const supabase = createSupabaseAdmin();
    const { data, error } = await supabase
      .from("daily_review_comments")
      .insert({
        day_key: body.day,
        body: body.body.trim(),
        parent_id: body.parentId ?? null,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ comment: data as DailyReviewComment });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** PATCH — { id, body } */
export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as { id?: string; body?: string };
    if (!body.id || !body.body?.trim()) {
      return NextResponse.json(
        { error: "id, body가 필요합니다" },
        { status: 400 }
      );
    }
    const supabase = createSupabaseAdmin();
    const { data, error } = await supabase
      .from("daily_review_comments")
      .update({
        body: body.body.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ comment: data as DailyReviewComment });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** DELETE — { id } */
export async function DELETE(req: NextRequest) {
  try {
    const body = (await req.json()) as { id?: string };
    if (!body.id) {
      return NextResponse.json({ error: "id가 필요합니다" }, { status: 400 });
    }
    const supabase = createSupabaseAdmin();
    const { error } = await supabase
      .from("daily_review_comments")
      .delete()
      .eq("id", body.id);

    if (error) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
