import sharp from "sharp";
import Tesseract from "tesseract.js";
import path from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const { createWorker, OEM, PSM } = Tesseract;

const root = path.resolve("data/evaluation/ocr");

const output = path.resolve(
    "data/evaluation/results",
    "ocr_v534_" + new Date().toISOString().replace(/[:.]/g, "-")
);

const cachePath = path.resolve("data/ocr-cache");

await mkdir(output, { recursive: true });
await mkdir(cachePath, { recursive: true });

const manifest = JSON.parse(
    await readFile(
        path.join(root, "manifest.json"),
        "utf8"
    )
);

const normalize = text => String(text)
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();

const normalizeName = text =>
    normalize(text).toLowerCase();

function distance(a, b) {

    let previous = Array.from(
        { length: b.length + 1 },
        (_, i) => i
    );

    for (let i = 1; i <= a.length; i++) {

        const current = [i];

        for (let j = 1; j <= b.length; j++) {

            const cost =
                a[i - 1] === b[j - 1] ? 0 : 1;

            current[j] = Math.min(
                previous[j] + 1,
                current[j - 1] + 1,
                previous[j - 1] + cost
            );
        }

        previous = current;
    }

    return previous[b.length];
}

function words(text) {
    return normalize(text).split(/\s+/).filter(Boolean);
}

function evaluate(reference, prediction, expectedNames) {

    const ref = normalize(reference);
    const pred = normalize(prediction);

    const refChars = Array.from(ref);
    const predChars = Array.from(pred);

    const refWords = words(ref);
    const predWords = words(pred);

    const charErrors = distance(refChars, predChars);
    const wordErrors = distance(refWords, predWords);

    const predictedLines = prediction
        .split(/\r?\n/)
        .map(normalizeName);

    const foundNames = expectedNames.filter(name => {

        const target = normalizeName(name);

        return predictedLines.some(line => {

            const escaped = target.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const pattern = new RegExp(
                "(?:^|[^\\p{L}\\p{N}])" +
                escaped +
                "(?:$|[^\\p{L}\\p{N}])",
                "u"
            );

            return pattern.test(line);
        });
    });

    return {

        charErrors,
        referenceChars: refChars.length,

        wordErrors,
        referenceWords: refWords.length,

        cer: charErrors / Math.max(1, refChars.length),

        wer: wordErrors / Math.max(1, refWords.length),

        expectedDrugCount: expectedNames.length,

        correctDrugCount: foundNames.length,

        drugNameRecall:
            foundNames.length /
            Math.max(1, expectedNames.length),

        foundNames,

        missedNames: expectedNames.filter(
            name => !foundNames.includes(name)
        )
    };
}

async function preprocess(input) {

    const options = {
        limitInputPixels: 25000000,
        failOn: "error"
    };

    const preview = await sharp(input, options)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({
            width: 2400,
            height: 2400,
            fit: "inside",
            withoutEnlargement: true
        })
        .jpeg({ quality: 90 })
        .toBuffer();

    return sharp(preview)
        .grayscale()
        .normalize()
        .png()
        .toBuffer();
}


