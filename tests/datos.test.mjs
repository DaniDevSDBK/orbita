import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { zstdCompressSync } from 'node:zlib';
import { createServer } from 'vite';
import { strToU8, zipSync } from 'fflate';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
after(() => server.close());
const load = path => server.ssrLoadModule(path);
const { Repository } = await load('/src/db/repository.ts');
const { stamp, mergeData, streak, canon } = await load('/src/domain/sync.ts');
const { syncFolder } = await load('/src/domain/vault.ts');
const { readAnki, plain } = await load('/src/domain/anki.ts');
const { openBytes } = await load('/src/db/memory.ts');
const { normalize } = await load('/src/storage.ts');
const content = await load('/src/domain/content.ts');
const review = await load('/src/domain/review.ts');
const { parseMarkdown } = await load('/src/markdown.ts');
const { starterData } = await load('/tests/fixtures/ejemplo.ts');
const sqlite3 = await sqlite3InitModule();
const memory = () => { const db = new sqlite3.oo1.DB(':memory:', 'c'); return { db, exec: (sql, bind) => { db.exec({ sql, bind }); }, rows: (sql, bind) => db.selectObjects(sql, bind) }; };

const T = n => new Date(Date.UTC(2026, 0, n, 12));
const base = () => normalize(structuredClone(starterData), T(1));
const edit = (data, fn, at) => { const next = structuredClone(data); fn(next); return stamp(data, next, at); };
const review1 = (data, id, at, grade = 3) => edit(data, next => {
  next.TAR.find(card => String(card.id) === String(id)).fsrs = { dueAt: at.toISOString(), lastReviewAt: at.toISOString(), stability: grade, scheduleStatus: 'review' };
  next.S.revisiones = [...(next.S.revisiones || []), { id: String(id), at: at.toISOString(), grade, origen: 'repaso' }];
}, at);
const first = data => String(data.TAR[0].id);

test('SQLite devuelve exactamente lo guardado y solo escribe lo que cambia', () => {
  const sql = memory(), repo = new Repository(sql);
  assert.equal(repo.isEmpty(), true);
  let data = review1(base(), first(base()), T(2));
  assert.ok(repo.save(data) > 10);
  const again = new Repository(sql);
  assert.equal(again.isEmpty(), false);
  assert.equal(canon(again.load()), canon(JSON.parse(JSON.stringify(data))));
  assert.equal(again.save(data), 0);
  data = edit(data, next => { next.TAR[0].q = 'Otra pregunta'; }, T(3));
  assert.equal(again.save(data), 2); // la tarjeta y su marca
  data = edit(data, next => { next.TAR.splice(1, 1); }, T(4));
  again.save(data);
  assert.equal(new Repository(sql).load().TAR.length, data.TAR.length);
});

test('SQLite no abre una base de una versión posterior', () => {
  const sql = memory(); sql.exec('PRAGMA user_version = 99');
  assert.throws(() => new Repository(sql), /más nueva/);
});

test('dos dispositivos llegan al mismo contenido y suman los repasos', () => {
  const origin = base(), id = first(origin), other = String(origin.TAR[1].id);
  let a = edit(origin, next => { next.TAR[0].q = 'Editada en A'; }, T(2)), b = edit(origin, next => { next.TAR[0].q = 'Editada en B'; }, T(3));
  a = review1(a, id, T(4)); b = review1(b, other, T(5)); b = review1(b, id, T(6), 1);
  const ab = mergeData(a, b, T(6)), ba = mergeData(b, a, T(6));
  assert.equal(ab.data.TAR[0].q, 'Editada en B');
  assert.equal(ab.data.S.revisiones.length, (origin.S.revisiones || []).length + 3);
  assert.equal(ab.summary.reviews, 2);
  const shape = value => canon([Object.entries(value.REG).sort(), [...value.LUG].sort((x, y) => x.id.localeCompare(y.id)), [...value.TAR].sort((x, y) => String(x.id).localeCompare(String(y.id))), value.S.revisiones, value.SYNC]);
  assert.equal(shape(ab.data), shape(ba.data));
  assert.equal(ab.data.TAR[0].fsrs.stability, 1);
  assert.deepEqual(mergeData(ab.data, ba.data, T(6)).summary, { changed: 0, removed: 0, reviews: 0 });
});

