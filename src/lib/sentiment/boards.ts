import type { SentimentBoardId } from "./types";

export interface BoardDef {
  id: SentimentBoardId;
  label: string;
  kind: "dc";
  /** DC gallery id */
  sourceId: string;
  listUrl: (page: number) => string;
}

export const SENTIMENT_BOARDS: BoardDef[] = [
  {
    id: "us",
    label: "미국주식갤",
    kind: "dc",
    sourceId: "stockus",
    listUrl: (page) =>
      `https://gall.dcinside.com/mgallery/board/lists/?id=stockus&page=${page}`,
  },
  {
    id: "kr",
    label: "국내주식갤",
    kind: "dc",
    sourceId: "krstock",
    listUrl: (page) =>
      `https://gall.dcinside.com/mgallery/board/lists/?id=krstock&page=${page}`,
  },
  {
    id: "chart",
    label: "차트갤",
    kind: "dc",
    sourceId: "chartanalysis",
    listUrl: (page) =>
      `https://gall.dcinside.com/mgallery/board/lists/?id=chartanalysis&page=${page}`,
  },
];

export function boardById(id: string): BoardDef | undefined {
  return SENTIMENT_BOARDS.find((b) => b.id === id);
}
