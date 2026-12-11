/**
 * Test doubles shared by the billing suites (not a test file: `node --test` runs `*.test.mjs`).
 *
 * `fakeDdb` is a small DynamoDB that EVALUATES what the Lambda sends instead of pattern-matching
 * it: condition expressions (comparisons, AND / OR / NOT, parentheses, IN, attribute_exists /
 * attribute_not_exists), SET from a value or from another attribute, REMOVE,
 * `ReturnValuesOnConditionCheckFailure: 'ALL_OLD'`, and a paginated Scan with a filter. The
 * ordering stamp, the refresh throttle and the token mint are all conditions, so a test that
 * passes against this double has exercised the real expressions.
 */
import assert from 'node:assert/strict';

export class GetItemCommand {
  constructor(input) {
    this.kind = 'get';
    this.input = input;
  }
}
export class UpdateItemCommand {
  constructor(input) {
    this.kind = 'update';
    this.input = input;
  }
}
export class ScanCommand {
  constructor(input) {
    this.kind = 'scan';
    this.input = input;
  }
}

const marshalValue = (v) =>
  typeof v === 'number'
    ? { N: String(v) }
    : typeof v === 'boolean'
      ? { BOOL: v }
      : v === null
        ? { NULL: true }
        : { S: String(v) };
export const marshalRow = (row) =>
  row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k, marshalValue(v)]));
const unmarshalValue = (v) =>
  v == null ? undefined : 'N' in v ? Number(v.N) : 'BOOL' in v ? v.BOOL : 'NULL' in v ? null : v.S;

