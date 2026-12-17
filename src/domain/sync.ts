import type { AppData, Flashcard } from '../model';
import { dateKey } from './content';

/** Texto estable de un registro: mismas claves en cualquier orden y sin vacíos dan el mismo resultado. */
export function canon(value: any): string {
  if (Array.isArray(value)) return `[${value.map(canon).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(key => value[key] !== undefined && value[key] !== null && value[key] !== '' && !(Array.isArray(value[key]) && !value[key].length)).map(key => `${key}:${canon(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? '';
}

const withoutProgress = ({ fsrs, ...content }: Flashcard) => content;

/** Todo lo que se sincroniza como contenido, con una clave única por registro. El progreso va aparte. */
export function records(data: AppData): Map<string, any> {
  const out = new Map<string, any>();
  Object.entries(data.REG).forEach(([id, item]) => out.set(`region:${id}`, item));
  data.LUG.forEach(item => out.set(`lugar:${item.id}`, item));
  data.TAR.forEach(item => out.set(`tarjeta:${item.id}`, withoutProgress(item)));
  data.ROADMAPS.forEach(item => out.set(`ruta:${item.id}`, item));
  data.CANDIDATURAS.forEach(item => out.set(`candidatura:${item.id}`, item));
  Object.entries(data.S.temasId || {}).forEach(([id, name]) => out.set(`tema:${id}`, name));
  Object.entries(data.S.retencion || {}).forEach(([id, value]) => out.set(`retencion:${id}`, value));
  return out;
}

const marks = (data: AppData) => data.SYNC || { mod: {}, borrados: {} };

/** Anota cuándo cambió o se borró cada registro entre `previous` y `next` (muta `next`). */
export function stamp(previous: AppData, next: AppData, now = new Date()) {
  const before = records(previous), after = records(next), at = now.toISOString();
  const sync = next.SYNC = { mod: { ...marks(previous).mod, ...marks(next).mod }, borrados: { ...marks(previous).borrados, ...marks(next).borrados } };
  after.forEach((value, key) => {
    if (before.has(key) && canon(before.get(key)) === canon(value)) return;
    sync.mod[key] = at; delete sync.borrados[key];
  });
  before.forEach((_, key) => { if (!after.has(key)) { sync.borrados[key] = at; delete sync.mod[key]; } });
  return next;
}

const unique = (items: any[], key: (item: any) => string) => [...new Map(items.map(item => [key(item), item])).values()];
const byDate = (a: any, b: any) => String(a.at || a.fecha).localeCompare(String(b.at || b.fecha));

/** Días seguidos con actividad, contados hacia atrás desde el último. */
export function streak(reviews: { at: string }[], now = new Date()): { last: string; days: number; today: number } {
  const days = new Set(reviews.map(review => dateKey(new Date(review.at))));
  const cursor = new Date(now), today = dateKey(now);
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  const last = days.has(dateKey(cursor)) ? dateKey(cursor) : '';
  while (days.has(dateKey(cursor))) { count++; cursor.setDate(cursor.getDate() - 1); }
  return { last, days: count, today: reviews.filter(review => dateKey(new Date(review.at)) === today).length };
}

export type MergeSummary = { changed: number; removed: number; reviews: number };

/**
 * Une los datos de otro dispositivo con los de este. En cada registro gana el cambio más reciente;
 * los repasos se suman. El resultado es el mismo en los dos dispositivos, en cualquier orden.
 */
export function mergeData(local: AppData, remote: AppData, now = new Date()): { data: AppData; summary: MergeSummary } {
  const mine = records(local), theirs = records(remote), a = marks(local), b = marks(remote);
  const mod: Record<string, string> = {}, borrados: Record<string, string> = {}, result = new Map<string, any>();
  const summary: MergeSummary = { changed: 0, removed: 0, reviews: 0 };
  const keys = new Set([...mine.keys(), ...theirs.keys(), ...Object.keys(a.borrados), ...Object.keys(b.borrados)]);
  for (const key of keys) {
    const deleted = [a.borrados[key], b.borrados[key]].filter(Boolean).sort().pop() || '';
    const options = [mine, theirs].flatMap((side, index) => side.has(key) ? [{ value: side.get(key), at: (index ? b : a).mod[key] || '' }] : []);
    options.sort((x, y) => x.at.localeCompare(y.at) || canon(x.value).localeCompare(canon(y.value)));
    const winner = options.pop();
    if (!winner || deleted > winner.at) { borrados[key] = deleted; continue; }
    result.set(key, winner.value);
    if (winner.at) mod[key] = winner.at;
  }
  // Si un dispositivo borró un lugar y el otro siguió usándolo, se recupera: nunca quedan tarjetas sueltas.
  const rescue = (key: string) => {
    const value = result.get(key) ?? mine.get(key) ?? theirs.get(key);
    if (value === undefined || result.has(key)) return;
    result.set(key, value); mod[key] = borrados[key] || ''; delete borrados[key];
    if (!mod[key]) delete mod[key];
  };
  for (const [key, value] of [...result]) if (key.startsWith('tarjeta:')) rescue(`lugar:${value.l}`);
  for (const [key, value] of [...result]) if (key.startsWith('lugar:')) rescue(`region:${value.r}`);

  result.forEach((value, key) => { if (!mine.has(key) || canon(mine.get(key)) !== canon(value)) summary.changed++; });
  mine.forEach((_, key) => { if (!result.has(key)) summary.removed++; });

  const data = structuredClone(local);
  const pick = <T,>(prefix: string, order: string[]) => unique([...order, ...[...result.keys()].filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length))], id => id)
    .filter(id => result.has(prefix + id)).map(id => [id, structuredClone(result.get(prefix + id))] as [string, T]);
  data.REG = Object.fromEntries(pick('region:', Object.keys(local.REG)));
  data.LUG = pick<any>('lugar:', local.LUG.map(item => item.id)).map(item => item[1]);
  data.ROADMAPS = pick<any>('ruta:', local.ROADMAPS.map(item => item.id)).map(item => item[1]);
  data.CANDIDATURAS = pick<any>('candidatura:', local.CANDIDATURAS.map(item => item.id)).map(item => item[1]);
  const progress = new Map<string, any>();
  for (const card of [...local.TAR, ...remote.TAR]) {
    if (!card.fsrs) continue;
    const old = progress.get(String(card.id)), when = (state: any) => state?.lastReviewAt ? new Date(state.lastReviewAt).getTime() : 0;
    if (!old || when(card.fsrs) > when(old)) progress.set(String(card.id), card.fsrs);
  }
  data.TAR = pick<any>('tarjeta:', local.TAR.map(item => String(item.id))).map(([id, card]) => progress.has(id) ? { ...card, fsrs: structuredClone(progress.get(id)) } : card);
  data.SYNC = { mod, borrados };

  const S = data.S, R = remote.S, known = (S.revisiones || []).length;
  S.temasId = Object.fromEntries(pick('tema:', Object.keys(local.S.temasId || {})));
  S.retencion = Object.fromEntries(pick('retencion:', Object.keys(local.S.retencion || {})));
  S.temas = [...new Set([...(S.temas || []), ...(R.temas || [])])];
  S.revisiones = unique([...(S.revisiones || []), ...(R.revisiones || [])], item => `${item.id}|${item.at}`).sort(byDate);
  S.paradasRecordadas = unique([...(S.paradasRecordadas || []), ...(R.paradasRecordadas || [])], item => `${item.lugar}|${item.at}`).sort(byDate);
  S.examenes = unique([...(S.examenes || []), ...(R.examenes || [])], item => item.at || `${item.fecha}|${item.titulo}|${item.nota}`).sort(byDate);
  S.posRutas = { ...R.posRutas, ...S.posRutas };
  summary.reviews = S.revisiones.length - known;
  if (summary.reviews) {
    const activity = streak(S.revisiones, now);
    if (activity.last) { S.fechaActividad = activity.last; S.racha = Math.max(activity.days, Number(local.S.racha || 0)); S.hechasHoy = activity.today; }
  }
  const today = dateKey(now), fresh = [S.nuevasHoy, R.nuevasHoy].filter(item => item?.fecha === today).map(item => Number(item.n));
  if (fresh.length) S.nuevasHoy = { fecha: today, n: Math.max(...fresh) };
  return { data, summary };
}