// =====================================================
// SMARTPRESCRIPTION OCR V5.2
// Automatic deskew and adaptive recognition
// =====================================================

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
    const recognitionCache = new Map();
    let recognitionCalls = 0;
    let cacheHits = 0;

    const prepDone = performance.now();

    async function tryCandidate(
        name,
        image,
        psm,
        angle = 0
    ) {

        // Cache only identical Buffer objects and PSM within this image.
        let byPsm = recognitionCache.get(image);
        if (!byPsm) {
            byPsm = new Map();
            recognitionCache.set(image, byPsm);
        }
        let data;
        if (byPsm.has(psm)) {
            data = byPsm.get(psm);
            cacheHits++;
        } else {
            await worker.setParameters({ tessedit_pageseg_mode: psm });
            ({ data } = await worker.recognize(image));
            byPsm.set(psm, data);
            recognitionCalls++;
        }

        const text = String(data.text ?? "").trim();

        const useful = Array.from(text).filter(
            c => /[\p{L}\p{N}]/u.test(c)
        ).length;

        const confidence = Math.max(
            0,
            Math.min(100, Number(data.confidence) || 0)
        );

        const density =
            useful / Math.max(1, text.length);

        const score = useful === 0
            ? -1000
            : confidence
                + Math.min(
                    70,
                    12 * Math.log2(useful + 1)
                )
                + 15 * density;

        const candidate = {
            name,
            data,
            angle,
            useful,
            confidence,
            quality: score
        };

        candidates.push(candidate);

        return candidate;
    }

    function getBest() {

        return candidates.reduce(
            (a, b) =>
                a.quality >= b.quality ? a : b
        );
    }

    async function rotateCandidate(angle) {

        const oriented = await sharp(input)
            .rotate()
            .flatten({
                background: "#ffffff"
            })
            .png()
            .toBuffer();

        const rotated = await sharp(oriented)
            .rotate(angle, {
                background: "#ffffff"
            })
            .png()
            .toBuffer();

        return sharp(rotated)
            .resize({
                width: 2400,
                height: 2400,
                fit: "inside",
                withoutEnlargement: true
            })
            .grayscale()
            .png()
            .toBuffer();
    }

    try {

        const first = await tryCandidate(
            "DESKEW_GRAY_AUTO",
            prepared.clean,
            PSM.AUTO,
            prepared.skew.angle
        );

        // Preserve the V5.2 fast path.
        if (
            first.useful < 30 ||
            first.confidence < 88
        ) {

            await tryCandidate(
                "DESKEW_NORMALIZED_AUTO",
                prepared.normalized,
                PSM.AUTO,
                prepared.skew.angle
            );
        }

        let best = getBest();

        if (
            best.useful < 30 ||
            best.confidence < 80
        ) {

            await tryCandidate(
                "DESKEW_GRAY_BLOCK",
                prepared.clean,
                PSM.SINGLE_BLOCK,
                prepared.skew.angle
            );

            await tryCandidate(
                "DESKEW_GRAY_SPARSE",
                prepared.clean,
                PSM.SPARSE_TEXT,
                prepared.skew.angle
            );
        }

        if (
            (prepared.skew.angle !== 0 &&
                !(process.env.OCR_V534_SKIP_ROTATED_RAW === "1" &&
                  first.useful >= 30 && first.confidence >= 88)) ||
            prepared.originalLongest < 1000 ||
            first.confidence < 88
        ) {

            await tryCandidate(
                "RAW_FALLBACK",
                input,
                PSM.AUTO
            );
        }

        // Additional small-image recovery.
        if (prepared.originalLongest < 1000) {

            await tryCandidate(
                "UPSCALED_NORMALIZED",
                prepared.normalized,
                PSM.AUTO,
                prepared.skew.angle
            );
            if (process.env.OCR_V534_SKIP_SMALL_BLOCK !== "1") {

            await tryCandidate(
                "UPSCALED_BLOCK",
                prepared.clean,
                PSM.SINGLE_BLOCK,
                prepared.skew.angle
            );
            }
        }

        best = getBest();

        // Trigger bounded angle search when automatic
        // segmentation is weak and deskew is uncertain.
        const uncertainSkew =
            Math.abs(prepared.skew.angle) < 0.6;

        const weakAutomaticRecognition =
            first.useful < 30 ||
            first.confidence < 80;

        if (
            uncertainSkew &&
            weakAutomaticRecognition
        ) {

            const coarseAngles = [
                -12, -8, -4,
                4, 8, 12
            ];

            const angleCandidates = [];

            for (const angle of coarseAngles) {

                const image =
                    await rotateCandidate(angle);

                const result = await tryCandidate(
                    `ANGLE_${angle}_BLOCK`,
                    image,
                    PSM.SINGLE_BLOCK,
                    angle
                );

                angleCandidates.push(result);
            }

            const bestAngleCandidate =
                angleCandidates.reduce(
                    (a, b) =>
                        a.quality >= b.quality
                            ? a
                            : b
                );

            const center = bestAngleCandidate.angle;

            // Refine around the strongest coarse angle.
            for (const offset of [-2, -1, 1, 2]) {

                const angle = center + offset;

                if (Math.abs(angle) > 15) {
                    continue;
                }

                const image =
                    await rotateCandidate(angle);

                await tryCandidate(
                    `REFINED_${angle}_BLOCK`,
                    image,
                    PSM.SINGLE_BLOCK,
                    angle
                );
            }

            best = getBest();

            const finalImage =
                await rotateCandidate(best.angle);

            await tryCandidate(
                `FINAL_${best.angle}_AUTO`,
                finalImage,
                PSM.AUTO,
                best.angle
            );

            await tryCandidate(
                `FINAL_${best.angle}_SPARSE`,
                finalImage,
                PSM.SPARSE_TEXT,
                best.angle
            );
        }

        best = getBest();

        return {
            data: best.data,
            prepDone,

            details: {
                selected: best.name,

                angle: best.angle,

                projectionAngle:
                    prepared.skew.angle,

                projectionGain:
                    prepared.skew.gain,

                targetSize: prepared.target,

                attempts: candidates.length,
                recognitionCalls,
                cacheHits,

                candidates: candidates.map(c => ({
                    method: c.name,
                    angle: c.angle,
                    confidence: c.confidence,
                    score: c.quality,
                    textLength: String(
                        c.data.text ?? ""
                    ).length
                }))
            }
        };

    } finally {

        await worker.setParameters({
            tessedit_pageseg_mode: PSM.AUTO
        });
    }
}