test('un borrado viaja, pero no puede con una edición posterior', () => {
  const origin = base(), id = first(origin);
  const deleted = edit(origin, next => { next.TAR.shift(); }, T(3));
  const has = data => data.TAR.some(card => String(card.id) === id);
  assert.equal(has(mergeData(origin, deleted, T(4)).data), false);
  assert.equal(has(mergeData(deleted, origin, T(4)).data), false);
  const edited = edit(origin, next => { next.TAR[0].q = 'Sigue viva'; }, T(5));
  assert.equal(has(mergeData(deleted, edited, T(6)).data), true);
});

test('si se borra un lugar que el otro dispositivo sigue usando, se recupera', () => {
  const origin = base(), place = origin.TAR[0].l;
  const a = edit(origin, next => { next.LUG = next.LUG.filter(item => item.id !== place); next.TAR = next.TAR.filter(card => card.l !== place); }, T(3));
  const b = edit(origin, next => { next.TAR.push({ id: 'nueva', l: place, t: 'dato', q: '¿Y esta?', r: 'Sí' }); }, T(2));
  const { data } = mergeData(a, b, T(4));
  assert.ok(data.TAR.every(card => data.LUG.some(item => item.id === card.l)));
  assert.ok(data.TAR.some(card => card.id === 'nueva'));
});

test('la racha se cuenta por días con repasos', () => {
  assert.deepEqual(streak([T(1), T(2), T(3), T(3)].map(at => ({ at: at.toISOString() })), T(4)), { last: '2026-01-03', days: 3, today: 0 });
  assert.equal(streak([{ at: T(1).toISOString() }], T(9)).days, 0);
});

function memoryFolder() {
  const files = new Map();
  return { files, name: 'prueba',
    list: async path => [...files.keys()].filter(key => key.slice(0, Math.max(0, key.lastIndexOf('/'))) === path).map(key => ({ name: key.split('/').pop(), modified: 0 })),
    read: async path => { if (!files.has(path)) throw new Error('no existe'); return files.get(path); },
    write: async (path, data) => { files.set(path, data); } };
}
const asImage = async (_, bytes) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
const read = (folder, path) => new TextDecoder().decode(folder.files.get(path));

test('la carpeta une dos dispositivos y lleva el Markdown con sus imágenes', async () => {
  const folder = memoryFolder();
  let a = edit(base(), next => { next.TAR[0].img = 'data:image/png;base64,AAECAw=='; }, T(2)), b = normalize({ version: 1, REG: {}, LUG: [], TAR: [], S: {} }, T(1));
  a = review1(a, first(a), T(3));
  const one = await syncFolder(folder, a, 'a', asImage, T(4));
  assert.ok(one.summary.exported.length); assert.ok([...folder.files.keys()].some(key => key.startsWith('img/')));
  assert.equal((await syncFolder(folder, one.data, 'a', asImage, T(4))).summary.exported.length, 0);
  const two = await syncFolder(folder, b, 'b', asImage, T(5));
  assert.equal(two.data.TAR.length, a.TAR.length);
  assert.equal(two.data.TAR.find(card => String(card.id) === first(a)).img, 'data:image/png;base64,AAECAw==');
  assert.deepEqual([two.summary.reviews, two.summary.exported.length, two.summary.problems.length], [1, 0, 0]);
  // Con todo al día, otra vuelta no cambia nada en ninguno de los dos.
  const back = await syncFolder(folder, one.data, 'a', asImage, T(6));
  assert.deepEqual([back.summary.changed, back.summary.removed, back.summary.reviews, back.summary.imported.length, back.summary.exported.length], [0, 0, 0, 0, 0]);
});

test('lo escrito fuera entra, y antes de reescribir un .md se guarda una copia', async () => {
  const folder = memoryFolder(), encode = text => new TextEncoder().encode(text);
  await folder.write('rust.md', encode('---\ntema: Rust\nid: rust\n---\n## Ownership\n### Préstamos\nid: p\n#### ¿Cuántas mutables?\nid: p1 · tipo: dato\n> Una\n'));
  await folder.write('roto.md', encode('#### Sin región'));
  const start = normalize({ version: 1, REG: {}, LUG: [], TAR: [], S: {} }, T(1));
  const one = await syncFolder(folder, start, 'a', asImage, T(2));
  assert.deepEqual([one.summary.imported, one.summary.exported, one.summary.problems.length], [['Rust'], [], 1]);
  const changed = edit(one.data, next => { next.TAR[0].r = 'Solo una'; }, T(3));
  const two = await syncFolder(folder, changed, 'a', asImage, T(4));
  assert.deepEqual(two.summary.exported, ['Rust']);
  assert.match(read(folder, 'rust.md'), /Solo una/);
  assert.match(read(folder, [...folder.files.keys()].find(key => key.startsWith('sincronizacion/copias/'))), /> Una/);
  assert.equal(read(folder, 'roto.md'), '#### Sin región');
});

