import type { AppData, Flashcard, Place } from '../model';
import { COLORS, DEFAULT_TOPIC } from '../model';
import type { MarkdownCard, MarkdownTopic } from '../markdown';
import { slug } from '../markdown';

export const dateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const newId = () => crypto.randomUUID();
export const topicOf = (data: AppData, regionId: string) => data.REG[regionId]?.temaId || DEFAULT_TOPIC;

export function topics(data: AppData): { id: string; name: string }[] {
  const ids = new Set(Object.keys(data.REG).map(id => topicOf(data, id)));
  return [...ids].map(id => ({ id, name: data.S.temasId?.[id] || (data.S.temas || []).find((name: string) => slug(name) === id) || id }));
}

/** Primero los repasos vencidos (el más atrasado antes) y después las nuevas que quepan en el cupo de hoy. */
export function dueCards(data: AppData, now = new Date()) {
  // Los proyectos (nivel Crear) no se repasan: se entregan.
  const active = data.TAR.filter(card => !card.suspendida && card.t !== 'crear');
  const reviews = active
    .filter(card => card.fsrs && new Date(card.fsrs.dueAt) <= now)
    .sort((a, b) => new Date(a.fsrs.dueAt).getTime() - new Date(b.fsrs.dueAt).getTime());
  const introduced = data.S.nuevasHoy?.fecha === dateKey(now) ? Number(data.S.nuevasHoy.n) : 0;
  const room = Math.max(0, Number(data.S.nuevasDia ?? 10) - introduced);
  return [...reviews, ...active.filter(card => !card.fsrs).slice(0, room)];
}

/** Tarjetas con algún fallo en sus tres últimos repasos, de más a menos fallada. */
export function weakCards(data: AppData) {
  const grades: Record<string, number[]> = {};
  for (const review of data.S.revisiones || []) (grades[review.id] ||= []).push(review.grade);
  const fails = (card: Flashcard) => (grades[String(card.id)] || []).slice(-3).filter(grade => grade === 1).length;
  return data.TAR.filter(card => !card.suspendida && fails(card) > 0).sort((a, b) => fails(b) - fails(a));
}

