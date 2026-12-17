import { strFromU8, unzipSync } from 'fflate';
import { decompress } from 'fzstd';
import type { MarkdownCard, MarkdownTopic } from '../markdown';
import { slug } from '../markdown';

type Query = (sql: string) => any[];
export type AnkiImport = { topics: MarkdownTopic[]; images: Record<string, Uint8Array>; suspended: Set<string>; cards: number; audio: number; skipped: number };

/** Lector mínimo de protobuf: basta para los campos que usa el formato nuevo de Anki. */
function proto(bytes: Uint8Array): Map<number, (Uint8Array | number)[]> {
  const out = new Map<number, (Uint8Array | number)[]>();
  let at = 0;
  const varint = () => { let value = 0, factor = 1, byte; do { byte = bytes[at++]; value += (byte & 127) * factor; factor *= 128; } while (byte & 128 && at < bytes.length); return value; };
  while (at < bytes.length) {
    const tag = varint(), field = Math.floor(tag / 8), wire = tag % 8;
    let value: Uint8Array | number;
    if (wire === 0) value = varint();
    else if (wire === 2) { const size = varint(); value = bytes.subarray(at, at += size); }
    else if (wire === 1) { value = 0; at += 8; }
    else if (wire === 5) { value = 0; at += 4; }
    else throw new Error('El paquete de Anki está dañado.');
    out.set(field, [...(out.get(field) || []), value]);
  }
  return out;
}
const text = (value?: Uint8Array | number) => value instanceof Uint8Array ? strFromU8(value) : '';

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»' };
export function plain(html: string): string {
  return html
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '').replace(/\[sound:[^\]]*\]/g, '')
    .replace(/<li\b[^>]*>/gi, '\n• ').replace(/<(br|hr)\b[^>]*>|<\/(div|p|li|tr|h\d|pre|ul|ol)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all)
    .replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