test('los ejercicios van y vuelven en Markdown, y los proyectos no se repasan', () => {
  const data = base(), place = data.LUG[0], topicId = content.topicOf(data, place.r);
  data.TAR = [{ id: 'ap', l: place.id, t: 'aplicar', q: 'Limita las descargas', r: 'SemaphoreSlim', crit: ['Compila', 'Nunca más de cinco'] }, { id: 'cr', l: place.id, t: 'crear', q: 'Un buscador', r: '', crit: ['Busca'], entrega: { hechos: [0], nota: 'Hecho', enlace: '', fecha: T(2).toISOString() } }];
  const topic = parseMarkdown('x.md', content.exportMarkdown(data, topicId)), next = structuredClone(data);
  assert.equal(content.mergeTopic(next, topic).changed, 0);
  assert.deepEqual(next.TAR.find(card => card.id === 'ap').crit, ['Compila', 'Nunca más de cinco']);
  assert.equal(next.TAR.find(card => card.id === 'cr').entrega.nota, 'Hecho');
  assert.deepEqual(content.dueCards(next, T(3)).map(card => card.id), ['ap']);
  assert.deepEqual(content.placeSteps(next, place).map(step => step.state), ['nada', 'nada', 'sin', 'hecho']);
});

test('más retención significa repasar antes', async () => {
  const data = base(), card = data.TAR[0], topicId = content.topicOf(data, data.LUG.find(item => item.id === card.l).r);
  assert.equal(review.retentionOf(data, card), .9);
  data.S.retencion = { [topicId]: .95 };
  assert.equal(review.retentionOf(data, card), .95);
  const days = async retention => {
    const scheduler = await review.createScheduler(retention), copy = { ...card, fsrs: undefined };
    let now = T(1);
    for (let i = 0; i < 5; i++) { copy.fsrs = review.scheduleAnswer(copy, review.Rating.Good, scheduler, now).card; now = new Date(copy.fsrs.dueAt); }
    return new Date(copy.fsrs.dueAt) - new Date(copy.fsrs.lastReviewAt);
  };
  assert.ok(await days(.95) < await days(.9)); assert.ok(await days(.9) < await days(.8));
});

const bytes = db => sqlite3.capi.sqlite3_js_db_export(db.pointer);
const cards = `CREATE TABLE notes(id INTEGER PRIMARY KEY, guid TEXT, mid INTEGER, flds TEXT, tags TEXT); CREATE TABLE cards(id INTEGER PRIMARY KEY, nid INTEGER, did INTEGER, ord INTEGER, queue INTEGER, odid INTEGER, due INTEGER);
  INSERT INTO notes VALUES (1,'g1',10,'¿Capital de <b>Francia</b>?' || char(31) || 'Par&iacute;s<img src="torre 1.png">[sound:a.mp3]',' geo '), (2,'g2',20,'{{c1::Roma}} está en {{c2::Italia::país}}' || char(31) || 'Extra','');
  INSERT INTO cards VALUES (1,1,5,0,0,0,1), (2,2,5,0,0,0,2), (3,2,5,1,-1,0,3);`;
const checkAnki = async pack => {
  const opened = await openBytes();
  try {
    const result = readAnki(pack, opened.open), all = result.topics.flatMap(topic => topic.regiones.flatMap(region => region.lugares.flatMap(place => place.tarjetas)));
    assert.deepEqual([result.topics[0].tema, result.topics[0].regiones[0].nombre, result.topics[0].regiones[0].lugares[0].nombre], ['Mundo', 'Europa', 'Capitales']);
    assert.deepEqual(all.map(card => card.pregunta), ['¿Capital de Francia?', '{{Roma}} está en Italia', 'Roma está en {{Italia}}']);
    assert.ok(all[0].respuesta.startsWith('Par')); assert.deepEqual([...result.images[all[0].imagen]], [1, 2, 3]);
    assert.deepEqual([...result.suspended], ['anki-g2-1']); assert.equal(result.audio, 1);
    const data = base(); for (const topic of result.topics) content.mergeTopic(data, topic, { [all[0].imagen]: 'data:,' });
    assert.equal(data.TAR.filter(card => String(card.id).startsWith('anki-')).length, 3);
  } finally { opened.close(); }
};

