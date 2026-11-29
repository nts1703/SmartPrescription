import pg from "pg";
import { distance } from "fastest-levenshtein";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const VERSION =
    "smartprescription-catalog-20261129-draft-v1";

const output = path.resolve(
    "data/evaluation/results",
    "matching_v54_" +
    new Date().toISOString().replace(/[:.]/g, "-")
);

await mkdir(output, { recursive: true });

const normalize = value => String(value ?? "")
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

const fold = value => normalize(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d");

const hybridNormalize = value => fold(value)
    .replace(/[‐‑–—]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();

function digest(value) {

    return createHash("sha256")
        .update(value)
        .digest("hex");
}

const METHODS = [
    "EXACT_PREFIX",
    "LEVENSHTEIN",
    "HYBRID"
];

const GROUPS = [
    "EXACT",
    "TYPO_1",
    "TYPO_2",
    "MISSING",
    "CASE_FORMAT",
    "WITH_STRENGTH",
    "UNKNOWN"
];

const client = new pg.Client({
    connectionString: process.env.DATABASE_URL
});

let catalog = [];
let byExact = new Map();
let byFold = new Map();

const details = [];

function addToMap(map, key, value) {

    if (!map.has(key)) {
        map.set(key, []);
    }

    map.get(key).push(value);
}

function compareText(a, b) {

    if (a < b) return -1;
    if (a > b) return 1;

    return 0;
}

function compareCandidate(a, b) {

    return b.score - a.score ||
        compareText(a.key, b.key);
}

function formatCandidate(entry, score) {

    return {

        key: entry.key,
        name: entry.name,
        score: Number(score.toFixed(6)),

        productCount: entry.productCount,

        exampleProductId: entry.exampleProductId,

        requiresReview: true
    };
}

function exactPrefix(query) {

    const words = normalize(query)
        .split(" ")
        .slice(0, 12);

    for (let i = words.length; i >= 1; i--) {

        const prefix = words.slice(0, i)
            .join(" ");

        const rows = byExact.get(prefix);

        if (rows?.length) {

            return rows
                .map(row => formatCandidate(row, 1))
                .sort(compareCandidate)
                .slice(0, 5);
        }
    }

    return [];
}

function fuzzySearch(
    query,
    threshold,
    hybrid = false
) {

    const q = hybridNormalize(query);

    if (q.length < 3) {
        return [];
    }

    const best = [];

    for (const entry of catalog) {

        const name = entry.folded;

        const maxLength = Math.max(
            q.length, name.length
        );

        const lengthDifference =
            Math.abs(q.length - name.length);

        // Safe length-based pruning.
        const upperBound =
            1 - lengthDifference /
            Math.max(1, maxLength);

        if (upperBound < threshold) {
            continue;
        }

        const d = distance(q, name);

        const score =
            1 - d / Math.max(1, maxLength);

        if (score < threshold) {
            continue;
        }

        if (hybrid && q.length <= 5 && d > 1) {
            continue;
        }

        if (
            best.length === 5 &&
            score < best[4].score
        ) {
            continue;
        }

        best.push(formatCandidate(entry, score));

        best.sort(compareCandidate);

        if (best.length > 5) {
            best.pop();
        }
    }

    return best;
}

function hybridSearch(query) {

    const q = hybridNormalize(query);

    if (q.length < 3) {
        return [];
    }

    // Preserve the full name first.
    // Some registered names already include strength.
    const exact = byFold.get(q);

    if (exact?.length) {

        return exact
            .map(row => formatCandidate(row, 1))
            .sort(compareCandidate)
            .slice(0, 5);
    }

    const prefix = exactPrefix(query);

    if (prefix.length) {
        return prefix;
    }

    // Strip only an explicit trailing strength expression.
    // This is for name retrieval, not dosage interpretation.
    const withoutStrength = q.replace(
        /\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu|%)\s*$/i,
        ""
    ).trim();

    if (withoutStrength !== q) {

        const matched = byFold.get(withoutStrength);

        if (matched?.length) {

            return matched
                .map(row => formatCandidate(row, 1))
                .sort(compareCandidate)
                .slice(0, 5);
        }
    }

    const threshold =
        withoutStrength.length <= 5 ? 0.80 :
        withoutStrength.length <= 10 ? 0.75 :
        0.78;

    return fuzzySearch(
        withoutStrength,
        threshold,
        true
    );
}

function match(query, method) {

    switch (method) {

        case "EXACT_PREFIX":

            return exactPrefix(query);

        case "LEVENSHTEIN":

            return fuzzySearch(
                query,
                0.70,
                false
            );

        case "HYBRID":

            return hybridSearch(query);

        default:

            throw new Error(
                "Unknown method: " + method
            );
    }
}

function mutate(name, edits, seed) {

    const chars = Array.from(name);

    const positions = chars
        .map((char, i) => ({ char, i }))
        .filter(x => /[a-z]/i.test(x.char))
        .map(x => x.i);

    if (positions.length < edits) {
        throw new Error("Insufficient mutation positions");
    }

    const used = new Set();

    for (let i = 0; i < edits; i++) {

        let index =
            (seed * 17 + i * 13) %
            positions.length;

        while (used.has(positions[index])) {

            index =
                (index + 1) %
                positions.length;
        }

        const position = positions[index];

        used.add(position);

        const old = chars[position];

        const alphabet =
            "abcdefghijklmnopqrstuvwxyz";

        let replacement =
            alphabet[(seed + i * 7) % 26];

        if (
            replacement.toLowerCase() ===
            old.toLowerCase()
        ) {

            replacement =
                alphabet[
                    (alphabet.indexOf(replacement) + 1) % 26
                ];
        }

        chars[position] = replacement;
    }

    return chars.join("");
}

function removeCharacter(name, seed) {

    const chars = Array.from(name);

    const positions = chars
        .map((char, i) => ({char, i}))
        .filter(x => /[a-z]/i.test(x.char))
        .map(x => x.i);

    const selected =
        positions[
            (seed * 19) % positions.length
        ];

    chars.splice(selected, 1);

    return chars.join("");
}

function buildCases(samples) {

    const cases = [];

    function add(group, sample, query, expectedKey) {

        cases.push({
            id: `${group}_${sample + 1}`,
            group,
            query,
            expectedKey
        });
    }

    samples.forEach((entry, i) => {

        const name = entry.name;

        const typo1 = mutate(name, 1, i + 1);

        const typo2 = mutate(name, 2, i + 1);

        const missing = removeCharacter(name, i + 1);

        add("EXACT", i, name, entry.key);

        add("TYPO_1", i, typo1, entry.key);

        add("TYPO_2", i, typo2, entry.key);

        add("MISSING", i, missing, entry.key);

        add(
            "CASE_FORMAT",
            i,
            "  " + name.toUpperCase()
                .replace(/\s+/g, "   ") + "  ",
            entry.key
        );

        // Arbitrary test suffix, not a real strength claim.
        add(
            "WITH_STRENGTH",
            i,
            name + " 250 mg",
            entry.key
        );

        let unknown =
            "zzqv" +
            digest("unknown-" + i).slice(0, 12);

        while (byFold.has(hybridNormalize(unknown))) {

            unknown += "z";
        }

        add(
            "UNKNOWN",
            i,
            unknown,
            null
        );
    });

    return cases;
}

function summarize(rows, method, group) {

    const selected = rows.filter(row =>
        row.method === method &&
        (
            group === "ALL" ||
            row.group === group
        )
    );

    const positive = selected.filter(row =>
        row.expectedKey !== null
    );

    const negative = selected.filter(row =>
        row.expectedKey === null
    );

    const top1 = positive.filter(row =>
        row.rank === 1
    ).length;

    const top5 = positive.filter(row =>
        row.rank >= 1 &&
        row.rank <= 5
    ).length;

    const missed = positive.filter(row =>
        row.candidateCount === 0
    ).length;

    const rejectedUnknown = negative.filter(row =>
        row.candidateCount === 0
    ).length;

    const wrongUnknown = negative.length -
        rejectedUnknown;

    const times = selected
        .map(row => row.processingMs)
        .sort((a, b) => a - b);

    const pct = (n, d) =>
        d ? Number((n / d * 100).toFixed(4)) : null;

    const percentile = p => times.length
        ? times[Math.ceil(times.length * p) - 1]
        : null;

    const mrr = positive.length
        ? positive.reduce(
            (sum, row) => sum +
            (row.rank > 0 ? 1 / row.rank : 0),
            0
        ) / positive.length
        : null;

    return {

        method,
        group,

        totalQueries: selected.length,

        positiveQueries: positive.length,
        negativeQueries: negative.length,

        top1Correct: top1,
        top5Correct: top5,

        top1AccuracyPercent:
            pct(top1, positive.length),

        top5RecallPercent:
            pct(top5, positive.length),

        MRR_at_5: mrr === null
            ? null
            : Number(mrr.toFixed(6)),

        noCandidatePositive: missed,

        unknownRejected: rejectedUnknown,

        unknownFalseAccepted: wrongUnknown,

        unknownRejectionPercent:
            pct(rejectedUnknown, negative.length),

        averageMs: times.length
            ? Number(
                (
                    times.reduce((a, b) => a + b, 0) /
                    times.length
                ).toFixed(4)
            )
            : null,

        p50Ms: percentile(0.50),
        p95Ms: percentile(0.95),

        maxMs: times.length
            ? times[times.length - 1]
            : null
    };
}

const csvCell = value => '"' +
    String(value ?? "")
        .replaceAll('"', '""') +
    '"';

async function saveCsv(filename, rows) {

    if (!rows.length) return;

    const keys = Object.keys(rows[0]);

    const csv = [
        keys.map(csvCell).join(","),
        ...rows.map(row =>
            keys.map(key => csvCell(row[key]))
                .join(",")
        )
    ].join("\r\n");

    await writeFile(
        path.join(output, filename),
        "\uFEFF" + csv,
        "utf8"
    );
}

try {

    if (!process.env.DATABASE_URL) {

        throw new Error("DATABASE_URL missing");
    }

    console.log("========== LOAD DAV CATALOG ==========");

    await client.connect();

    // Database transaction is explicitly read-only.
    await client.query("BEGIN READ ONLY");

    await client.query(
        "SET LOCAL statement_timeout = '120s'"
    );

    const versionResult = await client.query(`
        SELECT id, version, status
        FROM data_versions
        WHERE version = $1
    `, [VERSION]);

    if (versionResult.rows.length !== 1) {
        throw new Error("Catalog version not found");
    }

    const version = versionResult.rows[0];

    const started = performance.now();

    const query = await client.query(`
        SELECT
            id,
            name,
            "nameNormalized",
            "registrationNumber"
        FROM drugs
        WHERE "dataVersionId" = $1
          AND "isActive" = true
        ORDER BY id
    `, [version.id]);

    await client.query("COMMIT");

    const loadMs = Number(
        (performance.now() - started).toFixed(2)
    );

    console.log(
        "Active catalog records:",
        query.rows.length
    );

    const grouped = new Map();

    for (const drug of query.rows) {

        const key = normalize(drug.name);

        if (!key) continue;

        const existing = grouped.get(key);

        if (existing) {

            existing.productCount++;

            existing.normalizedKeys.add(
                drug.nameNormalized
            );

        } else {

            grouped.set(key, {
                key,
                name: drug.name,

                folded: hybridNormalize(drug.name),

                exampleProductId: drug.id,

                productCount: 1,

                normalizedKeys: new Set([
                    drug.nameNormalized
                ])
            });
        }
    }

    catalog = [...grouped.values()]
        .sort((a, b) => compareText(a.key, b.key));

    for (const entry of catalog) {

        for (const key of entry.normalizedKeys) {

            if (key) {
                addToMap(byExact, key, entry);
            }
        }

        addToMap(
            byFold,
            entry.folded,
            entry
        );
    }

    console.log(
        "Distinct normalized names:",
        catalog.length
    );

    console.log(
        "Catalog load time:",
        loadMs,
        "ms"
    );

    // Deterministic sampling, reproducible across runs.
    const eligible = catalog.filter(entry =>

        /^[a-z][a-z0-9 .()/-]+$/i.test(entry.name) &&

        entry.name.length >= 6 &&

        entry.name.length <= 40 &&

        entry.key.split(" ").length <= 6 &&

        Array.from(entry.name)
            .filter(c => /[a-z]/i.test(c))
            .length >= 4
    );

    const samples = eligible
        .map(entry => ({
            entry,
            hash: digest("V54:" + entry.key)
        }))
        .sort((a, b) =>
            compareText(a.hash, b.hash)
        )
        .slice(0, 100)
        .map(row => row.entry);

    if (samples.length !== 100) {

        throw new Error(
            "Insufficient eligible sample names"
        );
    }

    const cases = buildCases(samples);

    // Preserve and report mutations that coincide with
    // another actual catalog name rather than hide them.
    for (const item of cases) {

        const exact = byFold.get(
            hybridNormalize(item.query)
        ) ?? [];

        item.collision = item.expectedKey !== null &&
            exact.some(
                row => row.key !== item.expectedKey
            );
    }

    await writeFile(
        path.join(output, "matching_dataset.json"),
        JSON.stringify(cases, null, 2),
        "utf8"
    );

    console.log("========== MATCHING BENCHMARK ==========");

    console.log("Test cases:", cases.length);
    console.log("Methods:", METHODS.length);

    // Warm up V8 and matching functions.
    for (const method of METHODS) {

        match(samples[0].name, method);
    }

    const benchmarkStart = performance.now();

    for (let i = 0; i < cases.length; i++) {

        const item = cases[i];

        // Rotate order to reduce method-order bias.
        const offset = i % METHODS.length;

        const methods = [
            ...METHODS.slice(offset),
            ...METHODS.slice(0, offset)
        ];

        for (const method of methods) {

            const start = performance.now();

            const candidates = match(
                item.query,
                method
            );

            const processingMs = Number(
                (performance.now() - start).toFixed(4)
            );

            const index = candidates.findIndex(row =>
                row.key === item.expectedKey
            );

            const rank = index < 0 ? 0 : index + 1;

            details.push({

                id: item.id,

                group: item.group,

                method,

                query: item.query,

                expectedKey: item.expectedKey,

                collision: item.collision,

                candidateCount: candidates.length,

                rank,

                top1Correct: rank === 1,

                top5Correct: rank >= 1 && rank <= 5,

                unknownRejected:
                    item.expectedKey === null
                    ? candidates.length === 0
                    : null,

                selectedName:
                    candidates[0]?.name ?? null,

                selectedScore:
                    candidates[0]?.score ?? null,

                processingMs,

                candidates
            });
        }

        if ((i + 1) % 25 === 0) {

            console.log(
                `[${i + 1}/${cases.length}]`,
                "queries completed;",
                details.length,
                "method runs"
            );

            await writeFile(
                path.join(output, "matching_partial.json"),
                JSON.stringify(details),
                "utf8"
            );
        }
    }

    const summary = [];

    for (const method of METHODS) {

        for (const group of ["ALL", ...GROUPS]) {

            summary.push(
                summarize(details, method, group)
            );
        }
    }

    const overall = summary.filter(row =>
        row.group === "ALL"
    );

    const collisionFree = details.filter(row =>
        !row.collision
    );

    const report = {

        datasetType: "SYNTHETIC_QUERY_MUTATIONS",

        catalogVersion: version.version,

        catalogStatus: version.status,

        catalogRecords: query.rows.length,

        distinctNames: catalog.length,

        baseNames: samples.length,

        testCases: cases.length,

        totalRuns: details.length,

        queryCollisions:
            cases.filter(row => row.collision).length,

        catalogLoadMs: loadMs,

        benchmarkRuntimeMs: Number(
            (
                performance.now() - benchmarkStart
            ).toFixed(2)
        ),

        configuration: {

            exactPrefixMaxWords: 12,

            levenshteinThreshold: 0.70,

            hybridThresholds: {
                short: 0.80,
                medium: 0.75,
                long: 0.78
            },

            topK: 5,

            matchingUnit: "NORMALIZED_DRUG_NAME",

            candidateOnly: true,

            autoConfirm: false
        },

        overall,

        collisionFreeOverall:
            METHODS.map(method =>
                summarize(
                    collisionFree,
                    method,
                    "ALL"
                )
            ),

        summary,

        limitations: [

            "Name retrieval, not exact registered product identification.",

            "Synthetic query mutations are not an independent real OCR dataset.",

            "Unknown samples are artificial easy negatives.",

            "Latency measures in-memory matching, not HTTP response time.",

            "Catalog is not clinically verified.",

            "Candidate similarity does not imply therapeutic equivalence."
        ]
    };

    await writeFile(
        path.join(output, "matching_details.json"),
        JSON.stringify(details, null, 2),
        "utf8"
    );

    await writeFile(
        path.join(output, "matching_summary.json"),
        JSON.stringify(report, null, 2),
        "utf8"
    );

    await saveCsv(
        "matching_details.csv",
        details.map(({ candidates, ...row }) => ({
            ...row,
            candidates: JSON.stringify(candidates)
        }))
    );

    await saveCsv(
        "matching_summary.csv",
        summary
    );

    console.log("\n========== OVERALL RESULTS ==========");

    console.table(overall);

    console.log("\n========== RESULTS BY GROUP ==========");

    console.table(summary.map(row => ({

        method: row.method,

        group: row.group,

        top1: row.top1AccuracyPercent,

        top5: row.top5RecallPercent,

        unknownRejection:
            row.unknownRejectionPercent,

        averageMs: row.averageMs,

        p95Ms: row.p95Ms
    })));

    console.log("\n========== COLLISION-FREE RESULTS ==========");

    console.table(report.collisionFreeOverall);

    console.log(
        "Query collisions:",
        report.queryCollisions
    );

    console.log(
        "RESULT DIRECTORY:",
        output
    );

    console.log(
        "V5.4 MATCHING EVALUATION COMPLETED"
    );

} catch (error) {

    console.error(
        "EVALUATION FAILED:",
        error.code ?? "",
        error.message
    );

    process.exitCode = 1;

} finally {

    await client.end();
}