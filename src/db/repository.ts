import type { AppData } from '../model';

/** Lo mínimo que se necesita de SQLite: así el repositorio se prueba en Node con una base en memoria. */
export type Sql = { exec: (sql: string, bind?: unknown[]) => void; rows: (sql: string, bind?: unknown[]) => any[] };

const SCHEMA = [
  `CREATE TABLE regiones (id TEXT PRIMARY KEY, orden INTEGER NOT NULL, tema TEXT, nombre TEXT, json TEXT NOT NULL) WITHOUT ROWID;
   CREATE TABLE lugares (id TEXT PRIMARY KEY, orden INTEGER NOT NULL, region TEXT, nombre TEXT, json TEXT NOT NULL) WITHOUT ROWID;
   CREATE TABLE tarjetas (id TEXT PRIMARY KEY, orden INTEGER NOT NULL, lugar TEXT, vence TEXT, json TEXT NOT NULL);
   CREATE TABLE rutas (id TEXT PRIMARY KEY, orden INTEGER NOT NULL, json TEXT NOT NULL);
   CREATE TABLE candidaturas (id TEXT PRIMARY KEY, orden INTEGER NOT NULL, json TEXT NOT NULL) WITHOUT ROWID;
   CREATE TABLE repasos (uid TEXT PRIMARY KEY, tarjeta TEXT NOT NULL, fecha TEXT NOT NULL, nota INTEGER NOT NULL, origen TEXT);
   CREATE TABLE ajustes (id TEXT PRIMARY KEY, json TEXT NOT NULL);
   CREATE TABLE marcas (id TEXT PRIMARY KEY, mod TEXT, borrado TEXT) WITHOUT ROWID;
   CREATE INDEX tarjetas_lugar ON tarjetas(lugar);
   CREATE INDEX tarjetas_vence ON tarjetas(vence);
   CREATE INDEX repasos_tarjeta ON repasos(tarjeta, fecha);`,
];

/** Aplica las migraciones pendientes. `user_version` guarda por cuál va la base. */
export function migrate(db: Sql) {
  const version = Number(db.rows('PRAGMA user_version')[0]?.user_version || 0);
  if (version > SCHEMA.length) throw new Error('Estos datos los guardó una versión más nueva de Órbita. Actualiza la app.');
  for (let next = version; next < SCHEMA.length; next++) {
    db.exec('BEGIN');
    try { db.exec(SCHEMA[next]); db.exec(`PRAGMA user_version = ${next + 1}`); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
}

type Row = { table: string; id: string; columns: Record<string, unknown> };
const reviewId = (review: any) => `${review.id}|${review.at}`;

function rowsOf(data: AppData): Row[] {
  const out: Row[] = [];
  const json = (value: unknown) => JSON.stringify(value);
  Object.entries(data.REG).forEach(([id, region], orden) => out.push({ table: 'regiones', id, columns: { orden, tema: region.temaId ?? null, nombre: region.n, json: json(region) } }));
  data.LUG.forEach((place, orden) => out.push({ table: 'lugares', id: place.id, columns: { orden, region: place.r, nombre: place.n, json: json(place) } }));
  data.TAR.forEach((card, orden) => out.push({ table: 'tarjetas', id: String(card.id), columns: { orden, lugar: card.l, vence: card.fsrs?.dueAt ? new Date(card.fsrs.dueAt).toISOString() : null, json: json(card) } }));
  data.ROADMAPS.forEach((route, orden) => out.push({ table: 'rutas', id: route.id, columns: { orden, json: json(route) } }));
  data.CANDIDATURAS.forEach((item, orden) => out.push({ table: 'candidaturas', id: item.id, columns: { orden, json: json(item) } }));
  const { revisiones = [], ...settings } = data.S;
  revisiones.forEach((review: any) => out.push({ table: 'repasos', id: reviewId(review), columns: { tarjeta: String(review.id), fecha: review.at, nota: review.grade, origen: review.origen ?? null } }));
  Object.entries(settings).forEach(([id, value]) => { if (value !== undefined) out.push({ table: 'ajustes', id, columns: { json: json(value) } }); });
  const marks = data.SYNC || { mod: {}, borrados: {} };
  new Set([...Object.keys(marks.mod), ...Object.keys(marks.borrados)]).forEach(id => out.push({ table: 'marcas', id, columns: { mod: marks.mod[id] ?? null, borrado: marks.borrados[id] ?? null } }));
  return out;
}

const keyColumn = (table: string) => table === 'repasos' ? 'uid' : 'id';

/** Guarda solo las filas que han cambiado respecto a la última vez, en una única transacción. */
export class Repository {
  private saved = new Map<string, string>();
  constructor(private db: Sql) { migrate(db); }

  isEmpty() { return !this.db.rows('SELECT 1 FROM ajustes LIMIT 1').length; }

  load(): AppData {
    const read = (table: string) => this.db.rows(`SELECT id, json FROM ${table} ORDER BY orden`).map(row => [row.id, JSON.parse(row.json)] as const);
    const settings = Object.fromEntries(this.db.rows('SELECT id, json FROM ajustes').map(row => [row.id, JSON.parse(row.json)]));
    settings.revisiones = this.db.rows('SELECT tarjeta, fecha, nota, origen FROM repasos ORDER BY fecha, rowid').map(row => ({ id: row.tarjeta, at: row.fecha, grade: row.nota, origen: row.origen ?? undefined }));
    const SYNC = { mod: {} as Record<string, string>, borrados: {} as Record<string, string> };
    this.db.rows('SELECT id, mod, borrado FROM marcas').forEach(row => { if (row.mod) SYNC.mod[row.id] = row.mod; if (row.borrado) SYNC.borrados[row.id] = row.borrado; });
    const data: AppData = {
      version: 1, REG: Object.fromEntries(read('regiones')), LUG: read('lugares').map(item => item[1]), TAR: read('tarjetas').map(item => item[1]),
      ROADMAPS: read('rutas').map(item => item[1]), CANDIDATURAS: read('candidaturas').map(item => item[1]), S: settings, SYNC,
    };
    this.saved = new Map(rowsOf(data).map(row => [`${row.table}\n${row.id}`, JSON.stringify(row.columns)]));
    return data;
  }

  save(data: AppData): number {
    const next = new Map<string, string>(), changed: Row[] = [];
    for (const row of rowsOf(data)) {
      const key = `${row.table}\n${row.id}`, value = JSON.stringify(row.columns);
      next.set(key, value);
      if (this.saved.get(key) !== value) changed.push(row);
    }
    const gone = [...this.saved.keys()].filter(key => !next.has(key));
    if (!changed.length && !gone.length) return 0;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const key of gone) { const [table, id] = key.split('\n'); this.db.exec(`DELETE FROM ${table} WHERE ${keyColumn(table)} = ?`, [id]); }
      for (const { table, id, columns } of changed) {
        const names = [keyColumn(table), ...Object.keys(columns)];
        this.db.exec(`INSERT OR REPLACE INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, [id, ...Object.values(columns)]);
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    this.saved = next;
    return changed.length + gone.length;
  }
}
