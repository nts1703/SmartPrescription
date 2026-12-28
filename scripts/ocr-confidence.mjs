
/**
 * V553 - OCR Confidence Integrity.
 * Preserve valid engine confidence.
 * Invalid or missing confidence remains unknown.
 */
export function normalizeOcrConfidence(value) {
    if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 100
    ) {
        return null;
    }

    return value;
}
