
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

type CatalogItem = {
    id: string;
    name: string;
    nameNormalized: string;
    aliases: string[];
    attribute: string;
    isActive: boolean;
    dataVersionId: string;
};

type TestCase = {
    id: string;
    category: string;
    query: string;
    attribute: string | null;
    expectedIds: string[];
    requiresReview: boolean;
    synthetic: boolean;
};

const outputDir = path.resolve(
    "data/evaluation/matching"
);

mkdirSync(outputDir, { recursive: true });

const catalog: CatalogItem[] = [];
const samples: TestCase[] = [];

const prefixes = [
    "Avel", "Borin", "Cevan", "Dorin",
    "Elvar", "Ferin", "Gavel", "Havin",
    "Iver", "Jorin"
];

const suffixes = [
    "nexa", "luma", "veta", "mora", "sena"
];

const normalize = (value: string) =>
    value.normalize("NFC")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

for (const prefix of prefixes) {
    for (const suffix of suffixes) {
        const name = `${prefix}${suffix}`;
        const index = catalog.length + 1;

        catalog.push({
            id: `SYN-${String(index).padStart(3, "0")}`,
            name,
            nameNormalized: normalize(name),
            aliases: [`Fixture Alias ${index}`],
            attribute: "TYPE-A",
            isActive: true,
            dataVersionId: "SYNTHETIC-V548"
        });
    }
}

function add(
    category: string,
    query: string,
    expectedIds: string[],
    attribute: string | null = null
) {
    samples.push({
        id: `MT-${String(samples.length + 1).padStart(3, "0")}`,
        category,
        query,
        attribute,
        expectedIds,
        requiresReview: true,
        synthetic: true
    });
}

// 1. Exact matching: 50
for (const item of catalog.slice(0, 50)) {
    add("exact", item.name, [item.id]);
}

// 2. Alias matching: 40
for (const item of catalog.slice(0, 40)) {
    add("alias", item.aliases[0], [item.id]);
}

// 3. Single-character errors: 40
for (const item of catalog.slice(0, 40)) {
    const query =
        item.name.slice(0, 2) +
        "x" +
        item.name.slice(3);

    add("typo_one", query, [item.id]);
}

// 4. Two-character errors: 30
for (const item of catalog.slice(0, 30)) {
    const query =
        item.name.slice(0, 1) +
        "zz" +
        item.name.slice(3);

    add("typo_two", query, [item.id]);
}

// 5. Formatting variations: 30
for (const item of catalog.slice(0, 30)) {
    add(
        "format_variation",
        `  ${item.name.toUpperCase()}  `,
        [item.id]
    );
}

// 6. Attribute matching: 40
for (const item of catalog.slice(0, 20)) {
    const variant: CatalogItem = {
        ...item,
        id: `${item.id}-B`,
        attribute: "TYPE-B",
        aliases: []
    };

    catalog.push(variant);

    add("attribute", item.name, [item.id], "TYPE-A");

    add(
        "attribute",
        item.name,
        [variant.id],
        "TYPE-B"
    );
}

// 7. Ambiguous names: 30
for (const item of catalog.slice(0, 20)) {
    add(
        "ambiguous",
        item.name,
        [item.id, `${item.id}-B`]
    );
}

for (let i = 0; i < 10; i++) {
    const item = catalog[i];

    add(
        "ambiguous",
        item.name.toUpperCase(),
        [item.id, `${item.id}-B`]
    );
}

// 8. Unknown queries: 40
for (let i = 1; i <= 40; i++) {
    add(
        "unknown",
        `Unlisted Fixture ${i}`,
        []
    );
}

const categories: Record<string, number> = {};

/**
 * V548 Dataset Label Correction
 * Preserve all valid synthetic record IDs
 * when the input does not distinguish variants.
 */

const labelCorrections: Record<string, number> = {};

for (const sample of samples) {
    const supportedCategories = [
        "exact",
        "format_variation",
        "typo_one",
        "typo_two"
    ];

    if (!supportedCategories.includes(sample.category)) {
        continue;
    }

    if (sample.attribute !== null) {
        continue;
    }

    const expectedNames = new Set(
        catalog
            .filter(item =>
                sample.expectedIds.includes(item.id)
            )
            .map(item => item.nameNormalized)
    );

    const validIds = catalog
        .filter(item =>
            item.isActive &&
            item.dataVersionId === "SYNTHETIC-V548" &&
            expectedNames.has(item.nameNormalized)
        )
        .map(item => item.id)
        .sort();

    const previousIds = [...sample.expectedIds].sort();

    if (
        JSON.stringify(previousIds) !==
        JSON.stringify(validIds)
    ) {
        sample.expectedIds = validIds;

        labelCorrections[sample.category] =
            (labelCorrections[sample.category] ?? 0) + 1;
    }
}

console.log("\n===== V548 LABEL CORRECTIONS =====");

console.table(labelCorrections);

console.log(
    "TOTAL CORRECTED LABELS:",
    Object.values(labelCorrections)
        .reduce((sum, count) => sum + count, 0)
);


for (const sample of samples) {
    categories[sample.category] =
        (categories[sample.category] ?? 0) + 1;
}

const ids = new Set(catalog.map(item => item.id));

if (ids.size !== catalog.length) {
    throw new Error("Duplicate catalog IDs");
}

if (samples.length !== 300) {
    throw new Error("Expected exactly 300 samples");
}

for (const sample of samples) {
    for (const id of sample.expectedIds) {
        if (!ids.has(id)) {
            throw new Error(`Invalid expected ID: ${id}`);
        }
    }
}

writeFileSync(
    path.join(outputDir, "catalog.json"),
    JSON.stringify(catalog, null, 2),
    "utf8"
);

writeFileSync(
    path.join(outputDir, "manifest.json"),
    JSON.stringify(samples, null, 2),
    "utf8"
);

writeFileSync(
    path.join(outputDir, "summary.json"),
    JSON.stringify({
        synthetic: true,
        catalogRecords: catalog.length,
        totalSamples: samples.length,
        categories
    }, null, 2),
    "utf8"
);

console.log("\n===== V548 MATCHING DATASET =====");
console.log("Catalog records:", catalog.length);
console.log("Total samples:", samples.length);
console.table(categories);
console.log("Output directory:", outputDir);
console.log("DATASET GENERATION: PASS");
