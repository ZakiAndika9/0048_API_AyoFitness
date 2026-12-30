import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/unused';
const { pool } = await import('../src/db/pool.js');
const members = await import('../src/services/memberService.js');
const { default: router } = await import('../src/routes/members.routes.js');

test('member list exposes permanent code and searches code name email phone using parameters', async t => {
  t.mock.method(pool, 'query', async (sql, values) => {
    assert.ok(sql.includes('member_code ILIKE'));
    assert.ok(sql.includes('phone ILIKE'));
    assert.ok(sql.includes('full_name ILIKE'));
    assert.ok(sql.includes('email ILIKE'));
    assert.equal(values[1], '%AF-000001%');
    if (sql.includes('COUNT')) return { rows: [{ total: 2 }] };
    return { rows: [
      { id: 'uuid1', full_name: 'Nama Sama', member_code: 'AF-000001', email: 'one@example.test', role: 'member' },
      { id: 'uuid2', full_name: 'Nama Sama', member_code: 'AF-000002', email: 'two@example.test', role: 'member' }
    ] };
  });
  const result = await members.listMembers({ q: 'AF-000001', page: 1, limit: 20 });
  assert.equal(result.items[0].member_code, 'AF-000001');
  assert.notEqual(result.items[0].member_code, result.items[1].member_code);
});
test('admin cannot supply member_code to create or update', () => {
  for (const method of ['post', 'put']) {
    const route = router.stack.find(({ route }) => route?.methods[method] && route.path === (method === 'post' ? '/' : '/:id')).route;
    const validate = route.stack[method === 'post' ? 2 : 3].handle;
    let status;
    validate({ body: { name: 'Nama Sama', ...(method === 'post' ? { email: 'x@example.test', password: 'Password123' } : {}), member_code: 'AF-999999' } },
      { status(code) { status = code; return this; }, json() {} }, () => assert.fail('Identity injection accepted'));
    assert.equal(status, 400);
  }
});
test('migration defines noncycling sequence permanent ledger and immutable identity without truncation', () => {
  const sql = readFileSync(new URL('../database/migrations/008_member_code.sql', import.meta.url), 'utf8');
  assert.match(sql, /AS BIGINT START WITH 1 INCREMENT BY 1 NO CYCLE/);
  assert.match(sql, /greatest\(6, length\(n::text\)\)/);
  assert.match(sql, /ORDER BY created_at, id/);
  assert.match(sql, /users_member_code_key UNIQUE/);
  assert.match(sql, /NEW.member_code IS DISTINCT FROM OLD.member_code/);
  assert.match(sql, /ON CONFLICT \(member_code\) DO NOTHING/);
  assert.match(sql, /role = 'admin' AND member_code IS NULL/);
});
test.after(async () => pool.end());
