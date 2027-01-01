import { distance as editDistance } from 'fastest-levenshtein';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { ApiError } from './http';
import { catalogVersion } from './catalog';
import { boundedBody, claimRevision, getOwnedRevision, getPrescription, revisionSchema } from './prescriptions';
import { limit } from './password';
import { adaptiveFallback } from './adaptive-fallback';
import {
  inspectImage,
  formatImageQualityReasons
} from './image-quality';
import { isStrokeSchedule, parseOcrFields } from './ocr-field-parser';
import { ReviewNames } from './ocr-alias';
import { filterStrengthCandidates, combinationEvidence } from './strength-matching';
import { CONSENT_VERSION } from './identity-policy';
import {
  type PrescriptionOwner,
  isGuestOwner
} from './prescription-access';

import {
  requireOperationConsent
} from './operation-consent';
import { OcrQueue } from './ocr-queue';
import { requirePrescriptionDocument, unclearPrescription } from './ocr-document';
const shared = globalThis as typeof globalThis & { spOcrQueue?: OcrQueue };
const ocrQueue = shared.spOcrQueue ??= new OcrQueue();
const imageDir=()=>path.join(process.cwd(),'data','private','prescription-images');
const imagePath=(key:string)=> {if(!/^[a-f0-9-]{36}\.jpg$/.test(key)) throw new ApiError(404,'IMAGE_NOT_FOUND','Không tìm thấy ảnh'); return path.join(imageDir(),key);};
const resultSchema=z.object({text:z.string().max(40000),confidence:z.number().min(0).max(100).nullable(),width:z.number().int().positive(),height:z.number().int().positive(),engineVersion:z.string().max(40),adaptive:z.object({
  selected:z.string().max(80),
  angle:z.number().min(-15).max(15),
  projectionAngle:z.number().min(-15).max(15),
  projectionGain:z.number().nonnegative(),
  targetSize:z.number().int().positive().max(2400),
  attempts:z.number().int().min(1).max(20),recognitionCalls:z.number().int().nonnegative().optional(),cacheHits:z.number().int().nonnegative().optional()
})});

function recognize(
    input: Buffer,
    key: string
): Promise<z.infer<typeof resultSchema>> {

    return new Promise((resolve, reject) => {

        const env = { ...process.env };

        delete env.DATABASE_URL;
        delete env.AUTH_SECRET;
        delete env.NEXTAUTH_SECRET;

        const child = spawn(
            process.execPath,
            [
                path.join(
                    process.cwd(),
                    'scripts',
                    'ocr-worker-v534.mjs'
                ),
                imagePath(key)
            ],
            {
                cwd: process.cwd(),
                env,
                windowsHide: true,
                stdio: ['pipe', 'pipe', 'pipe']
            }
        );

        let output = '';
        let size = 0;
        let failure: ApiError | null = null;
        let settled = false;

        function stopWorker(error: ApiError) {
            if (settled || failure) return;

            failure = error;

            try {
                child.kill('SIGKILL');
            } catch {
                // Preserve the original failure.
            }
        }

        function finish(error?: ApiError) {
            if (settled) return;

            settled = true;
            clearTimeout(timer);

            if (error) {
                reject(error);
                return;
            }

            try {
                resolve(
                    resultSchema.parse(
                        JSON.parse(output)
                    )
                );
            } catch {
                reject(
                    new ApiError(
                        422,
                        'OCR_OUTPUT_INVALID',
                        'Kết quả OCR không hợp lệ'
                    )
                );
            }
        }

        const timer = setTimeout(() => {
            stopWorker(
                new ApiError(
                    422,
                    'OCR_FAILED',
                    'OCR quá thời gian xử lý. Vui lòng thử lại.'
                )
            );
        }, 180000);

        child.stdout.setEncoding('utf8');

        child.stdout.on('data', (chunk: string) => {

            if (settled || failure) return;

            size += Buffer.byteLength(chunk);

            if (size > 256 * 1024) {
                stopWorker(
                    new ApiError(
                        422,
                        'OCR_OUTPUT_INVALID',
                        'Kết quả OCR vượt giới hạn cho phép'
                    )
                );

                return;
            }

            output += chunk;
        });

        // Never log raw OCR output.
        child.stderr.resume();

        child.stdin.on('error', () => {
            stopWorker(
                new ApiError(
                    422,
                    'OCR_FAILED',
                    'Không thể truyền dữ liệu ảnh đến OCR'
                )
            );
        });

        child.on('error', () => {
            finish(
                failure ?? new ApiError(
                    503,
                    'OCR_WORKER_FAILED',
                    'Không thể khởi động OCR'
                )
            );
        });

        child.on('close', code => {

            if (failure) {
                finish(failure);
                return;
            }

            if (code !== 0) {
                finish(
                    new ApiError(
                        422,
                        'OCR_FAILED',
                        'Không thể xử lý ảnh OCR'
                    )
                );

                return;
            }

            finish();
        });

        child.stdin.end(input);
    });
}

