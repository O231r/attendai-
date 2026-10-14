#!/usr/bin/env node
/**
 * Section 8 regression greps (run via `npm run check:orphans`).
 *
 * - bug #2: no inline `onclick=` string-built handlers
 * - bug #3: SUPABASE_SERVICE_ROLE_KEY only in server files
 * - bug #8: no legacy FIN_* orphaned handler calls
 * - bug #10: no <iframe> app embedding
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['app', 'components', 'lib'];
let failures = 0;

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') yield* walk(p);
    } else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
      yield p;
    }
  }
}

const files = [];
for (const root of ROOTS) {
  for (const f of walk(root)) files.push(f);
}

for (const file of files) {
  const content = readFileSync(file, 'utf8');
  const normalized = file.replaceAll('\\', '/');

  if (/onclick\s*=/.test(content)) {
    console.error(`[bug #2] inline onclick handler: ${file}`);
    failures++;
  }
  if (/<iframe[\s>]/.test(content)) {
    console.error(`[bug #10] iframe embed: ${file}`);
    failures++;
  }
  if (/\bFIN_[a-zA-Z]+\s*\(/.test(content)) {
    console.error(`[bug #8] legacy FIN_ handler call: ${file}`);
    failures++;
  }
  if (
    /SUPABASE_SERVICE_ROLE_KEY/.test(content) &&
    (normalized.startsWith('components/') ||
      normalized.includes('/[locale]/'))
  ) {
    console.error(
      `[bug #3] service role key in client-reachable file: ${file}`
    );
    failures++;
  }
}

if (failures > 0) {
  console.error(`\n${failures} regression check(s) FAILED.`);
  process.exit(1);
}
console.log(`Orphan/dead-code checks passed (${files.length} files scanned).`);
