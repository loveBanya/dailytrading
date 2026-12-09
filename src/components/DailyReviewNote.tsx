"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { sanitizeRichHtml } from "@/lib/utils/rich-body";
import { RichBodyEditor, RichBodyView } from "./RichBodyEditor";

interface DailyReviewComment {
  id: string;
  day_key: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

interface DailyReviewNoteProps {
  day: string;
}

export function DailyReviewNote({ day }: DailyReviewNoteProps) {
  const [body, setBody] = useState("");
  const [draft, setDraft] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [comments, setComments] = useState<DailyReviewComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentBusy, setCommentBusy] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  const loadReview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/daily-review?day=${day}`);
      const data = (await res.json()) as {
        review?: { body?: string; updated_at?: string | null };
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      const next = data.review?.body ?? "";
      setBody(next);
      setDraft(next);
      setUpdatedAt(data.review?.updated_at ?? null);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오기 실패");
    } finally {
      setLoading(false);
    }
  }, [day]);

  const loadComments = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const res = await fetch(`/api/daily-review/comments?day=${day}`);
      const data = (await res.json()) as {
        comments?: DailyReviewComment[];
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      setComments(data.comments ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "답글 불러오기 실패");
    } finally {
      setCommentsLoading(false);
    }
  }, [day]);

  useEffect(() => {
    void loadReview();
    void loadComments();
  }, [loadReview, loadComments]);

  async function saveReview() {
    setSaving(true);
    setError(null);
    try {
      const clean = sanitizeRichHtml(draft);
      const res = await fetch("/api/daily-review", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, body: clean }),
      });
      const data = (await res.json()) as {
        review?: { body?: string; updated_at?: string | null };
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      const next = data.review?.body ?? clean;
      setBody(next);
      setDraft(next);
      setUpdatedAt(data.review?.updated_at ?? null);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장 실패");
    } finally {
      setSaving(false);
    }
  }

  async function postComment(text: string, parentId?: string | null) {
    if (!text.trim()) return;
    setCommentBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/daily-review/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day,
          body: text.trim(),
          parentId: parentId ?? null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
      setNewComment("");
      setReplyTo(null);
      setReplyDraft("");
      await loadComments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "답글 등록 실패");
    } finally {
      setCommentBusy(false);
    }
  }

  async function saveCommentEdit(id: string) {
    if (!editDraft.trim()) return;
    setCommentBusy(true);
    try {
      const res = await fetch("/api/daily-review/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, body: editDraft.trim() }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
      setEditingId(null);
      await loadComments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "수정 실패");
    } finally {
      setCommentBusy(false);
    }
  }

  async function removeComment(id: string) {
    if (!confirm("이 답글을 삭제할까요? (하위 답글도 함께 삭제됩니다)")) return;
    setCommentBusy(true);
    try {
      const res = await fetch("/api/daily-review/comments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
      await loadComments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제 실패");
    } finally {
      setCommentBusy(false);
    }
  }

  const roots = useMemo(
    () => comments.filter((c) => !c.parent_id),
    [comments]
  );
  const repliesOf = useCallback(
    (id: string) => comments.filter((c) => c.parent_id === id),
    [comments]
  );

  const empty = !body.trim();
  const looksHtml = body.includes("<");

  return (
    <div className="rounded-xl border border-emerald-500/20 bg-zinc-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-100">오늘의 복기</h3>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            하루 매매를 한곳에 정리하세요. 이미지 붙여넣기·수정·답글 가능.
          </p>
        </div>
        {!editing && (
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setDraft(body);
              setEditing(true);
            }}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
          >
            {empty ? "작성" : "수정"}
          </button>
        )}
      </div>

      <div className="px-4 py-3">
        {loading ? (
          <p className="text-sm text-zinc-500">불러오는 중…</p>
        ) : editing ? (
          <div className="space-y-3">
            <RichBodyEditor
              value={draft}
              onChange={setDraft}
              minHeight={180}
              onError={setError}
              placeholder={`오늘 잘한 점 / 개선할 점 / 패턴 메모\n스크린샷 붙여넣기도 가능`}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveReview()}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {saving ? "저장 중…" : "저장"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraft(body);
                  setEditing(false);
                  setError(null);
                }}
                className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-50"
              >
                취소
              </button>
            </div>
          </div>
        ) : (
          <div className="min-h-[72px]">
            {empty ? (
              <p className="text-sm text-zinc-600">아직 오늘의 복기가 없습니다.</p>
            ) : looksHtml ? (
              <RichBodyView html={body} />
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">
                {body}
              </p>
            )}
            {updatedAt && (
              <p className="mt-2 text-[11px] text-zinc-600">
                수정 {new Date(updatedAt).toLocaleString("ko-KR")}
              </p>
            )}
          </div>
        )}

        {error && (
          <p className="mt-2 text-xs text-amber-300/80">
            {error}
            {(error.includes("does not exist") ||
              error.includes("schema cache")) &&
              " — Supabase에서 017_daily_reviews.sql 을 실행하세요."}
          </p>
        )}
      </div>

      <div className="border-t border-zinc-800 px-4 py-3">
        <h4 className="mb-3 text-xs font-medium text-zinc-400">
          답글 {comments.length > 0 ? `(${comments.length})` : ""}
        </h4>

        {commentsLoading && (
          <p className="mb-3 text-xs text-zinc-500">답글 불러오는 중…</p>
        )}

        <div className="mb-3 space-y-3">
          {roots.map((c) => (
            <div
              key={c.id}
              className="rounded-md border border-zinc-800/80 bg-zinc-950/30 px-3 py-2.5"
            >
              {editingId === c.id ? (
                <div>
                  <textarea
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    rows={2}
                    className="w-full resize-y rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/50"
                  />
                  <div className="mt-1.5 flex gap-2">
                    <button
                      type="button"
                      disabled={commentBusy}
                      onClick={() => void saveCommentEdit(c.id)}
                      className="text-xs text-emerald-400 hover:text-emerald-300"
                    >
                      저장
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="text-xs text-zinc-500 hover:text-zinc-300"
                    >
                      취소
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
                    {c.body}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
                    <time dateTime={c.created_at}>
                      {new Date(c.created_at).toLocaleString("ko-KR")}
                    </time>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(c.id);
                        setReplyDraft("");
                        setEditingId(null);
                      }}
                      className="hover:text-emerald-400"
                    >
                      답글
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(c.id);
                        setEditDraft(c.body);
                        setReplyTo(null);
                      }}
                      className="hover:text-zinc-300"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeComment(c.id)}
                      className="hover:text-rose-400"
                    >
                      삭제
                    </button>
                  </div>
                </>
              )}

              {repliesOf(c.id).length > 0 && (
                <div className="mt-3 space-y-2 border-l border-zinc-800 pl-3">
                  {repliesOf(c.id).map((r) => (
                    <div key={r.id} className="py-1">
                      {editingId === r.id ? (
                        <div>
                          <textarea
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            rows={2}
                            className="w-full resize-y rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/50"
                          />
                          <div className="mt-1.5 flex gap-2">
                            <button
                              type="button"
                              disabled={commentBusy}
                              onClick={() => void saveCommentEdit(r.id)}
                              className="text-xs text-emerald-400 hover:text-emerald-300"
                            >
                              저장
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="text-xs text-zinc-500 hover:text-zinc-300"
                            >
                              취소
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="whitespace-pre-wrap text-sm text-zinc-300">
                            {r.body}
                          </p>
                          <div className="mt-1 flex gap-3 text-[11px] text-zinc-600">
                            <time dateTime={r.created_at}>
                              {new Date(r.created_at).toLocaleString("ko-KR")}
                            </time>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(r.id);
                                setEditDraft(r.body);
                                setReplyTo(null);
                              }}
                              className="hover:text-zinc-300"
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeComment(r.id)}
                              className="hover:text-rose-400"
                            >
                              삭제
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {replyTo === c.id && (
                <div className="mt-3 rounded border border-zinc-800 bg-zinc-950/60 p-2">
                  <textarea
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    rows={2}
                    placeholder="답글 입력…"
                    className="w-full resize-y rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 outline-none focus:border-emerald-500/50"
                  />
                  <div className="mt-1.5 flex gap-2">
                    <button
                      type="button"
                      disabled={commentBusy || !replyDraft.trim()}
                      onClick={() => void postComment(replyDraft, c.id)}
                      className="text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                    >
                      등록
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="text-xs text-zinc-500 hover:text-zinc-300"
                    >
                      취소
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {!commentsLoading && roots.length === 0 && (
            <p className="text-xs text-zinc-600">아직 답글이 없습니다.</p>
          )}
        </div>

        <div className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            rows={2}
            placeholder="답글 추가…"
            className="w-full resize-y rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-emerald-500/50"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              disabled={commentBusy || !newComment.trim()}
              onClick={() => void postComment(newComment)}
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {commentBusy ? "등록 중…" : "답글 등록"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