const norm=(s:string)=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
// Only propose exact names from the start of a numbered line or a line with a strength.
// Unmatched numbered lines are retained for manual review, not asserted to be medicines.

/**
 * V551.1 - Normalize OCR line prefixes.
 *
 * Preserve original OCR evidence separately.
 * Remove only recognized numbering and leading noise.
 * Never infer missing characters or confirmed identities.
 */
function normalizeOcrLinePrefix(text: string): {
    clean: string;
    numbered: boolean;
} {
    let clean = text.normalize('NFC').trim();

    // The label can precede the index. Keep the original row in raw.
    clean = clean.replace(/^\[KDNT\]\s*/iu, '');
    // Remove leading table separator.
    clean = clean.replace(/^\|\s*/u, '');

    // Remove punctuation only before a letter.
    const leadingNoise =
        /^[.\u201E\u201C\u201D\u2018\u2019"'•·…–—\-\s]+(?=\p{L})/u;

    clean = clean.replace(leadingNoise, '');

    // Do not interpret decimal numbers as numbering.
    const numberedPattern =
        /^\d{1,3}(?:\.(?!\d)\s*|[,;]{1,2}(?![\d,;])\s*|[):|]\s*|\s+\|\s*|\s+(?=\p{L}))/u;

    const numbered = numberedPattern.test(clean);

    if (numbered) {
        clean = clean.replace(numberedPattern, '');
    }

    clean = clean
        .trim()
        .replace(leadingNoise, '')
        .trim();

    return {
        clean,
        numbered
    };
}

// V543.1 - Preserve multiline OCR evidence for review.

/**
 * V551.1 - OCR candidate line detection.
 * Preserve raw evidence and reject administrative rows.
 */
