
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    normalizeOcrConfidence
} from './ocr-confidence.mjs';

const cases = [
    ['CONF-R01', 0, 0],
    ['CONF-R02', 100, 100],
    ['CONF-R03', 95.5, 95.5],
    ['CONF-R04', -1, null],
    ['CONF-R05', 101, null],
    ['CONF-R06', NaN, null],
    ['CONF-R07', Infinity, null],
    ['CONF-R08', -Infinity, null],
    ['CONF-R09', null, null],
    ['CONF-R10', undefined, null],
    ['CONF-R11', '95', null],
    ['CONF-R12', '', null],
    ['CONF-R13', true, null],
    ['CONF-R14', {}, null],
    ['CONF-R15', 0.01, 0.01]
];

for (const [id, input, expected] of cases) {
    test(`${id} | Confidence integrity`, () => {
        assert.equal(
            normalizeOcrConfidence(input),
            expected
        );
    });
}
