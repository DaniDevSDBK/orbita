import { useState } from 'react';
import type { AppData } from '../model';

type Props = { id: string; data: AppData; change: (fn: (next: AppData) => void) => void; onExit: () => void; toast: (message: string) => void };

/** Nivel Crear: un proyecto propio. No se repasa; se trabaja por partes y se entrega. */
export function Project({ id, data, change, onExit, toast }: Props) {
  const card = data.TAR.find(item => String(item.id) === id);
  const [note, setNote] = useState(card?.entrega?.nota || '');
  const [link, setLink] = useState(card?.entrega?.enlace || '');
  if (!card) return <section className="foco"><div className="premio"><div className="pregunta">Este proyecto ya no existe.</div><button className="btn" onClick={onExit}>Volver</button></div></section>;
  const criteria = card.crit || [], done = card.entrega?.hechos || [], complete = criteria.every((_, k) => done.includes(k));
  const update = (fields: Partial<NonNullable<typeof card.entrega>>) => change(next => {
    const target = next.TAR.find(item => String(item.id) === id); if (!target) return;
    target.entrega = { hechos: done, nota: note.trim(), enlace: link.trim(), ...(target.entrega?.fecha ? { fecha: target.entrega.fecha } : {}), ...fields };
  });
  const leave = () => { if (note.trim() !== (card.entrega?.nota || '') || link.trim() !== (card.entrega?.enlace || '')) update({}); onExit(); };
  const valid = /^https?:\/\//i.test(link.trim());
  return <section className="foco proyecto">
    <div className="foco-top"><button className="cerrar" aria-label="Guardar y salir" onClick={leave}>×</button><span className="peq faint">{data.LUG.find(place => place.id === card.l)?.n}</span><span/></div>
    <h2>{card.q}</h2>
    {card.r && <details className="cristal bloque"><summary>Pistas</summary><div className="pre muted">{card.r}</div></details>}
    <fieldset className="criterios cristal bloque"><legend>Para darlo por hecho</legend>{criteria.map((item, k) => <label key={k}><input type="checkbox" checked={done.includes(k)} onChange={() => update({ hechos: done.includes(k) ? done.filter(n => n !== k) : [...done, k] })}/><span>{item}</span></label>)}</fieldset>
    <div className="form">
      <label>Qué has hecho y qué has aprendido<textarea value={note} onChange={event => setNote(event.target.value)} style={{ minHeight: 120 }}/></label>
      <label>Enlace al resultado (opcional)<input type="url" value={link} onChange={event => setLink(event.target.value)} placeholder="https://"/></label>
    </div>
    {valid && <a className="btn ghost" href={link.trim()} target="_blank" rel="noreferrer">Abrir el resultado</a>}
    {card.entrega?.fecha
      ? <><p className="centro muted">Entregado el {new Date(card.entrega.fecha).toLocaleDateString('es')}</p><button className="btn ghost" onClick={() => change(next => { delete next.TAR.find(item => String(item.id) === id)?.entrega?.fecha; })}>Volver a abrirlo</button></>
      : <button className="btn" disabled={!complete || !note.trim()} onClick={() => { update({ fecha: new Date().toISOString() }); toast('Proyecto entregado'); onExit(); }}>Entregar proyecto</button>}
    {!card.entrega?.fecha && (!complete || !note.trim()) && <p className="centro peq faint">Se entrega con todos los criterios cumplidos y unas líneas sobre lo aprendido.</p>}
  </section>;
}
