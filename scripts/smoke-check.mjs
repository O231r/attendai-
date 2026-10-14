// Phase 1 smoke check: verifies rendered HTML for both locales.
// Run: node scripts/smoke-check.mjs <htmlFile> <locale>
import { readFileSync } from 'node:fs';

const [, , file, locale] = process.argv;
const html = readFileSync(file, 'utf8');
const messages = JSON.parse(
  readFileSync(`messages/${locale}.json`, 'utf8')
);

const checks = [
  ['auth.welcome', messages.auth.welcome],
  ['auth.demoEmployee', messages.auth.demoEmployee],
  ['auth.demoManager', messages.auth.demoManager],
  ['auth.demoSection', messages.auth.demoSection],
  ['auth.email', messages.auth.email],
];

let failed = 0;
for (const [key, text] of checks) {
  const found = html.includes(text);
  if (!found) failed++;
  console.log(`${found ? 'FOUND  ' : 'MISSING'}  ${key}`);
}

const dir = /<html[^>]*\sdir="([a-z]+)"/.exec(html)?.[1];
const expectedDir = locale === 'ar' ? 'rtl' : 'ltr';
const dirOk = dir === expectedDir;
if (!dirOk) failed++;
console.log(`${dirOk ? 'FOUND  ' : 'MISSING'}  dir=${dir} (expected ${expectedDir})`);

const leaked = /"[a-z]+\.[a-zA-Z.]+"\s*[,}\]]/.test(
  html.replace(/<script[\s\S]*?<\/script>/g, '')
);
if (leaked) {
  console.log('WARN    raw translation keys present in markup');
}

console.log(failed === 0 ? `\nOK  ${locale}` : `\nFAILED  ${locale} (${failed})`);
process.exit(failed === 0 ? 0 : 1);