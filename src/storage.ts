import { starterData } from './seed';
import type { AppData } from './model';
import { STORAGE_KEY } from './model';
import { dateKey } from './domain/content';

const MIGRATED_KEY = 'perdura.migrado';

export function isAppData(value: any): boolean {
  return value?.version === 1 && Array.isArray(value.TAR) && Array.isArray(value.LUG)
    && !!value.REG && typeof value.REG === 'object' && !Array.isArray(value.REG)
    && value.TAR.every((card: any) => card && card.id != null && typeof card.q === 'string');
}

export function normalize(saved: any, now = new Date()): AppData {
  const data = {
    ...saved,
    ROADMAPS: Array.isArray(saved.ROADMAPS) ? saved.ROADMAPS : [],
    CANDIDATURAS: Array.isArray(saved.CANDIDATURAS) ? saved.CANDIDATURAS : [],
    SYNC: { mod: { ...saved.SYNC?.mod }, borrados: { ...saved.SYNC?.borrados } },
    S: { ...starterData.S, ...saved.S },
  } as AppData;
  if (data.S.fechaActividad && data.S.fechaActividad !== dateKey(now)) {
    const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
    data.S.hechasHoy = 0;
    if (data.S.fechaActividad !== dateKey(yesterday)) data.S.racha = 0;
  }
  return data;
}

export type Store = {
  data: AppData;
  warning: string;
  engine: 'sqlite' | 'local';
  save: (data: AppData) => Promise<boolean>;
};
/** La base existe pero no se puede abrir: es mejor parar que enseñar datos antiguos. */
export class StoreBlocked extends Error {}

type Legacy = { data: AppData; warning: string; canWrite: boolean; found: boolean };

/** Guardado de la versión 1.0 (localStorage). Se lee para migrarlo y nunca se borra. */
export function readLegacy(storage: Storage = localStorage): Legacy {
  const empty = () => structuredClone(starterData);
  let raw: string | null = null;
  try { raw = storage.getItem(STORAGE_KEY); }
  catch { return { data: empty(), warning: 'No se puede acceder al almacenamiento: los cambios no se guardarán.', canWrite: false, found: false }; }
  if (raw === null) return { data: empty(), warning: '', canWrite: true, found: false };
  try {
    const saved = JSON.parse(raw);
    if (isAppData(saved)) return { data: normalize(saved), warning: '', canWrite: true, found: true };
  } catch { /* se trata abajo */ }
  // Hay un guardado que no sabemos leer: antes de escribir nada encima, se aparta una copia.
  try {
    storage.setItem(`${STORAGE_KEY}.ilegible.${Date.now()}`, raw);
    return { data: empty(), warning: 'El guardado anterior no se pudo leer. Se ha apartado una copia sin tocarla.', canWrite: true, found: false };
  } catch {
    return { data: empty(), warning: 'El guardado anterior no se pudo leer. No se escribirá nada para no perderlo.', canWrite: false, found: false };
  }
}

function connect() {
  const worker = new Worker(new URL('./db/worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  let last = 0;
  worker.onmessage = ({ data }) => {
    const call = waiting.get(data.id); waiting.delete(data.id);
    if (data.ok) call?.resolve(data.value); else call?.reject(Object.assign(new Error(data.error), { name: data.name }));
  };
  worker.onerror = event => { waiting.forEach(call => call.reject(new Error(event.message || 'No arranca SQLite'))); waiting.clear(); };
  return { worker, call: (type: string, data?: AppData) => new Promise<any>((resolve, reject) => { waiting.set(++last, { resolve, reject }); worker.postMessage({ id: last, type, data }); }) };
}

const flag = () => { try { return localStorage.getItem(MIGRATED_KEY); } catch { return null; } };

export async function openStore(): Promise<Store> {
  const supported = typeof Worker !== 'undefined' && !!navigator.storage?.getDirectory;
  if (supported) {
    const { worker, call } = connect();
    try {
      const opened = await call('open') as { empty: boolean; data: AppData };
      let { data } = opened, warning = '';
      if (opened.empty) {
        const legacy = readLegacy();
        data = legacy.data; warning = legacy.warning;
        await call('save', data);
      }
      try { localStorage.setItem(MIGRATED_KEY, new Date().toISOString()); } catch { /* solo es una marca */ }
      void navigator.storage.persist?.().catch(() => false);
      // Un guardado a la vez; si llegan varios mientras tanto, solo importa el último.
      let running: Promise<boolean> | null = null, queued: AppData | null = null;
      const save = (value: AppData): Promise<boolean> => {
        queued = value;
        running ??= (async () => {
          let ok = true;
          while (queued) { const now = queued; queued = null; try { await call('save', now); ok = true; } catch (error) { console.error('No se pudo guardar', error); ok = false; } }
          running = null;
          return ok;
        })();
        return running;
      };
      return { data: normalize(data), warning, engine: 'sqlite', save };
    } catch (error) {
      worker.terminate();
      console.warn('SQLite no disponible', error);
      if (flag()) throw new StoreBlocked((error as Error).message);
    }
  } else if (flag()) throw new StoreBlocked('Este navegador ya no da acceso al almacenamiento donde están tus datos.');

  const legacy = readLegacy();
  return {
    data: legacy.data, warning: legacy.warning, engine: 'local',
    save: async data => {
      if (!legacy.canWrite) return true;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); return true; } catch { return false; }
    },
  };
}
