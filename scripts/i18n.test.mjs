import assert from 'node:assert/strict';
import test from 'node:test';
import { collect, read, translated } from './i18n.mjs';

const { all, client } = collect();
const marks = (text) => [...text.matchAll(/\{\w+\}|<\/?\w+>/g)].map(([mark]) => mark).sort();

test('sentences used in the browser are listed (run node scripts/i18n.mjs after changing texts)', () => {
  assert.deepEqual(read('client-keys'), client);
});

for (const language of translated) {
  test(`${language} translates every sentence and keeps its values and links`, () => {
    const dictionary = read(language);
    assert.deepEqual(all.filter((key) => !Object.hasOwn(dictionary, key)), [], 'missing');
    assert.deepEqual(Object.keys(dictionary).filter((key) => !all.includes(key)), [], 'no longer used');
    for (const [key, text] of Object.entries(dictionary)) {
      assert.ok(text.trim(), `empty: ${key}`);
      assert.deepEqual(marks(text), marks(key), key);
    }
  });
}
