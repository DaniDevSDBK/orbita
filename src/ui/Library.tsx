import { useState } from 'react';
import type { AppData, Flashcard, Roadmap } from '../model';
import { COLORS } from '../model';
import { newId, topicOf, topics } from '../domain/content';
import { readImage } from '../platform';
import { slug } from '../markdown';

export type Editing =
  | { kind: 'card'; id?: string }
  | { kind: 'place'; id?: string }
  | { kind: 'region'; id?: string }
  | { kind: 'topic' }
  | { kind: 'roadmap'; id?: string }
  | { kind: 'create' };

type Common = {
  data: AppData;
  change: (fn: (next: AppData) => void) => void; destructive: (message: string, fn: (next: AppData) => void) => void;
  toast: (message: string) => void;
};
type FormProps = Common & { id?: string; back: () => void };
type Props = Common & { editing: Editing | null; setEditing: (value: Editing | null) => void };

const Head = ({ title, onBack }: { title: string; onBack: () => void }) =>
  <div className="titulo-fila cabecera"><button type="button" className="cerrar" aria-label="Volver" onClick={onBack}>‹</button><h2>{title}</h2></div>;

function ImageField({ value, onChange, toast }: { value?: string; onChange: (value?: string) => void; toast: (m: string) => void }) {
  return <div className="campo-imagen">
    {value && <img className="foto" src={value} alt="Imagen elegida"/>}
    <div className="acciones" style={{ marginTop: value ? 8 : 0 }}>
      <label className="btn ghost file-button">{value ? 'Cambiar imagen' : 'Elegir imagen'}<input type="file" accept="image/*" onChange={event => {
        const input = event.currentTarget, file = input.files?.[0]; input.value = '';
        if (file) readImage(file).then(onChange, error => toast(error.message));
      }}/></label>
      {value && <button type="button" className="btn ghost" onClick={() => onChange(undefined)}>Quitar imagen</button>}
    </div>
  </div>;
}

