import { promises as fs } from "fs";
import path from "path";
import type { SentimentBoardId, SentimentPost } from "./types";

const ROOT = path.join(process.cwd(), ".data", "sentiment");

function fileFor(board: SentimentBoardId): string {
  return path.join(ROOT, `${board}.json`);
}

export async function loadPosts(
  board: SentimentBoardId
): Promise<SentimentPost[]> {
  try {
    const raw = await fs.readFile(fileFor(board), "utf8");
    const parsed = JSON.parse(raw) as { posts?: SentimentPost[] };
    return Array.isArray(parsed.posts) ? parsed.posts : [];
  } catch {
    return [];
  }
}

export async function savePosts(
  board: SentimentBoardId,
  posts: SentimentPost[]
): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  const trimmed = posts
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 80_000);
  await fs.writeFile(
    fileFor(board),
    JSON.stringify({ updatedAt: Date.now(), posts: trimmed }),
    "utf8"
  );
}

export function mergePosts(
  existing: SentimentPost[],
  incoming: SentimentPost[]
): SentimentPost[] {
  const map = new Map<string, SentimentPost>();
  for (const p of existing) map.set(p.id, p);
  for (const p of incoming) map.set(p.id, p);
  return [...map.values()].sort((a, b) => b.createdAt - a.createdAt);
}