export function candidateLines(text: string) {

    const continuationPattern =
        /^\s*\d+(?:[.,]\d+)?\s*(?:phút|giờ|ngày|tuần|tháng)(?!\p{L})/iu;

    const strengthPattern =
        /\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu|ui|%|gói|ống|xịt|giọt)(?![\p{L}\d])/iu;

    const excludedPattern =
        /^(?:ngày|tên bệnh|chẩn đoán|địa chỉ|bệnh viện|đơn thuốc|hướng dẫn|liều dùng|số lượng|uống|tiêm|sáng|trưa|chiều|tối|họ\s+và\s+tên|họ\s+tên|tên\s+bệnh\s+nhân|bệnh\s+nhân|tuổi|giới\s+tính|cân\s+nặng|chiều\s+cao|ngày\s+sinh|mã\s+bệnh\s+nhân|số\s+điện\s+thoại)(?!\p{L})/iu;

    const metadataValuePattern =
        /^\d+(?:[.,]\d+)?\s*(?:tuổi|kg|cm|mm|tháng|năm|giờ|phút|ngày|tuần)(?!\p{L})/iu;

    const numericOnlyPattern =
        /^\d+(?:[.,]\d+)?$/u;

    const sectionBoundary =
        /^(?:ghi\s*chú|ghi\s*chi|lưu\s*ý|bác\s*sĩ|chữ\s*ký|tái\s*khám|stt)(?!\p{L})/iu;

    const continuationHint =
        /^(?:vào\s+buổi|thông\s+tin\s+bổ\s+sung)(?!\p{L})/iu;

    const tableHeader = /tên\s+thuốc.*(?:đvt|đơn vị tính).*số\s+lượng/iu;
    const insurance = /^(?:[ (]*bhyt|đối tượng\s*:|số\s*bhyt|bảo hiểm y tế)(?!\p{L})/iu;
    const footer = /^(?:cộng khoản|tổng số khoản|lời dặn|ngày\s+\d+\s+tháng)(?!\p{L})/iu;
    const tableUsage = /^uống\s*[,;:]\s*(?:sáng|trưa|chiều|tối)(?!\p{L})/iu;
    let inTable = false;
    type CandidateLine = {
        tableCount?: string;
        lineNumber: number;
        raw: string;
        clean: string;
        numbered: boolean;
        continuationLines: string[];
        continuationRequiresReview: boolean;
    };

    const result: CandidateLine[] = [];

    let current: CandidateLine | null = null;

    const sourceLines = text.split(/\r?\n/);

    for (let i = 0; i < sourceLines.length; i++) {

        // Keep original source line.
        const raw = sourceLines[i];

        if (!raw.trim()) {
            // One blank can separate the table row and its explicit usage line.
            // Do not cross headings, a second blank or a previous schedule.
            const next = sourceLines[i+1]?.normalize('NFC').trim() ?? '';
            if (current?.tableCount && tableUsage.test(next) &&
                !current.continuationLines.some(line =>
                    /(?:uống|tiêm|bôi|sáng|trưa|chiều|tối|cách dùng|đường dùng)/iu.test(line))) continue;
            // A short closing parenthesis fragment may also follow a blank.
            if (current?.tableCount && current.continuationLines.length === 1 &&
                /^\p{L}[\p{L} ]{0,60}\)$/u.test(next) &&
                /\(/u.test(current.continuationLines[0]) &&
                !/\)/u.test(current.continuationLines[0])) continue;
            current = null;
            continue;
        }

        const normalized = raw
            .normalize('NFC')
            .replace(/^\s*\|\s*/u, '')
            .trim();

        const {
            clean,
            numbered
        } = normalizeOcrLinePrefix(normalized);

        if (tableHeader.test(normalized)) {
            inTable = true;
            current = null;
            continue;
        }
        if (insurance.test(clean) || footer.test(clean)) {
            inTable = false;
            current = null;
            continue;
        }

        // Reject section boundaries, including numbered ones.
        if (
            sectionBoundary.test(normalized) ||
            sectionBoundary.test(clean)
        ) {
            inTable = false;
            current = null;
            continue;
        }

        if (current?.tableCount) {
            // A duplicated index alone cannot establish that two rows belong together.
            const repeated = normalized.match(/^(\d{1,3})\s+\d+(?:[.,]\d+)?\s*(?:UI|IU|mg|mcg|g|ml)\s*\(\s*([\p{L}\d-]+)(?=[\s)]|$)/iu);
            const index = current.raw.trim().match(/^\d{1,3}/u)?.[0];
            const name = extractObservedDrugName(current.clean,'CLEAN');
            // Some tables put the strength on a separate line without repeating
            // the row number. Require a complete, matching name and no prior strength.
            const bare = normalized.match(/^\d+(?:[.,]\d+)?\s*(?:UI|IU|mg|mcg|g|ml)\s*\(\s*(\p{L}[\p{L}\d -]{2,})\)$/iu);
            if (bare && !current.continuationLines.length && norm(bare[1]) === norm(name) &&
                !/\d\s*(?:mg|mcg|[µμ]g|g|ml|iu|ui|%)/iu.test(current.clean)) {
                current.continuationLines.push(raw);
                current.continuationRequiresReview = true;
                continue;
            }
            const sameName = repeated && (norm(name) === norm(repeated[2]) ||
                (name.startsWith('Ï') && norm(name.slice(1)) === norm(repeated[2])));
            if (!current.continuationLines.length && repeated && repeated[1] === index && sameName) {
                if (name.startsWith('Ï') && norm(name.slice(1)) === norm(repeated[2])) {
                    current.clean = current.clean.slice(1);
                }
                current.continuationLines.push(raw);
                current.continuationRequiresReview = true;
                continue;
            }
            const previous = current.continuationLines.at(-1) ?? current.clean;
            const closing = previous.lastIndexOf('(') > previous.lastIndexOf(')') &&
                /^(?:\d+|[\p{L} ]{1,60})\)$/u.test(normalized);
            if (closing || tableUsage.test(normalized)) {
                current.continuationLines.push(raw);
                current.continuationRequiresReview = true;
                continue;
            }
        }

        // Preserve continuation evidence separately.
        if (
            continuationPattern.test(normalized) ||
            continuationHint.test(normalized) ||
            isStrokeSchedule(normalized) ||
            /^(?:sáng|trưa|chiều|tối)\s*[:=]?\s*[|\\](?=\s|[,;]|$)/iu.test(normalized) ||
            /^(?:sáng|trưa|chiều|tối|ngày(?=\s+\d+\s+lần)|mỗi lần|sl|số lượng)\s*[:=]?\s*\d|^(?:uống\s+(?:sau|trước)\s+ăn|cách dùng\s*:|khi cần|nếu đau|cách ngày)/iu.test(normalized)
        ) {
            if (current) {
                current.continuationLines.push(raw);

                current.continuationRequiresReview = true;
            }

            continue;
        }

        // Reject standalone administrative values.
        if (
            metadataValuePattern.test(normalized) ||
            numericOnlyPattern.test(normalized)
        ) {
            current = null;
            continue;
        }

        const bullet = /^[•·–—-]\s*\p{L}/u.test(normalized);
        const separateIndex = i>0 && /^\s*\d{1,3}(?:[.)|]|[,;]{1,2})?\s*$/u.test(sourceLines[i-1]);
        const validCandidate =
            clean.length > 1 &&
            clean.length <= 500 &&
            /\p{L}/u.test(clean) &&
            (
                numbered || bullet || separateIndex ||
                strengthPattern.test(clean)
            ) &&
            !/^(?:sl|cách dùng|mỗi lần|lời dặn|tên thuốc|đường dùng|khi cần|nếu đau|giọt|ống|gói|xịt)(?!\p{L})/iu.test(clean) &&
            !excludedPattern.test(clean) &&
            !metadataValuePattern.test(clean);

        if (!validCandidate) {
            current = null;
            continue;
        }

        // Preserve existing candidate limit.
        if (result.length >= 50) {
            break;
        }

        const tail = inTable && numbered && !/(?:sáng|trưa|chiều|tối|mỗi lần|uống|ngày|liều)(?!\p{L})/iu.test(clean)
            ? clean.match(/\s+(?:viên|vién)\s+[1-9]\d{0,3}$/iu) : null;
        const product = tail ? clean.slice(0,tail.index).trim() : clean;
        if (!product) continue;
        current = {
            ...(tail ? {tableCount:tail[0].trim()} : {}),
            lineNumber: i + 1,
            raw,
            clean: product,
            numbered: numbered || (separateIndex && /[,;]/u.test(sourceLines[i-1])),
            continuationLines: [],
            continuationRequiresReview: false
        };

        result.push(current);
    }

    return result;
}

