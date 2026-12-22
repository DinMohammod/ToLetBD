/* global __dirname, console, process */
/**
 * Lists UI text that has no Bangla yet: msg('...') texts in the client, route titles, shared label
 * tables and validation messages, server error messages and notification texts.
 * Run with: npm run i18n:check  (exits with 1 when something is missing)
 */
const fs = require('fs'),
  path = require('path');
const ROOT = path.resolve(__dirname, '..');
const req = require('module').createRequire(path.join(ROOT, 'package.json'));
const acorn = req('acorn');
const Parser = acorn.Parser.extend(req('acorn-jsx')());
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? e.name === 'node_modules' || e.name === 'dist'
          ? []
          : walk(path.join(d, e.name))
        : /\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name)
          ? [path.join(d, e.name).replace(/\\/g, '/')]
          : [],
    );
const out = new Map(); // phrase -> source
const add = (p, src) => {
  if (typeof p === 'string' && /[A-Za-z]{2}/.test(p) && !out.has(p)) out.set(p, src);
};
const nameOf = (e, i) =>
  e.type === 'Identifier'
    ? e.name
    : e.type === 'MemberExpression' && !e.computed
      ? e.property.name
      : `value${i || ''}`;
const tplText = (node) => {
  let s = '';
  const used = {};
  node.quasis.forEach((q, i) => {
    s += q.value.cooked;
    if (i < node.expressions.length) {
      let n = nameOf(node.expressions[i], i);
      if (used[n]) n = n + i;
      used[n] = 1;
      s += `{${n}}`;
    }
  });
  return s;
};
const strOf = (n) =>
  n && n.type === 'Literal' && typeof n.value === 'string'
    ? n.value
    : n && n.type === 'TemplateLiteral'
      ? tplText(n)
      : null;
function visit(node, cb, parent) {
  if (!node || typeof node.type !== 'string') return;
  cb(node, parent);
  for (const k of Object.keys(node)) {
    if (k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && visit(c, cb, node));
    else if (v && typeof v.type === 'string') visit(v, cb, node);
  }
}
const parse = (f) => {
  try {
    return Parser.parse(fs.readFileSync(f, 'utf8'), {
      ecmaVersion: 'latest',
      sourceType: 'module',
    });
  } catch (e) {
    console.error('parse', f, e.message);
    return null;
  }
};
const calleeName = (n) =>
  n.callee.type === 'Identifier'
    ? n.callee.name
    : n.callee.type === 'MemberExpression' && !n.callee.computed
      ? n.callee.property.name
      : '';

// 1. client msg('...')
for (const f of walk(`${ROOT}/client/src`)) {
  const ast = parse(f);
  if (!ast) continue;
  visit(ast, (n) => {
    if (n.type === 'CallExpression' && calleeName(n) === 'msg') {
      const s = strOf(n.arguments[0]);
      if (s) add(s, 'client');
    }
  });
}
// 2. router literal titles
for (const m of fs
  .readFileSync(`${ROOT}/client/src/router.jsx`, 'utf8')
  .matchAll(/title: '([^']+)'/g))
  if (!m[1].startsWith('meta.')) add(m[1], 'router');
