import {stat} from 'node:fs/promises';

import sharp from "sharp";
import Tesseract from "tesseract.js";
import path from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const { PSM } = Tesseract;



// Prefer a complete local cache. Strict mode never falls back to the CDN.
export async function languageOptions(cachePath) {
    const files = ['vie','eng'].map(lang=>path.join(cachePath,lang+'.traineddata'));
    const ready = await Promise.all(files.map(async file=>{
        const meta = await stat(file).catch(()=>null);
        return meta?.isFile() && meta.size>0;
    }));
    if (ready.every(Boolean)) return {cachePath,langPath:cachePath,gzip:false,cacheMethod:'readOnly'};
    if (process.env.OCR_OFFLINE==='1') throw new Error('Missing OCR language data');
    return {cachePath};
}

// Estimate paper brightness at low resolution. Preserve the original image
// as a candidate and only try this correction on unevenly lit pages.
export async function correctLight(image) {
    const {data,info}=await sharp(image).greyscale().raw().toBuffer({resolveWithObject:true});
    const {width,height}=info;
    const small=await sharp(image).resize(32,32,{fit:'fill'}).greyscale().blur(1.2).raw().toBuffer();
    if(Math.max(...small)-Math.min(...small)<42) return null;
    const paper=await sharp(small,{raw:{width:32,height:32,channels:1}})
        .resize(width,height,{fit:'fill'}).greyscale().raw().toBuffer();
    for(let i=0;i<data.length;i++) data[i]=Math.min(255,Math.round(245*data[i]/Math.max(60,paper[i])));
    return sharp(data,{raw:{width,height,channels:1}}).png().toBuffer();
}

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
    const oriented = await sharp(input, {limitInputPixels:25000000,failOn:"error"})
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

    let normalized;
    const normalizeOnce = () => normalized ??= sharp(clean).normalize().png().toBuffer();

    return {
        clean,
        normalizeOnce,
        oriented,
        corrected,
        skew,
        originalLongest: longest,
        target
    };
}

export async function adaptiveRecognize(input, worker, normalizeOcrConfidence) {

    const stats={calls:0};
    if(process.env.OCR_TABLES==='1'){
        const {table}=await import('./ocr-grid.mjs');
        const prepDone=performance.now();
        const cells=await table(input,worker,stats);
        if(cells){
            const text=cells.map(row=>row.map(v=>v??'').join(' | ')).join('\n');
            const {width,height}=await sharp(input).metadata();
            return {data:{text,confidence:null},prepDone,details:{
                selected:'GRID_CELLS',angle:0,projectionAngle:0,projectionGain:0,
                targetSize:Math.min(2400,Math.max(width,height)),
                attempts:1,recognitionCalls:stats.calls,cacheHits:0,candidates:[]
            }};
        }
    }
    const prepared = await adaptivePrepare(input);

    const candidates = [];
    const recognitionCache = new Map();
    let recognitionCalls = stats.calls;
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

        const observedConfidence =
    normalizeOcrConfidence(data.confidence);

        const confidence = observedConfidence ?? 0;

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
            observedConfidence,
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

        const oriented = prepared.oriented;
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

        let best;
        if (prepared.originalLongest < 1000 && Math.abs(prepared.skew.angle)<0.6) {
            // Same transform as the PREPROCESSED control. No labels enter selection.
            const native=await tryCandidate("NATIVE_NORMALIZED",await preprocess(input),PSM.AUTO);
            if(native.useful>=30 && native.confidence>=88) best=native;
        }
        if (!best) {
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
                await prepared.normalizeOnce(),
                PSM.AUTO,
                prepared.skew.angle
            );
        }

        best = getBest();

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

            if (!candidates.some(c=>c.name==="DESKEW_NORMALIZED_AUTO")) await tryCandidate(
                "UPSCALED_NORMALIZED",
                await prepared.normalizeOnce(),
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

        const weak = candidate => candidate.useful < 30 || candidate.confidence < 80;
        if (weak(best)) {
            const corrected = await correctLight(prepared.clean);
            if (corrected) {
                await tryCandidate('LOCAL_LIGHT_AUTO',corrected,PSM.AUTO,prepared.skew.angle);
                best=getBest();
            }
        }

        // Trigger bounded angle search when automatic
        // segmentation is weak and deskew is uncertain.
        const uncertainSkew =
            Math.abs(prepared.skew.angle) < 0.6;

        const weakAutomaticRecognition =
            first.useful < 30 ||
            first.confidence < 80;

        if (
            uncertainSkew &&
            weakAutomaticRecognition && weak(best)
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
                   confidence: c.observedConfidence,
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