function tokenize(expr) {
  const re = /\s*(\(|\)|,|<>|<=|>=|=|<|>|[#:]?[A-Za-z_][A-Za-z0-9_]*)/y;
  const out = [];
  while (re.lastIndex < expr.length && !/^\s*$/.test(expr.slice(re.lastIndex))) {
    const at = re.lastIndex;
    const m = re.exec(expr);
    if (!m) throw new Error(`fakeDdb: cannot parse "${expr}" at "${expr.slice(at)}"`);
    out.push(m[1]);
  }
  return out;
}

/** Evaluate a DynamoDB condition / filter expression against an unmarshalled row. */
export function evaluate(expr, row, names = {}, values = {}) {
  const t = tokenize(expr);
  let i = 0;
  const peek = () => t[i];
  const take = (want) => {
    const tok = t[i++];
    if (want !== undefined && tok !== want) {
      throw new Error(`fakeDdb: expected "${want}" in "${expr}", got "${tok}"`);
    }
    return tok;
  };
  const nameOf = (tok) => {
    if (!tok.startsWith('#')) return tok;
    assert.ok(tok in names, `fakeDdb: ${tok} has no ExpressionAttributeNames entry`);
    return names[tok];
  };
  const operand = () => {
    const tok = take();
    if (tok.startsWith(':')) {
      assert.ok(tok in values, `fakeDdb: ${tok} has no ExpressionAttributeValues entry`);
      return unmarshalValue(values[tok]);
    }
    return row?.[nameOf(tok)];
  };
  const factor = () => {
    const tok = peek();
    if (tok === 'NOT') {
      take();
      return !factor();
    }
    if (tok === '(') {
      take('(');
      const v = orExpr();
      take(')');
      return v;
    }
    if (tok === 'attribute_exists' || tok === 'attribute_not_exists') {
      take();
      take('(');
      const name = nameOf(take());
      take(')');
      const exists = !!row && Object.hasOwn(row, name);
      return tok === 'attribute_exists' ? exists : !exists;
    }
    const left = operand();
    const op = take();
    if (op === 'IN') {
      take('(');
      const options = [operand()];
      while (peek() === ',') {
        take(',');
        options.push(operand());
      }
      take(')');
      return left !== undefined && options.includes(left);
    }
    const right = operand();
    if (op === '<>') return left !== right;
    if (left === undefined || right === undefined) return false;
    if (op === '=') return left === right;
    if (op === '<') return left < right;
    if (op === '<=') return left <= right;
    if (op === '>') return left > right;
    if (op === '>=') return left >= right;
    throw new Error(`fakeDdb: unknown operator "${op}" in "${expr}"`);
  };
  const andExpr = () => {
    let v = factor();
    while (peek() === 'AND') {
      take();
      const r = factor();
      v = v && r;
    }
    return v;
  };
  function orExpr() {
    let v = andExpr();
    while (peek() === 'OR') {
      take();
      const r = andExpr();
      v = v || r;
    }
    return v;
  }
  const result = orExpr();
  assert.equal(i, t.length, `fakeDdb: trailing tokens in "${expr}"`);
  return result;
}

/** Apply `SET a = :v, b = #c REMOVE #d` to a copy of `row` (right-hand sides read the OLD row). */
function applyUpdate(row, input) {
  const names = input.ExpressionAttributeNames ?? {};
  const values = input.ExpressionAttributeValues ?? {};
  // `SET <clauses>` and/or `REMOVE <names>`, in that order (the only shapes the Lambda writes).
  const expr = input.UpdateExpression.trim();
  const at = expr.indexOf('REMOVE ');
  const setPart = (at === -1 ? expr : expr.slice(0, at)).trim();
  const m = [
    expr,
    setPart.startsWith('SET ') ? setPart.slice(4) : undefined,
    at === -1 ? undefined : expr.slice(at + 7),
  ];
  assert.ok(
    (m[1] || m[2]) && (setPart === '' || m[1] !== undefined),
    `fakeDdb: unsupported UpdateExpression ${input.UpdateExpression}`
  );
  const nameOf = (tok) => (tok.startsWith('#') ? names[tok] : tok);
  const next = { ...row };
  for (const clause of (m[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [lhs, rhs] = clause.split('=').map((s) => s.trim());
    if (rhs.startsWith(':')) {
      assert.ok(rhs in values, `fakeDdb: ${rhs} has no value`);
      next[nameOf(lhs)] = unmarshalValue(values[rhs]);
    } else {
      const from = nameOf(rhs);
      if (!Object.hasOwn(row, from)) {
        const e = new Error(`The provided expression refers to an attribute that does not exist`);
        e.name = 'ValidationException';
        throw e;
      }
      next[nameOf(lhs)] = row[from];
    }
  }
  for (const tok of (m[2] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    delete next[nameOf(tok)];
  }
  return next;
}

/**
 * @param {{ tables?: Record<string, Record<string, object>>, fail?: (cmd) => Error|undefined,
 *   updateThrows?: Error, scanPageSize?: number }} opts  `tables` maps a table name to its rows
 *   keyed by familyId (unmarshalled). `fail` lets a test throw for one command.
 */
export function fakeDdb({ tables = {}, fail, updateThrows = null, scanPageSize = Infinity } = {}) {
  const calls = [];
  const ddb = {
    commands: { GetItemCommand, UpdateItemCommand, ScanCommand },
    async send(cmd) {
      calls.push(cmd);
      const injected = fail?.(cmd);
      if (injected) throw injected;
      const table = (tables[cmd.input.TableName] ??= {});
      if (cmd.kind === 'scan') {
        const ids = Object.keys(table);
        const startId = cmd.input.ExclusiveStartKey?.familyId?.S;
        const from = startId === undefined ? 0 : ids.indexOf(startId) + 1;
        const pageIds = ids.slice(from, from + scanPageSize);
        const more = from + pageIds.length < ids.length;
        const items = pageIds
          .map((id) => table[id])
          .filter(
            (r) =>
              !cmd.input.FilterExpression ||
              evaluate(cmd.input.FilterExpression, r, cmd.input.ExpressionAttributeNames)
          );
        return {
          Items: items.map(marshalRow),
          ...(more ? { LastEvaluatedKey: { familyId: { S: pageIds.at(-1) } } } : {}),
        };
      }
      const id = cmd.input.Key.familyId.S;
      if (cmd.kind === 'get') return { Item: marshalRow(table[id]) };
      if (updateThrows) throw updateThrows;
      assert.match(cmd.input.UpdateExpression, /^SET |^REMOVE /, 'every write is an UpdateItem');
      const before = table[id];
      if (
        cmd.input.ConditionExpression &&
        !evaluate(
          cmd.input.ConditionExpression,
          before,
          cmd.input.ExpressionAttributeNames,
          cmd.input.ExpressionAttributeValues
        )
      ) {
        const e = new Error('The conditional request failed');
        e.name = 'ConditionalCheckFailedException';
        if (cmd.input.ReturnValuesOnConditionCheckFailure === 'ALL_OLD' && before) {
          e.Item = marshalRow(before);
        }
        throw e;
      }
      table[id] = applyUpdate(before ?? { familyId: id }, cmd.input);
      return {};
    },
  };
  return { calls, tables, ddb, updates: () => calls.filter((c) => c.kind === 'update') };
}

const originalFetch = globalThis.fetch;
export const restoreFetch = () => {
  globalThis.fetch = originalFetch;
};

/**
 * A `fetch` double keyed by `'METHOD /path'`. A key matches a path PREFIX, or the exact path when
 * it ends with `$` (`'GET /v1/subscriptions$'` is the list, not a retrieve). A responder returns a
 * 200 JSON body, `{ status, body }` for another status, or an Error to throw.
 */
export function fakeStripe(routes) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    calls.push({
      method: init.method,
      path: u.pathname,
      query: u.search,
      body: init.body,
      headers: init.headers,
    });
    for (const [key, respond] of Object.entries(routes)) {
      const [m, p] = key.split(' ');
      const exact = p.endsWith('$');
      const path = exact ? p.slice(0, -1) : p;
      if (init.method !== m || !(exact ? u.pathname === path : u.pathname.startsWith(path))) {
        continue;
      }
      const r = typeof respond === 'function' ? respond({ url: u, init }) : respond;
      if (r instanceof Error) throw r;
      // `{ status: <number>, body }` is an HTTP envelope; anything else is a 200 JSON body
      // (a subscription object has its own string `status`, hence the typeof check).
      const wrapped = r && typeof r === 'object' && typeof r.status === 'number' && 'body' in r;
      const status = wrapped ? r.status : 200;
      return { ok: status < 300, status, json: async () => (wrapped ? r.body : r) };
    }
    // The session-metadata stamp is a bookkeeping call every checkout makes; fakes that do not
    // care about it get a plain 200.
    if (init.method === 'POST' && /^\/v1\/checkout\/sessions\/cs_/.test(u.pathname)) {
      return { ok: true, status: 200, json: async () => ({ id: 'cs_stamped' }) };
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({ error: { message: `no fake for ${init.method} ${u.pathname}` } }),
    };
  };
  return calls;
}

const customerOf = (s) => (typeof s.customer === 'string' ? s.customer : s.customer?.id);

/**
 * Routes that serve a little Stripe account from `subs` (read on every call, so a test can
 * change it between requests): the list (filtered by `customer` and `created[gte]`) and the
 * retrieve (a 404 for an unknown id). `expanded(sub)` answers a retrieve that asks to expand.
 */
export function subscriptionRoutes(subs, { expanded } = {}) {
  return {
    'GET /v1/subscriptions$': ({ url }) => {
      const customer = url.searchParams.get('customer');
      const gte = url.searchParams.get('created[gte]');
      const data = subs().filter(
        (s) =>
          (!customer || customerOf(s) === customer) &&
          (gte === null || (s.created ?? 0) >= Number(gte))
      );
      return { object: 'list', data, has_more: false };
    },
    'GET /v1/subscriptions/': ({ url }) => {
      const id = decodeURIComponent(url.pathname.split('/').at(-1));
      const sub = subs().find((s) => s.id === id);
      if (!sub) return { status: 404, body: { error: { message: `No such subscription: ${id}` } } };
      return url.search.includes('expand') && expanded ? expanded(sub) : sub;
    },
  };
}
