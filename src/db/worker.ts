/// <reference lib="webworker" />
// SQLite en un hilo aparte, con el fichero en el almacenamiento privado del navegador (OPFS).
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { Repository } from './repository';

let repository: Repository;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function open() {
  const sqlite3: any = await sqlite3InitModule();
  let pool: any;
  // Al recargar, la página anterior puede tardar un momento en soltar el fichero.
  for (let attempt = 0; ; attempt++) {
    try { pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'perdura', initialCapacity: 6, forceReinitIfPreviouslyFailed: true }); break; }
    catch (error) { if (attempt >= 7) throw error; await wait(150 * (attempt + 1)); }
  }
  const db = new pool.OpfsSAHPoolDb('/perdura.db');
  db.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
  repository = new Repository({ exec: (sql, bind) => { db.exec({ sql, bind }); }, rows: (sql, bind) => db.selectObjects(sql, bind) });
  return { empty: repository.isEmpty(), data: repository.load() };
}

self.onmessage = async ({ data: { id, type, data } }: MessageEvent) => {
  try { self.postMessage({ id, ok: true, value: type === 'open' ? await open() : repository.save(data) }); }
  catch (error) { self.postMessage({ id, ok: false, error: String((error as Error)?.message || error), name: (error as Error)?.name }); }
};
