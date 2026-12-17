import type { AppData } from "./model";

/** La app arranca vacía: el contenido lo pone quien la usa. */
export const starterData: AppData = {
  version: 1,
  REG: {},
  LUG: [],
  TAR: [],
  ROADMAPS: [],
  CANDIDATURAS: [],
  S: { modoRespuesta: "auto", hechasHoy: 0, meta: 20, racha: 0, rondasHechas: 0, revisiones: [], temas: [], sonido: true, vibracion: true },
};