// 3+4. shared: label tables (English-only) and zod messages
const ENG_TABLES = [
  'COMPLAINT_REASON_LABELS',
  'COMPLAINT_STATUS_LABELS',
  'VERIFICATION_LEVEL_LABELS',
  'OWNERSHIP_DOC_LABELS',
  'REVENUE_SOURCE_LABELS',
  'PACK_STATUS_LABELS',
  'POSTER_TYPE_LABELS',
  'VERIFICATION_TIER_LABELS',
  'LIVENESS_PROMPTS',
];
const MSG_FNS = new Set([
  'min',
  'max',
  'length',
  'regex',
  'email',
  'url',
  'refine',
  'superRefine',
  'nonempty',
  'int',
  'positive',
  'nonnegative',
  'gte',
  'lte',
  'gt',
  'lt',
  'startsWith',
  'endsWith',
  'includes',
  'datetime',
  'date',
  'multipleOf',
  'finite',
  'array',
  'string',
  'number',
  'boolean',
  'enum',
]);
const ERR_FNS = new Set([
  'badRequest',
  'forbidden',
  'notFound',
  'conflict',
  'tooManyRequests',
  'unauthenticated',
  'AppError',
  'seekerOnly',
  'smsUnavailable',
]);
for (const dir of ['shared/src', 'server/src'])
  for (const f of walk(`${ROOT}/${dir}`)) {
    const ast = parse(f);
    if (!ast) continue;
    visit(ast, (n) => {
      if (n.type === 'VariableDeclarator' && ENG_TABLES.includes(n.id.name))
        visit(n.init, (x, p) => {
          if (p && p.type === 'Property' && p.value === x) {
            const s = strOf(x);
            if (s) add(s, 'shared-label');
          }
        });
      if (n.type === 'CallExpression') {
        const c = calleeName(n);
        if (MSG_FNS.has(c))
          n.arguments.forEach((a) => {
            const s = strOf(a);
            if (s && /\s/.test(s)) add(s, 'zod');
          });
        if (ERR_FNS.has(c) || n.type === 'NewExpression')
          n.arguments.forEach((a) => {
            const s = strOf(a);
            if (s && /\s/.test(s) && /^[A-Z]/.test(s)) add(s, 'server');
          });
        if (c === 'createNotification')
          visit(n.arguments[0], (x, p) => {
            if (
              p &&
              p.type === 'Property' &&
              ['title', 'message'].includes(p.key.name) &&
              p.value === x
            ) {
              const s = strOf(x);
              if (s) add(s, 'notification');
            }
          });
        if (c === 'addIssue')
          visit(n.arguments[0], (x, p) => {
            if (p && p.type === 'Property' && p.key.name === 'message') {
              const s = strOf(x);
              if (s) add(s, 'zod');
            }
          });
      }
      if (n.type === 'NewExpression' && n.callee.name === 'AppError')
        n.arguments.forEach((a) => {
          const s = strOf(a);
          if (s && /\s/.test(s) && /^[A-Z]/.test(s)) add(s, 'server');
        });
      if (
        n.type === 'Property' &&
        !n.computed &&
        ['message', 'error'].includes(n.key.name ?? n.key.value)
      ) {
        const s = strOf(n.value);
        if (s && /\s/.test(s) && /^[A-Z]/.test(s) && dir === 'shared/src') add(s, 'zod');
      }
    });
  }
// notification titles built from maps (VISIT_NOTICE) and status messages
for (const f of [
  `${ROOT}/server/src/modules/visits/visit.service.js`,
  `${ROOT}/server/src/modules/trust/complaintReview.service.js`,
]) {
  const ast = parse(f);
  visit(ast, (n) => {
    if (n.type === 'Property' && ['title', 'text'].includes(n.key.name)) {
      const v = n.value.type === 'ArrowFunctionExpression' ? n.value.body : n.value;
      const s = strOf(v);
      if (s) add(s, 'notification');
    }
  });
}
// Developer-only messages that are never shown to people.
const IGNORE = [/^must be /, /^Route not found/, /^Missing tran_id$/, /^\{\w+\}\{\w+\}$/];
const bn = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'client/src/i18n/locales/bn.phrases.json'), 'utf8'),
);
const missing = [...out.entries()].filter(([p]) => !(p in bn) && !IGNORE.some((r) => r.test(p)));
if (missing.length) {
  console.log(
    `${missing.length} phrase(s) have no Bangla in client/src/i18n/locales/bn.phrases.json:`,
  );
  for (const [p, s] of missing) console.log(`  [${s}] ${p}`);
  process.exit(1);
}
console.log(`All ${out.size} phrases have Bangla.`);