const csvCell = value => '"' +
    String(value ?? "").replaceAll('"', '""') +
    '"';

async function saveCsv(file, rows, columns) {

    const content = [
        columns.map(csvCell).join(","),
        ...rows.map(row =>
            columns.map(key => csvCell(row[key])).join(",")
        )
    ].join("\r\n");

    await writeFile(
        path.join(output, file),
        "\uFEFF" + content,
        "utf8"
    );
}

function pct(value) {
    return Number((value * 100).toFixed(4));
}

function summarize(rows, method, condition) {

    const group = rows.filter(row =>
        row.method === method &&
        (condition === "ALL" || row.condition === condition)
    );

    const valid = group.filter(row => row.status === "OK");

    const sum = key => valid.reduce(
        (total, row) => total + row[key], 0
    );

    const charCount = sum("referenceChars");
    const wordCount = sum("referenceWords");
    const drugCount = sum("expectedDrugCount");

    const times = valid
        .map(row => row.processingMs)
        .sort((a, b) => a - b);

    return {
        method,
        condition,

        totalImages: group.length,
        successful: valid.length,
        failed: group.length - valid.length,

        successRatePercent: group.length
            ? pct(valid.length / group.length)
            : null,

        CER_percent: charCount
            ? pct(sum("charErrors") / charCount)
            : null,

        WER_percent: wordCount
            ? pct(sum("wordErrors") / wordCount)
            : null,

        drugNameRecallPercent: drugCount
            ? pct(sum("correctDrugCount") / drugCount)
            : null,

        correctDrugCount: sum("correctDrugCount"),
        expectedDrugCount: drugCount,

        averageMs: valid.length
            ? Number(
                (sum("processingMs") / valid.length).toFixed(2)
            )
            : null,

        p95Ms: times.length
            ? times[Math.ceil(times.length * 0.95) - 1]
            : null
    };
}

let worker;
const results = [];

const started = performance.now();