function CardForm({ id, data, change, destructive, toast, back }: FormProps) {
  const existing = data.TAR.find(card => String(card.id) === id);
  const [place, setPlace] = useState(existing?.l || data.LUG[0]?.id || '');
  const [type, setType] = useState(existing?.t || 'dato');
  const [question, setQuestion] = useState(existing?.q || '');
  const [answer, setAnswer] = useState(existing?.r || '');
  const [code, setCode] = useState(existing?.code || '');
  const [palace, setPalace] = useState(existing?.palacio || '');
  const [source, setSource] = useState(existing?.fuente || '');
  const [image, setImage] = useState(existing?.img);
  const [options, setOptions] = useState(() => existing?.afirm?.map(item => ({ ...item })) || existing?.op?.map((t, k) => ({ t, ok: k === existing.ok })) || []);
  const [criteria, setCriteria] = useState((existing?.crit || []).join('\n'));
  const multi = type === 'entrevista', exercise = type === 'aplicar' || type === 'crear';
  function save() {
    const checks = criteria.split('\n').map(line => line.trim()).filter(Boolean);
    if (exercise && !checks.length) return toast('Escribe al menos un criterio: es lo que dirá si está bien');
    const clean = exercise ? [] : options.map(item => ({ t: item.t.trim(), ok: item.ok })).filter(item => item.t);
    if (!question.trim()) return toast('Escribe la pregunta');
    if (!place) return toast('Crea primero un lugar');
    if (clean.length === 1) return toast('Pon al menos dos opciones, o ninguna');
    if (multi && clean.length < 2) return toast('Una tarjeta de entrevista necesita al menos dos afirmaciones');
    if (clean.length && !clean.some(item => item.ok)) return toast('Marca la respuesta correcta');
    if (!multi && clean.filter(item => item.ok).length > 1) return toast('Marca solo una correcta (o usa el tipo Entrevista)');
    const card: Flashcard = { id: existing?.id ?? newId(), l: place, t: type, q: question.trim(), r: answer.trim(), origen: existing?.origen ?? 'app' };
    if (existing?.fsrs) card.fsrs = existing.fsrs;
    if (existing?.suspendida) card.suspendida = true;
    if (code.trim()) card.code = code;
    if (palace.trim()) card.palacio = palace.trim();
    if (source.trim()) card.fuente = source.trim();
    if (image) card.img = image;
    if (exercise) { card.crit = checks; if (type === 'crear' && existing?.entrega) card.entrega = existing.entrega; }
    if (clean.length) { if (multi) card.afirm = clean; else { card.op = clean.map(item => item.t); card.ok = clean.findIndex(item => item.ok); } }
    change(next => { const index = next.TAR.findIndex(item => String(item.id) === id); if (index >= 0) next.TAR[index] = card; else next.TAR.unshift(card); });
    toast(existing ? 'Cambios guardados' : 'Tarjeta creada'); back();
  }
  return <>
    <Head title={existing ? 'Editar tarjeta' : 'Nueva tarjeta'} onBack={back}/>
    <div className="form">
      <label>Lugar<select value={place} onChange={event => setPlace(event.target.value)}>{data.LUG.map(item => <option key={item.id} value={item.id}>{data.REG[item.r]?.n} · {item.n}</option>)}</select></label>
      <label>Tipo<select value={type} onChange={event => setType(event.target.value)}><option value="dato">Dato</option><option value="codigo">Código</option><option value="entrevista">Entrevista</option><option value="lista">Lista</option><option value="hueco">Hueco</option><option value="imagen">Imagen</option><option value="aplicar">Aplicar: un reto corto</option><option value="crear">Crear: un proyecto</option></select></label>
      <label>{exercise ? 'Enunciado' : 'Pregunta'}<textarea value={question} onChange={event => setQuestion(event.target.value)} placeholder={type === 'aplicar' ? 'Limita a 5 las descargas simultáneas' : type === 'crear' ? 'Un buscador sobre mis propias notas' : type === 'hueco' ? 'Se usa Interlocked.{{Increment}}(ref contador)' : '¿Qué hace SemaphoreSlim?'}/></label>
      {(type === 'codigo' || type === 'aplicar' || code) && <label>Código<textarea value={code} onChange={event => setCode(event.target.value)} spellCheck={false}/></label>}
      {exercise && <label>Criterios, uno por línea<textarea value={criteria} onChange={event => setCriteria(event.target.value)} placeholder={'Compila y pasa las pruebas\nNunca hay más de cinco a la vez'}/></label>}
      {!exercise && <><label>{multi ? 'Afirmaciones (marca las correctas)' : 'Opciones (opcional; marca la correcta)'}</label>
      {options.map((item, k) => <div className="op-fila" key={k}>
        <input type="checkbox" aria-label={`La ${k + 1} es correcta`} checked={item.ok} onChange={event => setOptions(options.map((o, j) => j === k ? { ...o, ok: event.target.checked } : multi ? o : { ...o, ok: false }))}/>
        <input type="text" aria-label={`Opción ${k + 1}`} value={item.t} onChange={event => setOptions(options.map((o, j) => j === k ? { ...o, t: event.target.value } : o))}/>
        <button type="button" className="lapiz" aria-label={`Quitar opción ${k + 1}`} onClick={() => setOptions(options.filter((_, j) => j !== k))}>×</button>
      </div>)}
      <button type="button" className="btn ghost" onClick={() => setOptions([...options, { t: '', ok: false }])}>Añadir {multi ? 'afirmación' : 'opción'}</button></>}
      <label>{type === 'aplicar' ? 'Solución de ejemplo' : type === 'crear' ? 'Pistas (opcional)' : 'Respuesta o explicación'}<textarea value={answer} onChange={event => setAnswer(event.target.value)}/></label>
      {(type === 'lista' || palace) && <label>Palacio de la memoria (opcional)<textarea value={palace} onChange={event => setPalace(event.target.value)}/></label>}
      <label>Fuente (opcional)<input type="text" value={source} onChange={event => setSource(event.target.value)}/></label>
      <label>Imagen (opcional)</label><ImageField value={image} onChange={setImage} toast={toast}/>
    </div>
    <button className="btn" style={{ marginTop: 16 }} onClick={save}>Guardar tarjeta</button>
    {existing?.suspendida && <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => { change(next => { const found = next.TAR.find(item => String(item.id) === id); if (found) delete found.suspendida; }); toast('Tarjeta reactivada'); back(); }}>Reactivar (estaba suspendida)</button>}
    {existing && <button className="btn peligro" style={{ marginTop: 8 }} onClick={() => { if (!confirm('¿Eliminar esta tarjeta?')) return; destructive('Tarjeta eliminada', next => { next.TAR = next.TAR.filter(item => String(item.id) !== id); }); back(); }}>Eliminar tarjeta</button>}
  </>;
}

