import type { ArticleRecord, LedgerEntry, Preset } from './types';

const DB_NAME = 'youtube-to-article';
const DB_VERSION = 1;
const ARTICLES = 'articles';
const LEDGER = 'ledger';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ARTICLES)) {
        const s = db.createObjectStore(ARTICLES, { keyPath: 'key' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains(LEDGER)) {
        const s = db.createObjectStore(LEDGER, { keyPath: 'id', autoIncrement: true });
        s.createIndex('ts', 'ts');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Test helper: drop the cached connection. */
export function _resetDbForTests() {
  dbPromise = null;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name: string, mode: IDBTransactionMode) {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export const articleKey = (videoId: string, preset: Preset) => `${videoId}:${preset}`;

export async function getArticle(videoId: string, preset: Preset): Promise<ArticleRecord | undefined> {
  return wrap((await store(ARTICLES, 'readonly')).get(articleKey(videoId, preset)));
}

/** Insert or replace the single article for (videoId, preset). */
export async function putArticle(a: ArticleRecord): Promise<void> {
  await wrap((await store(ARTICLES, 'readwrite')).put(a));
}

export async function listArticles(): Promise<ArticleRecord[]> {
  const all: ArticleRecord[] = await wrap((await store(ARTICLES, 'readonly')).getAll());
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteArticle(videoId: string, preset: Preset): Promise<void> {
  await wrap((await store(ARTICLES, 'readwrite')).delete(articleKey(videoId, preset)));
}

/** Ledger is append-only: there is deliberately no update or delete API. */
export async function appendLedger(entry: Omit<LedgerEntry, 'id'>): Promise<number> {
  return (await wrap((await store(LEDGER, 'readwrite')).add(entry))) as number;
}

export async function getLedgerByIds(ids: number[]): Promise<LedgerEntry[]> {
  const s = await store(LEDGER, 'readonly');
  const rows = await Promise.all(ids.map((id) => wrap<LedgerEntry | undefined>(s.get(id))));
  return rows.filter((r): r is LedgerEntry => !!r);
}

export async function getAllLedger(): Promise<LedgerEntry[]> {
  return wrap((await store(LEDGER, 'readonly')).getAll());
}

export interface LedgerTotals {
  month: number;
  allTime: number;
}

export function totalsFromLedger(entries: LedgerEntry[], now: number = Date.now()): LedgerTotals {
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  let month = 0;
  let allTime = 0;
  for (const e of entries) {
    allTime += e.costUsd;
    if (e.ts >= monthStart) month += e.costUsd;
  }
  return { month, allTime };
}

export async function getLedgerTotals(now?: number): Promise<LedgerTotals> {
  return totalsFromLedger(await getAllLedger(), now);
}
