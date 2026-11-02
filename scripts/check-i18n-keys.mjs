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

/** `useTranslations('finance.ledger')` reads the nested object, not a
 *  top-level key — resolving it as `en[ns]` would call every nested
 *  namespace a false positive and hide the real misses inside it. */
function bucketFor(catalog, ns) {
  return ns.split('.').reduce((node, part) => {
    return node && typeof node === 'object' ? node[part] : undefined;
  }, catalog);
}

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  // Bind each translation variable to ITS OWN namespace:
  // `const td = useTranslations('dashboard')` means td('x') looks up
  // dashboard.x, even when the file also declares another namespace.
  // Checking against "any namespace in the file" hides real bugs.
  const varNs = new Map();
  for (const m of src.matchAll(
    /(?:const|let)\s+([a-z]{1,2})\s*=\s*useTranslations\(\s*'([^']+)'\s*\)/g
  )) {
    varNs.set(m[1], m[2]);
  }
  if (varNs.size === 0) continue;

  const calls = [
    ...src.matchAll(/\b([a-z]{1,2})\(\s*'([a-zA-Z0-9_]+)'\s*\)/g),
  ].filter(([, fn]) => varNs.has(fn));
  for (const [, fn, key] of calls) {
    const ns = varNs.get(fn);
    const bucket = bucketFor(en, ns);
    if (!bucket || !Object.prototype.hasOwnProperty.call(bucket, key)) {
      missing.push(`${file}: ${fn}('${key}') -> ${ns}.${key} is missing`);
    }
  }
}

const uniq = [...new Set(missing)];
console.log(uniq.length ? uniq.join('\n') : 'all literal keys resolve');
console.log(`\nchecked ${files.length} files, ${uniq.length} unresolved`);

// Dynamic lookups like t(`type.${x}`) are only valid when the
// namespace really has a nested object under that prefix — flat
// catalogs render raw keys at runtime.
const dynProblems = [];
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  if (!/useTranslations\(/.test(src)) continue;

  const varNs = new Map();
  for (const m of src.matchAll(
    /(?:const|let)\s+([a-z]{1,2})\s*=\s*useTranslations\(\s*'([^']+)'\s*\)/g
  )) {
    varNs.set(m[1], m[2]);
  }

  for (const m of src.matchAll(/\b([a-z]{1,2})\(\s*`([a-zA-Z0-9_]+)\.\$\{/g)) {
    const [, fn, prefix] = m;
    const ns = varNs.get(fn);
    if (!ns) continue;
    const bucket = bucketFor(en, ns);
    if (!bucket) continue;
    const nestedValue = bucket[prefix];
    if (
      !nestedValue ||
      typeof nestedValue !== 'object' ||
      Array.isArray(nestedValue)
    ) {
      dynProblems.push(
        `${file}: ${fn}(\`${prefix}.\${...}\`) — ${ns}.${prefix} is not a nested object`
      );
    }
  }
}
const dynUniq = [...new Set(dynProblems)];
console.log(
  dynUniq.length
    ? `\nDYNAMIC LOOKUP PROBLEMS:\n${dynUniq.join('\n')}`
    : 'dynamic lookups valid'
);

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
const onlyEn = [...enK].filter((k) => !arK.has(k));
const onlyAr = [...arK].filter((k) => !enK.has(k));
console.log('only in en:', onlyEn.join(', ') || '(none)');
console.log('only in ar:', onlyAr.join(', ') || '(none)');

// Values, not only keys: a cp1256 write once turned ~180 Arabic strings
// into literal '?????' and this script still passed, because parity is
// structural. This is the guard that catches that class of corruption.
function values(o, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') out.push(...values(v, p));
    else out.push([p, v]);
  }
  return out;
}
const corrupted = [];
for (const [file, doc] of [
  ['en.json', en],
  ['ar.json', ar],
]) {
  for (const [key, value] of values(doc)) {
    if (typeof value !== 'string' || !value) continue;
    if (/^\s*[?\s]+$/.test(value) || value.includes('\uFFFD') || /\?{3}/.test(value)) {
      corrupted.push(`${file}: ${key} = ${JSON.stringify(value)}`);
    }
  }
}
console.log(
  corrupted.length
    ? `\nCORRUPTED VALUES:\n${corrupted.join('\n')}`
    : 'catalog values intact'
);

if (
  uniq.length ||
  dynUniq.length ||
  onlyEn.length ||
  onlyAr.length ||
  corrupted.length
) {
  console.error('\ni18n check FAILED');
  process.exit(1);
}
console.log('\ni18n OK');