function PlaceForm({ id, data, change, destructive, toast, back }: FormProps) {
  const existing = data.LUG.find(place => place.id === id);
  const [name, setName] = useState(existing?.n || '');
  const [region, setRegion] = useState(existing?.r || Object.keys(data.REG)[0] || '');
  const [requires, setRequires] = useState(existing?.req?.[0] || '');
  const [tags, setTags] = useState((existing?.etq || []).join(', '));
  const [notes, setNotes] = useState(existing?.apuntes || '');
  function save() {
    if (!name.trim()) return toast('Escribe el nombre del lugar');
    if (!region) return toast('Crea primero una región');
    const fields = { n: name.trim(), r: region, req: requires ? [requires, ...(existing?.req || []).slice(1).filter(x => x !== requires)] : [], etq: tags.split(',').map(x => x.trim()).filter(Boolean), apuntes: notes };
    change(next => {
      const found = next.LUG.find(place => place.id === id);
      if (found) { if (found.r !== region) { found.x = 0; found.y = 0; } Object.assign(found, fields); }
      else next.LUG.push({ id: newId(), x: 0, y: 0, ...fields });
    });
    toast(existing ? 'Cambios guardados' : 'Lugar creado'); back();
  }
  return <>
    <Head title={existing ? 'Editar lugar' : 'Nuevo lugar'} onBack={back}/>
    <div className="form">
      <label>Región<select value={region} onChange={event => setRegion(event.target.value)}>{Object.entries(data.REG).map(([key, item]) => <option key={key} value={key}>{item.n}</option>)}</select></label>
      <label>Nombre<input type="text" value={name} onChange={event => setName(event.target.value)} placeholder="SemaphoreSlim"/></label>
      <label>Necesita antes (opcional)<select value={requires} onChange={event => setRequires(event.target.value)}><option value="">—</option>{data.LUG.filter(place => place.id !== id).map(place => <option key={place.id} value={place.id}>{place.n}</option>)}</select></label>
      <label>Etiquetas, separadas por comas<input type="text" value={tags} onChange={event => setTags(event.target.value)} placeholder="Threads, async"/></label>
      <label>Apuntes<textarea value={notes} onChange={event => setNotes(event.target.value)} style={{ minHeight: 140 }}/></label>
    </div>
    <button className="btn" style={{ marginTop: 16 }} onClick={save}>Guardar lugar</button>
    {existing && <button className="btn peligro" style={{ marginTop: 8 }} onClick={() => {
      const n = data.TAR.filter(card => card.l === id).length;
      if (!confirm(`¿Eliminar «${existing.n}» y sus ${n} tarjetas?`)) return;
      destructive('Lugar eliminado', next => {
        next.TAR = next.TAR.filter(card => card.l !== id);
        next.LUG = next.LUG.filter(place => place.id !== id).map(place => ({ ...place, req: place.req?.filter(x => x !== id) }));
        next.ROADMAPS.forEach(route => { route.paradas = route.paradas.filter(stop => stop.lugar !== id); });
      }); back();
    }}>Eliminar lugar</button>}
  </>;
}

