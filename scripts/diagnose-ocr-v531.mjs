import sharp from "sharp";
import Tesseract from "tesseract.js";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const { createWorker, OEM, PSM } = Tesseract;

async function detectSkew(input) {

    const { data, info } = await sharp(input)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({
            width: 700,
            height: 700,
            fit: "inside",
            withoutEnlargement: true
        })
        .grayscale()
        .normalize()
        .raw()
        .toBuffer({ resolveWithObject: true });

    const width = info.width;
    const height = info.height;
    const channels = info.channels;

    const histogram = new Uint32Array(256);

    for (let i = 0; i < width * height; i++) {
        histogram[data[i * channels]]++;
    }

    const total = width * height;

    let sum = 0;

    for (let i = 0; i < 256; i++) {
        sum += i * histogram[i];
    }

    let backgroundWeight = 0;
    let backgroundSum = 0;
    let bestVariance = -1;
    let threshold = 128;

    // Otsu thresholding.
    for (let i = 0; i < 256; i++) {

        backgroundWeight += histogram[i];

        if (!backgroundWeight) continue;

        const foregroundWeight =
            total - backgroundWeight;

        if (!foregroundWeight) break;

        backgroundSum += i * histogram[i];

        const meanBackground =
            backgroundSum / backgroundWeight;

        const meanForeground =
            (sum - backgroundSum) /
            foregroundWeight;

        const variance =
            backgroundWeight *
            foregroundWeight *
            (meanBackground - meanForeground) ** 2;

        if (variance > bestVariance) {
            bestVariance = variance;
            threshold = i;
        }
    }

    const points = [];

    const marginX = Math.floor(width * 0.04);
    const marginY = Math.floor(height * 0.04);

    for (
        let y = marginY;
        y < height - marginY;
        y += 2
    ) {

        for (
            let x = marginX;
            x < width - marginX;
            x += 2
        ) {

            const value =
                data[(y * width + x) * channels];

            if (value <= Math.min(threshold, 210)) {
                points.push([x - width / 2, y - height / 2]);
            }
        }
    }

    if (points.length < 80) {
        return {
            angle: 0,
            gain: 0,
            points: points.length
        };
    }

    function projectionScore(angle) {

        const radians = angle * Math.PI / 180;

        const sine = Math.sin(radians);
        const cosine = Math.cos(radians);

        const span = Math.ceil(
            Math.hypot(width, height)
        ) + 4;

        const projection = new Float64Array(span);

        const offset = span / 2;

        for (const [x, y] of points) {

            const position =
                y * cosine +
                x * sine +
                offset;

            const lower = Math.floor(position);

            const fraction = position - lower;

            if (lower >= 0 && lower + 1 < span) {
                projection[lower] += 1 - fraction;
                projection[lower + 1] += fraction;
            }
        }

        let score = 0;

        for (const value of projection) {
            score += value * value;
        }

        return score;
    }

    const zeroScore = projectionScore(0);

    let bestAngle = 0;
    let bestScore = zeroScore;

    // Coarse search: -15 to +15 degrees.
    for (let angle = -15; angle <= 15; angle++) {

        const score = projectionScore(angle);

        if (score > bestScore) {
            bestScore = score;
            bestAngle = angle;
        }
    }

    // Fine search around the coarse optimum.
    const coarse = bestAngle;

    for (let step = -5; step <= 5; step++) {

        const angle = coarse + step * 0.2;

        if (Math.abs(angle) > 15) continue;

        const score = projectionScore(angle);

        if (score > bestScore) {
            bestScore = score;
            bestAngle = angle;
        }
    }

    const gain =
        (bestScore - zeroScore) /
        Math.max(1, zeroScore);

    // Avoid unnecessary rotations.
    if (gain < 0.06 || Math.abs(bestAngle) < 0.6) {
        bestAngle = 0;
    }

    return {
        angle: Number(bestAngle.toFixed(2)),
        gain: Number(gain.toFixed(4)),
        points: points.length
    };
}

