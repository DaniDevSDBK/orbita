import type { AppData } from '../model';
import { isAppData, normalize } from '../storage';
import { parseMarkdown } from '../markdown';
import { exportMarkdown, mergeTopic, topicOf, topics } from './content';
import { mergeData, stamp } from './sync';

/** Una carpeta elegida por la persona. Las rutas son relativas, con `/`. */
export type Folder = {
  name: string;
  list: (path: string) => Promise<{ name: string; modified: number }[]>;
  read: (path: string) => Promise<Uint8Array>;
  write: (path: string, data: Uint8Array) => Promise<void>;
};
export type VaultSummary = { devices: number; reviews: number; changed: number; removed: number; imported: string[]; exported: string[]; problems: string[] };

const SYNC_DIR = 'sincronizacion', COPIES = 'sincronizacion/copias', IMAGES = 'img', FORMAT = 'perdura-dispositivo';
const encoder = new TextEncoder(), decoder = new TextDecoder();

export function hash(text: string): string {
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
const safe = (name: string) => name.replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 80);
const fromDataUrl = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), char => char.charCodeAt(0));

/** Ajustes propios de cada aparato: no viajan. */
const LOCAL_SETTINGS = ['boveda', 'avisos', 'sonido', 'vibracion', 'modoRespuesta', 'meta', 'nuevasDia', 'rutaActiva'];
export function shareable(data: AppData): AppData {
  const out = { ...data, S: { ...data.S } };
  LOCAL_SETTINGS.forEach(key => delete out.S[key]);
  return out;
}

/**
 * Sincroniza con la carpeta en tres pasos: une lo de otros dispositivos, trae los .md que hayan
 * cambiado fuera y escribe lo propio. Cada dispositivo solo escribe su fichero, para no crear conflictos.
 */
export async function syncFolder(folder: Folder, current: AppData, device: string, readImage: (name: string, bytes: Uint8Array) => Promise<string>, now = new Date()): Promise<{ data: AppData; summary: VaultSummary }> {
  const summary: VaultSummary = { devices: 0, reviews: 0, changed: 0, removed: 0, imported: [], exported: [], problems: [] };
  let data = structuredClone(current);
  const mine = `${device}.json`;
  const seen: Record<string, string> = { ...current.S.boveda?.vistos };

  for (const file of await folder.list(SYNC_DIR)) {
    if (!file.name.endsWith('.json') || file.name === mine) continue;
    try {
      const incoming = JSON.parse(decoder.decode(await folder.read(`${SYNC_DIR}/${file.name}`)));
      if (incoming.formato !== FORMAT || !isAppData(incoming.datos)) throw new Error();
      const merged = mergeData(data, normalize(incoming.datos, now), now);
      data = merged.data; summary.devices++;
      summary.changed += merged.summary.changed; summary.removed += merged.summary.removed; summary.reviews += merged.summary.reviews;
    } catch { summary.problems.push(`${file.name} no se pudo leer`); }
  }

  const files = new Map<string, string>(), blocked = new Set<string>();
  for (const { name } of await folder.list('')) if (/\.md$/i.test(name)) files.set(name, decoder.decode(await folder.read(name)));
  for (const [name, source] of files) {
    if (seen[name] === hash(source)) continue;
    try {
      const topic = parseMarkdown(name, source), images: Record<string, string> = {};
      for (const [, path] of source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
        let clean = path; try { clean = decodeURI(path); } catch { /* se usa tal cual */ }
        if (/^[a-z]+:|^\/|\.\./i.test(clean)) continue;
        try { const key = clean.split('/').pop()!.toLowerCase(); images[key] ??= await readImage(clean, await folder.read(clean)); } catch { /* mergeTopic avisa de las que falten */ }
      }
      const next = structuredClone(data), result = mergeTopic(next, topic, images);
      data = stamp(data, next, now);
      seen[name] = hash(source);
      if (result.added + result.changed + result.suspended) summary.imported.push(topic.tema);
      if (result.missingImages.length) summary.problems.push(`${name}: faltan ${result.missingImages.length} imágenes`);
    } catch (error) { blocked.add(name); summary.problems.push(`${name}: ${(error as Error).message}`); }
  }

  const owners = new Map<string, string>();
  for (const [name, source] of files) if (!blocked.has(name)) { try { owners.set(parseMarkdown(name, source).temaId, name); } catch { /* ya anotado */ } }
  const pictures = new Set((await folder.list(IMAGES)).map(file => file.name));
  for (const { id, name: title } of topics(data)) {
    const name = owners.get(id) || `${safe(id)}.md`;
    if (blocked.has(name)) continue;
    // Desde ahora estas tarjetas viven en su .md: si desaparecen de él, se suspenden.
    data.S.temasId = { ...data.S.temasId, [id]: title };
    const places = new Set(data.LUG.filter(place => topicOf(data, place.r) === id).map(place => place.id));
    data.TAR.forEach(card => { if (places.has(card.l) && !card.suspendida) card.origen = 'boveda'; });
    const images = new Map<string, string>();
    const text = exportMarkdown(data, id, (owner, source) => {
      const extension = EXTENSIONS[source.slice(5, source.indexOf(';'))] || 'jpg', file = `${safe(owner)}-${hash(source)}.${extension}`;
      images.set(file, source); return `${IMAGES}/${file}`;
    });
    const before = files.get(name);
    // Se compara el contenido, no el texto: un .md escrito a mano no se reescribe solo por el formato.
    if (before !== undefined && same(before, text, name)) continue;
    for (const [file, source] of images) if (!pictures.has(file)) { await folder.write(`${IMAGES}/${file}`, fromDataUrl(source)); pictures.add(file); }
    if (before !== undefined) await folder.write(`${COPIES}/${name.replace(/\.md$/i, '')}-${now.toISOString().slice(0, 19).replace(/[T:]/g, '-')}.md`, encoder.encode(before));
    await folder.write(name, encoder.encode(text));
    seen[name] = hash(text); summary.exported.push(title);
  }

  data.S.boveda = { vistos: seen, fecha: now.toISOString() };
  const payload = JSON.stringify({ formato: FORMAT, version: 1, dispositivo: device, fecha: now.toISOString(), datos: shareable(data) });
  await folder.write(`${SYNC_DIR}/${mine}`, encoder.encode(payload));
  return { data, summary };
}

function same(a: string, b: string, name: string): boolean {
  const shape = (source: string) => {
    const topic = parseMarkdown(name, source);
    return JSON.stringify([topic.tema, topic.temaId, topic.regiones.map(region => [region.nombre, region.lugares.map(place => [place.id, place.nombre, place.requiere, place.etiquetas, place.apuntes, place.tarjetas.map(card => ({ ...card, imagen: !!card.imagen }))])]), topic.roadmaps.map(route => [route.nombre, route.paradas.map(stop => [stop.lugar, stop.desc, !!stop.imagen])])]);
  };
  try { return shape(a) === shape(b); } catch { return false; }
}
