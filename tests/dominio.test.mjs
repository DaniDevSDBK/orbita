import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
after(() => server.close());
const load = path => server.ssrLoadModule(path);
const md = await load('/src/markdown.ts');
const c = await load('/src/domain/content.ts');
const exam = await load('/src/domain/exam.ts');
const storage = await load('/src/storage.ts');
const review = await load('/src/domain/review.ts');
const { starterData } = await load('/tests/fixtures/ejemplo.ts');
const fresh = () => structuredClone(starterData);

const topic = `---
tema: Rust
id: rust
---

## Ownership

### Préstamos
id: borrow
etiquetas: memoria, básico
apuntes: Una referencia no posee el valor.

#### ¿Cuántas referencias mutables a la vez?
id: b1 · tipo: dato
- [ ] Dos
- [x] Una
> Solo una.
fuente: The Book

#### El operador {{&}} crea una referencia
id: b2 · tipo: hueco
> Ampersand.

## Roadmap: Ruta Rust
id: rm-rust

1. borrow | Empezar por los préstamos
`;

test('parser: regiones, lugares, tarjetas, etiquetas y roadmap', () => {
  const t = md.parseMarkdown('rust.md', topic);
  assert.equal(t.regiones.length, 1);
  const place = t.regiones[0].lugares[0];
  assert.deepEqual(place.etiquetas, ['memoria', 'básico']);
  assert.deepEqual(place.tarjetas.map(card => card.id), ['b1', 'b2']);
  assert.equal(place.tarjetas[0].fuente, 'The Book');
  assert.equal(t.roadmaps[0].paradas[0].desc, 'Empezar por los préstamos');
});

test('parser: errores claros', () => {
  assert.throws(() => md.parseMarkdown('x.md', 'hola'), /regiones/);
  assert.throws(() => md.parseMarkdown('x.md', '## A\n#### suelta'), /línea 2/);
});

test('reimportar conserva el historial y suspende lo que desaparece', () => {
  const data = fresh();
  assert.equal(c.mergeTopic(data, md.parseMarkdown('r.md', topic)).added, 2);
  data.TAR.find(x => x.id === 'b1').fsrs = { marca: 1 };
  assert.deepEqual(c.mergeTopic(data, md.parseMarkdown('r.md', topic)), { added: 0, changed: 0, suspended: 0, missingImages: [] });
  const without = topic.replace(/#### El operador[\s\S]*?> Ampersand.\n/, '');
  assert.equal(c.mergeTopic(data, md.parseMarkdown('r.md', without)).suspended, 1);
  assert.equal(data.TAR.find(x => x.id === 'b2').suspendida, true);
  assert.deepEqual(data.TAR.find(x => x.id === 'b1').fsrs, { marca: 1 });
});

test('exportar e importar el tema de inicio no duplica nada', () => {
  const data = fresh();
  const summary = c.mergeTopic(data, md.parseMarkdown('t.md', c.exportMarkdown(data, 'backend-net-middle')));
  assert.equal(summary.added, 0);
  assert.equal(summary.suspended, 0);
  assert.equal(data.TAR.length, starterData.TAR.length);
  assert.equal(data.LUG.length, starterData.LUG.length);
  assert.equal(Object.keys(data.REG).length, Object.keys(starterData.REG).length);
  assert.equal(data.ROADMAPS.length, 1);
});

test('cupo de nuevas: los repasos vencidos van primero y no cuentan', () => {
  const data = fresh(), now = new Date();
  data.S.nuevasDia = 3;
  data.TAR[7].fsrs = { dueAt: new Date(now - 1000) };
  let due = c.dueCards(data, now);
  assert.equal(due.length, 4);
  assert.equal(due[0].id, data.TAR[7].id);
  data.S.nuevasHoy = { fecha: c.dateKey(now), n: 3 };
  assert.equal(c.dueCards(data, now).length, 1);
});

test('lo que se resiste: solo fallos en los tres últimos repasos', () => {
  const data = fresh();
  data.S.revisiones = [1, 3, 3, 3].map(grade => ({ id: '1', grade })).concat([3, 1].map(grade => ({ id: '2', grade })));
  assert.deepEqual(c.weakCards(data).map(card => card.id), [2]);
});

test('nota de examen con penalización', () => {
  assert.equal(exam.score(['bien', 'bien', 'mal', 'blanco'], 4, 0).mark, 5);
  assert.equal(exam.score(['bien', 'bien', 'mal', 'mal'], 4, 1 / 4).mark, 3.75);
  assert.equal(exam.score(['mal', 'mal'], 2, 1 / 3).mark, 0);
  assert.equal(exam.isCorrect({ afirm: [{ ok: true }, { ok: false }, { ok: true }] }, [2, 0]), true);
});

test('un guardado ilegible se aparta antes de escribir nada', () => {
  const store = new Map([['orbita.datos.v1', '{roto']]);
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const result = storage.readLegacy();
  assert.match(result.warning, /apartado/);
  assert.ok([...store].some(([k, v]) => k.includes('ilegible') && v === '{roto'));
  globalThis.localStorage.setItem = () => { throw new Error('lleno'); };
  assert.equal(storage.readLegacy().canWrite, false);
  delete globalThis.localStorage;
});

test('racha: se mantiene de ayer a hoy y se corta tras un hueco', () => {
  const now = new Date(2026, 11, 16, 12);
  const at = fecha => storage.normalize({ ...fresh(), S: { fechaActividad: fecha, racha: 4, hechasHoy: 9 } }, now).S;
  assert.equal(at('2026-12-15').racha, 4);
  assert.equal(at('2026-12-15').hechasHoy, 0);
  assert.equal(at('2026-12-13').racha, 0);
});

test('FSRS sobrevive al paso por JSON', async () => {
  const scheduler = await review.createScheduler();
  const card = { id: 'a' };
  const t0 = new Date();
  card.fsrs = JSON.parse(JSON.stringify(review.scheduleAnswer(card, 3, scheduler, t0).card));
  const later = new Date(+t0 + 5 * 864e5);
  assert.ok(new Date(review.scheduleAnswer(card, 3, scheduler, later).card.dueAt) > later);
});
