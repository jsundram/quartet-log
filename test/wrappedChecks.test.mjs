import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedShare, thumbDistance, isWaived, CHANGED } from '../wrapped/engine/tools/check.mjs';

const rgba = (...px) => Uint8ClampedArray.from(px.flatMap(p => [...p, 255]));

test('a pixel counts as changed only past the threshold, on any channel', () => {
    const bg = rgba([100, 100, 100], [100, 100, 100], [100, 100, 100], [100, 100, 100]);
    const frame = rgba([100 + CHANGED + 1, 100, 100], [100, 100 - CHANGED, 100], [100, 100, 100], [0, 0, 0]);
    assert.equal(changedShare(frame, bg), 0.5);
});

test('thumb distance is the mean difference per channel', () => {
    assert.equal(thumbDistance(rgba([0, 0, 0], [10, 10, 10]), rgba([3, 3, 3], [10, 10, 10])), 1.5);
});

test('a waiver covers a slide, and a pair only when both are named', () => {
    const waive = { frame0: ['pieces'], lookalike: ['pieces', 'gaps'] };
    assert.equal(isWaived(waive, 'frame0', 'pieces'), true);
    assert.equal(isWaived(waive, 'frame0', 'title'), false);
    assert.equal(isWaived(waive, 'lookalike', 'pieces,gaps'), true);
    assert.equal(isWaived(waive, 'lookalike', 'pieces,title'), false);
    assert.equal(isWaived(undefined, 'frame0', 'pieces'), false);
});
