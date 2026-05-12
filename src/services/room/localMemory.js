const MEMORY_DB_NAME = 'tsukuyomi-room-memory';
const MEMORY_STORE = 'memories';

export function getLocalMemoryUserKey() {
  let id = localStorage.getItem('roomMemoryGuestId');
  if (!id) {
    id = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('roomMemoryGuestId', id);
  }
  return id.startsWith('guest:') ? id : `guest:${id}`;
}

function openMemoryDb() {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MEMORY_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const store = db.objectStoreNames.contains(MEMORY_STORE)
        ? request.transaction.objectStore(MEMORY_STORE)
        : db.createObjectStore(MEMORY_STORE, { keyPath: 'id' });
      if (!store.indexNames.contains('userKey')) store.createIndex('userKey', 'userKey', { unique: false });
      if (!store.indexNames.contains('createdAt')) store.createIndex('createdAt', 'createdAt', { unique: false });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function txToPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  });
}

function makeId() {
  return `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeMemory(record) {
  return {
    id: record.id || makeId(),
    userKey: String(record.userKey || 'guest:default'),
    type: String(record.type || 'conversation'),
    summary: String(record.summary || '').trim(),
    content: String(record.content || '').trim(),
    importance: Number.isFinite(Number(record.importance)) ? Number(record.importance) : 0.5,
    confidence: Number.isFinite(Number(record.confidence)) ? Number(record.confidence) : 0.8,
    tags: Array.isArray(record.tags) ? record.tags : String(record.tags || '').split(',').map((item) => item.trim()).filter(Boolean),
    metadata: record.metadata && typeof record.metadata === 'object' ? record.metadata : {},
    createdAt: record.createdAt || new Date().toISOString(),
    updatedAt: record.updatedAt || new Date().toISOString()
  };
}

export async function listLocalMemories(userKey, { limit = 80, type = '' } = {}) {
  const db = await openMemoryDb();
  if (!db) return [];
  const tx = db.transaction(MEMORY_STORE, 'readonly');
  const index = tx.objectStore(MEMORY_STORE).index('userKey');
  const records = await requestToPromise(index.getAll(IDBKeyRange.only(userKey)));
  await txToPromise(tx).catch(() => {});
  return records
    .filter((item) => !type || item.type === type)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, limit)
    .map((item) => normalizeMemory(item));
}

export async function searchLocalMemories(userKey, query, { limit = 80, type = '' } = {}) {
  const db = await openMemoryDb();
  if (!db) return [];
  const records = await listLocalMemories(userKey, { limit: 500, type });
  const keyword = String(query || '').trim().toLowerCase();
  return records
    .filter((item) => {
      if (!keyword) return true;
      return `${item.summary}\n${item.content}\n${item.type}\n${item.tags.join(' ')}`.toLowerCase().includes(keyword);
    })
    .slice(0, limit);
}

export async function getLocalMemory(userKey, id) {
  const db = await openMemoryDb();
  if (!db) return null;
  const tx = db.transaction(MEMORY_STORE, 'readonly');
  const item = await requestToPromise(tx.objectStore(MEMORY_STORE).get(String(id || '')));
  await txToPromise(tx).catch(() => {});
  if (!item || item.userKey !== userKey) return null;
  return normalizeMemory(item);
}

export async function saveLocalMemory(userKey, payload = {}) {
  const db = await openMemoryDb();
  if (!db) return null;
  const memory = normalizeMemory({ ...payload, userKey, updatedAt: new Date().toISOString() });
  const tx = db.transaction(MEMORY_STORE, 'readwrite');
  tx.objectStore(MEMORY_STORE).put(memory);
  await txToPromise(tx);
  return memory;
}

export async function deleteLocalMemory(userKey, id) {
  const db = await openMemoryDb();
  if (!db) return 0;
  const existing = await getLocalMemory(userKey, id);
  if (!existing) return 0;
  const tx = db.transaction(MEMORY_STORE, 'readwrite');
  tx.objectStore(MEMORY_STORE).delete(existing.id);
  await txToPromise(tx);
  return 1;
}

export async function clearLocalMemories(userKey) {
  const db = await openMemoryDb();
  if (!db) return 0;
  const records = await listLocalMemories(userKey, { limit: 5000 });
  if (!records.length) return 0;
  const tx = db.transaction(MEMORY_STORE, 'readwrite');
  const store = tx.objectStore(MEMORY_STORE);
  records.forEach((item) => store.delete(item.id));
  await txToPromise(tx);
  return records.length;
}

export async function countLocalMemories(userKey) {
  return (await listLocalMemories(userKey, { limit: 5000 })).length;
}
