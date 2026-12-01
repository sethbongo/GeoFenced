const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapes one CSV cell.
 * - Neutralises spreadsheet formula injection by prefixing risky leading characters with an apostrophe.
 * - Quotes values containing commas, quotes or line breaks (RFC 4180).
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  // UTF-8 BOM so spreadsheet applications detect special characters (e.g. ñ) correctly.
  return String.fromCharCode(0xfeff) + `${lines.join('\r\n')}\r\n`;
}
