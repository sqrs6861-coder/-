import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'salim-hq-store.json');
const PORT = Number(process.env.PORT) || 3000;

export interface SyncRecord {
  id: string;
  updatedAt?: string;
  syncedAt?: string;
  deleted?: boolean;
  [key: string]: unknown;
}

export type SyncCollectionMap = Record<string, SyncRecord[]>;

export interface CentralStore {
  version: number;
  lastSyncedAt: string;
  resetEpoch?: string;
  collections: SyncCollectionMap;
}

function createEmptyStore(): CentralStore {
  return {
    version: 1,
    lastSyncedAt: new Date().toISOString(),
    collections: {},
  };
}

function ensureStore(): CentralStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  if (!fs.existsSync(STORE_FILE)) {
    const initial = createEmptyStore();
    fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CentralStore>;
    return {
      version: typeof parsed.version === 'number' && Number.isFinite(parsed.version) ? parsed.version : 1,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : new Date().toISOString(),
      resetEpoch: typeof parsed.resetEpoch === 'string' ? parsed.resetEpoch : undefined,
      collections: parsed.collections && typeof parsed.collections === 'object' ? parsed.collections : {},
    };
  } catch {
    return createEmptyStore();
  }
}

function writeStore(store: CentralStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  const tempFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tempFile, STORE_FILE);
}

