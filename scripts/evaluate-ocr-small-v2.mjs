import {languageOptions,adaptiveRecognize} from './ocr-adaptive-v534.mjs';
import {stat} from 'node:fs/promises';
import {normalizeOcrConfidence} from './ocr-confidence.mjs';
import sharp from "sharp";
import Tesseract from "tesseract.js";
import path from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const { createWorker, OEM, PSM } = Tesseract;



const root = path.resolve("data/evaluation/ocr");

const output = path.resolve(
    "data/evaluation/results",
    "ocr_integrated_v2_" + new Date().toISOString().replace(/[:.]/g, "-")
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
            ...await languageOptions(cachePath),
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
                        worker, normalizeOcrConfidence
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


                };

                results.push(row);

                console.log(
                    `[${results.length}/${manifest.length * 3}]`,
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
                    error: "OCR_FAILED"
                });

                console.error(
                    "FAILED:",
                    method,
                    "OCR_FAILED"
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
            workerReused: true, adaptiveVersion: "5.3.4-small-v2",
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

    console.error("EVALUATION FAILED");
    process.exitCode = 1;

} finally {

    if (worker) {
        await worker.terminate();
    }
}
if(!process.exitCode){
 console.log('SMALL V2');
 const rows=results.filter(r=>r.method==='ADAPTIVE_V534' && r.condition==='low_resolution');
 console.table(rows.map((r,i)=>({row:i+1,correct:r.correctDrugCount,expected:r.expectedDrugCount,ms:r.processingMs,selected:r.adaptiveDetails?.selected,calls:r.adaptiveDetails?.recognitionCalls})));
 console.table([summarize(results,'ADAPTIVE_V534','ALL'),...(rows.length?[summarize(results,'ADAPTIVE_V534','low_resolution')]:[])]);
}
