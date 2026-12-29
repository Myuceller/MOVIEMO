import type { BoardDraft, BoardEntry } from "./list-model";

interface ImagePage {
  start: number;
  items: BoardEntry[];
}

export interface SheetSize {
  width: number;
  scale: number;
  fontScale: number;
}

// 기기 픽셀로 캡처하는 동안 큰 비트맵을 한꺼번에 할당하지 않게 분할한다.
// 영화 수를 고정하지 않고 글자 크기와 줄바꿈, 메모가 차지하는 공간을 반영한다.
export function filmImagePages(draft: BoardDraft, size: SheetSize) {
  const textScale = Math.max(1, size.fontScale);
  const contentWidth = size.width - 32;
  const textWidth = contentWidth - 78;
  const imageHeight = 7200 / size.scale;
  function lineCount(text: string, width: number, fontSize: number) {
    if (!text) return 0;
    const characters = Math.max(1, Math.floor(width / (fontSize * textScale)));
    return text.split("\n").reduce((count, line) => count + Math.max(1, Math.ceil(line.length / characters)), 0);
  }
  const headingHeight = 100 + textScale * (
    28 * lineCount(draft.title, contentWidth, 20) + 20 * lineCount(draft.description, contentWidth, 14) + 50
  );
  const pages: ImagePage[] = [];
  let current: ImagePage = { start: 0, items: [] };
  let height = headingHeight;
  draft.items.forEach((item, index) => {
    const titleLines = Math.min(4, lineCount(item.movie.title, textWidth, 15));
    const noteLines = lineCount(item.note, textWidth, 14);
    const textHeight = textScale * (24 + 21 * titleLines + 20 * noteLines);
    const rowHeight = Math.max(99, textHeight) + 16;
    if (current.items.length && height + rowHeight > imageHeight) {
      pages.push(current);
      current = { start: index, items: [] };
      height = headingHeight;
    }
    current.items.push(item);
    height += rowHeight;
  });
  pages.push(current);
  return pages;
}
