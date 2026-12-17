export type Region = { n: string; c: string; x: number; y: number; temaId?: string };
export type Place = { id: string; r: string; n: string; x: number; y: number; e?: string; nv?: number; rec?: number; req?: string[]; apuntes?: string; etq?: string[] };
export type Affirmation = { t: string; ok: boolean };
export type Flashcard = {
  id: number | string; l: string; t: string; q: string; r?: string; code?: string;
  op?: string[]; ok?: number; afirm?: Affirmation[]; etq?: string[]; fsrs?: any;
  suspendida?: boolean; fuente?: string; palacio?: string; img?: string; origen?: 'app' | 'boveda';
  /** Criterios para dar por bueno un ejercicio de nivel Aplicar o Crear. */
  crit?: string[];
  /** Lo entregado en un proyecto de nivel Crear. */
  entrega?: { hechos: number[]; nota: string; enlace: string; fecha?: string };
};
export type RoadmapStop = { lugar: string; dib: string; desc: string; img?: string };
export type Roadmap = { id: string; nombre: string; tema: string; paradas: RoadmapStop[] };
export type ApplicationStatus = 'preparar' | 'enviada' | 'entrevista' | 'prueba' | 'oferta' | 'cerrada';
export type Application = { id: string; empresa: string; puesto: string; enlace: string; estado: ApplicationStatus; proximo: string; notas: string; creada: string };
export type AppData = {
  version: 1;
  REG: Record<string, Region>;
  LUG: Place[];
  TAR: Flashcard[];
  ROADMAPS: Roadmap[];
  CANDIDATURAS: Application[];
  S: Record<string, any>;
  /** Cuándo cambió o se borró cada registro: es lo que permite unir dos dispositivos. */
  SYNC?: { mod: Record<string, string>; borrados: Record<string, string> };
};

export const DEFAULT_RETENTION = .9;

/** Clave de la 1.0, cuando la app se llamaba Órbita. No cambia: de ahí se migran los datos. */
export const STORAGE_KEY = 'orbita.datos.v1';
export const DEFAULT_TOPIC = 'backend-net-middle';
export const COLORS = ['#8fb8ff', '#b59cff', '#ffa47e', '#4be3a0', '#ffc65c', '#6fe0f0', '#ff8fc0'];
