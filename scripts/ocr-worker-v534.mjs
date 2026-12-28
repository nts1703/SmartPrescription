import { performance } from 'node:perf_hooks';
import { normalizeOcrConfidence } from './ocr-confidence.mjs';
// SMARTPRESCRIPTION_ADAPTIVE_V534

// Isolated Node process avoids Next.js bundling native Sharp/Tesseract worker paths.
import sharp from 'sharp';
import Tesseract from 'tesseract.js';
const { createWorker, OEM, PSM } = Tesseract;
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
const key=process.argv[2];const dir=path.resolve('data/private/prescription-images');
if(!key||path.dirname(path.resolve(key))!==dir||!/^[a-f0-9-]{36}\.jpg$/.test(path.basename(key)))throw new Error('Invalid image destination');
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
    normalizeOcrConfidence(data.confidence) ?? 0;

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

        const oriented = await sharp(input, {limitInputPixels:25000000,failOn:"error"})
            .rotate()
            .flatten({
                background: "#ffffff"
            })
            .resize({
                width: 2400,
                height: 2400,
                fit: "inside",
                withoutEnlargement: true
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

let worker;
try{
  const chunks=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;if(size>8*1024*1024)throw new Error('Input too large');chunks.push(chunk);}const input=Buffer.concat(chunks);
  const options={limitInputPixels:25000000,failOn:'error'};
  const meta=await sharp(input,options).metadata();if(!['jpeg','png','webp'].includes(meta.format)||!meta.width||!meta.height||meta.width<100||meta.height<100||(meta.pages??1)>1)throw new Error('Invalid image');
  const {data:preview,info}=await sharp(input,options).rotate().flatten({background:'#ffffff'}).resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).jpeg({quality:90}).toBuffer({resolveWithObject:true});
  // Adaptive OCR operates on the original input.
  const cachePath=path.resolve('data/ocr-cache');await mkdir(cachePath,{recursive:true});
  worker=await createWorker('vie+eng',OEM.LSTM_ONLY,{cachePath,logger:()=>{},errorHandler:()=>{}});
  await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO});
  const adaptive=await adaptiveRecognize(input,worker);const data=adaptive.data;
  const text=String(data.text??'').trim();if(!text)throw new Error('OCR returned empty text');if(text.length>40000)throw new Error('OCR output exceeds limit');
  const engineVersion=JSON.parse(await readFile(path.resolve('node_modules/tesseract.js/package.json'),'utf8')).version;
  await worker.terminate();worker=undefined;
  await mkdir(dir,{recursive:true});await writeFile(key,preview,{flag:'wx',mode:0o600});
  process.stdout.write(JSON.stringify({text,confidence:normalizeOcrConfidence(data.confidence),width:info.width,height:info.height,engineVersion,adaptive:adaptive.details}));
}catch{process.stderr.write('OCR worker failed; check language cache, image format and dependencies.\n');process.exitCode=1;}finally{if(worker)await worker.terminate().catch(()=>{});}
