import sharp from 'sharp';
import { inspectImage } from '../src/lib/backend/image-quality';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    evaluateImageQuality,
    formatImageQualityReasons
} from '../src/lib/backend/image-quality';

const valid = {
    width: 800,
    height: 1200,
    mean: 150,
    standardDeviation: 30
};

// ==========================================
// V553.1 - Image Quality Boundary Tests
// ==========================================

test('IMG-R01 | Accept minimum dimensions', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 300,
        height: 600
    });

    assert.equal(result.accepted, true);
});

test('IMG-R02 | Accept landscape orientation', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 600,
        height: 300
    });

    assert.equal(result.accepted, true);
});

test('IMG-R03 | Reject short edge below minimum', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 299,
        height: 600
    });

    assert.equal(result.accepted, false);
    assert.ok(result.reasons.includes('IMAGE_TOO_SMALL'));
});

test('IMG-R04 | Reject long edge below minimum', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 300,
        height: 599
    });

    assert.ok(result.reasons.includes('IMAGE_TOO_SMALL'));
});

test('IMG-R05 | Accept maximum pixel count', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 5000,
        height: 5000
    });

    assert.equal(result.accepted, true);
});

test('IMG-R06 | Reject excessive pixel count', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 5001,
        height: 5000
    });

    assert.equal(result.accepted, false);
    assert.ok(result.reasons.includes('IMAGE_TOO_LARGE'));
});

test('IMG-R07 | Accept brightness boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        mean: 20
    });

    assert.equal(result.accepted, true);
});

test('IMG-R08 | Reject below brightness boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        mean: 19.99
    });

    assert.ok(result.reasons.includes('IMAGE_TOO_DARK'));
});

test('IMG-R09 | Accept upper brightness boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        mean: 250,
        standardDeviation: 7
    });

    assert.equal(result.accepted, true);
});

test('IMG-R10 | Reject bright low-contrast image', () => {
    const result = evaluateImageQuality({
        ...valid,
        mean: 250.01,
        standardDeviation: 7
    });

    assert.ok(result.reasons.includes('IMAGE_TOO_BRIGHT'));
});

test('IMG-R11 | Accept contrast boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        standardDeviation: 5
    });

    assert.equal(result.accepted, true);
});

test('IMG-R12 | Reject below contrast boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        standardDeviation: 4.99
    });

    assert.ok(result.reasons.includes('LOW_CONTRAST'));
});

test('IMG-R13 | Reject NaN metrics', () => {
    const result = evaluateImageQuality({
        ...valid,
        mean: NaN
    });

    assert.deepEqual(result.reasons, ['INVALID_IMAGE']);
});

test('IMG-R14 | Reject infinite metrics', () => {
    const result = evaluateImageQuality({
        ...valid,
        standardDeviation: Infinity
    });

    assert.deepEqual(result.reasons, ['INVALID_IMAGE']);
});

test('IMG-R15 | Reject negative deviation', () => {
    const result = evaluateImageQuality({
        ...valid,
        standardDeviation: -1
    });

    assert.deepEqual(result.reasons, ['INVALID_IMAGE']);
});

test('IMG-R16 | Reject fractional dimensions', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 800.5
    });

    assert.deepEqual(result.reasons, ['INVALID_IMAGE']);
});

test('IMG-R17 | Preserve multiple rejection reasons', () => {
    const result = evaluateImageQuality({
        width: 100,
        height: 200,
        mean: 10,
        standardDeviation: 2
    });

    assert.equal(result.accepted, false);

    assert.deepEqual(result.reasons, [
        'IMAGE_TOO_SMALL',
        'IMAGE_TOO_DARK',
        'LOW_CONTRAST'
    ]);
});

test('IMG-R18 | Provide readable Vietnamese message', () => {
    const message = formatImageQualityReasons([
        'IMAGE_TOO_SMALL',
        'IMAGE_TOO_DARK'
    ]);

    assert.ok(message.includes('300'));
    assert.ok(message.includes('600'));
    assert.ok(message.includes('quá tối'));
});

test('IMG-R19 | Do not mutate input metrics', () => {
    const input = { ...valid };
    const original = { ...input };

    evaluateImageQuality(input);

    assert.deepEqual(input, original);
});

test('IMG-R20 | Reject impossible deviation', () => {
    const result = evaluateImageQuality({
        ...valid,
        standardDeviation: 1000
    });

    assert.deepEqual(result.reasons, ['INVALID_IMAGE']);
});
test('IMG-R21 | Reject previous 40MP boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 8000,
        height: 5000
    });

    assert.equal(result.accepted, false);
    assert.ok(result.reasons.includes('IMAGE_TOO_LARGE'));
});

test('IMG-R22 | Accept below 25MP boundary', () => {
    const result = evaluateImageQuality({
        ...valid,
        width: 4999,
        height: 5000
    });

    assert.equal(result.accepted, true);
});
test('IMG-R23 | Oversized image returns correct reason', async () => {
    const image = await sharp({
        create: {
            width: 5001,
            height: 5000,
            channels: 3,
            background: '#ffffff'
        }
    }).png().toBuffer();

    const result = await inspectImage(image);

    assert.equal(result.accepted, false);
    assert.deepEqual(result.reasons, [
        'IMAGE_TOO_LARGE'
    ]);
});

test('IMG-R24 | Invalid binary remains INVALID_IMAGE', async () => {
    const result = await inspectImage(
        Buffer.from('invalid-image-test')
    );

    assert.equal(result.accepted, false);
    assert.deepEqual(result.reasons, [
        'INVALID_IMAGE'
    ]);
});