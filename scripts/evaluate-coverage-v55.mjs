import pg from "pg";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const client = new pg.Client({
    connectionString: process.env.DATABASE_URL
});

const output = path.resolve(
    "data/evaluation/results",
    "coverage_v55_" +
    new Date().toISOString().replace(/[:.]/g, "-")
);

try {

    await client.connect();

    await client.query("BEGIN READ ONLY");

    const v = await client.query(`
        SELECT id, version, status
        FROM data_versions
        WHERE version = $1
    `, [
        "smartprescription-catalog-20261129-draft-v1"
    ]);

    if (v.rows.length !== 1) {
        throw new Error("Catalog version not found");
    }

    const version = v.rows[0];

    const queries = {

        drugs: `
            SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (
                    WHERE "isActive" = true
                )::int AS active,
                COUNT(*) FILTER (
                    WHERE "isExpired" = true
                )::int AS expired,
                COUNT(*) FILTER (
                    WHERE "isWithdrawn" = true
                )::int AS withdrawn
            FROM drugs
            WHERE "dataVersionId" = $1
        `,

        drugMapping: `
            SELECT
                "ingredientMappingStatus"::text AS status,
                COUNT(*)::int AS count
            FROM drugs
            WHERE "dataVersionId" = $1
            GROUP BY "ingredientMappingStatus"
            ORDER BY count DESC
        `,

        ingredients: `
            SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (
                    WHERE "ddinterId" IS NOT NULL
                )::int AS ddinter
            FROM active_ingredients
            WHERE "dataVersionId" = $1
        `,

        ingredientLinks: `
            SELECT
                di."mappingStatus"::text AS status,
                COUNT(*)::int AS count
            FROM drug_ingredients di
            JOIN drugs d ON d.id = di."drugId"
            WHERE d."dataVersionId" = $1
            GROUP BY di."mappingStatus"
            ORDER BY count DESC
        `,

        aliases: `
            SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (
                    WHERE a."isVerified" = true
                )::int AS verified
            FROM active_ingredient_aliases a
            JOIN active_ingredients i
              ON i.id = a."ingredientId"
            WHERE i."dataVersionId" = $1
        `,

        interactions: `
            SELECT
                level::text AS level,
                COUNT(*)::int AS count
            FROM drug_interactions
            WHERE "dataVersionId" = $1
            GROUP BY level
            ORDER BY count DESC
        `,

        interactionEvidence: `
            SELECT
                evidence::text AS evidence,
                COUNT(*)::int AS count
            FROM drug_interactions
            WHERE "dataVersionId" = $1
            GROUP BY evidence
        `,

        dosageRules: `
            SELECT COUNT(*)::int AS total
            FROM dosage_rules
            WHERE "dataVersionId" = $1
        `
    };

    const results = {};

    for (const [name, sql] of Object.entries(queries)) {

        const result = await client.query(
            sql,
            [version.id]
        );

        results[name] = result.rows;

        console.log("\n========== " + name + " ==========");

        console.table(result.rows);
    }

    await client.query("COMMIT");

    const report = {
        version: version.version,
        status: version.status,
        measuredAt: new Date().toISOString(),
        results,
        clinicalValidation: false,
        notice:
            "Source coverage statistics, not clinical accuracy."
    };

    await mkdir(output, { recursive: true });

    await writeFile(
        path.join(output, "coverage_summary.json"),
        JSON.stringify(report, null, 2),
        "utf8"
    );

    const csv = [
        "section,metric,value",
        ...Object.entries(results).flatMap(
            ([section, rows]) =>
                rows.flatMap((row, index) =>
                    Object.entries(row).map(
                        ([key, value]) =>
                            [section, `${index}_${key}`, value]
                                .map(x => '"' + String(x ?? "")
                                    .replaceAll('"', '""') + '"')
                                .join(",")
                    )
                )
        )
    ].join("\r\n");

    await writeFile(
        path.join(output, "coverage_summary.csv"),
        "\uFEFF" + csv,
        "utf8"
    );

    console.log("\nRESULT DIRECTORY:", output);
    console.log("V5.5 DATA COVERAGE COMPLETED");

} catch (error) {

    console.error("COVERAGE FAILED:", error.message);
    process.exitCode = 1;

} finally {

    await client.end();
}