// V542.2 - Extract observed name for manual review.

/**
 * V552.2 - Build multiline OCR evidence.
 *
 * Preserve source text and continuation order.
 * Do not normalize, infer or confirm field values.
 */
export function buildOcrFieldEvidence(
    line: {
        raw: string;
        continuationLines: readonly string[];
    }
): string {

    return [
        line.raw,
        ...line.continuationLines
    ].join('\n');
}


/**
 * V552.2C - Parse associated OCR evidence.
 *
 * Keep original evidence and manual review.
 * Do not confirm extracted values automatically.
 */
export function parseCandidateOcrFields(
    line: {
        tableCount?: string;
        raw: string;
        continuationLines: readonly string[];
    }
) {
    const evidence = buildOcrFieldEvidence(line);

    const fields = parseOcrFields(evidence);
    if (!line.tableCount) return fields;
    const count = line.tableCount.match(/^(?:viên|vién)\s+([1-9]\d{0,3})$/iu);
    if (count) {
        const explicit = /(?:^|\s)(?:sl|số lượng)(?!\p{L})/iu.test(evidence);
        const n = Number(count[1]);
        if (!explicit) {
            fields.quantity = {...fields.quantity, value:n, raw:count[0]};
            fields.quantityUnit = {...fields.quantityUnit, value:'viên', raw:count[0]};
        } else if (fields.quantity.value !== n || fields.quantityUnit.value !== 'viên') {
            fields.quantity = {...fields.quantity, value:null};
            fields.quantityUnit = {...fields.quantityUnit, value:null};
        }
    }
    const usage = line.continuationLines.filter(x=>/^\s*uống\s*[,;:]/iu.test(x));
    if (usage.length === 1 && !/(?:đường dùng|tiêm|nhỏ mắt|nhỏ mũi|bôi|không uống)/iu.test(evidence)) {
        fields.route = {...fields.route, value:'uống', raw:usage[0].trim().slice(0,4)};
        fields.usageText = {...fields.usageText, value:usage[0].trim(), raw:usage[0]};
    }
    return fields;
}


/**
 * V551.1 - Extract observed name from normalized OCR text.
 * The result remains unconfirmed.
 */
// Only transform a search copy. Strength and usage parsing still use raw evidence.
function productText(text: string): string {
    return text.replace(/\[KDNT\]/giu, ' ')
        .replace(/(?:\s+[x×]|×)\s*\d+\s*ng[àa]y\s*=\s*\d+\s*(?:vi[êée]n|ống|gói|chai|lọ)(?!\p{L}).*$/iu, '')
        .replace(/(?<=\S)\s*\((?!\s*(?:XR|ER|SR|MR|CR|DR|XL)\s*\))(?=[^()]*\p{L})[^()]+\)/giu, ' ')
        .replace(/\s+/gu, ' ').trim();
}

type OcrInputMode = 'RAW' | 'CLEAN';

function prepareOcrNameInput(
    text: string,
    mode: OcrInputMode
): string {
    if (mode === 'CLEAN') {
        return productText(text.normalize('NFC'));
    }

    return productText(normalizeOcrLinePrefix(text).clean);
}

/**
 * V551.2 - Extract observed name.
 * CLEAN input must not be stripped twice.
 */
export function extractObservedDrugName(
    text: string,
    mode: OcrInputMode = 'RAW'
): string {

    const clean = prepareOcrNameInput(text, mode);

    const boundary = clean.search(
        /\d+(?:[.,]\d+)?\s*(?:mcg|µg|μg|mg|g|ml|iu|ui|%)(?![\p{L}\d])|(?:^|\s)(?:uống|tiêm|bôi|nhỏ mắt|nhỏ mũi|viên nén|viên nang|hỗn dịch|số lượng|sl|cách dùng|mỗi lần|ngày\s+\d+\s+lần)(?!\p{L})/iu
    );

    const name = boundary >= 0
        ? clean.slice(0, boundary).trim()
        : clean;

    return name
        .replace(/[\s,;:|]+$/u, '')
        .trim()
        .slice(0, 300);
}


// V542.2.2 - Resolve an unconfirmed search name.

/**
 * V551.1 - Resolve an unconfirmed search name.
 * Preserve observed capitalization.
 */

/**
 * V551.2 - Resolve an unconfirmed search name.
 * Normalize the input only once.
 */