try {

    console.log("========== INITIALIZE OCR ==========");

    const initStart = performance.now();

    worker = await createWorker(
        "vie+eng",
        OEM.LSTM_ONLY,
        {
            cachePath,
            logger: () => {}
        }
    );

    await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO
    });

    const workerInitMs = Math.round(
        performance.now() - initStart
    );

    console.log("OCR WORKER READY");
    console.log("Worker initialization:", workerInitMs, "ms");
    console.log("Total images:", manifest.length);

    let index = 0;

    for (const sample of manifest) {

        const reference = await readFile(
            path.join(root, sample.groundTruth),
            "utf8"
        );

        const input = await readFile(
            path.join(root, sample.image)
        );

        // Alternate execution order to reduce timing bias.
        const methods = index % 2 === 0
            ? ["RAW", "PREPROCESSED", "ADAPTIVE_V534"]
            : ["ADAPTIVE_V534", "PREPROCESSED", "RAW"];

        for (const method of methods) {

            const start = performance.now();

            try {

                let data;
                let prepEnd;
                let adaptiveDetails = null;

                if (method === "ADAPTIVE_V534") {

                    const result = await adaptiveRecognize(
                        input,
                        worker
                    );

                    data = result.data;
                    prepEnd = result.prepDone;
                    adaptiveDetails = result.details;

                } else {

                    const prepared =
                        method === "PREPROCESSED"
                        ? await preprocess(input)
                        : input;

                    prepEnd = performance.now();

                    await worker.setParameters({
                        tessedit_pageseg_mode: PSM.AUTO
                    });

                    const result = await worker.recognize(
                        prepared
                    );

                    data = result.data;
                }

                const end = performance.now();

                const text = String(data.text ?? "").trim();

                const metrics = evaluate(
                    reference,
                    text,
                    sample.expectedDrugNames
                );

                const row = {
                    id: sample.id,
                    condition: sample.condition,
                    method,
                    status: "OK",
                    ...metrics, adaptiveDetails,

                    confidence: Number.isFinite(data.confidence)
                        ? data.confidence
                        : null,

                    preprocessingMs: Math.round(prepEnd - start),
                    recognitionMs: Math.round(end - prepEnd),
                    processingMs: Math.round(end - start),

                    reference,
                    prediction: text
                };

                results.push(row);

                console.log(
                    `[${results.length}/${manifest.length * 3}]`,
                    sample.id,
                    method,
                    `CER=${pct(row.cer)}%`,
                    `WER=${pct(row.wer)}%`,
                    `DRUG_RECALL=${pct(row.drugNameRecall)}%`,
                    `${row.processingMs}ms`
                );

            } catch (error) {

                results.push({
                    id: sample.id,
                    condition: sample.condition,
                    method,
                    status: "FAILED",
                    error: String(error.message ?? error)
                });

                console.error(
                    "FAILED:",
                    sample.id,
                    method,
                    error.message
                );
            }

            // Preserve partial results during evaluation.
            await writeFile(
                path.join(output, "ocr_details.json"),
                JSON.stringify(results, null, 2),
                "utf8"
            );
        }

        index++;
    }

    const conditions = [
        "ALL",
        ...new Set(manifest.map(row => row.condition))
    ];

    const summary = [];

    for (const method of ["RAW", "PREPROCESSED", "ADAPTIVE_V534"]) {

        for (const condition of conditions) {

            summary.push(
                summarize(results, method, condition)
            );
        }
    }

    await saveCsv(
        "ocr_details.csv",
        results,
        [
            "id",
            "condition",
            "method",
            "status",
            "cer",
            "wer",
            "charErrors",
            "referenceChars",
            "wordErrors",
            "referenceWords",
            "correctDrugCount",
            "expectedDrugCount",
            "drugNameRecall",
            "confidence",
            "preprocessingMs",
            "recognitionMs",
            "processingMs",
            "foundNames",
            "missedNames",
            "error"
        ]
    );

    await saveCsv(
        "ocr_summary.csv",
        summary,
        [
            "method",
            "condition",
            "totalImages",
            "successful",
            "failed",
            "successRatePercent",
            "CER_percent",
            "WER_percent",
            "drugNameRecallPercent",
            "correctDrugCount",
            "expectedDrugCount",
            "averageMs",
            "p95Ms"
        ]
    );

    const raw = summary.find(row =>
        row.method === "RAW" &&
        row.condition === "ALL"
    );

    const processed = summary.find(row =>
        row.method === "PREPROCESSED" &&
        row.condition === "ALL"
    );

    const rawOK = new Map(
        results.filter(r =>
            r.status === "OK" && r.method === "RAW"
        ).map(r => [r.id, r])
    );

    const pairedIds = new Set(
        results.filter(r =>
            r.status === "OK" &&
            r.method === "PREPROCESSED" &&
            rawOK.has(r.id)
        ).map(r => r.id)
    );

    const pairedRows = results.filter(r =>
        r.status === "OK" && pairedIds.has(r.id)
    );

    const pairedRaw = summarize(pairedRows, "RAW", "ALL");

    const pairedProcessed = summarize(
        pairedRows, "PREPROCESSED", "ALL"
    );

    const delta = (a, b) =>
        a === null || b === null
            ? null
            : Number((a - b).toFixed(4));

    const report = {
        datasetType: "SYNTHETIC",
        imageCount: manifest.length,
        recognitionRuns: results.length,
        workerInitMs,
        totalRuntimeMs: Math.round(
            performance.now() - started
        ),

        configuration: {
            language: "vie+eng",
            engine: "LSTM_ONLY",
            segmentation: "AUTO",
            workerReused: true, adaptiveVersion: "5.3.4",
            whitespaceNormalized: true
        },

        overall: { raw, processed, adaptive: summarize(results, "ADAPTIVE_V534", "ALL") },

        comparison: {
            pairedImageCount: pairedIds.size,
            CER_improvement_pp: delta(
                pairedRaw.CER_percent,
                pairedProcessed.CER_percent
            ),
            WER_improvement_pp: delta(
                pairedRaw.WER_percent,
                pairedProcessed.WER_percent
            ),
            drugRecallImprovement_pp: delta(
                pairedProcessed.drugNameRecallPercent,
                pairedRaw.drugNameRecallPercent
            )
        },

        summary
    };

    await writeFile(
        path.join(output, "ocr_summary.json"),
        JSON.stringify(report, null, 2),
        "utf8"
    );

    console.log("\n========== OVERALL RESULTS ==========");

    console.table([raw, processed, summarize(results, "ADAPTIVE_V534", "ALL")]);

    console.log("\n========== PREPROCESSING COMPARISON ==========");

    console.table([report.comparison]);

    console.log("\n========== RESULTS BY CONDITION ==========");

    console.table(summary);

    console.log("\nRESULT DIRECTORY:", output);

    if (results.some(row => row.status !== "OK")) {
        console.log("OCR EVALUATION COMPLETED WITH ERRORS");
        process.exitCode = 2;
    } else {
        console.log("OCR EVALUATION COMPLETED SUCCESSFULLY");
    }

} catch (error) {

    console.error("EVALUATION FAILED:", error.message);
    process.exitCode = 1;

} finally {

    if (worker) {
        await worker.terminate();
    }
}