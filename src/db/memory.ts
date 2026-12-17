// Abre los bytes de una base SQLite ajena en memoria. Se usa para leer paquetes de Anki.
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

export async function openBytes() {
  const sqlite3: any = await sqlite3InitModule();
  const { capi, wasm } = sqlite3;
  const opened: any[] = [];
  const open = (bytes: Uint8Array) => {
    const db = new sqlite3.oo1.DB(':memory:', 'c'); opened.push(db);
    const pointer = wasm.allocFromTypedArray(bytes);
    db.checkRc(capi.sqlite3_deserialize(db.pointer, 'main', pointer, bytes.length, bytes.length, capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_READONLY));
    // Anki declara su propia ordenación; aquí solo hace falta que exista.
    const decoder = new TextDecoder(), read = (size: number, at: number) => decoder.decode(wasm.heap8u().slice(at, at + size)).toLowerCase();
    capi.sqlite3_create_collation_v2(db.pointer, 'unicase', capi.SQLITE_UTF8, 0, (_: number, n1: number, p1: number, n2: number, p2: number) => { const a = read(n1, Number(p1)), b = read(n2, Number(p2)); return a < b ? -1 : a > b ? 1 : 0; }, 0);
    return (sql: string) => db.selectObjects(sql);
  };
  return { open, close: () => opened.forEach(db => db.close()) };
}
