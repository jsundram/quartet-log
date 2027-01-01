import { test } from 'node:test';
import assert from 'node:assert/strict';
import { namePattern, findNames } from '../wrapped/engine/tools/privacy.mjs';

const hits = (text, names) => findNames(text, namePattern(names)).map(h => h.match);

test('a full name matches as a phrase, in any case', () => {
    assert.deepEqual(hits('with alice   ARTHUR today', ['Alice Arthur']), ['alice   ARTHUR']);
});

test('a first name alone matches, with its case', () => {
    assert.deepEqual(hits('thanks Bob', ['Bob Bertha']), ['Bob']);
    assert.deepEqual(hits('bob the buoy', ['Bob Bertha']), []);
});

test('a word inside a longer word is not a match', () => {
    assert.deepEqual(hits('Carolina and Carol', ['Carol']), ['Carol']);
    assert.deepEqual(hits('Carolé', ['Carol']), []);
});

test('short words and initials are not matched alone', () => {
    assert.deepEqual(hits('Al and B. went', ['Al', 'B.']), []);
});

test('a marked line is skipped', () => {
    assert.deepEqual(hits('Carol // privacy-scan: ok\nCarol', ['Carol']), ['Carol']);
});

test('no names means no pattern, not a pass', () => {
    assert.equal(namePattern([]), null);
});