function parseIsoMs(value: unknown, fallback = 0): number {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function countActiveRecords(collections: SyncCollectionMap): number {
  let count = 0;
  for (const list of Object.values(collections)) {
    if (Array.isArray(list)) {
      count += list.filter((item) => item && !item.deleted).length;
    }
  }
  return count;
}

function normalizeCollections(input: unknown): SyncCollectionMap {
  const clean: SyncCollectionMap = {};
  if (!input || typeof input !== 'object') return clean;
  for (const [col, list] of Object.entries(input as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    clean[col] = list
      .filter((item): item is SyncRecord => Boolean(item && typeof item === 'object' && typeof (item as SyncRecord).id === 'string'))
      .map((item) => ({
        ...item,
        updatedAt: item.updatedAt || new Date().toISOString(),
      }));
  }
  return clean;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({limit: '25mb'}));

  // Health & Sync Connectivity Check
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const store = ensureStore();
    res.json({
      ok: true,
      server: 'salim-marib-hq',
      version: store.version,
      resetEpoch: store.resetEpoch || null,
      lastSyncedAt: store.lastSyncedAt,
      totalRecords: countActiveRecords(store.collections),
      timestamp: new Date().toISOString(),
    });
  });

  // Seed central store atomically ONLY if it is currently empty (first device connecting)
  app.post('/api/sync/bootstrap', (req, res) => {
    try {
      const store = ensureStore();
      const isEmpty = Object.keys(store.collections).length === 0;
      if (!isEmpty) {
        res.json({
          ok: true,
          seeded: false,
          version: store.version,
          resetEpoch: store.resetEpoch || null,
          lastSyncedAt: store.lastSyncedAt,
          collections: store.collections,
        });
        return;
      }

      const body = req.body as {collections?: unknown};
      const incomingCollections = normalizeCollections(body?.collections);
      const nowIso = new Date().toISOString();
      const nextStore: CentralStore = {
        version: store.version + 1,
        lastSyncedAt: nowIso,
        resetEpoch: store.resetEpoch,
        collections: incomingCollections,
      };
      writeStore(nextStore);
      res.json({
        ok: true,
        seeded: true,
        version: nextStore.version,
        resetEpoch: nextStore.resetEpoch || null,
        lastSyncedAt: nextStore.lastSyncedAt,
        collections: nextStore.collections,
      });
    } catch (error) {
      res.status(500).json({ok: false, error: error instanceof Error ? error.message : 'Bootstrap failed'});
    }
  });

  // Push pending offline mutations from branch/mobile devices to central store
  app.post('/api/sync/push', (req, res) => {
    try {
      const body = req.body as {
        deviceId?: string;
        branchId?: string;
        mutations?: Array<{
          collection: string;
          operation: 'upsert' | 'delete';
          recordId: string;
          payload?: Record<string, unknown>;
          updatedAt?: string;
        }>;
      };

      const mutations = Array.isArray(body?.mutations) ? body.mutations : [];
      const store = ensureStore();
      const nowIso = new Date().toISOString();
      let changedCount = 0;

      for (const mut of mutations) {
        if (!mut?.collection || !mut?.recordId) continue;
        if (!store.collections[mut.collection]) {
          store.collections[mut.collection] = [];
        }
        const list = store.collections[mut.collection];
        const idx = list.findIndex((item) => item.id === mut.recordId);
        const mutationTs = mut.updatedAt || nowIso;
        const incomingDate = parseIsoMs(mutationTs, Date.now());
        const existingDate = idx >= 0 ? parseIsoMs(list[idx].updatedAt, 0) : -1;

        if (mut.operation === 'delete') {
          const tombstone: SyncRecord = {
            id: mut.recordId,
            deleted: true,
            updatedAt: mutationTs,
            syncedAt: nowIso,
          };
          if (idx >= 0) {
            if (incomingDate >= existingDate) {
              list[idx] = tombstone;
              changedCount += 1;
            }
          } else {
            list.push(tombstone);
            changedCount += 1;
          }
        } else if (mut.payload) {
          const incoming: SyncRecord = {
            ...mut.payload,
            id: mut.recordId,
            deleted: false,
            updatedAt: typeof mut.payload.updatedAt === 'string' && mut.payload.updatedAt ? mut.payload.updatedAt : mutationTs,
            syncedAt: nowIso,
          };
          const payloadDate = parseIsoMs(incoming.updatedAt, incomingDate);
          if (idx >= 0) {
            if (payloadDate >= existingDate) {
              list[idx] = incoming;
              changedCount += 1;
            }
          } else {
            list.push(incoming);
            changedCount += 1;
          }
        }
      }

      if (changedCount > 0) {
        store.version += 1;
        store.lastSyncedAt = nowIso;
        writeStore(store);
      }

      res.json({
        ok: true,
        applied: mutations.length,
        changed: changedCount,
        version: store.version,
        resetEpoch: store.resetEpoch || null,
        lastSyncedAt: store.lastSyncedAt,
      });
    } catch (error) {
      res.status(500).json({ok: false, error: error instanceof Error ? error.message : 'Sync push failed'});
    }
  });

  // Pull central state (supports ?sinceVersion=N for lightweight polling)
  app.get('/api/sync/pull', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const store = ensureStore();
      const sinceRaw = req.query.sinceVersion;
      const sinceVersion = typeof sinceRaw === 'string' && sinceRaw.trim() ? Number(sinceRaw) : NaN;
      if (Number.isFinite(sinceVersion) && sinceVersion === store.version) {
        res.json({
          ok: true,
          unchanged: true,
          version: store.version,
          resetEpoch: store.resetEpoch || null,
          lastSyncedAt: store.lastSyncedAt,
        });
        return;
      }

      res.json({
        ok: true,
        unchanged: false,
        version: store.version,
        resetEpoch: store.resetEpoch || null,
        lastSyncedAt: store.lastSyncedAt,
        collections: store.collections,
      });
    } catch (error) {
      res.status(500).json({ok: false, error: error instanceof Error ? error.message : 'Sync pull failed'});
    }
  });

  // Full central backup download
  app.get('/api/backup', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const store = ensureStore();
    res.json(store);
  });

  // Full restore / reset to central store (propagates cleanly to all connected devices via resetEpoch)
  app.post('/api/restore', (req, res) => {
    try {
      const payload = req.body as {collections?: unknown};
      if (!payload || typeof payload.collections !== 'object') {
        res.status(400).json({ok: false, error: 'Invalid backup payload'});
        return;
      }
      const prev = ensureStore();
      const nowIso = new Date().toISOString();
      const nextStore: CentralStore = {
        version: prev.version + 1,
        lastSyncedAt: nowIso,
        resetEpoch: nowIso,
        collections: normalizeCollections(payload.collections),
      };
      writeStore(nextStore);
      res.json({
        ok: true,
        lastSyncedAt: nextStore.lastSyncedAt,
        version: nextStore.version,
        resetEpoch: nextStore.resetEpoch,
      });
    } catch (error) {
      res.status(500).json({ok: false, error: error instanceof Error ? error.message : 'Restore failed'});
    }
  });

  // Ensure any unknown /api route always responds with clean JSON 404 rather than HTML SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ok: false, error: 'مسار المزامنة المطلوب غير موجود'});
  });

  const httpServer = http.createServer(app);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
        forwardConsole: false,
      },
      appType: 'spa',
    });

    // Prevent @vite/client from opening doomed WebSocket connections when HMR is disabled
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
export class ErrorOverlay {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Salim Transport HQ Sync & App Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
