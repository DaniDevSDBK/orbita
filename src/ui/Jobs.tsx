import type { AppData, Application, ApplicationStatus } from '../model';
import { dateKey, newId } from '../domain/content';

const labels: Record<ApplicationStatus, string> = { preparar: 'Por preparar', enviada: 'Enviada', entrevista: 'Entrevista', prueba: 'Prueba técnica', oferta: 'Oferta', cerrada: 'Cerrada' };
type Props = { data: AppData; change: (fn: (next: AppData) => void) => void; destructive: (message: string, fn: (next: AppData) => void) => void; toast: (message: string) => void; onBack: () => void };

export function Jobs({ data, change, destructive, toast, onBack }: Props) {
  function add(element: HTMLFormElement) {
    const form = new FormData(element), text = (key: string) => String(form.get(key) || '').trim();
    if (!text('empresa') || !text('puesto')) return toast('Indica empresa y puesto');
    const application: Application = { id: newId(), empresa: text('empresa'), puesto: text('puesto'), enlace: text('enlace'), estado: text('estado') as ApplicationStatus, proximo: text('proximo'), notas: text('notas'), creada: dateKey() };
    change(next => { next.CANDIDATURAS.unshift(application); }); element.reset(); toast('Candidatura guardada');
  }
  const options = Object.entries(labels).map(([key, value]) => <option value={key} key={key}>{value}</option>);
  return <>
    <div className="titulo-fila cabecera"><button className="cerrar" aria-label="Volver" onClick={onBack}>‹</button><h2>Búsqueda de empleo</h2></div>
    <form className="cristal bloque form" onSubmit={event => { event.preventDefault(); add(event.currentTarget); }}>
      <div className="eyebrow">NUEVA CANDIDATURA</div>
      <label>Empresa<input type="text" name="empresa" autoComplete="organization" required placeholder="Nombre de la empresa"/></label>
      <label>Puesto<input type="text" name="puesto" required placeholder="Backend .NET Developer"/></label>
      <label>Enlace<input name="enlace" type="url" placeholder="https://…"/></label>
      <label>Estado<select name="estado">{options}</select></label>
      <label>Próximo paso<input name="proximo" type="date" min={dateKey()}/></label>
      <label>Notas<textarea name="notas" placeholder="Contacto, requisitos, qué quiero preguntar…"/></label>
      <button className="btn" style={{ marginTop: 14 }}>Guardar candidatura</button>
    </form>
    <div className="eyebrow list-heading">SEGUIMIENTO · {data.CANDIDATURAS.length}</div>
    {data.CANDIDATURAS.length ? data.CANDIDATURAS.map(item => <article className="cristal bloque" key={item.id}>
      <div className="application-head"><div><strong>{item.empresa}</strong><p className="muted">{item.puesto}</p></div><button className="lapiz" onClick={() => { if (confirm(`¿Eliminar la candidatura de ${item.empresa}?`)) destructive('Candidatura eliminada', next => { next.CANDIDATURAS = next.CANDIDATURAS.filter(app => app.id !== item.id); }); }}>Eliminar</button></div>
      {item.enlace && /^https?:\/\//i.test(item.enlace) && <a href={item.enlace} target="_blank" rel="noreferrer">Ver oferta ↗</a>}
      <label>Estado<select value={item.estado} onChange={event => change(next => { const found = next.CANDIDATURAS.find(app => app.id === item.id); if (found) found.estado = event.target.value as ApplicationStatus; })}>{options}</select></label>
      {item.proximo && <p className="muted">Próximo paso: {item.proximo}</p>}
      {item.notas && <p className="application-notes">{item.notas}</p>}
    </article>) : <div className="cristal bloque muted">Añade una oferta para empezar a organizar la búsqueda.</div>}
  </>;
}