test('Anki: paquete clásico', async () => {
  const { db } = memory(); db.exec(cards + 'CREATE TABLE col(models TEXT, decks TEXT)');
  const models = { 10: { type: 0, flds: [{ name: 'Front' }, { name: 'Back' }], tmpls: [{ ord: 0, qfmt: '{{Front}}', afmt: '{{FrontSide}}<hr id=answer>{{Back}}' }] }, 20: { type: 1, flds: [{ name: 'Text' }, { name: 'Extra' }], tmpls: [{ ord: 0, qfmt: '{{cloze:Text}}', afmt: '' }] } };
  db.exec({ sql: 'INSERT INTO col VALUES (?, ?)', bind: [JSON.stringify(models), JSON.stringify({ 5: { name: 'Mundo::Europa::Capitales' } })] });
  await checkAnki(zipSync({ 'collection.anki2': bytes(db), media: strToU8('{"0":"torre 1.png"}'), 0: new Uint8Array([1, 2, 3]) }));
});

test('Anki: paquete nuevo, comprimido y con protobuf', async () => {
  const field = (n, value) => Buffer.concat([Buffer.from([n * 8 + 2, value.length]), Buffer.from(value)]);
  const { db } = memory(); sqlite3.capi.sqlite3_create_collation_v2(db.pointer, 'unicase', sqlite3.capi.SQLITE_UTF8, 0, () => 0, 0);
  db.exec(cards + `CREATE TABLE notetypes(id INTEGER PRIMARY KEY, name TEXT COLLATE unicase, config BLOB); CREATE TABLE fields(ntid INTEGER, ord INTEGER, name TEXT COLLATE unicase, config BLOB, PRIMARY KEY(ntid, ord)) WITHOUT ROWID;
    CREATE TABLE templates(ntid INTEGER, ord INTEGER, name TEXT COLLATE unicase, config BLOB, PRIMARY KEY(ntid, ord)) WITHOUT ROWID; CREATE TABLE decks(id INTEGER PRIMARY KEY, name TEXT COLLATE unicase); CREATE UNIQUE INDEX idx_decks_name ON decks(name);
    INSERT INTO fields VALUES (10,0,'Front',''), (10,1,'Back',''), (20,0,'Text',''), (20,1,'Extra','');`);
  db.exec({ sql: "INSERT INTO notetypes VALUES (10, 'B', ?), (20, 'C', ?)", bind: [new Uint8Array(field(3, 'css')), new Uint8Array([8, 1])] });
  db.exec({ sql: "INSERT INTO templates VALUES (10, 0, 't', ?), (20, 0, 't', ?)", bind: [new Uint8Array(Buffer.concat([field(1, '{{Front}}'), field(2, '{{FrontSide}}<hr id=answer>{{Back}}')])), new Uint8Array(field(1, '{{cloze:Text}}'))] });
  db.exec({ sql: 'INSERT INTO decks VALUES (5, ?)', bind: ['Mundo\x1fEuropa\x1fCapitales'] });
  const z = value => new Uint8Array(zstdCompressSync(value));
  await checkAnki(zipSync({ 'collection.anki2': new Uint8Array(1), 'collection.anki21b': z(bytes(db)), media: z(field(1, field(1, 'torre 1.png'))), 0: z(Buffer.from([1, 2, 3])) }));
});

test('Anki: un fichero que no es un paquete se rechaza con claridad', async () => {
  assert.throws(() => readAnki(new Uint8Array([1, 2, 3]), () => () => []), /No es un paquete de Anki/);
  assert.equal(plain('a<br>b&nbsp;&lt;c&gt;<ul><li>d</li></ul>'), 'a\nb <c>\n• d');
});

test('una tarjeta con la memoria incompleta empieza de cero en vez de fallar', async () => {
  const card = { id: 'x', l: 'l', q: '', r: '', fsrs: { dueAt: T(1).toISOString(), lastReviewAt: T(1).toISOString(), stability: 9, difficulty: 5, scheduleStatus: 'review' } };
  const scheduler = await review.createScheduler();
  const answer = review.scheduleAnswer(card, review.Rating.Good, scheduler, T(2));
  assert.ok(Number.isFinite(answer.card.stabilityFast));
  // Una sana conserva su memoria.
  const healthy = { ...card, fsrs: answer.card };
  assert.equal(review.ensureScheduledCard(healthy, scheduler).stability, answer.card.stability);
});
