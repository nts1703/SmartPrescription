import pg from "pg";

const { Client } = pg;

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL not found");
}

const client = new Client({
    connectionString: process.env.DATABASE_URL
});

try {
    await client.connect();

    console.log("\n========== DATABASE CONNECTION ==========");

    const info = await client.query(`
        SELECT
            current_database() AS database,
            current_user AS username,
            current_setting('server_version') AS version,
            pg_size_pretty(
                pg_database_size(current_database())
            ) AS database_size,
            pg_database_size(
                current_database()
            ) AS database_bytes
    `);

    console.table(info.rows);

    console.log("\n========== DATABASE TABLES ==========");

    const tables = await client.query(`
        SELECT
            schemaname,
            relname AS table_name,
            n_live_tup AS estimated_rows,
            pg_size_pretty(
                pg_total_relation_size(relid)
            ) AS total_size
        FROM pg_stat_user_tables
        WHERE schemaname = 'public'
        ORDER BY relname
    `);

    console.table(tables.rows);

    console.log("\n========== EXACT ROW COUNTS ==========");

    const names = await client.query(`
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
        ORDER BY tablename
    `);

    const counts = [];

    for (const row of names.rows) {

        const name = row.tablename;

        const quoted = '"' +
            name.replaceAll('"', '""') + '"';

        const result = await client.query(
            `SELECT COUNT(*) AS count FROM public.${quoted}`
        );

        counts.push({
            table: name,
            rows: Number(result.rows[0].count)
        });
    }

    console.table(counts);

    console.log("\n========== MIGRATIONS ==========");

    const migrations = await client.query(`
        SELECT
            migration_name,
            started_at,
            finished_at,
            rolled_back_at,
            applied_steps_count
        FROM public._prisma_migrations
        ORDER BY started_at
    `);

    console.table(migrations.rows);

    console.log("\n========== DATABASE CONSTRAINTS ==========");

    const constraints = await client.query(`
        SELECT
            conname AS constraint_name,
            conrelid::regclass::text AS table_name,
            pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
        WHERE contype = 'c'
        AND connamespace = 'public'::regnamespace
        ORDER BY conname
    `);

    console.table(constraints.rows);

    console.log("\n========== SUMMARY ==========");

    console.log(JSON.stringify({
        database: info.rows[0].database,
        databaseBytes: Number(
            info.rows[0].database_bytes
        ),
        databaseSize: info.rows[0].database_size,
        totalTables: names.rows.length,
        applicationTables: names.rows.filter(
            row => row.tablename !== "_prisma_migrations"
        ).length,
        totalRows: counts.reduce(
            (sum, row) => sum + row.rows, 0
        ),
        migrations: migrations.rows.length,
        checkConstraints: constraints.rows.length,
        databaseModified: false
    }, null, 2));

} finally {
    await client.end();
}