/**
 * Browser download helpers for exports.
 *
 * Kept separate from the CSV builders so the builders remain pure
 * and testable in Node. The BOM is what makes Excel read Arabic as
 * UTF-8 instead of mojibake.
 */
function downloadBlob(filename: string, blob: Blob): void {
  if (typeof window === 'undefined') return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the URL
  // is revoked; revoking immediately cancels it in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(filename: string, csv: string): void {
  downloadBlob(
    filename,
    new Blob([`\uFEFF${csv}`], {
      type: 'text/csv;charset=utf-8;',
    })
  );
}

/** Download the Local Mode database as a JSON backup. */
export function downloadJson(filename: string, json: string): void {
  downloadBlob(
    filename,
    new Blob([json], { type: 'application/json;charset=utf-8;' })
  );
}

/** A safe file stem: no slashes, no spaces that confuse some mail clients. */
export function safeFilename(parts: (string | number)[]): string {
  return parts
    .map((p) =>
      String(p)
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, '-')
    )
    .filter(Boolean)
    .join('_');
}
