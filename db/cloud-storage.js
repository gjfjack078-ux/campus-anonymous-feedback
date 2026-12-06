const fs = require('node:fs');
const path = require('node:path');
const { gzipSync, gunzipSync } = require('node:zlib');
const { Pool } = require('pg');

const storageSchema = `
  CREATE TABLE IF NOT EXISTS campus_state (
    id integer PRIMARY KEY CHECK (id = 1),
    revision bigint NOT NULL DEFAULT 0,
    snapshot bytea
  );
  INSERT INTO campus_state (id) VALUES (1) ON CONFLICT DO NOTHING;
  CREATE TABLE IF NOT EXISTS campus_images (
    area text NOT NULL CHECK (area IN ('uploads', 'letters')),
    name text NOT NULL,
    content bytea NOT NULL,
    PRIMARY KEY (area, name)
  );
`;

function connect(connectionString) {
  return new Pool({ connectionString, max: 2, connectionTimeoutMillis: 10000 });
}

async function transaction(pool, work) {
  const client = await pool.connect();
  let discardClient = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '30s'; SET LOCAL statement_timeout = '30s'");
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}

async function setup(client) {
  await client.query('SELECT pg_advisory_xact_lock(458223100)');
  await client.query(storageSchema);
}

async function lockState(client) {
  const result = await client.query('SELECT revision, snapshot IS NOT NULL AS initialized FROM campus_state WHERE id = 1 FOR UPDATE');
  return result.rows[0];
}

async function storeSnapshot(client, snapshot) {
  const result = await client.query(
    'UPDATE campus_state SET revision = revision + 1, snapshot = $1 WHERE id = 1 RETURNING revision',
    [gzipSync(snapshot)]
  );
  return result.rows[0].revision;
}

function storeImage(client, area, name, content) {
  return client.query('INSERT INTO campus_images (area, name, content) VALUES ($1, $2, $3)', [area, name, content]);
}

function createCloudStorage({ pool, db, scratchDir, uploadDir }) {
  let revision;
  let pending = Promise.resolve();

  async function restore(client, state) {
    const result = state.initialized && await client.query('SELECT snapshot FROM campus_state WHERE id = 1');
    db.restore(path.join(scratchDir, 'data.db'), result ? gunzipSync(result.rows[0].snapshot) : undefined);
    revision = state.revision;
  }

  async function initialize() {
    revision = await transaction(pool, async client => {
      await setup(client);
      const state = await lockState(client);
      await restore(client, state);
      db.migrate();
      return storeSnapshot(client, db.snapshot());
    });
  }

  function unavailable(res) {
    if (res.destroyed) return;
    for (const name of res.getHeaderNames()) res.removeHeader(name);
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return '存储暂时不可用，请稍后重试。';
  }

  function middleware(req, res, next) {
    const nativeEnd = res.end;
    const work = async () => {
      if (res.destroyed) return;
      let response;
      let endReceived = false;
      try {
        const committedRevision = await transaction(pool, async client => {
          const state = await lockState(client);
          if (revision !== state.revision) await restore(client, state);
          if (res.destroyed) return revision;

          const initialChanges = db.changes();
          req.cloudStorageClient = client;
          // Dynamic routes send complete bodies. The session store callbacks complete synchronously.
          // Wait until both the route and its session write finish before sending the response.
          response = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
              reject(new Error('Dynamic request did not finish before the storage deadline.'));
              // Prevent a late upload callback from writing into a different request's SQLite state.
              process.exitCode = 1;
              setImmediate(() => process.exit(1));
            }, 90000).unref();
            res.end = (...args) => {
              if (!endReceived) {
                endReceived = true;
                clearTimeout(timeout);
                resolve(args);
              }
              return res;
            };
            next();
          });

          if (res.statusCode >= 500) throw new Error('The request ended with a server error.');
          if (db.changes() === initialChanges) return revision;
          if (!req.discardUploads && res.statusCode < 400) {
            for (const file of req.files || []) {
              const area = file.destination === uploadDir ? 'uploads' : 'letters';
              await storeImage(client, area, file.filename, fs.readFileSync(file.path));
            }
          }
          return storeSnapshot(client, db.snapshot());
        });
        revision = committedRevision;
      } catch (error) {
        revision = undefined;
        console.error('[cloud-storage]', error.message);
        response = [unavailable(res)];
      } finally {
        for (const file of req.files || []) {
          try { fs.rmSync(file.path, { force: true }); } catch (error) {
            console.error('[cloud-storage] Temporary image cleanup:', error.message);
          }
        }
      }
      if (response && !res.destroyed) nativeEnd.apply(res, response);
    };

    pending = pending.then(work).catch(error => {
      console.error('[cloud-storage]', error.message);
      res.destroy();
    });
  }

  async function readImage(req, area, name) {
    const result = await req.cloudStorageClient.query('SELECT content FROM campus_images WHERE area = $1 AND name = $2', [area, name]);
    return result.rows[0]?.content;
  }

  return { initialize, middleware, readImage };
}

module.exports = { connect, transaction, setup, lockState, storeSnapshot, storeImage, createCloudStorage };
