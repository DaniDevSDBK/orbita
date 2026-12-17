import { useState } from 'react';
import type { AppData, Place } from '../model';
import { placeState, placeSteps } from '../domain/content';

const SKY: Record<string, [number, number]> = { cs: [85, 85], mem: [270, 75], asy: [180, 225], asp: [80, 375], dat: [280, 365], api: [95, 505], arq: [265, 500] };
const known = new Set(Object.keys(SKY));

function offset(data: AppData, place: Place, siblings: Place[]): [number, number] {
  const region = data.REG[place.r];
  if (known.has(place.r) && (place.x || place.y)) {
    const dx = place.x - region.x, dy = place.y - region.y;
    if (Math.abs(dx) < 85 && Math.abs(dy) < 85) return [dx, dy];
  }
  if (siblings.length === 1) return [0, 0];
  const angle = siblings.indexOf(place) / siblings.length * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(angle) * 48, Math.sin(angle) * 42];
}

type Props = { data: AppData; region: string | null; onRegion: (id: string | null) => void; onReview: (ids: string[]) => void; onEditPlace: (id: string) => void; onProject: (id: string) => void; onContinue: () => void; routeLabel: string };

export function MapView({ data, region, onRegion, onReview, onEditPlace, onProject, onContinue, routeLabel }: Props) {
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [notes, setNotes] = useState(false);
  const place = data.LUG.find(item => item.id === placeId);
  const close = () => { setPlaceId(null); setNotes(false); };
  const current = region ? data.REG[region] : null;
  const labels = { nue: 'nuevo', apr: 'aprendiendo', dom: 'dominado' };

  const sheet = place && (() => {
    const state = placeState(data, place);
    return <>
      <div className="velo abierto" onClick={close}/>
      <div className="hoja abierta" role="dialog" aria-label={place.n}>
        <div className="peq" style={{ color: data.REG[place.r]?.c }}>{data.REG[place.r]?.n}</div>
        <h2 style={{ margin: '6px 0 0' }}>{place.n}</h2>
        {notes ? <div className="apuntes pre" style={{ margin: '14px 0' }}>{place.apuntes}</div> : <>
          <div className="niveles">{placeSteps(data, place).map(step => <div key={step.name} className={step.state}>{step.name}<small>{{ nada: 'sin ejercicios', sin: 'por empezar', parte: 'en marcha', hecho: 'conseguido' }[step.state]}</small></div>)}</div>
          <div className="muted peq">{state.cards} {state.cards === 1 ? 'tarjeta' : 'tarjetas'} · {state.seen} {state.seen === 1 ? 'repasada' : 'repasadas'}</div>
        </>}
        <button className="btn" style={{ marginTop: 16 }} disabled={!state.cards} onClick={() => { close(); onReview(data.TAR.filter(card => card.l === place.id && !card.suspendida && card.t !== 'crear').map(card => String(card.id))); }}>Ronda de este lugar</button>
        {data.TAR.filter(card => card.l === place.id && card.t === 'crear' && !card.suspendida).map(card => <button key={String(card.id)} className="btn ghost proyecto-btn" style={{ marginTop: 8 }} onClick={() => { close(); onProject(String(card.id)); }}><span>{card.q}</span><small>{card.entrega?.fecha ? 'Entregado' : 'Proyecto'}</small></button>)}
        {place.apuntes && <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => setNotes(!notes)}>{notes ? 'Ocultar apuntes' : 'Leer apuntes'}</button>}
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => { close(); onEditPlace(place.id); }}>Editar lugar</button>
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={close}>Cerrar</button>
      </div>
    </>;
  })();

  if (region && current) {
    const places = data.LUG.filter(item => item.r === region);
    const at = (item: Place) => { const [dx, dy] = offset(data, item, places); return [180 + dx * 1.55, 140 + dy * 1.45]; };
    return <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '10px 0 6px' }}><button className="cerrar" aria-label="Volver al mapa" onClick={() => onRegion(null)}>‹</button><div><div className="peq" style={{ color: current.c }}>Constelación</div><h2 style={{ margin: 0 }}>{current.n}</h2></div></div>
      <div className="cristal mapa"><svg viewBox="0 0 360 300" width="100%">
        {places.flatMap(item => (item.req || []).map(id => { const parent = places.find(p => p.id === id); if (!parent) return null; const [x1, y1] = at(parent), [x2, y2] = at(item); return <line key={`${item.id}-${id}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={current.c} strokeOpacity=".4"/>; }))}
        {places.map(item => { const [x, y] = at(item), dom = placeState(data, item).key === 'dom'; return <g className="nodo" key={item.id} onClick={() => setPlaceId(item.id)}><circle cx={x} cy={y} r="22" fill="transparent"/><circle cx={x} cy={y} r={dom ? 7 : 5} fill={dom ? current.c : 'none'} stroke={current.c} strokeWidth="1.5"/><text x={x} y={y + 22} textAnchor="middle" fontSize="9.5" fill="rgba(242,245,251,.7)">{item.n}</text></g>; })}
      </svg></div>
      <div className="cristal bloque" style={{ marginTop: 12, padding: '6px 14px' }}>{places.length ? places.map(item => { const state = placeState(data, item); return <button className="paso" key={item.id} onClick={() => setPlaceId(item.id)}><span className="ico" style={{ color: current.c }}>{state.key === 'dom' ? '★' : state.key === 'apr' ? '◔' : '○'}</span><span style={{ flex: 1 }}>{item.n}<span className="peq faint" style={{ display: 'block' }}>{labels[state.key]} · {state.cards} {state.cards === 1 ? 'tarjeta' : 'tarjetas'}</span></span><span className="faint">›</span></button>; }) : <p className="muted peq">Esta región aún no tiene lugares. Créalos desde la Biblioteca.</p>}</div>
      <button className="btn ghost" onClick={() => onRegion(null)}>Volver al cielo</button>
      {sheet}
    </>;
  }

  // El dibujo inicial solo se respeta si está entero; si falta o está vacía alguna región, todas van en rejilla para no dejar huecos.
  const drawn = Object.keys(SKY).every(id => data.REG[id] && data.LUG.some(place => place.r === id)), top = drawn ? 660 : 85;
  let extra = 0;
  const regions = Object.entries(data.REG).map(([id, item]) => {
    let center = drawn ? SKY[id] : undefined;
    if (!center) { center = [65 + (extra % 3) * 115, top + Math.floor(extra / 3) * 160]; extra++; }
    return { id, item, center };
  });
  const height = top - 70 + Math.ceil((drawn ? extra : Math.max(extra, 1)) / 3) * 160;
  return <>
    <h2>Mapa</h2>
    <div className="cristal mapa"><svg viewBox={`0 10 360 ${height}`} width="100%">
      {Array.from({ length: 42 }, (_, i) => <circle key={`sky-${i}`} className="titila" cx={(i * 83 + 17) % 350 + 5} cy={(i * 137 + 31) % (height - 20) + 15} r={(i % 3) * .35 + .45} fill="#fff" opacity=".3"/>)}
      {regions.map(({ id, item, center: [cx, cy] }) => {
        const places = data.LUG.filter(p => p.r === id);
        const at = (p: Place) => { const [dx, dy] = offset(data, p, places); return [cx + dx * .8, cy + dy * .8]; };
        const maxY = places.length ? Math.max(...places.map(p => at(p)[1])) : cy;
        return <g className="nodo" key={id} role="button" tabIndex={0} aria-label={item.n} onClick={() => onRegion(id)} onKeyDown={event => { if (event.key === 'Enter') onRegion(id); }}>
          <circle cx={cx} cy={cy} r="58" fill="transparent"/>
          {places.flatMap(p => (p.req || []).map(req => { const parent = places.find(q => q.id === req); if (!parent) return null; const [x1, y1] = at(parent), [x2, y2] = at(p); return <line key={`${p.id}-${req}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={item.c} strokeOpacity=".4"/>; }))}
          {places.map(p => { const [x, y] = at(p), dom = placeState(data, p).key === 'dom'; return <circle key={p.id} cx={x} cy={y} r={dom ? 4.2 : 3.2} fill={dom ? item.c : 'none'} stroke={item.c} strokeWidth="1.2" opacity={dom ? 1 : .65}/>; })}
          <text x={cx} y={maxY + 22} textAnchor="middle" fontSize="11" fill={item.c} fontWeight="650">{item.n.length > 22 ? `${item.n.slice(0, 21)}…` : item.n}</text>
          <text x={cx} y={maxY + 36} textAnchor="middle" fontSize="9.5" fill="rgba(242,245,251,.45)">{places.filter(p => placeState(data, p).key === 'dom').length}/{places.length} ★</text>
        </g>;
      })}
    </svg></div>
    <button className="cristal mini sigue boton-tarjeta" onClick={onContinue}><div><div className="peq faint">Continuar ruta</div><div style={{ fontWeight: 600 }}>{routeLabel}</div><div className="peq muted">imagen → descripción → sus tarjetas</div></div><span style={{ fontSize: 20 }}>›</span></button>
    <p className="centro peq faint">Cada constelación es una región; cada estrella, un lugar con sus tarjetas.</p>
  </>;
}
