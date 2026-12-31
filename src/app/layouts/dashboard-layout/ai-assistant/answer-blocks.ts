// The assistant writes simple Markdown: **bold**, "- " lists and tables.
// It is read into blocks that the template draws, never as HTML, so nothing
// in an answer can run in the page.

export interface AnswerSpan {
  text: string;
  bold: boolean;
}

export type AnswerBlock =
  | { kind: 'text'; spans: AnswerSpan[] }
  | { kind: 'list'; items: AnswerSpan[][] }
  | { kind: 'table'; head: AnswerSpan[][]; rows: AnswerSpan[][][] };

const LIST_ITEM = /^\s*[-*•]\s+/;
const HEADING = /^\s*#{1,6}\s+/;
const TABLE_ROW = /^\s*\|/;
const TABLE_RULE = /^\s*\|[\s:|-]*-[\s:|-]*$/;


export function toAnswerBlocks(answer: string): AnswerBlock[] {

  const lines = answer.split('\n');
  const blocks: AnswerBlock[] = [];

  for (let i = 0; i < lines.length; i++) {

    const line = lines[i];

    if (!line.trim()) {
      continue;
    }

    if (TABLE_ROW.test(line) && TABLE_RULE.test(lines[i + 1] ?? '')) {
      const rows: AnswerSpan[][][] = [];

      // i + 1 is the |---|---| line
      for (i += 2; TABLE_ROW.test(lines[i] ?? ''); i++) {
        rows.push(toCells(lines[i]));
      }
      i--;

      blocks.push({ kind: 'table', head: toCells(line), rows });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const item = toSpans(line.replace(LIST_ITEM, ''));
      const last = blocks.at(-1);

      if (last?.kind === 'list') {
        last.items.push(item);
      } else {
        blocks.push({ kind: 'list', items: [item] });
      }
      continue;
    }

    blocks.push({
      kind: 'text',
      spans: HEADING.test(line)
        ? [{ text: line.replace(HEADING, '').replaceAll('**', ''), bold: true }]
        : toSpans(line)
    });
  }

  return blocks;
}


function toCells(row: string): AnswerSpan[][] {
  return row.trim().replace(/^\||\|$/g, '').split('|').map(cell => toSpans(cell.trim()));
}

// "**" opens and closes the bold text. One that is never closed is dropped.
function toSpans(text: string): AnswerSpan[] {
  const parts = text.split('**');

  return parts
    .map((part, i) => ({ text: part, bold: i % 2 === 1 && i < parts.length - 1 }))
    .filter(span => span.text);
}
