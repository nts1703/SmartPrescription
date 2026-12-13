
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";

import {
    selectTopCandidates,
    MAX_MATCH_CANDIDATES
} from "../src/lib/backend/matching-policy";

type Candidate = {
    id: string;
    score: number;
    name: string;
};

type Fixture = {
    id: string;
    category: string;
    input: Candidate[];
    expected: Candidate[];
};

const fixtures: Fixture[] = [];

function candidate(
    id: string,
    score: number
): Candidate {
    return {
        id,
        score,
        name: `Synthetic-${id}`
    };
}

function add(
    category: string,
    input: Candidate[],
    expected: Candidate[]
) {
    fixtures.push({
        id: `CR-${String(fixtures.length + 1)
            .padStart(3, "0")}`,
        category,
        input,
        expected
    });
}

for (let i = 1; i <= 10; i++) {
    const prefix = `SYN-${i}`;

    const a = candidate(`${prefix}-A`, 1);
    const b = candidate(`${prefix}-B`, 0.9);
    const c = candidate(`${prefix}-C`, 0.8);
    const d = candidate(`${prefix}-D`, 0.7);
    const e = candidate(`${prefix}-E`, 0.6);

    // CR-01: Sort by descending score
    add(
        "score_order",
        [c, a, b],
        [a, b, c]
    );

    // CR-02: Maximum three candidates
    add(
        "candidate_limit",
        [e, d, c, b, a],
        [a, b, c]
    );

    // CR-03: Keep highest duplicate score
    add(
        "duplicate_ids",
        [
            candidate(a.id, 0.2),
            b,
            a,
            c
        ],
        [a, b, c]
    );

    // CR-04: Deterministic tie order
    const tieA = candidate(`${prefix}-A`, 0.9);
    const tieB = candidate(`${prefix}-B`, 0.9);
    const tieC = candidate(`${prefix}-C`, 0.9);

    add(
        "tie_order",
        [tieC, tieB, tieA],
        [tieA, tieB, tieC]
    );

    // CR-05: Empty input
    add(
        "empty_input",
        [],
        []
    );

    // CR-06: Single candidate
    add(
        "single_candidate",
        [a],
        [a]
    );

    // CR-07: Reject invalid candidates
    add(
        "invalid_candidates",
        [
            candidate("", 1),
            candidate(" ", 1),
            candidate(`${prefix}-NEG`, -0.1),
            candidate(`${prefix}-HIGH`, 1.1),
            candidate(`${prefix}-NAN`, NaN),
            candidate(`${prefix}-INF`, Infinity),
            a
        ],
        [a]
    );

    // CR-08: Preserve metadata
    const metadataCandidate = {
        ...a,
        name: `Synthetic metadata ${i}`
    };

    add(
        "metadata_preservation",
        [b, metadataCandidate],
        [metadataCandidate, b]
    );

    // CR-09: Preserve distinct IDs
    const first = {
        ...a,
        name: "Synthetic shared name"
    };

    const second = {
        ...b,
        name: "Synthetic shared name"
    };

    add(
        "distinct_candidates",
        [second, first],
        [first, second]
    );

    // CR-10: Combined policy
    add(
        "combined_policy",
        [
            d,
            candidate(a.id, 0.1),
            c,
            candidate("", 1),
            b,
            a,
            e
        ],
        [a, b, c]
    );
}

assert.equal(fixtures.length, 100);
assert.equal(MAX_MATCH_CANDIDATES, 3);