function render(template: string, fields: Record<string, string>, front = ''): string {
  let out = template, before;
  do {
    before = out;
    out = out.replace(/\{\{([#^])([^}]+)\}\}((?:(?!\{\{[#^])[\s\S])*?)\{\{\/\2\}\}/g, (_, kind, name, body) => (!!plain(fields[name.trim()] || '') || /<img/i.test(fields[name.trim()] || '')) === (kind === '#') ? body : '');
  } while (out !== before);
  return out.replace(/\{\{([^{}]+)\}\}/g, (_, raw) => {
    const name = raw.trim();
    if (name === 'FrontSide') return front;
    return fields[name.split(':').pop()!.trim()] ?? '';
  });
}

type Model = { cloze: boolean; fields: string[]; templates: { ord: number; front: string; back: string }[] };

/** Lee un .apkg o .colpkg. `open` abre los bytes de una base SQLite y devuelve cómo consultarla. */
export function readAnki(bytes: Uint8Array, open: (bytes: Uint8Array) => Query): AnkiImport {
  let zip: Record<string, Uint8Array>;
  try { zip = unzipSync(bytes); } catch { throw new Error('No es un paquete de Anki (.apkg).'); }
  const modern = zip['collection.anki21b'];
  const source = modern ? decompress(modern) : zip['collection.anki21'] || zip['collection.anki2'];
  if (!source) throw new Error('No es un paquete de Anki (.apkg).');
  const query = open(source);
  const models = new Map<string, Model>(), decks = new Map<string, string>();
  if (query("SELECT 1 FROM sqlite_master WHERE name = 'notetypes'").length) {
    query('SELECT id, config FROM notetypes').forEach(row => models.set(String(row.id), { cloze: proto(row.config).get(1)?.[0] === 1, fields: [], templates: [] }));
    query('SELECT ntid, ord, name FROM fields').forEach(row => { models.get(String(row.ntid))!.fields[row.ord] = row.name; });
    query('SELECT ntid, ord, config FROM templates').forEach(row => { const config = proto(row.config); models.get(String(row.ntid))!.templates.push({ ord: row.ord, front: text(config.get(1)?.[0]), back: text(config.get(2)?.[0]) }); });
    query('SELECT id, name FROM decks').forEach(row => decks.set(String(row.id), String(row.name).split('\x1f').join('::')));
  } else {
    const col = query('SELECT models, decks FROM col')[0];
    Object.entries<any>(JSON.parse(col.models)).forEach(([id, model]) => models.set(id, { cloze: model.type === 1, fields: model.flds.map((field: any) => field.name), templates: model.tmpls.map((item: any) => ({ ord: item.ord, front: item.qfmt, back: item.afmt })) }));
    Object.entries<any>(JSON.parse(col.decks)).forEach(([id, deck]) => decks.set(id, deck.name));
  }

  const result: AnkiImport = { topics: [], images: {}, suspended: new Set(), cards: 0, audio: 0, skipped: 0 };
  const media = new Map<string, string>();
  if (zip.media) {
    if (modern) (proto(decompress(zip.media)).get(1) || []).forEach((entry, index) => media.set(text(proto(entry as Uint8Array).get(1)?.[0]), String(index)));
    else Object.entries<string>(JSON.parse(strFromU8(zip.media))).forEach(([key, name]) => media.set(name, key));
  }
  const image = (html: string) => {
    const raw = html.match(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i); if (!raw) return '';
    let name = raw[1] || raw[2] || raw[3]; try { name = decodeURIComponent(name); } catch { /* se usa tal cual */ }
    const key = media.get(name), data = key !== undefined ? zip[key] : undefined; if (!data) return '';
    const safe = `anki-${key}-${name.split(/[\\/]/).pop()}`.toLowerCase();
    result.images[safe] ??= modern ? decompress(data) : data;
    return safe;
  };

  const ids = new Set<string>();
  for (const row of query('SELECT c.ord, c.queue, CASE WHEN c.odid THEN c.odid ELSE c.did END AS did, n.guid, n.mid, n.flds, n.tags FROM cards c JOIN notes n ON n.id = c.nid ORDER BY c.due, c.id')) {
    const model = models.get(String(row.mid)); if (!model) { result.skipped++; continue; }
    const values = String(row.flds).split('\x1f'), fields: Record<string, string> = Object.fromEntries(model.fields.map((name, index) => [name, values[index] || '']));
    if (/\[sound:/.test(row.flds)) result.audio++;
    let question: string, answer: string, picture: string;
    if (model.cloze) {
      const name = model.fields.find(field => /\{\{c\d+::/.test(fields[field])); if (!name) { result.skipped++; continue; }
      const marked = fields[name].replace(CLOZE, (_, n, content) => Number(n) === row.ord + 1 ? `\u0001${plain(content)}\u0002` : content);
      question = plain(marked).replace(/\u0001/g, '{{').replace(/\u0002/g, '}}');
      answer = model.fields.filter(field => field !== name).map(field => plain(fields[field])).filter(Boolean).join('\n\n');
      picture = image(fields[name]) || image(row.flds);
      if (!question.includes('{{')) { result.skipped++; continue; }
    } else {
      const template = model.templates.find(item => item.ord === row.ord) || model.templates[0]; if (!template) { result.skipped++; continue; }
      const front = render(template.front, fields);
      const back = render(template.back.replace(/\{\{FrontSide\}\}/g, '').replace(/^\s*<hr[^>]*>/i, ''), fields);
      question = plain(front); answer = plain(back); picture = image(front) || image(back);
      if (answer.startsWith(question) && answer.length > question.length) answer = answer.slice(question.length).trim();
    }
    if (!question && picture) question = '¿Qué muestra la imagen?';
    if (!question || (!answer && !model.cloze && !picture)) { result.skipped++; continue; }
    const id = `anki-${row.guid}-${row.ord}`; if (ids.has(id)) continue; ids.add(id);
    const parts = (decks.get(String(row.did)) || 'Anki').split('::').map(part => part.trim()).filter(Boolean);
    const tema = parts[0] || 'Anki', regionName = parts[1] || 'General', placeName = parts.slice(2).join(' · ') || parts[1] || tema;
    const temaId = `anki-${slug(tema) || 'mazo'}`;
    let topic = result.topics.find(item => item.temaId === temaId); if (!topic) result.topics.push(topic = { tema, temaId, regiones: [], roadmaps: [] });
    const regionId = `${temaId}-${slug(regionName) || 'general'}`;
    let region = topic.regiones.find(item => item.id === regionId); if (!region) topic.regiones.push(region = { id: regionId, nombre: regionName, lugares: [] });
    const placeId = `${regionId}-${slug(placeName) || 'mazo'}`;
    let place = region.lugares.find(item => item.id === placeId); if (!place) region.lugares.push(place = { id: placeId, nombre: placeName, requiere: [], etiquetas: [], apuntes: '', tarjetas: [] });
    String(row.tags).split(/\s+/).filter(Boolean).forEach(tag => { if (!place!.etiquetas.includes(tag) && place!.etiquetas.length < 12) place!.etiquetas.push(tag); });
    const card: MarkdownCard = { id, tipo: model.cloze ? 'hueco' : 'dato', pregunta: question, respuesta: answer, codigo: '', opciones: [], afirmaciones: [], imagen: picture, palacio: '', fuente: '' };
    place.tarjetas.push(card); result.cards++;
    if (row.queue === -1) result.suspended.add(id);
  }
  if (!result.cards) throw new Error('El paquete no tiene tarjetas que se puedan importar.');
  return result;
}
