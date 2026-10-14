// Scans components/app for `t('key')` calls and verifies each
// key exists in messages/<locale>.json under the namespace the
// file declared via useTranslations('ns').
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const en = JSON.parse(readFileSync('messages/en.json', 'utf8'));
const ar = JSON.parse(readFileSync('messages/ar.json', 'utf8'));

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (/\.(tsx?)$/.test(entry.name)) yield p;
  }
}

const files = [...walk('app'), ...walk('components'), ...walk('lib')];
const missing = [];

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  // namespace(s) declared in this file
  const namespaces = [...src.matchAll(/useTranslations\(\s*'([^']+)'\s*\)/g)].map(
    (m) => m[1]
  );
  if (namespaces.length === 0) continue;
  // translation variable names: t, tc, td, tf, tt, th, tp...
  const calls = [
    ...src.matchAll(/\b([a-z]{1,2})\(\s*'([a-zA-Z0-9_]+)'\s*\)/g),
  ].filter(([, fn]) => /^(t|t[a-z])$/.test(fn));
  for (const [, , key] of calls) {
    // try each namespace declared in the file
    const found = namespaces.some((ns) => {
      const bucket = en[ns];
      return bucket && Object.prototype.hasOwnProperty.call(bucket, key);
    });
    if (!found) missing.push(`${file}: ${key} (ns: ${namespaces.join(',')})`);
  }
}

const uniq = [...new Set(missing)];
console.log(uniq.length ? uniq.join('\n') : 'all literal keys resolve');
console.log(`\nchecked ${files.length} files, ${uniq.length} unresolved`);

// Verify the two catalogs stay structurally identical
function keys(o, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') out.push(...keys(v, p));
    else out.push(p);
  }
  return out;
}
const enK = new Set(keys(en));
const arK = new Set(keys(ar));
console.log('only in en:', [...enK].filter((k) => !arK.has(k)).join(', ') || '(none)');
console.log('only in ar:', [...arK].filter((k) => !enK.has(k)).join(', ') || '(none)');