async function adaptivePrepare(input) {

    // Separate stages avoid Sharp rotation-order ambiguity.
    const oriented = await sharp(input)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({
            width: 2400,
            height: 2400,
            fit: "inside",
            withoutEnlargement: true
        })
        .png()
        .toBuffer();

    const skew = await detectSkew(oriented);

    let corrected = oriented;

    if (Math.abs(skew.angle) >= 0.6) {

        corrected = await sharp(oriented)
            .rotate(skew.angle, {
                background: "#ffffff"
            })
            .png()
            .toBuffer();
    }

    const meta = await sharp(corrected).metadata();

    const longest = Math.max(
        meta.width || 1,
        meta.height || 1
    );

    // Upscale only smaller images.
    const target = Math.min(
        2400,
        Math.max(1400, longest)
    );

    const clean = await sharp(corrected)
        .resize({
            width: target,
            height: target,
            fit: "inside",
            kernel: sharp.kernel.lanczos3
        })
        .grayscale()
        .png()
        .toBuffer();

    const normalized = await sharp(clean)
        .normalize()
        .png()
        .toBuffer();

    return {
        clean,
        normalized,
        corrected,
        skew,
        originalLongest: longest,
        target
    };
}

function recognitionQuality(data) {

    const text = String(data.text ?? "").trim();

    const chars = Array.from(text);

    const useful = chars.filter(
        char => /[\p{L}\p{N}]/u.test(char)
    ).length;

    const confidence =
        Number.isFinite(data.confidence)
            ? Math.max(0, Math.min(100, data.confidence))
            : 0;

    if (!useful) return -1000;

    const density = useful / Math.max(1, chars.length);

    // No expected drug names or ground truth are used.
    return confidence
        + Math.min(35, 7 * Math.log2(useful + 1))
        + 15 * density;
}

async function adaptiveRecognize(input, worker) {

    const prepared = await adaptivePrepare(input);

    const candidates = [];

    const prepDone = performance.now();

    async function recognizeCandidate(
        name,
        image,
        psm
    ) {

        await worker.setParameters({
            tessedit_pageseg_mode: psm
        });

        const { data } = await worker.recognize(image);

        candidates.push({
            name,
            data,
            quality: recognitionQuality(data)
        });
    }

    try {

        // Preserve image contrast before trying normalization.
        await recognizeCandidate(
            "DESKEW_GRAY",
            prepared.clean,
            PSM.AUTO
        );

        const first = candidates[0].data;

        const firstText =
            String(first.text ?? "").trim();

        // Fallback if recognition is weak.
        if (
            firstText.length < 30 ||
            (first.confidence ?? 0) < 88
        ) {

            await recognizeCandidate(
                "DESKEW_NORMALIZED",
                prepared.normalized,
                PSM.AUTO
            );
        }

        let best = candidates.reduce(
            (a, b) => a.quality >= b.quality ? a : b
        );

        if (
            String(best.data.text ?? "").trim().length < 30 ||
            (best.data.confidence ?? 0) < 80
        ) {

            await recognizeCandidate(
                "DESKEW_SPARSE",
                prepared.clean,
                PSM.SPARSE_TEXT
            );

            await recognizeCandidate(
                "DESKEW_BLOCK",
                prepared.normalized,
                PSM.SINGLE_BLOCK
            );
        }

        // Compare against the original where quality is uncertain.
        if (
            prepared.skew.angle !== 0 ||
            prepared.originalLongest < 1000 ||
            (first.confidence ?? 0) < 88
        ) {

            await recognizeCandidate(
                "RAW_FALLBACK",
                input,
                PSM.AUTO
            );
        }

        best = candidates.reduce(
            (a, b) => a.quality >= b.quality ? a : b
        );

        return {
            data: best.data,
            prepDone,
            details: {
                selected: best.name,
                angle: prepared.skew.angle,
                projectionGain: prepared.skew.gain,
                targetSize: prepared.target,
                attempts: candidates.length,
                candidates: candidates.map(c => ({
                    method: c.name,
                    confidence: c.data.confidence,
                    score: c.quality,
                    textLength:
                        String(c.data.text ?? "").length
                }))
            }
        };

    } finally {

        await worker.setParameters({
            tessedit_pageseg_mode: PSM.AUTO
        });
    }
}



const cachePath = path.resolve("data/ocr-cache");

const output = path.resolve(
    "data/evaluation/results/ocr_v531_" +
    new Date().toISOString().replace(/[:.]/g, "-")
);

await mkdir(cachePath, { recursive: true });
await mkdir(output, { recursive: true });

const svg = `
<svg xmlns="http://www.w3.org/2000/svg"
     width="1500" height="850">
    <rect width="100%" height="100%" fill="white"/>
    <g font-family="Arial, sans-serif"
       font-size="56" fill="black">
        <text x="60" y="100">SYNTHETIC OCR TEST</text>
        <text x="60" y="260">1. Paracetamol 500 mg</text>
        <text x="60" y="400">2. Ibuprofen 200 mg</text>
    </g>
</svg>`;

