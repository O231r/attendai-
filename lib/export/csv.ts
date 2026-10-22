/**
 * CSV export (FR-9.4, FR-5.10).
 *
 * Excel opens UTF-8 CSV correctly when it starts with a BOM, and
 * Arabic survives intact — unlike a naive ASCII export. The BOM is
 * added by `downloadCsv`, not here, so the pure function stays
 * byte-exact and testable.
 *
 * Cells starting with =, +, @, tab or CR are prefixed with an
 * apostrophe. Excel would otherwise treat a value like `=HYPERLINK`
 * from a user-supplied name as a formula and execute it. A leading
 * minus is only neutralised when the value is not a number, so
 * negative amounts still export as numbers.
 */
export type CsvValue = string | number | null | undefined;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  let text = String(value);

  const formulaLike =
    /^[=+@\t\r]/.test(text) ||
    (text.startsWith('-') && Number.isNaN(Number(text)));
  if (formulaLike) text = `'${text}`;

  if (/[",\r\n]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(rows: CsvValue[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/** Builds a CSV document from a header row plus data rows. */
export function tableCsv(headers: string[], rows: CsvValue[][]): string {
  return toCsv([headers, ...rows]);
}
