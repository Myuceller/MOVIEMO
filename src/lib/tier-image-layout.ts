/** Sizes for the tier list image: how wide the name column is and how big posters and names can be. */

export const POSTER_GAP = 8;
export const NAME_PADDING_X = 14;
export const ROW_BORDER = 2;
const ROW_PADDING = 8;
const NAME_LINE_HEIGHT = 1.25;
const MIN_POSTER_WIDTH = 24;
const MAX_EMPTY_ROW_HEIGHT = 70;
const FILMS_INSET = 10;

export interface TierImageRow {
  name: string;
  movieCount: number;
}

export interface TierImageRowLayout {
  nameLines: string[];
  height: number;
}

export interface TierImageLayout {
  rankWidth: number;
  nameSize: number;
  posterWidth: number;
  postersPerLine: number;
  rows: TierImageRowLayout[];
  height: number;
}

type MeasureText = (text: string, fontSize: number) => number;

/** Breaks between words; a word wider than the line is broken between characters. */
export function wrapText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && measure(line + character) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Names like S or A get a narrow column with large letters; written names get a wider one. */
function chooseRankWidth(rows: TierImageRow[]) {
  if (rows.every(row => row.name.length <= 2)) return 124;
  return rows.length > 10 ? 300 : 240;
}

function chooseNameSize(posterWidth: number, hasShortNames: boolean) {
  const size = Math.round(posterWidth * (hasShortNames ? 0.55 : 0.36));
  return Math.max(17, Math.min(hasShortNames ? 48 : 34, size));
}

function layoutAt(rows: TierImageRow[], contentWidth: number, posterWidth: number, measure: MeasureText): TierImageLayout {
  const rankWidth = chooseRankWidth(rows);
  const nameSize = chooseNameSize(posterWidth, rankWidth === 124);
  const filmsWidth = contentWidth - rankWidth - FILMS_INSET;
  const postersPerLine = Math.floor((filmsWidth + POSTER_GAP) / (posterWidth + POSTER_GAP));
  const rowLayouts = rows.map(({ name, movieCount }) => {
    const nameLines = wrapText(name, rankWidth - NAME_PADDING_X * 2, text => measure(text, nameSize));
    const nameHeight = nameLines.length * nameSize * NAME_LINE_HEIGHT + 12;
    const posterLines = Math.ceil(movieCount / postersPerLine);
    const filmsHeight = posterLines
      ? posterLines * posterWidth * 1.5 + (posterLines - 1) * POSTER_GAP + ROW_PADDING * 2
      : Math.min(MAX_EMPTY_ROW_HEIGHT, posterWidth);
    return { nameLines, height: Math.ceil(Math.max(nameHeight, filmsHeight)) + ROW_BORDER };
  });
  const height = rowLayouts.reduce((sum, row) => sum + row.height, 0);
  return { rankWidth, nameSize, posterWidth, postersPerLine, rows: rowLayouts, height };
}

/**
 * The largest posters that keep every row inside `availableHeight`.
 * When even the smallest do not fit, the layout is taller and the image has to grow so nothing is cut off.
 */
export function layoutTierImage(input: {
  rows: TierImageRow[];
  contentWidth: number;
  availableHeight: number;
  /** How large posters may get when the list has only a few movies. */
  maxPosterWidth: number;
  measure: MeasureText;
}): TierImageLayout {
  const { rows, contentWidth, availableHeight, maxPosterWidth, measure } = input;
  for (let posterWidth = maxPosterWidth; posterWidth > MIN_POSTER_WIDTH; posterWidth--) {
    const layout = layoutAt(rows, contentWidth, posterWidth, measure);
    if (layout.height <= availableHeight) return layout;
  }
  return layoutAt(rows, contentWidth, MIN_POSTER_WIDTH, measure);
}
