import { describe, expect, it } from 'vitest';
import { csvCell, tableCsv, toCsv } from '@/lib/export/csv';

describe('CSV cells', () => {
  it('leaves plain values alone', () => {
    expect(csvCell('Ahmed')).toBe('Ahmed');
    expect(csvCell(1234.5)).toBe('1234.5');
    expect(csvCell(-50)).toBe('-50');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('quotes values containing a comma, quote or newline', () => {
    expect(csvCell('Saleh, Ahmed')).toBe('"Saleh, Ahmed"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
  });

  it('keeps Arabic intact', () => {
    expect(csvCell('أحمد صالح')).toBe('أحمد صالح');
  });

  it('neutralises formula injection from user-supplied text', () => {
    // Excel would otherwise evaluate these as formulas.
    expect(csvCell('=HYPERLINK("http://evil")')).toBe(
      `"'=HYPERLINK(""http://evil"")"`
    );
    expect(csvCell('+1+1')).toBe("'+1+1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd')).toBe("'\tcmd");
  });

  it('still exports a negative amount as a number, not text', () => {
    expect(csvCell(-123.45)).toBe('-123.45');
    // A lone dash is text, not a number, so it is neutralised.
    expect(csvCell('-')).toBe("'-");
  });

  it('does not neutralise a name with an apostrophe', () => {
    expect(csvCell("O'Brien")).toBe("O'Brien");
  });
});

describe('CSV documents', () => {
  it('joins rows with CRLF', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d');
  });

  it('puts headers on the first line', () => {
    expect(tableCsv(['Name', 'Net'], [['Ahmed', 100]])).toBe(
      'Name,Net\r\nAhmed,100'
    );
  });

  it('keeps an empty table to just the headers', () => {
    expect(tableCsv(['Name', 'Net'], [])).toBe('Name,Net');
  });
});
