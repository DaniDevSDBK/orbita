import { registerPlugin } from '@capacitor/core';
import type { Folder } from './domain/vault';
import { isNative } from './platform';

type Entry = { name: string; modified: number };
type CarpetaPlugin = {
  elegir(): Promise<{ uri: string; nombre: string }>;
  estado(options: { uri: string }): Promise<{ disponible: boolean; nombre: string }>;
  listar(options: { uri: string; ruta: string }): Promise<{ ficheros: Entry[] }>;
  leer(options: { uri: string; ruta: string }): Promise<{ datos: string }>;
  escribir(options: { uri: string; ruta: string; datos: string }): Promise<void>;
  olvidar(options: { uri: string }): Promise<void>;
};
const Carpeta = registerPlugin<CarpetaPlugin>('Carpeta');
const URI_KEY = 'perdura.carpeta', DEVICE_KEY = 'perdura.dispositivo';

export const canPickFolder = isNative || (typeof window !== 'undefined' && 'showDirectoryPicker' in window);

/** Identifica este aparato en la carpeta compartida. Es aleatorio: no dice nada de la persona. */
export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) { id = `${isNative ? 'movil' : 'navegador'}-${crypto.randomUUID().slice(0, 8)}`; localStorage.setItem(DEVICE_KEY, id); }
  return id;
}

const toBase64 = (bytes: Uint8Array) => { let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(text); };
const fromBase64 = (text: string) => Uint8Array.from(atob(text), char => char.charCodeAt(0));

const nativeFolder = (uri: string, name: string): Folder => ({
  name,
  list: async ruta => (await Carpeta.listar({ uri, ruta })).ficheros,
  read: async ruta => fromBase64((await Carpeta.leer({ uri, ruta })).datos),
  write: (ruta, data) => Carpeta.escribir({ uri, ruta, datos: toBase64(data) }),
});

/** El navegador guarda el permiso junto a la carpeta, en IndexedDB. */
function handles<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('perdura-carpeta', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('carpeta');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const request = run(opening.result.transaction('carpeta', mode).objectStore('carpeta'));
      request.onsuccess = () => { resolve(request.result); opening.result.close(); };
      request.onerror = () => { reject(request.error); opening.result.close(); };
    };
  });
}

async function enter(root: any, path: string, create: boolean) {
  let dir = root;
  for (const part of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(part, { create });
  return dir;
}
const split = (path: string) => { const at = path.lastIndexOf('/'); return [path.slice(0, Math.max(0, at)), path.slice(at + 1)]; };

export const webFolder = (root: any): Folder => ({
  name: root.name,
  list: async path => {
    let dir; try { dir = await enter(root, path, false); } catch (error) { if ((error as Error).name === 'NotFoundError') return []; throw error; }
    const out: Entry[] = [];
    for await (const entry of dir.values()) if (entry.kind === 'file') out.push({ name: entry.name, modified: (await entry.getFile()).lastModified });
    return out;
  },
  read: async path => { const [dir, name] = split(path); return new Uint8Array(await (await (await (await enter(root, dir, false)).getFileHandle(name)).getFile()).arrayBuffer()); },
  write: async (path, data) => {
    const [dir, name] = split(path), stream = await (await (await enter(root, dir, true)).getFileHandle(name, { create: true })).createWritable();
    await stream.write(data); await stream.close();
  },
});

export async function pickFolder(): Promise<Folder | null> {
  try {
    if (isNative) { const { uri, nombre } = await Carpeta.elegir(); localStorage.setItem(URI_KEY, uri); return nativeFolder(uri, nombre); }
    const root = await (window as any).showDirectoryPicker({ id: 'perdura', mode: 'readwrite' });
    await handles('readwrite', store => store.put(root, 'raiz'));
    return webFolder(root);
  } catch (error) { if (/abort|cancel/i.test(`${(error as Error).name} ${(error as Error).message}`)) return null; throw error; }
}

/** La carpeta elegida la última vez. `ask` solo puede ser cierto tras un toque: el navegador pide permiso. */
export async function savedFolder(ask = false): Promise<{ name: string; folder: Folder | null } | null> {
  if (isNative) {
    const uri = localStorage.getItem(URI_KEY); if (!uri) return null;
    const state = await Carpeta.estado({ uri });
    return { name: state.nombre, folder: state.disponible ? nativeFolder(uri, state.nombre) : null };
  }
  if (!canPickFolder) return null;
  const root: any = await handles('readonly', store => store.get('raiz')); if (!root) return null;
  let permission = await root.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted' && ask) permission = await root.requestPermission({ mode: 'readwrite' });
  return { name: root.name, folder: permission === 'granted' ? webFolder(root) : null };
}

export async function forgetFolder() {
  if (isNative) { const uri = localStorage.getItem(URI_KEY); localStorage.removeItem(URI_KEY); if (uri) await Carpeta.olvidar({ uri }); return; }
  await handles('readwrite', store => store.delete('raiz'));
}
