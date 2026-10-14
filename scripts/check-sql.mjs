// Verifies that every table.column referenced in the functions/RLS
// migrations actually exists in 001_schema.sql. Guards against the
// class of bug where a query references a column the table lacks.
import { readFileSync } from 'node:fs';

const schema = readFileSync('supabase/migrations/001_schema.sql', 'utf8');
const fns = readFileSync('supabase/migrations/002_functions.sql', 'utf8');
const rls = readFileSync('supabase/migrations/003_rls.sql', 'utf8');

// Parse table -> column set from CREATE TABLE blocks
const tables = new Map();
for (const m of schema.matchAll(
  /create table if not exists (\w+) \(([\s\S]*?)\n\);/g
)) {
  const [, name, body] = m;
  const cols = new Set(['*']);
  for (const line of body.split('\n')) {
    const c = /^\s{2}(\w+)\s/.exec(line);
    if (c) cols.add(c[1]);
  }
  tables.set(name, cols);
}
console.log(
  'tables:',
  [...tables.keys()].join(', ')
);

// alias -> table from "from <table> <alias>" / "into v_x <table>"
const problems = [];
const seen = new Set();

// qualified refs: <table>.<column>
for (const m of fns.matchAll(/\b(\w+)\.(\w+)\b/g)) {
  const [, tbl, col] = m;
  if (!tables.has(tbl)) continue;
  if (!tables.get(tbl).has(col)) {
    problems.push(`002: ${tbl}.${col} does not exist`);
  }
}

// alias-qualified refs inside the function bodies
const aliasRe = /\b(?:from|into|update)\s+(\w+)\s+(\w+)\b/g;
const aliases = new Map();
for (const m of fns.matchAll(aliasRe)) {
  const [, tbl, alias] = m;
  if (tables.has(tbl)) aliases.set(alias, tbl);
}
for (const m of fns.matchAll(/\b(\w+)\.(\w+)\b/g)) {
  const [, alias, col] = m;
  const tbl = aliases.get(alias);
  if (!tbl) continue;
  if (!tables.get(tbl).has(col)) {
    problems.push(`002: ${alias}.${col} → ${tbl}.${col} does not exist`);
  }
}

// ORDER BY / column refs on single-table selects (no alias)
// e.g. "from branches ... order by created_at"
for (const m of fns.matchAll(
  /from\s+(\w+)\s+where[\s\S]{0,120}?order by\s+(\w+)/gi
)) {
  const [, tbl, col] = m;
  if (tables.has(tbl) && !tables.get(tbl).has(col)) {
    problems.push(`002: ${tbl} ... order by ${col} does not exist`);
  }
}

// RLS policies reference columns too
for (const m of rls.matchAll(/on\s+(\w+)\s+for\s+(\w+)[\s\S]{0,200}?using\s*\(([\s\S]*?)\)/gi)) {
  const [, tbl, , expr] = m;
  if (!tables.has(tbl)) continue;
  for (const c of expr.matchAll(/(\w+)\.(\w+)/g)) {
    if (c[1] === tbl && !tables.get(tbl).has(c[2])) {
      problems.push(`003: ${tbl}.${c[2]} does not exist (policy)`);
    }
  }
}

const uniq = [...new Set(problems)].filter(
  (p) => !seen.has(p) && seen.add(p)
);
if (uniq.length) {
  console.log('\nCOLUMN PROBLEMS:');
  console.log(uniq.join('\n'));
  process.exitCode = 1;
} else {
  console.log('\nall referenced columns exist');
}