export function resolveObservedSearchName(
    text: string,
    matched?: string | null,
    mode: OcrInputMode = 'RAW'
): string {

    const normalized =
        prepareOcrNameInput(text, mode);

    const observedName =
        extractObservedDrugName(normalized, 'CLEAN');

    if (!matched) {
        return observedName;
    }

    const normalizedMatch = norm(matched);

    if (!normalizedMatch) {
        return observedName;
    }

    const exactObservedPrefix = normalized
        .split(/\s+/u)
        .slice(0, normalizedMatch.split(' ').length)
        .join(' ');

    if (
        exactObservedPrefix &&
        norm(exactObservedPrefix) === normalizedMatch
    ) {
        return exactObservedPrefix;
    }

    return observedName;
}

const hybridFold = (value:string) =>
    norm(value)
        .normalize('NFD')
        .replace(/\p{M}/gu,'')
        .replace(/đ/g,'d')
        .replace(/[‐-–—]/g,'-')
        .replace(/\s*-\s*/g,'-')
        .replace(/\s+/g,' ')
        .trim();

type HybridProduct = {
    id:string;
    name:string;
    nameNormalized:string;
    registrationNumber:string|null;
    strengthText:string|null;
};

type HybridEntry = {
    key:string;
    folded:string;
    products:HybridProduct[];
};

type HybridIndex = {
    prefixMap:Map<string,HybridProduct[]>;
    reviewNames:ReviewNames;
    entries:HybridEntry[];
    exact:Map<string,HybridEntry[]>;
    expiresAt:number;
};

const hybridCache =
    new Map<string,Promise<HybridIndex>>();

async function loadHybridIndex(versionId:string) {

    const existing = hybridCache.get(versionId);

    if(existing) {

        const index = await existing;

        if(index.expiresAt > Date.now()) {

            return index;
        }
    }

    // Keep at most one catalog version in memory.
    hybridCache.clear();

    const pending = (async()=>{

        const client=db();
        const where={dataVersionId:versionId,isActive:true};
        // One consistent snapshot. No large IN lists from nested includes.
        const [products,aliases,links,ingredients,verified]=await client.$transaction([
            client.drug.findMany({
                where,orderBy:{id:'asc'},
                select:{id:true,name:true,nameNormalized:true,registrationNumber:true,strengthText:true}
            }),
            client.drugAlias.findMany({
                where:{drug:where},select:{drugId:true,alias:true}
            }),
            client.drugIngredient.findMany({
                where:{drug:where},select:{drugId:true,ingredientId:true,mappingStatus:true}
            }),
            client.activeIngredient.findMany({
                where:{dataVersionId:versionId},select:{id:true,name:true,dataVersionId:true}
            }),
            client.activeIngredientAlias.findMany({
                where:{isVerified:true,active_ingredients:{dataVersionId:versionId}},
                select:{ingredientId:true,alias:true,isVerified:true}
            })
        ],{isolationLevel:'RepeatableRead'});

        function collect<T>(map:Map<string,T[]>,key:string,value:T){
            const group=map.get(key);
            if(group) group.push(value);
            else map.set(key,[value]);
        }

        const prefixMap=new Map<string,HybridProduct[]>();
        const byAlias=new Map<string,typeof aliases>();
        const byLink=new Map<string,typeof links>();
        const byIngredient=new Map<string,(typeof ingredients)[number] & {aliases:typeof verified}>();
        for(const alias of aliases) collect(byAlias,alias.drugId,alias);
        for(const link of links) collect(byLink,link.drugId,link);
        for(const ingredient of ingredients) byIngredient.set(ingredient.id,{...ingredient,aliases:[]});
        for(const alias of verified) byIngredient.get(alias.ingredientId)?.aliases.push(alias);

        const groups=new Map<string,HybridEntry>();
        const reviewNames=new ReviewNames();
        for(const product of products){
            collect(prefixMap,product.nameNormalized,product);
            const attached=byLink.get(product.id)??[];
            const ingredient=attached.length===1 ? byIngredient.get(attached[0].ingredientId) : null;
            reviewNames.add(product,{
                aliases:byAlias.get(product.id)??[],
                ingredients:ingredient ? [{mappingStatus:attached[0].mappingStatus,ingredient}] : []
            },versionId);

            const key = norm(product.name);

            if(!key) continue;

            let entry = groups.get(key);

            if(!entry){

                entry = {
                    key,
                    folded:hybridFold(product.name),
                    products:[]
                };

                groups.set(key,entry);
            }

            entry.products.push(product);
        }

        const entries = [...groups.values()];

        const exact = new Map<string,HybridEntry[]>();

        for(const entry of entries){

            const group = exact.get(entry.folded) ?? [];

            group.push(entry);

            exact.set(entry.folded,group);
        }

        return {

            entries,
            exact,

            reviewNames,
            prefixMap,
            expiresAt:Date.now()+300000
        };

    })();

    hybridCache.set(versionId,pending);

    try{

        return await pending;

    }catch(error){

        if(hybridCache.get(versionId)===pending){

            hybridCache.delete(versionId);
        }

        throw error;
    }
}

