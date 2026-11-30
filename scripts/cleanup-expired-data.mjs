import pg from 'pg';
import assert from 'node:assert/strict';
import { unlink } from 'node:fs/promises';
import path from 'node:path';

const TEST_HOST =
  'ep-calm-fog-biuo53dx.c-5.ap-southeast-1.aws.neon.tech';

const apply = process.argv.includes('--apply');

const url = new URL(
  process.env.TEST_DATABASE_URL ?? ''
);

assert.equal(
  url.hostname,
  TEST_HOST,
  'Cleanup requires the test database'
);

url.searchParams.set(
  'sslmode',
  'verify-full'
);

const client = new pg.Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 15000
});

const imagePattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.jpg$/;

const hashPattern = /^[a-f0-9]{64}$/;

async function removeFile(
  directory,
  filename
) {

  try {

    await unlink(
      path.join(directory, filename)
    );

    return 1;

  } catch (error) {

    if (error.code === 'ENOENT') {
      return 0;
    }

    throw new Error(
      'PRIVATE_FILE_CLEANUP_FAILED'
    );
  }
}

async function cleanup() {

  await client.connect();

  try {

    await client.query('BEGIN');

    await client.query(
      "SET LOCAL lock_timeout='10s'"
    );

    await client.query(
      "SET LOCAL statement_timeout='120s'"
    );

    const lock = await client.query(`
      SELECT pg_try_advisory_xact_lock(
        26300061
      ) AS acquired
    `);

    assert.equal(
      lock.rows[0].acquired,
      true,
      'Cleanup already running'
    );

    const sessions = await client.query(`
      SELECT id
      FROM public.guest_sessions

      WHERE
        "revokedAt" IS NOT NULL

        OR "expiresAt" <= clock_timestamp()

        OR "createdAt" <=
          clock_timestamp() - interval '24 hours'

        OR "lastActivityAt" <=
          clock_timestamp() - interval '30 minutes'

      ORDER BY id

      LIMIT 500

      FOR UPDATE SKIP LOCKED
    `);

    const guestIds =
      sessions.rows.map(row => row.id);

    const prescriptions = await client.query(`
      SELECT id, "imageKey"
      FROM public.prescriptions
      WHERE "guestSessionId" = ANY($1::text[])
      FOR UPDATE
    `,[guestIds]);

    const tokens = await client.query(`
      SELECT id, "tokenHash"
      FROM public.password_reset_tokens

      WHERE
        "usedAt" IS NOT NULL

        OR "expiresAt" <= clock_timestamp()

      ORDER BY id

      LIMIT 500

      FOR UPDATE SKIP LOCKED
    `);

    const imageKeys = [
      ...new Set(
        prescriptions.rows
          .map(row => row.imageKey)
          .filter(key => key !== null)
      )
    ];

    const hashes = [
      ...new Set(
        tokens.rows.map(row => row.tokenHash)
      )
    ];

    for (const key of imageKeys) {
      assert.match(key,imagePattern);
    }

    for (const hash of hashes) {
      assert.match(hash,hashPattern);
    }

    const summary = {

      mode: apply ? 'APPLY' : 'DRY_RUN',

      expiredGuestSessions:
        guestIds.length,

      temporaryPrescriptions:
        prescriptions.rowCount,

      expiredOrUsedResetTokens:
        tokens.rowCount,

      imageFiles:
        imageKeys.length,

      resetOutboxFiles:
        hashes.length,

      removedFiles: 0,

      databaseCommitted: false
    };

    if (!apply) {

      await client.query('ROLLBACK');

      console.log(
        JSON.stringify(summary,null,2)
      );

      console.log('CLEANUP DRY RUN PASSED');

      return;
    }

    // Never remove an image still referenced
    // by a different prescription.

    for (const key of imageKeys) {

      const references = await client.query(`
        SELECT count(*)::int AS total
        FROM public.prescriptions

        WHERE "imageKey"=$1

          AND (
            "guestSessionId" IS NULL
            OR NOT (
              "guestSessionId" = ANY($2::text[])
            )
          )
      `,[key,guestIds]);

      assert.equal(
        references.rows[0].total,
        0,
        'Image still referenced elsewhere'
      );
    }

    const imageRoot = path.join(
      process.cwd(),
      'data',
      'private',
      'prescription-images'
    );

    const outboxRoot = path.join(
      process.cwd(),
      'data',
      'private',
      'reset-test-outbox'
    );

    // Files belonging to expired records are
    // removed before deleting the cleanup references.

    for (const key of imageKeys) {

      summary.removedFiles += await removeFile(
        imageRoot,
        key
      );
    }

    for (const hash of hashes) {

      summary.removedFiles += await removeFile(
        outboxRoot,
        hash + '.json'
      );
    }

    const deletedGuests = await client.query(`
      DELETE FROM public.guest_sessions
      WHERE id = ANY($1::text[])
    `,[guestIds]);

    const deletedTokens = await client.query(`
      DELETE FROM public.password_reset_tokens
      WHERE id = ANY($1::text[])
    `,[
      tokens.rows.map(row => row.id)
    ]);

    assert.equal(
      deletedGuests.rowCount,
      guestIds.length
    );

    assert.equal(
      deletedTokens.rowCount,
      tokens.rowCount
    );

    await client.query('COMMIT');

    summary.databaseCommitted = true;

    console.log(
      JSON.stringify(summary,null,2)
    );

    console.log('CLEANUP APPLY PASSED');

  } catch (error) {

    await client.query('ROLLBACK').catch(()=>{});

    throw error;

  } finally {

    await client.end();
  }
}

cleanup().catch(error => {

  console.error(
    'CLEANUP FAILED:',
    error.code || error.message
  );

  process.exitCode = 1;
});