function evaluate(fixture: Fixture) {
    const before = fixture.input.map(
        item => ({ ...item })
    );

    const started = performance.now();

    const actual = selectTopCandidates(
        fixture.input
    );

    const processingMs =
        performance.now() - started;

    let expectedMatch = true;
    let inputPreserved = true;
    let deterministic = true;

    try {
        assert.deepEqual(
            actual,
            fixture.expected
        );
    } catch {
        expectedMatch = false;
    }

    try {
        assert.deepEqual(
            fixture.input,
            before
        );
    } catch {
        inputPreserved = false;
    }

    // Repeat each case five times
    for (let i = 0; i < 5; i++) {
        try {
            assert.deepEqual(
                selectTopCandidates(fixture.input),
                actual
            );
        } catch {
            deterministic = false;
        }
    }

    const limitRespected =
        actual.length <= MAX_MATCH_CANDIDATES;

    const uniqueIds =
        new Set(actual.map(item => item.id))
            .size === actual.length;

    const validScores = actual.every(item =>
        Number.isFinite(item.score) &&
        item.score >= 0 &&
        item.score <= 1
    );

    const passed =
        expectedMatch &&
        inputPreserved &&
        deterministic &&
        limitRespected &&
        uniqueIds &&
        validScores;

    return {
        id: fixture.id,
        category: fixture.category,
        input: before,
        expected: fixture.expected,
        actual,
        expectedMatch,
        inputPreserved,
        deterministic,
        limitRespected,
        uniqueIds,
        validScores,
        processingMs,
        passed
    };
}

const details = fixtures.map(evaluate);

type Detail = typeof details[number];

function summarize(
    category: string,
    rows: Detail[]
) {
    const passed = rows.filter(
        row => row.passed
    ).length;

    const times = rows
        .map(row => row.processingMs)
        .sort((a, b) => a - b);

    return {
        category,
        samples: rows.length,
        passed,
        failed: rows.length - passed,

        passRate: Number(
            (passed / rows.length * 100)
                .toFixed(4)
        ),

        inputPreservationRate: Number(
            (
                rows.filter(
                    row => row.inputPreserved
                ).length / rows.length * 100
            ).toFixed(4)
        ),

        deterministicRate: Number(
            (
                rows.filter(
                    row => row.deterministic
                ).length / rows.length * 100
            ).toFixed(4)
        ),

        limitComplianceRate: Number(
            (
                rows.filter(
                    row => row.limitRespected
                ).length / rows.length * 100
            ).toFixed(4)
        ),

        averageProcessingMs: Number(
            (
                times.reduce(
                    (sum, value) => sum + value,
                    0
                ) / times.length
            ).toFixed(6)
        ),

        p95ProcessingMs: Number(
            times[
                Math.ceil(times.length * 0.95) - 1
            ].toFixed(6)
        )
    };
}

const categories = [
    ...new Set(
        fixtures.map(item => item.category)
    )
];

const summary = [
    summarize("ALL", details),

    ...categories.map(category =>
        summarize(
            category,
            details.filter(
                row => row.category === category
            )
        )
    )
];

const failures = details.filter(
    row => !row.passed
);

const outputDir = path.resolve(
    "data/evaluation/results",
    "matching_v548_ranking_" +
    new Date().toISOString()
        .replace(/[:.]/g, "-")
);

mkdirSync(outputDir, { recursive: true });

function saveJson(
    filename: string,
    value: unknown
) {
    writeFileSync(
        path.join(outputDir, filename),
        JSON.stringify(
            value,
            (_key, item) =>
                typeof item === "number" &&
                !Number.isFinite(item)
                    ? String(item)
                    : item,
            2
        ),
        "utf8"
    );
}

saveJson(
    "matching_ranking_details.json",
    details
);

saveJson(
    "matching_ranking_summary.json",
    summary
);

saveJson(
    "matching_ranking_failures.json",
    failures
);

console.log(
    "\n===== V548 CANDIDATE RANKING ====="
);

console.table(summary);

console.log("Total fixtures:", fixtures.length);
console.log("Passed:", details.length - failures.length);
console.log("Failed:", failures.length);
console.log("Output directory:", outputDir);

if (failures.length === 0) {
    console.log("RANKING BENCHMARK: PASS");
} else {
    console.log("RANKING BENCHMARK: FAIL");
    process.exitCode = 1;
}