export function intervalLabel(from: Date, to: Date) {
  const minutes = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h`;
  const days = Math.round(minutes / 1440);
  if (days < 31) return `${days} d`;
  if (days < 365) return `${Math.round(days / 30)} meses`;
  return `${(days / 365).toFixed(1).replace('.', ',')} años`;
}

/** Niveles de un lugar: lo recuerdo, lo entiendo, sé aplicarlo, he creado algo con ello. */
export type Steps = { name: string; state: 'nada' | 'sin' | 'parte' | 'hecho' }[];
export function placeSteps(data: AppData, place: Place): Steps {
  const cards = data.TAR.filter(card => card.l === place.id && !card.suspendida);
  const step = (name: string, group: Flashcard[], done: (card: Flashcard) => boolean, begun: (card: Flashcard) => boolean) => ({
    name, state: !group.length ? 'nada' as const : group.every(done) ? 'hecho' as const : group.some(begun) ? 'parte' as const : 'sin' as const,
  });
  const reviewed = (card: Flashcard) => !!card.fsrs, stable = (card: Flashcard) => card.fsrs?.scheduleStatus === 'review' && card.fsrs.stability >= 21;
  const learned = (card: Flashcard) => card.fsrs?.scheduleStatus === 'review';
  const memory = cards.filter(card => card.t !== 'aplicar' && card.t !== 'crear');
  return [
    step('Recordar', memory, learned, reviewed), step('Dominar', memory, stable, learned),
    step('Aplicar', cards.filter(card => card.t === 'aplicar'), learned, reviewed),
    step('Crear', cards.filter(card => card.t === 'crear'), card => !!card.entrega?.fecha, card => !!card.entrega),
  ];
}

export type PlaceState = { key: 'nue' | 'apr' | 'dom'; level: number; cards: number; seen: number };
export function placeState(data: AppData, place: Place): PlaceState {
  const cards = data.TAR.filter(card => card.l === place.id && !card.suspendida && card.t !== 'crear');
  const seen = cards.filter(card => card.fsrs).length;
  const stable = cards.filter(card => card.fsrs?.scheduleStatus === 'review' && card.fsrs.stability >= 21).length;
  if (!seen) return { key: 'nue', level: 0, cards: cards.length, seen };
  if (stable === cards.length) return { key: 'dom', level: 2, cards: cards.length, seen };
  return { key: 'apr', level: seen === cards.length ? 1 : 0, cards: cards.length, seen };
}

export function shuffle<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

const fileName = (path: string) => { try { return decodeURI(path); } catch { return path; } };
const baseName = (path: string) => fileName(path).split(/[\\/]/).pop()!.toLowerCase();

export type ImportSummary = { added: number; changed: number; suspended: number; missingImages: string[] };

/** Fusiona un tema en `data` (muta `data`). Conserva el historial FSRS y nunca borra tarjetas. */
export function mergeTopic(data: AppData, topic: MarkdownTopic, images: Record<string, string> = {}): ImportSummary {
  const summary: ImportSummary = { added: 0, changed: 0, suspended: 0, missingImages: [] };
  const resolve = (path: string) => {
    if (!path) return undefined;
    const found = images[baseName(path)];
    if (!found) summary.missingImages.push(path);
    return found;
  };
  data.S.temasId = { ...data.S.temasId, [topic.temaId]: topic.tema };
  data.S.temas = Array.from(new Set([...(data.S.temas || []), topic.tema]));
  const incoming = new Set<string>();
  topic.regiones.forEach(source => {
    const regionId = Object.keys(data.REG).find(id => topicOf(data, id) === topic.temaId && data.REG[id].n === source.nombre) || source.id;
    const n = Object.keys(data.REG).length;
    data.REG[regionId] ??= { n: source.nombre, c: COLORS[n % COLORS.length], x: 180, y: 260, temaId: topic.temaId };
    source.lugares.forEach(sp => {
      const previous = data.LUG.find(item => item.id === sp.id);
      const fields = { r: regionId, n: sp.nombre, req: sp.requiere, etq: sp.etiquetas };
      if (previous) Object.assign(previous, fields, sp.apuntes ? { apuntes: sp.apuntes } : {});
      else data.LUG.push({ id: sp.id, x: 0, y: 0, apuntes: sp.apuntes, ...fields });
      sp.tarjetas.forEach((sc: MarkdownCard) => {
        if (incoming.has(sc.id)) throw new Error(`El id de tarjeta «${sc.id}» está repetido.`);
        incoming.add(sc.id);
        const card: Flashcard = { id: sc.id, l: sp.id, t: sc.tipo, q: sc.pregunta, r: sc.respuesta, origen: 'boveda' };
        if (sc.codigo) card.code = sc.codigo;
        if (sc.palacio) card.palacio = sc.palacio;
        if (sc.fuente) card.fuente = sc.fuente;
        if (sc.tipo === 'aplicar' || sc.tipo === 'crear') { if (sc.opciones.length) card.crit = sc.opciones.map(option => option.t); }
        else if (sc.tipo === 'entrevista' && sc.afirmaciones.length) card.afirm = sc.afirmaciones;
        else if (sc.opciones.length) {
          const ok = sc.opciones.findIndex(option => option.ok);
          if (ok < 0) throw new Error(`La tarjeta «${sc.pregunta}» tiene opciones pero ninguna marcada con [x].`);
          card.op = sc.opciones.map(option => option.t); card.ok = ok;
        }
        const index = data.TAR.findIndex(item => String(item.id) === sc.id);
        const old = index >= 0 ? data.TAR[index] : undefined;
        const img = resolve(sc.imagen) || (sc.imagen ? old?.img : undefined);
        if (img) card.img = img;
        if (!old) { data.TAR.push(card); summary.added++; return; }
        const content = (c: Flashcard) => JSON.stringify([c.l, c.t, c.q, c.r || '', c.code, c.op, c.ok, c.afirm, c.palacio || '', c.fuente || '', c.crit, c.img]);
        if (content(old) !== content(card)) summary.changed++;
        data.TAR[index] = { ...card, id: old.id, ...(old.fsrs ? { fsrs: old.fsrs } : {}), ...(old.entrega ? { entrega: old.entrega } : {}) };
      });
    });
  });
  data.TAR.forEach(card => {
    const place = data.LUG.find(item => item.id === card.l);
    if (card.origen === 'boveda' && !card.suspendida && place && topicOf(data, place.r) === topic.temaId && !incoming.has(String(card.id))) {
      card.suspendida = true; summary.suspended++;
    }
  });
  topic.roadmaps.forEach(source => {
    const id = source.id || `${topic.temaId}-${slug(source.nombre)}`;
    const index = data.ROADMAPS.findIndex(item => item.id === id);
    const old = data.ROADMAPS[index];
    const paradas = source.paradas.map(stop => {
      if (!data.LUG.some(place => place.id === stop.lugar)) throw new Error(`El roadmap «${source.nombre}» usa el lugar «${stop.lugar}», que no existe.`);
      const img = resolve(stop.imagen) || old?.paradas.find(item => item.lugar === stop.lugar)?.img;
      return { lugar: stop.lugar, dib: old?.paradas.find(item => item.lugar === stop.lugar)?.dib || '', desc: stop.desc, ...(img ? { img } : {}) };
    });
    const roadmap = { id, nombre: source.nombre, tema: topic.tema, paradas };
    if (index >= 0) data.ROADMAPS[index] = roadmap; else data.ROADMAPS.push(roadmap);
  });
  return summary;
}

/** `image` da la ruta de una imagen dentro de la bóveda; sin ella, el Markdown sale sin imágenes. */
export function exportMarkdown(data: AppData, topicId: string, image?: (owner: string, source: string) => string): string {
  const name = topics(data).find(topic => topic.id === topicId)?.name || topicId;
  const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ');
  const lines = ['---', `tema: ${name}`, `id: ${topicId}`, '---', ''];
  Object.entries(data.REG).filter(([id]) => topicOf(data, id) === topicId).forEach(([regionId, region]) => {
    lines.push(`## ${region.n}`, '');
    data.LUG.filter(place => place.r === regionId).forEach(place => {
      lines.push(`### ${place.n}`, `id: ${place.id}`);
      if (place.req?.length) lines.push(`requiere: ${place.req.join(', ')}`);
      if (place.etq?.length) lines.push(`etiquetas: ${place.etq.join(', ')}`);
      if (place.apuntes) lines.push(`apuntes: ${place.apuntes}`);
      lines.push('');
      data.TAR.filter(card => card.l === place.id && !card.suspendida).forEach(card => {
        lines.push(`#### ${oneLine(card.q)}`, `id: ${card.id} · tipo: ${card.t}`);
        if (card.img && image) lines.push('', `![](${image(String(card.id), card.img)})`);
        if (card.code) lines.push('', '```csharp', card.code, '```');
        if (card.crit) card.crit.forEach(item => lines.push(`- [ ] ${oneLine(item)}`));
        else if (card.afirm) card.afirm.forEach(item => lines.push(`- [${item.ok ? 'x' : ' '}] ${oneLine(item.t)}`));
        else if (card.op) card.op.forEach((option, index) => lines.push(`- [${index === card.ok ? 'x' : ' '}] ${oneLine(option)}`));
        if (card.r) lines.push('', ...card.r.split('\n').map(line => `> ${line}`));
        if (card.palacio) lines.push(`palacio: ${oneLine(card.palacio)}`);
        if (card.fuente) lines.push(`fuente: ${oneLine(card.fuente)}`);
        lines.push('');
      });
    });
  });
  data.ROADMAPS.forEach(roadmap => {
    const inTopic = roadmap.paradas.length && roadmap.paradas.every(stop => { const place = data.LUG.find(item => item.id === stop.lugar); return place && topicOf(data, place.r) === topicId; });
    if (!inTopic) return;
    lines.push(`## Roadmap: ${roadmap.nombre}`, `id: ${roadmap.id}`, '');
    roadmap.paradas.forEach((stop, index) => lines.push(`${index + 1}. ${stop.lugar} | ${stop.img && image ? `![](${image(`${roadmap.id}-${stop.lugar}`, stop.img)}) | ` : ''}${oneLine(stop.desc)}`));
    lines.push('');
  });
  return lines.join('\n').trimEnd() + '\n';
}
