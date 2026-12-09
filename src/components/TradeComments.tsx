"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { richBodyIsEmpty, sanitizeRichHtml } from "@/lib/utils/rich-body";
import { RichBodyEditor, RichBodyView } from "./RichBodyEditor";

export interface TradeComment {
  id: string;
  trade_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

interface TradeCommentsProps {
  tradeId: string;
  /** 예전 단일 메모 — 댓글이 없을 때 한 번 옮기는 용도 */
  legacyNotes?: string | null;
  onCountChange?: (count: number) => void;
  /** 등록/수정/삭제 후 — 검색 인덱스 갱신용 */
  onMutated?: () => void;
}

function looksHtml(body: string): boolean {
  return /<[a-z][\s\S]*>/i.test(body);
}

function CommentBody({ body }: { body: string }) {
  if (looksHtml(body)) {
    return <RichBodyView html={body} className="text-zinc-200" />;
  }
  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
      {body}
    </p>
  );
}

export function TradeComments({
  tradeId,
  legacyNotes,
  onCountChange,
  onMutated,
}: TradeCommentsProps) {
  const [comments, setComments] = useState<TradeComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/trades/comments?tradeId=${tradeId}`);
      const data = (await res.json()) as {
        comments?: TradeComment[];
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      let list = data.comments ?? [];

      if (list.length === 0 && legacyNotes?.trim()) {
        const mig = await fetch("/api/trades/comments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tradeId,
            body: legacyNotes.trim(),
          }),
        });
        const migData = (await mig.json()) as {
          comment?: TradeComment;
          error?: string;
        };
        if (!migData.error && migData.comment) {
          list = [migData.comment];
          await fetch("/api/trades", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: tradeId, notes: "" }),
          });
        }
      }

      setComments(list);
      onCountChange?.(list.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "불러오기 실패");
    } finally {
      setLoading(false);
    }
  }, [tradeId, legacyNotes, onCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const roots = useMemo(
    () => comments.filter((c) => !c.parent_id),
    [comments]
  );

  const repliesOf = useCallback(
    (parentId: string) => comments.filter((c) => c.parent_id === parentId),
    [comments]
  );

  async function postComment(raw: string, parentId?: string | null) {
    const body = sanitizeRichHtml(raw);
    if (richBodyIsEmpty(body)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/trades/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tradeId,
          body,
          parentId: parentId ?? null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
      if (parentId) {
        setReplyTo(null);
        setReplyDraft("");
      } else {
        setDraft("");
      }
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "등록 실패");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(id: string) {
    const body = sanitizeRichHtml(editDraft);
    if (richBodyIsEmpty(body)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/trades/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, body }),
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
      setEditingId(null);
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "수정 실패");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("이 코멘트를 삭제할까요? (답글도 함께 삭제됩니다)")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/trades/comments?id=${id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (data.error) throw new Error(data.error);
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제 실패");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-t border-zinc-800 px-5 py-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-medium text-zinc-400">
            복기 코멘트 {comments.length > 0 ? `(${comments.length})` : ""}
          </h3>
          <p className="mt-0.5 text-[11px] text-zinc-600">
            이 매매에 대한 복기. 이미지 붙여넣기·답글·수정 가능.
          </p>
        </div>
      </div>

      {loading && (
        <p className="mb-3 text-xs text-zinc-500">코멘트 불러오는 중…</p>
      )}
      {error && (
        <p className="mb-3 text-xs text-amber-300/80">
          {error}
          {(error.includes("does not exist") ||
            error.includes("schema cache")) &&
            " — Supabase에서 004_trade_comments.sql 을 실행하세요."}
        </p>
      )}

      <div className="mb-4 space-y-3">
        {roots.map((c) => (
          <CommentItem
            key={c.id}
            comment={c}
            replies={repliesOf(c.id)}
            busy={busy}
            replyTo={replyTo}
            replyDraft={replyDraft}
            editingId={editingId}
            editDraft={editDraft}
            onReply={() => {
              setReplyTo(c.id);
              setReplyDraft("");
              setEditingId(null);
            }}
            onCancelReply={() => setReplyTo(null)}
            onReplyDraftChange={setReplyDraft}
            onSubmitReply={() => void postComment(replyDraft, c.id)}
            onEdit={() => {
              setEditingId(c.id);
              setEditDraft(c.body);
              setReplyTo(null);
            }}
            onEditDraftChange={setEditDraft}
            onSaveEdit={() => void saveEdit(c.id)}
            onCancelEdit={() => setEditingId(null)}
            onDelete={() => void remove(c.id)}
            onEditReply={(r) => {
              setEditingId(r.id);
              setEditDraft(r.body);
              setReplyTo(null);
            }}
            onDeleteReply={(id) => void remove(id)}
            onSaveReplyEdit={() => void saveEdit(editingId!)}
            onError={setError}
          />
        ))}

        {!loading && roots.length === 0 && !error && (
          <p className="text-xs text-zinc-600">아직 복기 코멘트가 없습니다.</p>
        )}
      </div>

      <div className="rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
        <RichBodyEditor
          value={draft}
          onChange={setDraft}
          minHeight={100}
          onError={setError}
          placeholder="이 매매 복기… 잘한 점 / 실수 / 다음에 할 것. 이미지는 Ctrl+V 또는 「이미지 넣기」"
        />
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            disabled={busy || richBodyIsEmpty(draft)}
            onClick={() => void postComment(draft)}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? "등록 중…" : "코멘트 등록"}
          </button>
        </div>
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  replies,
  busy,
  replyTo,
  replyDraft,
  editingId,
  editDraft,
  onReply,
  onCancelReply,
  onReplyDraftChange,
  onSubmitReply,
  onEdit,
  onEditDraftChange,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onEditReply,
  onDeleteReply,
  onSaveReplyEdit,
  onError,
}: {
  comment: TradeComment;
  replies: TradeComment[];
  busy: boolean;
  replyTo: string | null;
  replyDraft: string;
  editingId: string | null;
  editDraft: string;
  onReply: () => void;
  onCancelReply: () => void;
  onReplyDraftChange: (v: string) => void;
  onSubmitReply: () => void;
  onEdit: () => void;
  onEditDraftChange: (v: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onDelete: () => void;
  onEditReply: (c: TradeComment) => void;
  onDeleteReply: (id: string) => void;
  onSaveReplyEdit: () => void;
  onError: (msg: string) => void;
}) {
  return (
    <div className="rounded-md border border-zinc-800/80 bg-zinc-950/30 px-3 py-2.5">
      {editingId === comment.id ? (
        <div>
          <RichBodyEditor
            value={editDraft}
            onChange={onEditDraftChange}
            minHeight={100}
            onError={onError}
          />
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              disabled={busy || richBodyIsEmpty(editDraft)}
              onClick={onSaveEdit}
              className="text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
            >
              저장
            </button>
            <button
              type="button"
              onClick={onCancelEdit}
              className="text-xs text-zinc-500 hover:text-zinc-300"
            >
              취소
            </button>
          </div>
        </div>
      ) : (
        <>
          <CommentBody body={comment.body} />
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-zinc-600">
            <time dateTime={comment.created_at}>
              {new Date(comment.created_at).toLocaleString("ko-KR")}
            </time>
            <button
              type="button"
              onClick={onReply}
              className="hover:text-emerald-400"
            >
              답글
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="hover:text-zinc-300"
            >
              수정
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="hover:text-rose-400"
            >
              삭제
            </button>
          </div>
        </>
      )}

      {replies.length > 0 && (
        <div className="mt-3 space-y-2 border-l border-zinc-800 pl-3">
          {replies.map((r) => (
            <div key={r.id} className="py-1">
              {editingId === r.id ? (
                <div>
                  <RichBodyEditor
                    value={editDraft}
                    onChange={onEditDraftChange}
                    minHeight={80}
                    onError={onError}
                  />
                  <div className="mt-1.5 flex gap-2">
                    <button
                      type="button"
                      disabled={busy || richBodyIsEmpty(editDraft)}
                      onClick={onSaveReplyEdit}
                      className="text-xs text-emerald-400 disabled:opacity-50"
                    >
                      저장
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="text-xs text-zinc-500"
                    >
                      취소
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <CommentBody body={r.body} />
                  <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-zinc-600">
                    <time>
                      {new Date(r.created_at).toLocaleString("ko-KR")}
                    </time>
                    <button
                      type="button"
                      onClick={() => onEditReply(r)}
                      className="hover:text-zinc-300"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReply(r.id)}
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

      {replyTo === comment.id && (
        <div className="mt-3 border-l border-emerald-500/30 pl-3">
          <RichBodyEditor
            value={replyDraft}
            onChange={onReplyDraftChange}
            minHeight={80}
            onError={onError}
            placeholder="답글… 이미지도 가능"
          />
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              disabled={busy || richBodyIsEmpty(replyDraft)}
              onClick={onSubmitReply}
              className="rounded bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 disabled:opacity-50"
            >
              답글 등록
            </button>
            <button
              type="button"
              onClick={onCancelReply}
              className="text-xs text-zinc-500 hover:text-zinc-300"
            >
              취소
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