function hybridRank(
    query:string,
    index:HybridIndex
){

    const q = hybridFold(query);

    type Ranked = {
        entry:HybridEntry;
        score:number;
    };

    if(q.length<3 || q.length>160){

        return [] as Ranked[];
    }

    const compare = (a:Ranked,b:Ranked)=>
        b.score-a.score ||
        (a.entry.key<b.entry.key
            ? -1
            : a.entry.key>b.entry.key
                ? 1
                : 0);

    const exact = index.exact.get(q);

    if(exact?.length){

        return exact.map(entry=>({
            entry,
            score:1
        })).sort(compare).slice(0,5);
    }

    const stripped = q.replace(
        /\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu|%)\s*$/i,
        ''
    ).trim();

    if(stripped!==q){

        const matched = index.exact.get(stripped);

        if(matched?.length){

            return matched.map(entry=>({
                entry,
                score:1
            })).sort(compare).slice(0,5);
        }
    }

    if(stripped.length<3){

        return [] as Ranked[];
    }

    const threshold =
        stripped.length<=5 ? 0.80 : 0.70;

    const best:Ranked[] = [];

    for(const entry of index.entries){

        const name = entry.folded;

        if(!name) continue;

        const length = Math.max(
            stripped.length,
            name.length
        );

        const bound = 1 -
            Math.abs(stripped.length-name.length) /
            length;

        if(bound<threshold) continue;

        const score = Number((
            1-editDistance(stripped,name)/length
        ).toFixed(6));

        if(score<threshold) continue;

        if(
            best.length===5 &&
            score<best[4].score
        ){

            continue;
        }

        best.push({entry,score});

        best.sort(compare);

        if(best.length>5){

            best.pop();
        }
    }

    return best;
}

export async function extract(text:string,id:string){

    const lines = candidateLines(text);

    const version = await catalogVersion();

    // HYBRID_V541
    // Exact prefix remains available for full OCR lines.

    const prefixes = lines.map(line=>{

        const words = norm(productText(line.clean))
            .split(' ')
            .slice(0,12);

        return words.map(
            (_,i)=>words.slice(0,i+1).join(' ')
        ).reverse();
    });

    const index=lines.length ? await loadHybridIndex(version.id) : null;
    const lookup=index?.prefixMap ?? new Map<string,HybridProduct[]>();

    const items:Prisma.PrescriptionItemCreateManyInput[]=[];



    const suggestions=[];

    // Limit expensive fuzzy lookups per OCR request.
    let fuzzyQueries=0;

    for(let i=0;i<lines.length;i++){

        const line=lines[i];

      const observedName =
    extractObservedDrugName(line.clean, 'CLEAN');

const matched=prefixes[i].find(
    key=>lookup.has(key)
);

// V542.2.2 - Prefer an exact observed prefix
// as a search name, not a confirmed identity.
const searchName =
    resolveObservedSearchName(
        line.clean,
        matched,
        'CLEAN'
    );

        let reviewMatches:ReturnType<ReviewNames["lookup"]>=[];
        let candidates = matched
            ? lookup.get(matched)!.map(product=>({

                ...product,
                score:1,
                matchMethod:'EXACT_PREFIX'
            }))
            : [];

        if(index && !candidates.length && fuzzyQueries<20){

            const query = observedName;

            if(query.length>=3 && query.length<=160){

                fuzzyQueries++;

                reviewMatches=index.reviewNames.lookup(query);
                const ranked=hybridRank(query,index);

                // A suffix removed by name parsing can be part of the product name.
                // The second search contributes fuzzy matches only.
                if(line.clean!==query && line.clean.length<=160){
                    for(const hit of hybridRank(line.clean,index)){
                        if(hit.score>=1) continue;
                        const pos=ranked.findIndex(r=>r.entry.key===hit.entry.key);
                        if(pos<0) ranked.push(hit);
                        else if(hit.score>ranked[pos].score) ranked[pos]=hit;
                    }
                    ranked.sort((a,b)=>b.score-a.score);
                    ranked.splice(5);
                }

                // Round-robin products across distinct names,
                // avoiding one name occupying every slot.
                const selected=[];

                for(let j=0;j<10;j++){

                    for(const candidate of ranked){

                        const product=
                            candidate.entry.products[j];

                        if(product && selected.length<10){

                            selected.push({

                                ...product,

                                score:candidate.score,

                                matchMethod:'HYBRID_V541'
                            });
                        }
                    }

                    if(selected.length>=10) break;
                }

                candidates=selected;
            }
        }

        // V552.2C - Integrate multiline OCR evidence.
const fields = parseCandidateOcrFields(line);

// Preserve existing matching input during integration.
const matchingFields = parseOcrFields(line.raw);

       // Temporary development diagnostics.
if (process.env.NODE_ENV === 'development') {
    console.info(
        '[OCR-MATCH-DEBUG] ' +
        JSON.stringify({
            lineNumber: line.lineNumber,
            hasExactPrefix: Boolean(matched),
            observedNameLength: observedName.length,
            searchNameLength: searchName.length,
            candidateCount: candidates.length,
            matchMethods: [
                ...new Set(
                    candidates.map(c => c.matchMethod)
                )
            ]
        })
    );
}

        const originalCandidateCount=
            candidates.length;

        const observedStrength=fields.strengthText.value ?? combinationEvidence(line.raw);
        const compatibleCandidates =
            filterStrengthCandidates(
                observedStrength,
                candidates
         );

        const adaptiveResult = adaptiveFallback(
            compatibleCandidates
        );

        const topCandidates =
            adaptiveResult.candidates;

        const include =
            line.numbered ||
            originalCandidateCount > 0 ||
            Boolean(matchingFields.strengthText.value);

        if(include){

            items.push({

                prescriptionId:id,

                drugNameRaw:line.raw,

                drugName:searchName || line.clean.slice(0,300),

                strengthText:
                    fields.strengthText.value,

                quantity:
                    fields.quantity.value,

                quantityUnit:
                    fields.quantityUnit.value,

                dosePerIntake:
                    fields.dosePerIntake.value,

                doseUnit:
                    fields.doseUnit.value,

                frequencyPerDay:
                    fields.frequencyPerDay.value,

                durationDays:
                    fields.durationDays.value,

                route:
                    fields.route.value,

                usageText:
                    fields.usageText.value,

                fieldConfidence:{
                    drugName:null,
                    strengthText:null,
                    quantity:null,
                    quantityUnit:null,
                    dosePerIntake:null,
                    doseUnit:null,
                    frequencyPerDay:null,
                    durationDays:null,
                    route:null,
                    usageText:null
                },

                matchStatus:'UNMATCHED',

                isConfirmed:false,

                sortOrder:items.length
            });
        }

        suggestions.push({

            lineNumber:line.lineNumber,

            raw:line.raw,

            // V543.2 - Additional OCR evidence for manual review.
            continuationLines: line.continuationLines,

            continuationRequiresReview:
                line.continuationRequiresReview,

            reviewText: buildOcrFieldEvidence(line),

            matchedPrefix: matched ?? null,

            matchingPolicy: adaptiveResult.policyVersion,
            adaptiveThreshold: adaptiveResult.threshold,
            adaptiveStatus: adaptiveResult.status,
            diagnosticCandidateCount:
                adaptiveResult.diagnosticCandidates.length,

            candidateCount:topCandidates.length,

            originalCandidateCount,

            compatibleCandidateCount:
                compatibleCandidates.length,

            excludedStrengthCandidates:
                originalCandidateCount-
                compatibleCandidates.length,

            parsedFields:fields,
            // Separate review list, never a confirmed or fuzzy identity.
            reviewAlternatives:topCandidates.length ? [] :
                filterStrengthCandidates(observedStrength,reviewMatches).slice(0,3),

            candidates:topCandidates
                .map(product=>({

                    id:product.id,

                    name:product.name,

                    registrationNumber:
                        product.registrationNumber,

                    strengthText:
                        product.strengthText,

                    matchScore:product.score,

                    strengthComparison:
                        product.strengthComparison,

                    matchMethod:product.matchMethod
                })),

            includedAsDraft:include,

            requiresReview:true
        });
    }

    return {

        items,

        suggestions,

        version:version.version
    };
}

