// Run the real TypeScript outbox with native storage and HTTP adapters replaced.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const source = readFileSync(require.resolve('../src/utils/offline.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
} }).outputText;

class ApiError extends Error {
  constructor(status) { super(String(status)); this.status = status; }
}

function launch(storage, post) {
  const deps = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-secure-store': {
      getItemAsync: async k => storage.get(k) ?? null,
      setItemAsync: async (k, v) => storage.set(k, v),
      deleteItemAsync: async k => storage.delete(k),
    },
    'expo-crypto': { randomUUID },
    './api': { api: { post }, ApiError }
  };
  const mod = {};
  new Function('exports', 'require', compiled)(mod, name => deps[name]);
  return mod;
}

for (const status of [401, 408, 429, 503]) {
  test('survives restart and resends once for the original user after ' + status, async () => {
    const store = new Map();
    const offline = launch(store, async () => { throw new ApiError(status); });
    const body = { amount: 12, description: 'चहा '.repeat(180) };
    assert.equal(await offline.saveExpense('A', body), 'queued');
    const [saved] = await offline.pendingExpenses('A');
    const calls = [];
    const restored = launch(store, async (url, value) => calls.push(value));
    await restored.syncExpenses('B');
    assert.deepEqual(calls, []);
    await Promise.all([restored.syncExpenses('A'), restored.syncExpenses('A')]);
    assert.deepEqual(calls, [{...body, expected_user_id: 'A', operation_id: saved.id}]);
    assert.deepEqual(await restored.pendingExpenses('A'), []);
  });
}

test('conflicts await review and a discard clears only that operation', async () => {
  const storage = new Map();
  let count = 0;
  const app = launch(storage, async () => { count++; throw new ApiError(409); });
  await assert.rejects(app.saveExpense('A', {amount: 3}), ApiError);
  const [row] = await app.syncExpenses('A');
  assert.equal(row.state, 'conflict');
  assert.equal(count, 1);
  await app.discardExpense('A', row.id);
  assert.deepEqual(await app.pendingExpenses('A'), []);
});

test('interrupted secure storage write preserves previous generation', async () => {
  const store = new Map();
  const app = launch(store, async () => { throw new Error('offline'); });
  await app.saveExpense('A', {amount: 3});
  const previous = await app.pendingExpenses('A');
  const set = store.set.bind(store);
  store.set = (k, v) => {
    if (k.endsWith('.1')) throw new Error('storage full');
    set(k,v);
  };
  await assert.rejects(app.saveExpense('A',{amount:2,description:'x'.repeat(900)}), /storage full/);
  assert.deepEqual(await app.pendingExpenses('A'), previous);
});
