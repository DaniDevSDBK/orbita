type Check = { t: string; ok: boolean };
export type MarkdownCard = { id: string; tipo: string; pregunta: string; respuesta: string; codigo: string; opciones: Check[]; afirmaciones: Check[]; imagen: string; palacio: string; fuente: string };
export type MarkdownPlace = { id: string; nombre: string; requiere: string[]; etiquetas: string[]; apuntes: string; tarjetas: MarkdownCard[] };
export type MarkdownRegion = { id: string; nombre: string; lugares: MarkdownPlace[] };
export type MarkdownRoadmap = { id: string; nombre: string; paradas: { lugar: string; imagen: string; desc: string }[] };
export type MarkdownTopic = { tema: string; temaId: string; regiones: MarkdownRegion[]; roadmaps: MarkdownRoadmap[] };
export const slug = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const list = (text: string) => text.split(',').map(x => x.trim()).filter(Boolean);

export function parseMarkdown(filename: string, source: string): MarkdownTopic {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  const meta: Record<string, string> = {};
  let offset = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      lines.slice(1, end).forEach(line => { const match = line.match(/^([\w-]+):\s*(.*?)\s*$/); if (match) meta[match[1]] = match[2].replace(/^['"]|['"]$/g, ''); });
      lines.splice(0, end + 1);
      offset = end + 1;
    }
  }
  const tema = meta.tema || filename.replace(/\.md$/i, ''), temaId = meta.id || slug(tema);
  const regiones: MarkdownRegion[] = [], roadmaps: MarkdownRoadmap[] = [];
  let region: MarkdownRegion | undefined, place: MarkdownPlace | undefined, card: MarkdownCard | undefined, roadmap: MarkdownRoadmap | undefined;
  let inCode = false;
  const saveCard = () => {
    if (!card || !place) return;
    // Con id de lugar se mantiene la numeración de versiones anteriores, para que reimportar no duplique.
    card.id ||= place.id
      ? `${place.id}-${String(place.tarjetas.length + 1).padStart(2, '0')}`
      : `${region!.id}-${slug(place.nombre)}-${slug(card.pregunta).slice(0, 60)}`;
    place.tarjetas.push(card); card = undefined;
  };
  const savePlace = () => {
    saveCard();
    if (place && region) { place.id ||= `${region.id}-${slug(place.nombre)}`; region.lugares.push(place); place = undefined; }
  };
  lines.forEach((original, index) => {
    const line = original.trim(), at = `línea ${index + offset + 1}`;
    if (line.startsWith('```') && (card || place)) {
      inCode = !inCode;
      if (!card && place) place.apuntes += `\n${original}`;
      return;
    }
    if (inCode) {
      if (card) card.codigo += `${card.codigo ? '\n' : ''}${original}`;
      else if (place) place.apuntes += `\n${original}`;
      return;
    }
    const heading = line.match(/^(#{2,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length, title = heading[2].trim();
      if (level === 2) {
        savePlace(); region = undefined; roadmap = undefined;
        const rm = title.match(/^Roadmap:\s*(.+)$/i);
        if (rm) { roadmap = { id: '', nombre: rm[1], paradas: [] }; roadmaps.push(roadmap); }
        else {
          const nombre = title.replace(/^Regi[oó]n:\s*/i, '');
          region = { id: `${temaId}-${slug(nombre)}`, nombre, lugares: [] }; regiones.push(region);
        }
      } else if (level === 3) {
        savePlace();
        if (!region) throw new Error(`${at}: el lugar «${title}» está antes de su región (##).`);
        place = { id: '', nombre: title.replace(/^Lugar:\s*/i, ''), requiere: [], etiquetas: [], apuntes: '', tarjetas: [] };
      } else {
        saveCard();
        if (!place) throw new Error(`${at}: la tarjeta «${title}» está antes de un lugar (###).`);
        card = { id: '', tipo: 'dato', pregunta: title, respuesta: '', codigo: '', opciones: [], afirmaciones: [], imagen: '', palacio: '', fuente: '' };
      }
      return;
    }
    if (!line || line === '---') return;
    if (roadmap) {
      const id = line.match(/^id:\s*(.+)$/i); if (id) { roadmap.id = id[1].trim(); return; }
      const stop = line.match(/^\d+\.\s+(.+)$/);
      if (stop) {
        const parts = stop[1].split('|').map(x => x.trim());
        const image = parts.find(part => /^!\[[^\]]*\]\([^)]*\)$/.test(part));
        const rest = parts.slice(1).filter(part => part !== image);
        roadmap.paradas.push({ lugar: parts[0], imagen: image?.match(/\(([^)]*)\)/)?.[1] || '', desc: rest.join(' | ') });
      }
      return;
    }
    if (card) {
      const metaCard = line.match(/^id:\s*([^·]+?)(?:\s*·\s*tipo:\s*([\w-]+))?\s*$/i); if (metaCard) { card.id = metaCard[1].trim(); if (metaCard[2]) card.tipo = metaCard[2].toLowerCase(); return; }
      const extra = line.match(/^(palacio|fuente):\s*(.*)$/i); if (extra) { card[extra[1].toLowerCase() as 'palacio' | 'fuente'] = extra[2]; return; }
      const image = line.match(/^!\[[^\]]*\]\(([^)]+)\)/); if (image) { card.imagen = image[1]; return; }
      const option = line.match(/^-\s+\[([ xX])\]\s+(.*)$/); if (option) { const item = { t: option[2], ok: option[1].toLowerCase() === 'x' }; (card.tipo === 'entrevista' ? card.afirmaciones : card.opciones).push(item); return; }
      if (line.startsWith('>')) { card.respuesta += `${card.respuesta ? '\n' : ''}${line.replace(/^>\s?/, '')}`; return; }
    } else if (place) {
      const id = line.match(/^id:\s*(.*)$/i); if (id) { place.id = id[1].trim(); return; }
      const requires = line.match(/^requiere:\s*(.*)$/i); if (requires) { place.requiere = list(requires[1]); return; }
      const tags = line.match(/^etiquetas:\s*(.*)$/i); if (tags) { place.etiquetas = list(tags[1]); return; }
      const notes = line.match(/^apuntes:\s*(.*)$/i);
      place.apuntes += `${place.apuntes ? '\n' : ''}${notes ? notes[1] : line}`;
    }
  });
  if (inCode) throw new Error('Hay un bloque de código (```) sin cerrar.');
  savePlace();
  if (!regiones.length) throw new Error('No encontré regiones con encabezados ##.');
  regiones.forEach(r => r.lugares.forEach(p => { p.apuntes = p.apuntes.trim(); }));
  return { tema, temaId, regiones, roadmaps };
}
