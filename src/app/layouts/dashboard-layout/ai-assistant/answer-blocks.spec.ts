import { toAnswerBlocks } from './answer-blocks';

describe('toAnswerBlocks', () => {

  it('reads bold text, and drops a ** that is never closed', () => {
    expect(toAnswerBlocks('في **الصف الأول** أ')).toEqual([{
      kind: 'text',
      spans: [
        { text: 'في ', bold: false },
        { text: 'الصف الأول', bold: true },
        { text: ' أ', bold: false }
      ]
    }]);
    expect(toAnswerBlocks('a **b')).toEqual([{
      kind: 'text',
      spans: [{ text: 'a ', bold: false }, { text: 'b', bold: false }]
    }]);
  });

  it('puts the lines of one list together', () => {
    const blocks = toAnswerBlocks('Absent:\n\n- Sara\n- Omar\n\nDone');

    expect(blocks.map(block => block.kind)).toEqual(['text', 'list', 'text']);
    expect(blocks[1]).toEqual({
      kind: 'list',
      items: [[{ text: 'Sara', bold: false }], [{ text: 'Omar', bold: false }]]
    });
  });

  it('reads a table, and the text right after it', () => {
    const blocks = toAnswerBlocks('| Name | Total |\n|---|---:|\n| Sara | **90** |\nEnd');

    expect(blocks).toEqual([
      {
        kind: 'table',
        head: [[{ text: 'Name', bold: false }], [{ text: 'Total', bold: false }]],
        rows: [[[{ text: 'Sara', bold: false }], [{ text: '90', bold: true }]]]
      },
      { kind: 'text', spans: [{ text: 'End', bold: false }] }
    ]);
  });

  it('keeps HTML as plain text', () => {
    expect(toAnswerBlocks('<img src=x onerror=alert(1)>')).toEqual([
      { kind: 'text', spans: [{ text: '<img src=x onerror=alert(1)>', bold: false }] }
    ]);
  });
});
