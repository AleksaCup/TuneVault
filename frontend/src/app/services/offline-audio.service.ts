import { Injectable } from '@angular/core';

export type OfflineTrackRecord = {
  trackKey: string;
  contentId: string;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  savedAt: string;
  blob: Blob;
};

const DB_NAME = 'tunevault-offline-db';
const DB_VERSION = 1;
const STORE_NAME = 'offline-tracks';

@Injectable({ providedIn: 'root' })
export class OfflineAudioService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  async get(trackKey: string): Promise<OfflineTrackRecord | null> {
    if (!trackKey) return null;
    const db = await this.getDb();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(trackKey);

      req.onsuccess = () => resolve((req.result as OfflineTrackRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to read offline track'));
    });
  }

  async put(record: OfflineTrackRecord): Promise<void> {
    const db = await this.getDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store offline track'));
      tx.onabort = () => reject(tx.error ?? new Error('Offline track transaction aborted'));
    });
  }

  async remove(trackKey: string): Promise<void> {
    if (!trackKey) return;
    const db = await this.getDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(trackKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to remove offline track'));
      tx.onabort = () => reject(tx.error ?? new Error('Offline remove transaction aborted'));
    });
  }

  private async getDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is not available in this browser'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'trackKey' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
      request.onblocked = () => reject(new Error('IndexedDB upgrade is blocked by another tab'));
    });

    return this.dbPromise;
  }
}