export async function runPrescriptionOcr(request:Request,userId:PrescriptionOwner,id:string){
  const requestedUsageStatus = new URL(request.url).searchParams.get('defaultUsageStatus');
  const usageStatus = isGuestOwner(userId) ? 'UNKNOWN' : requestedUsageStatus === 'STOPPED' || requestedUsageStatus === 'COMPLETED' ? requestedUsageStatus : 'ACTIVE';
  const current=await getOwnedRevision(userId,id);
  const consent=await requireOperationConsent(userId);
  const query=new URL(request.url).searchParams;
  const revision=revisionSchema.parse(Number(query.get('revision')));
  if(current.revision!==revision||current.status!=='DRAFT') throw new ApiError(409,'REVISION_CONFLICT','Chỉ OCR bản nháp hiện tại');
  if(current._count.items>0&&query.get('replace')!=='1')throw new ApiError(409,'REPLACE_CONFIRMATION_REQUIRED','Cần xác nhận thay danh sách nháp hiện có');
  if(request.headers.get('x-demo-data')!=='1')throw new ApiError(400,'DEMO_DATA_REQUIRED','Chỉ dùng ảnh tổng hợp hoặc đã loại bỏ thông tin cá nhân trong bản thử nghiệm');
  const type=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();if(!type||!['image/jpeg','image/png','image/webp'].includes(type))throw new ApiError(415,'UNSUPPORTED_IMAGE','Chỉ hỗ trợ JPEG, PNG, WebP');
  const ownerKey=isGuestOwner(userId)
    ? `guest:${userId.guestSessionId}`
    : `user:${userId}`;

  limit(`ocr:${ownerKey}`,6,600000);
  const key=randomUUID()+'.jpg';let saved=false,attemptedCommit=false;const started=Date.now();
  const release = await ocrQueue.acquire(request.signal);
  if (!release) throw new ApiError(429,'OCR_BUSY','OCR đang xử lý, thử lại sau');
  try{
    if (request.signal.aborted) throw new ApiError(400,'OCR_CANCELLED','Đã hủy yêu cầu OCR');
    const input=await boundedBody(request,8*1024*1024); if(!input.length)throw new ApiError(400,'EMPTY_IMAGE','Ảnh trống');
    const quality=await inspectImage(input);

    if(!quality.accepted){

    throw new ApiError(
        422,
        'IMAGE_QUALITY_REJECTED',
        formatImageQualityReasons(quality.reasons)
    );
}

    await mkdir(imageDir(),{recursive:true});
    const result=await recognize(input,key);saved=true;
    requirePrescriptionDocument(result.text);
    const extraction=await extract(result.text,id);
    // A title alone must never clear an existing draft on a retry.
    if (!extraction.items.length) throw unclearPrescription();
    const finalConsent=await requireOperationConsent(userId);

    let retainImage=
      consent.imageStorageAccepted &&
      finalConsent.imageStorageAccepted &&
      !isGuestOwner(userId);

    attemptedCommit=true;
    await db().$transaction(async tx=>{

      if(typeof userId==='string'){

        await tx.$queryRaw`
          SELECT id FROM public.users
          WHERE id=${userId}
          FOR UPDATE
        `;

        const currentConsent = await tx.consent.findMany({

          where:{
            userId,
            version:CONSENT_VERSION,
            withdrawnAt:null,

            consentType:{
              in:['TERMS','IMAGE_STORAGE']
            }
          },

          select:{
            consentType:true
          }
        });

        if(!currentConsent.some(
          row=>row.consentType==='TERMS'
        )){
          throw new ApiError(
            403,
            'CONSENT_REQUIRED',
            'Current terms must be accepted'
          );
        }

        retainImage =
          retainImage &&
          currentConsent.some(
            row=>row.consentType==='IMAGE_STORAGE'
          );
      }

      await claimRevision(tx,userId,id,revision,{revision:{increment:1},imageKey:retainImage?key:null,confirmedAt:null,confirmedRevision:null},true);
      await tx.prescriptionItem.deleteMany({where:{prescriptionId:id}});
      if(extraction.items.length)await tx.prescriptionItem.createMany({data:extraction.items.map(item=>({...item,usageStatus}))});
      await tx.ocrResult.create({data:{prescriptionId:id,engine:'Tesseract.js',engineVersion:result.engineVersion,language:'vie+eng',status:'COMPLETED',rawText:result.text,confidence:result.confidence,processingMs:Date.now()-started,completedAt:new Date(),preprocessing:{algorithm:'ADAPTIVE_V534',orientation:'EXIF',resizeMax:2400,grayscale:true,normalize:'adaptive',deskewAngle:result.adaptive.angle,projectionAngle:result.adaptive.projectionAngle,projectionGain:result.adaptive.projectionGain,selectedMethod:result.adaptive.selected,attempts:result.adaptive.attempts,recognitionCalls:result.adaptive.recognitionCalls??null,cacheHits:result.adaptive.cacheHits??null,targetSize:result.adaptive.targetSize},imageQuality:{
        width:result.width,
        height:result.height,
        accepted:quality.accepted,
        reasons:quality.reasons,
        originalMetrics:quality.metrics,
        policyVersion:'IMAGE_QUALITY_V1'
      },extractedFields:{catalogVersion:extraction.version,prescriptionRevision:revision+1,requiresReview:true,suggestions:extraction.suggestions}}});
    });
    if(current.imageKey&&current.imageKey!==key) {try{await unlink(imagePath(current.imageKey));}catch{/* prior file may not exist */}}
    if(!retainImage){
      try{
        await unlink(imagePath(key));
      }catch(error){
        if(
          typeof error!=='object' ||
          error===null ||
          !('code' in error) ||
          error.code!=='ENOENT'
        ){
          console.warn('[ocr] temporary image cleanup failed');
        }
      }
    }

    return getPrescription(userId,id);
  }catch(e){
    // Do not delete a possibly committed image if the database response was ambiguous.
    if(!attemptedCommit || (e instanceof ApiError&&e.code==='REVISION_CONFLICT')) {try{await unlink(imagePath(key));}catch{}}
    if(saved&&attemptedCommit)console.warn('[ocr] review transaction outcome if request failed');
    throw e;
  }finally{release();}
}
export async function getPrescriptionImage(userId:string,id:string){

  const consent=await requireOperationConsent(userId);

  if(!consent.imageStorageAccepted){
    throw new ApiError(
      403,
      'IMAGE_STORAGE_CONSENT_REQUIRED',
      'Image storage consent is required'
    );
  }

  const current=await getOwnedRevision(userId,id);if(!current.imageKey)throw new ApiError(404,'IMAGE_NOT_FOUND','Không tìm thấy ảnh');
  let bytes:Buffer;try{bytes=await readFile(imagePath(current.imageKey));}catch{throw new ApiError(404,'IMAGE_NOT_FOUND','Ảnh không còn trên máy chủ thử nghiệm');}
  return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