function RegionForm({ id, data, change, destructive, toast, back, newTopic }: FormProps & { newTopic?: boolean }) {
  const existing = id ? data.REG[id] : undefined;
  const list = topics(data);
  const [name, setName] = useState(existing?.n || '');
  const [topic, setTopic] = useState(id ? topicOf(data, id) : list[0]?.id || '');
  const [topicName, setTopicName] = useState('');
  const creatingTopic = newTopic || !list.length;
  function save() {
    if (!name.trim()) return toast('Escribe el nombre de la región');
    let topicId = topic;
    if (creatingTopic) {
      if (!topicName.trim()) return toast('Escribe el nombre del tema');
      topicId = slug(topicName) || newId();
      if (list.some(item => item.id === topicId)) return toast('Ya existe un tema con ese nombre');
    }
    change(next => {
      if (creatingTopic) { next.S.temasId = { ...next.S.temasId, [topicId]: topicName.trim() }; next.S.temas = [...(next.S.temas || []), topicName.trim()]; }
      if (id && next.REG[id]) Object.assign(next.REG[id], { n: name.trim(), temaId: topicId });
      else next.REG[newId()] = { n: name.trim(), c: COLORS[Object.keys(next.REG).length % COLORS.length], x: 180, y: 260, temaId: topicId };
    });
    toast(existing ? 'Cambios guardados' : creatingTopic ? 'Tema creado' : 'Región creada'); back();
  }
  return <>
    <Head title={newTopic ? 'Nuevo tema' : existing ? 'Editar región' : 'Nueva región'} onBack={back}/>
    <div className="form">
      {creatingTopic ? <label>Nombre del tema<input type="text" value={topicName} onChange={event => setTopicName(event.target.value)} placeholder="Rust"/></label>
        : <label>Tema<select value={topic} onChange={event => setTopic(event.target.value)}>{list.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      <label>{newTopic ? 'Su primera región' : 'Nombre de la región'}<input type="text" value={name} onChange={event => setName(event.target.value)} placeholder="Ownership"/></label>
    </div>
    <button className="btn" style={{ marginTop: 16 }} onClick={save}>Guardar</button>
    {existing && <button className="btn peligro" style={{ marginTop: 8 }} onClick={() => {
      if (!confirm(`¿Eliminar «${existing.n}» con todos sus lugares y tarjetas?`)) return;
      destructive('Región eliminada', next => {
        const gone = new Set(next.LUG.filter(place => place.r === id).map(place => place.id));
        delete next.REG[id!];
        next.LUG = next.LUG.filter(place => !gone.has(place.id));
        next.TAR = next.TAR.filter(card => !gone.has(card.l));
        next.ROADMAPS.forEach(route => { route.paradas = route.paradas.filter(stop => !gone.has(stop.lugar)); });
      }); back();
    }}>Eliminar región</button>}
  </>;
}

function RoadmapForm({ id, data, change, destructive, toast, back }: FormProps) {
  const existing = data.ROADMAPS.find(route => route.id === id);
  const [name, setName] = useState(existing?.nombre || '');
  const [stops, setStops] = useState<Roadmap['paradas']>(() => structuredClone(existing?.paradas || []));
  const update = (k: number, fields: Partial<Roadmap['paradas'][number]>) => setStops(value => value.map((stop, j) => j === k ? { ...stop, ...fields } : stop));
  const move = (k: number, by: number) => { const next = [...stops]; [next[k], next[k + by]] = [next[k + by], next[k]]; setStops(next); };
  function save() {
    if (!name.trim()) return toast('Ponle nombre a la ruta');
    if (!stops.length) return toast('Añade al menos una parada');
    const first = data.LUG.find(place => place.id === stops[0].lugar);
    const topic = topics(data).find(item => first && item.id === topicOf(data, first.r))?.name || '';
    const route = { id: id || newId(), nombre: name.trim(), tema: topic, paradas: stops };
    change(next => { const index = next.ROADMAPS.findIndex(item => item.id === id); if (index >= 0) next.ROADMAPS[index] = route; else next.ROADMAPS.push(route); });
    toast(existing ? 'Cambios guardados' : 'Ruta creada'); back();
  }
  return <>
    <Head title={existing ? 'Editar ruta' : 'Nueva ruta'} onBack={back}/>
    <div className="form">
      <label>Nombre<input type="text" value={name} onChange={event => setName(event.target.value)} placeholder="Ruta de ASP.NET Core"/></label>
      {stops.map((stop, k) => <div className="cristal bloque parada" key={`${stop.lugar}-${k}`}>
        <div className="titulo-fila"><strong>{k + 1}. {data.LUG.find(place => place.id === stop.lugar)?.n || 'Lugar eliminado'}</strong>
          <span><button type="button" className="lapiz" aria-label="Subir parada" disabled={!k} onClick={() => move(k, -1)}>↑</button><button type="button" className="lapiz" aria-label="Bajar parada" disabled={k === stops.length - 1} onClick={() => move(k, 1)}>↓</button><button type="button" className="lapiz" aria-label="Quitar parada" onClick={() => setStops(stops.filter((_, j) => j !== k))}>×</button></span></div>
        <label>Descripción<textarea value={stop.desc} onChange={event => update(k, { desc: event.target.value })}/></label>
        <label>Imagen</label><ImageField value={stop.img} onChange={img => update(k, { img })} toast={toast}/>
      </div>)}
      <label>Añadir parada<select value="" onChange={event => { if (event.target.value) setStops([...stops, { lugar: event.target.value, dib: '', desc: '' }]); }}><option value="">Elige un lugar…</option>{data.LUG.map(place => <option key={place.id} value={place.id}>{data.REG[place.r]?.n} · {place.n}</option>)}</select></label>
    </div>
    <button className="btn" style={{ marginTop: 16 }} onClick={save}>Guardar ruta</button>
    {existing && <button className="btn peligro" style={{ marginTop: 8 }} onClick={() => { if (!confirm(`¿Eliminar la ruta «${existing.nombre}»? Sus tarjetas no se borran.`)) return; destructive('Ruta eliminada', next => { next.ROADMAPS = next.ROADMAPS.filter(route => route.id !== id); }); back(); }}>Eliminar ruta</button>}
  </>;
}

export function Library(props: Props) {
  const { data, editing, setEditing } = props;
  const [query, setQuery] = useState('');
  const back = () => setEditing(null);
  if (editing?.kind === 'card') return <CardForm key={editing.id || 'nueva'} {...props} id={editing.id} back={back}/>;
  if (editing?.kind === 'place') return <PlaceForm key={editing.id || 'nuevo'} {...props} id={editing.id} back={back}/>;
  if (editing?.kind === 'region') return <RegionForm key={editing.id || 'nueva'} {...props} id={editing.id} back={back}/>;
  if (editing?.kind === 'topic') return <RegionForm key="tema" {...props} back={back} newTopic/>;
  if (editing?.kind === 'roadmap') return <RoadmapForm key={editing.id || 'nueva'} {...props} id={editing.id} back={back}/>;
  if (editing?.kind === 'create') return <>
    <Head title="Crear" onBack={back}/>
    <div className="tipos-nuevo">
      <button onClick={() => setEditing({ kind: 'card' })}>Tarjeta<small>pregunta, opciones y respuesta</small></button>
      <button onClick={() => setEditing({ kind: 'place' })}>Lugar<small>un concepto dentro de una región</small></button>
      <button onClick={() => setEditing({ kind: 'region' })}>Región<small>una constelación de un tema</small></button>
      <button onClick={() => setEditing({ kind: 'topic' })}>Tema<small>un tema nuevo, p. ej. Rust</small></button>
    </div>
  </>;
  const q = query.trim().toLowerCase();
  return <>
    <div className="titulo-fila"><h2>Biblioteca</h2><span className="peq faint">{data.TAR.length} tarjetas</span></div>
    <input className="bib-buscar" type="search" aria-label="Buscar tarjetas" placeholder="Buscar tarjetas…" value={query} onChange={event => setQuery(event.target.value)}/>
    <button className="btn ghost" onClick={() => setEditing({ kind: 'create' })}>Crear tarjeta, lugar, región o tema</button>
    {Object.entries(data.REG).map(([regionId, region]) => {
      const places = data.LUG.filter(place => place.r === regionId).map(place => ({ place, cards: data.TAR.filter(card => card.l === place.id && (!q || card.q.toLowerCase().includes(q))) })).filter(item => !q || item.cards.length);
      if (q && !places.length) return null;
      return <div key={regionId}>
        <div className="bib-region" style={{ color: region.c }}>{region.n} <button className="lapiz" aria-label={`Editar región ${region.n}`} onClick={() => setEditing({ kind: 'region', id: regionId })}>editar</button></div>
        {places.map(({ place, cards }) => <div key={place.id}>
          <div className="bib-lugar"><span>{place.n}</span><button className="lapiz" aria-label={`Editar lugar ${place.n}`} onClick={() => setEditing({ kind: 'place', id: place.id })}>editar</button></div>
          {cards.length ? cards.map(card => <button className={`bib-tarjeta ${card.suspendida ? 'suspendida' : ''}`} key={String(card.id)} onClick={() => setEditing({ kind: 'card', id: String(card.id) })}><span style={{ flex: 1 }}>{card.q}<span className="sub" style={{ display: 'block' }}>{card.t}{card.op ? ` · ${card.op.length} opciones` : ''}{card.suspendida ? ' · suspendida' : ''}</span></span><span className="faint">›</span></button>) : <div className="peq faint" style={{ margin: '4px 0 8px' }}>Sin tarjetas</div>}
        </div>)}
      </div>;
    })}
  </>;
}