const image = await sharp(Buffer.from(svg))
    .rotate(7, { background: "#ffffff" })
    .png()
    .toBuffer();

await writeFile(
    path.join(output, "smoke_rotated.png"),
    image
);

let worker;

function improvedScore(data) {

    const text = String(data.text ?? "").trim();

    const chars = Array.from(text);

    const useful = chars.filter(
        c => /[\p{L}\p{N}]/u.test(c)
    ).length;

    if (!useful) return -1000;

    const confidence = Math.max(
        0,
        Math.min(100, Number(data.confidence) || 0)
    );

    const density =
        useful / Math.max(1, chars.length);

    return confidence
        + Math.min(70, 12 * Math.log2(useful + 1))
        + 15 * density;
}

try {

    worker = await createWorker(
        "vie+eng",
        OEM.LSTM_ONLY,
        {
            cachePath,
            logger: () => {}
        }
    );

    const prepared = await adaptivePrepare(image);

    console.log("\n========== SKEW DETECTION ==========");

    console.log(JSON.stringify(prepared.skew, null, 2));

    await writeFile(
        path.join(output, "deskew_gray.png"),
        prepared.clean
    );

    await writeFile(
        path.join(output, "deskew_normalized.png"),
        prepared.normalized
    );

    const methods = [
        {
            name: "RAW_AUTO",
            image,
            psm: PSM.AUTO
        },
        {
            name: "DESKEW_GRAY_AUTO",
            image: prepared.clean,
            psm: PSM.AUTO
        },
        {
            name: "DESKEW_GRAY_BLOCK",
            image: prepared.clean,
            psm: PSM.SINGLE_BLOCK
        },
        {
            name: "DESKEW_GRAY_SPARSE",
            image: prepared.clean,
            psm: PSM.SPARSE_TEXT
        },
        {
            name: "DESKEW_NORMALIZED_AUTO",
            image: prepared.normalized,
            psm: PSM.AUTO
        },
        {
            name: "DESKEW_NORMALIZED_BLOCK",
            image: prepared.normalized,
            psm: PSM.SINGLE_BLOCK
        },
        {
            name: "DESKEW_NORMALIZED_SPARSE",
            image: prepared.normalized,
            psm: PSM.SPARSE_TEXT
        }
    ];

    const results = [];

    for (const method of methods) {

        await worker.setParameters({
            tessedit_pageseg_mode: method.psm
        });

        const started = performance.now();

        const { data } = await worker.recognize(
            method.image
        );

        const text = String(data.text ?? "").trim();

        const row = {
            method: method.name,
            confidence: data.confidence,
            score: improvedScore(data),
            processingMs: Math.round(
                performance.now() - started
            ),
            textLength: text.length,
            text
        };

        results.push(row);

        console.log(
            "\n========== " + row.method + " =========="
        );

        console.log("Confidence:", row.confidence);
        console.log("Score:", row.score);
        console.log("Text length:", row.textLength);
        console.log("Time:", row.processingMs, "ms");

        console.log("OCR TEXT:");
        console.log(text || "[EMPTY]");
    }

    // Candidate selection does not use expected drug names.
    const best = [...results].sort(
        (a, b) => b.score - a.score
    )[0];

    console.log("\n========== SELECTED RESULT ==========");

    console.log(JSON.stringify(best, null, 2));

    // Expected names are used only for final evaluation.
    const evaluation = {
        paracetamol: /Paracetamol/i.test(best.text),
        ibuprofen: /Ibuprofen/i.test(best.text)
    };

    console.log("\n========== FINAL ASSERTIONS ==========");

    console.table([evaluation]);

    await writeFile(
        path.join(output, "diagnostic.json"),
        JSON.stringify({
            skew: prepared.skew,
            candidates: results,
            selected: best,
            evaluation
        }, null, 2),
        "utf8"
    );

    console.log("RESULT DIRECTORY:", output);

    if (evaluation.paracetamol && evaluation.ibuprofen) {

        console.log("V5.3.1 DIAGNOSTIC PASSED");

    } else {

        console.error("V5.3.1 DIAGNOSTIC FAILED");

        process.exitCode = 2;
    }

} catch (error) {

    console.error(
        "DIAGNOSTIC ERROR:",
        error.message
    );

    process.exitCode = 1;

} finally {

    if (worker) {
        await worker.terminate();
    }
}