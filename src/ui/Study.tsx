import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { AppData, Flashcard, Roadmap } from '../model';
import { Rating } from '../domain/review';
import { isCorrect } from '../domain/exam';
import { shuffle } from '../domain/content';
import { playSound } from '../domain/sounds';
import { vibrate } from '../platform';

const grades = [[Rating.Again, 'Otra vez', 'no la recordaba', 'n1'], [Rating.Hard, 'Difícil', 'con esfuerzo', 'n2'], [Rating.Good, 'Bien', 'la recordaba', 'n3'], [Rating.Easy, 'Fácil', 'sin esfuerzo', 'n4']] as const;

export const questionText = (card: Flashcard) => card.q.replace(/\{\{.+?\}\}/g, '______');
const holes = (card: Flashcard) => [...card.q.matchAll(/\{\{(.+?)\}\}/g)].map(match => match[1]).join(' · ');

type Preview = (card: Flashcard, grade: number) => string;

/** Deslizar la tarjeta ya girada: sigue al dedo y decide al soltar (derecha = sí, izquierda = no). */
function useSwipe(enabled: boolean, onSwipe: (right: boolean) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const reset = (element: HTMLElement) => { start.current = null; element.style.translate = ''; element.style.rotate = ''; };
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled || !event.isPrimary || (event.target as HTMLElement).closest('button')) return;
      start.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (!start.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const dx = event.clientX - start.current.x;
      event.currentTarget.style.translate = `${dx}px`;
      event.currentTarget.style.rotate = `z ${dx / 28}deg`;
    },
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => reset(event.currentTarget),
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      const from = start.current; reset(event.currentTarget); if (!from) return;
      const dx = event.clientX - from.x;
      if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(event.clientY - from.y) * 1.3) onSwipe(dx > 0);
    },
  };
}

function CardView({ card, data, retry, preview, onGrade }: { card: Flashcard; data: AppData; retry: boolean; preview: Preview; onGrade: (grade: number) => void }) {
  const options = card.op || card.afirm?.map(item => item.t) || [];
  const order = useMemo(() => shuffle(options.map((_, index) => index)), [card.id]);
  const phase = card.fsrs?.scheduleStatus || 'new';
  const mode = data.S.modoRespuesta || 'auto';
  const [withOptions, setWithOptions] = useState(!retry && options.length > 0 && (mode === 'opciones' || (mode === 'auto' && phase !== 'review')));
  const [selection, setSelection] = useState<number[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [attempt, setAttempt] = useState('');
  const [notes, setNotes] = useState(false);
  const place = data.LUG.find(item => item.id === card.l);
  const [met, setMet] = useState<number[]>([]);
  const exercise = card.t === 'aplicar' && !!card.crit?.length;
  const swipe = useSwipe(revealed && !withOptions && !exercise, right => onGrade(right ? Rating.Good : Rating.Again));
  const correct = revealed && withOptions && isCorrect(card, selection);
  // Si has fallado el test no tiene sentido puntuarla como sabida.
  // En un ejercicio mandan los criterios: sin cumplirlos todos no puede contar como bien.
  const allowed = withOptions && !correct || exercise && met.length * 2 < card.crit!.length ? grades.slice(0, 1) : exercise && met.length < card.crit!.length ? grades.slice(0, 2) : grades;

  function check() {
    const ok = isCorrect(card, selection);
    playSound(ok ? 'ok' : 'mal', data.S.sonido !== false);
    vibrate(ok ? 18 : [10, 40, 10], data.S.vibracion !== false);
    setRevealed(true);
  }
  function flip() {
    if (withOptions || revealed) return;
    playSound('toque', data.S.sonido !== false); setRevealed(true);
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.repeat || (event.target as HTMLElement).closest('textarea, input')) return;
      const chosen = allowed[Number(event.key) - 1];
      if (revealed && chosen) onGrade(chosen[0]);
      else if (!revealed && !withOptions && (event.key === ' ' || event.key === 'Enter') && !(event.target as HTMLElement).closest('button')) { event.preventDefault(); flip(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const model = card.afirm ? <ul className="lista">{card.afirm.filter(item => item.ok).map((item, index) => <li key={index}>{item.t}</li>)}</ul> : null;
  const answer = <>
    {exercise && <fieldset className="criterios"><legend>¿Qué cumple lo que has hecho?</legend>{card.crit!.map((item, k) => <label key={k}><input type="checkbox" checked={met.includes(k)} onChange={() => setMet(value => value.includes(k) ? value.filter(n => n !== k) : [...value, k])}/><span>{item}</span></label>)}</fieldset>}
    {holes(card) && <div className="resp"><b>{holes(card)}</b></div>}
    {card.r ? <div className="resp pre">{exercise && <span className="peq faint">Una solución posible{'\n'}</span>}{card.r}</div> : exercise ? null : model || (!holes(card) && <div className="resp">{card.op && card.ok != null ? card.op[card.ok] : 'Explícatela con tus palabras.'}</div>)}
    {card.palacio && <div className="palacio">{card.palacio}</div>}
    {card.fuente && <div className="peq faint">Fuente: {card.fuente}</div>}
    {attempt.trim() && <div className="intento"><div className="peq faint">Lo que escribiste</div><div className="pre">{attempt}</div></div>}
    {place?.apuntes && <button className="btn ghost" onClick={event => { event.stopPropagation(); setNotes(!notes); }}>{notes ? 'Ocultar apuntes' : 'No lo tengo claro: ver apuntes'}</button>}
    {notes && <div className="apuntes pre">{place?.apuntes}</div>}
  </>;

  return <>
    <div className="fila-meta">
      <div className="meta">{place?.n || 'Concepto'} · {retry ? 'otra vez, ahora de memoria' : card.t}</div>
      {options.length > 0 && !revealed && <div className="modo"><button className={withOptions ? 'on' : ''} onClick={() => setWithOptions(true)}>Opciones</button><button className={withOptions ? '' : 'on'} onClick={() => setWithOptions(false)}>De memoria</button></div>}
    </div>
    <div className="escena entra">
      <div className={`carta ${!withOptions && revealed ? 'girada' : ''}`} onClick={flip} {...swipe}>
        <div className="cara delante cristal">
          {card.img && <div className="ilustra"><img className="foto" src={card.img} alt="Imagen de la tarjeta"/></div>}
          <div className="pregunta">{questionText(card)}</div>
          {card.code && <pre><code>{card.code}</code></pre>}
          {withOptions && card.afirm && !revealed && <div className="peq faint">Marca todas las afirmaciones que dirías</div>}
          {withOptions && <div className="opciones">{order.map(index => {
            const right = card.afirm ? card.afirm[index].ok : index === card.ok, chosen = selection.includes(index);
            const state = revealed ? right ? (chosen || !card.afirm ? 'bien' : 'falta') : chosen ? 'mal' : 'apagada' : chosen ? 'on' : '';
            return <button key={index} className={`opcion ${state}`} aria-pressed={chosen} disabled={revealed} onClick={() => setSelection(value => card.afirm ? (value.includes(index) ? value.filter(i => i !== index) : [...value, index]) : [index])}>{options[index]}</button>;
          })}</div>}
          {withOptions && revealed && <div className="explica"><b>{correct ? 'Correcto.' : 'No del todo.'}</b>{answer}</div>}
          {withOptions && !revealed && <button className="btn" style={{ marginTop: 'auto' }} disabled={!selection.length} onClick={check}>Comprobar</button>}
          {!withOptions && !revealed && <textarea className="borrador" aria-label="Tu respuesta (opcional)" placeholder={exercise ? 'Resuélvelo aquí o en tu editor' : 'Escríbela con tus palabras (opcional): se recuerda mejor'} value={attempt} onChange={event => setAttempt(event.target.value)} onClick={event => event.stopPropagation()}/>}
          {!withOptions && !revealed && <button className="pista pista-btn">{exercise ? 'Cuando lo tengas, toca para corregirlo' : 'Piensa la respuesta y toca para girar'}</button>}
        </div>
        {!withOptions && <div className="cara atras cristal" aria-hidden={!revealed}><div className="meta">Respuesta</div>{revealed && answer}<div className="pista">{exercise ? 'Marca lo que cumple y puntúa' : 'Puntúa cómo te ha ido · o desliza'}</div></div>}
      </div>
    </div>
    {revealed && <div className="notas" style={{ gridTemplateColumns: `repeat(${allowed.length}, 1fr)` }}>{allowed.map(([value, name, hint, style]) => <button key={value} className={style} onClick={() => onGrade(value)}>{name}<small>{retry ? hint : `vuelve en ${preview(card, value)}`}</small></button>)}</div>}
  </>;
}

type RoundProps = { ids: string[]; data: AppData; preview: Preview; onGrade: (card: Flashcard, grade: number) => void; onDone: (failed: string[]) => void; onExit: () => void };

export function Round({ ids, data, preview, onGrade, onDone, onExit }: RoundProps) {
  // Lo que se falla vuelve al final de la ronda hasta recordarlo (máximo dos reintentos).
  // Solo el primer intento cuenta para FSRS; los reintentos son práctica.
  const [queue, setQueue] = useState(ids);
  const [position, setPosition] = useState(0);
  const card = data.TAR.find(item => String(item.id) === queue[position]);
  const failed = () => [...new Set(queue.slice(ids.length))];
  useEffect(() => { if (!card) onDone(failed()); }, [card]);
  if (!card) return null;
  return <section className="foco">
    <div className="foco-top"><button className="cerrar" aria-label="Salir del repaso" onClick={onExit}>×</button><div className="puntos-ronda">{queue.length <= 12 && queue.map((_, index) => <i key={index} className={index < position ? 'hecho' : index === position ? 'actual' : ''}/>)}</div><div className="combo">{position + 1}/{queue.length}</div></div>
    <CardView key={`${position}-${card.id}`} card={card} data={data} retry={position >= ids.length} preview={preview} onGrade={grade => {
      const id = queue[position], first = position < ids.length;
      if (first) onGrade(card, grade);
      let next = queue;
      if (grade === Rating.Again && queue.filter(item => item === id).length < 3) { next = [...queue, id]; setQueue(next); }
      if (position + 1 >= next.length) onDone([...new Set(next.slice(ids.length))]); else setPosition(position + 1);
    }}/>
  </section>;
}

function Illustration({ kind }: { kind: string }) {
  if (kind === 'await') return <svg viewBox="0 0 300 150" className="dibujo" aria-hidden="true"><circle cx="110" cy="64" r="34" fill="none" stroke="#ffa47e" strokeWidth="2.2"/><path d="M110 44v20l14 10M160 64h80m-12-12 14 12-14 12" stroke="#8fb8ff" strokeWidth="2.2" fill="none" strokeLinecap="round"/><text x="150" y="128" textAnchor="middle" fontSize="10.5" fill="rgba(255,255,255,.55)">espera sin bloquear</text></svg>;
  if (kind === 'deadlk') return <svg viewBox="0 0 300 150" className="dibujo" aria-hidden="true"><g fill="none" stroke="#ffa47e" strokeWidth="2.2" strokeLinecap="round"><path d="M138 56a12 12 0 0 1 24 0v10"/><rect x="130" y="66" width="40" height="32" rx="6"/></g><g fill="none" stroke="#8fb8ff" strokeWidth="2"><circle cx="60" cy="82" r="7"/><circle cx="82" cy="82" r="7"/><circle cx="104" cy="82" r="7"/></g><circle cx="226" cy="82" r="7" fill="#8fb8ff"/><text x="150" y="128" textAnchor="middle" fontSize="10.5" fill="rgba(255,255,255,.55)">dos esperas que se bloquean</text></svg>;
  if (kind === 'thrtask') return <svg viewBox="0 0 300 150" className="dibujo" aria-hidden="true"><rect x="28" y="35" width="82" height="58" rx="10" fill="none" stroke="#ffa47e" strokeWidth="2.2"/><text x="69" y="70" textAnchor="middle" fontSize="13" fill="#ffa47e">Thread</text><g fill="none" stroke="#8fb8ff" strokeWidth="2">{[0,1,2,3,4].map(i => <rect key={i} x={150 + i * 24} y="56" width="18" height="18" rx="4"/>)}</g><text x="150" y="124" textAnchor="middle" fontSize="10.5" fill="rgba(255,255,255,.55)">muchas Task, un ThreadPool</text></svg>;
  return <svg viewBox="0 0 300 150" className="dibujo" aria-hidden="true"><g fill="none" stroke="#8fb8ff" strokeWidth="2"><circle cx="90" cy="95" r="10"/><path d="M100 95h55a20 20 0 0 0 0-40h-20"/><circle cx="125" cy="55" r="10" stroke="#ffa47e"/></g><path d="M205 35v70m0-68h38l-10 16 10 16h-38" fill="none" stroke="#ffa47e" strokeWidth="2.2" strokeLinejoin="round"/></svg>;
}

type WalkProps = { roadmap: Roadmap; start: number; data: AppData; preview: Preview; onGrade: (card: Flashcard, grade: number) => void; onStop: (place: string, remembered: boolean) => void; onPosition: (index: number) => void; onExit: () => void };

export function RouteWalk({ roadmap, start, data, preview, onGrade, onStop, onPosition, onExit }: WalkProps) {
  const [index, setIndex] = useState(start < roadmap.paradas.length ? start : 0);
  const [phase, setPhase] = useState<'memory' | 'cards' | 'done'>('memory');
  const [flipped, setFlipped] = useState(false);
  const [counts, setCounts] = useState({ remembered: 0, visited: 0 });
  const [ids, setIds] = useState<string[]>([]);
  const swipe = useSwipe(flipped, right => rate(right));
  const stop = roadmap.paradas[index], place = data.LUG.find(item => item.id === stop?.lugar);
  const cards = stop ? data.TAR.filter(card => card.l === stop.lugar && !card.suspendida && card.t !== 'crear') : [];
  function advance() {
    const next = index + 1;
    onPosition(next >= roadmap.paradas.length ? 0 : next);
    if (next >= roadmap.paradas.length) { setPhase('done'); playSound('fin', data.S.sonido !== false); }
    else { setIndex(next); setFlipped(false); setPhase('memory'); }
  }
  function rate(remembered: boolean) {
    playSound(remembered ? 'ok' : 'mal', data.S.sonido !== false);
    onStop(stop.lugar, remembered);
    setCounts(value => ({ remembered: value.remembered + Number(remembered), visited: value.visited + 1 }));
    if (cards.length) { setIds(cards.map(card => String(card.id))); setPhase('cards'); } else advance();
  }
  if (phase === 'cards') return <Round key={index} ids={ids} data={data} preview={preview} onGrade={onGrade} onDone={advance} onExit={onExit}/>;
  if (phase === 'done') return <section className="foco">
    <div className="foco-top"><button className="cerrar" aria-label="Terminar ruta" onClick={onExit}>×</button><span className="peq faint">{roadmap.nombre}</span><span/></div>
    <div className="premio"><div className="big">{counts.remembered}<span className="faint" style={{ fontSize: 30 }}>/{counts.visited}</span></div><div style={{ fontSize: 17, fontWeight: 600 }}>{counts.remembered === counts.visited ? 'Ruta completa de memoria' : 'Paradas recordadas'}</div><div className="muted peq">Las tarjetas de cada parada han pasado por el repaso.</div></div>
    <button className="btn" onClick={() => { setIndex(0); setFlipped(false); setCounts({ remembered: 0, visited: 0 }); setPhase('memory'); }}>Recorrer otra vez</button><button className="btn ghost" style={{ marginTop: 10 }} onClick={onExit}>Terminar</button>
  </section>;
  if (!stop || !place) return <section className="foco"><div className="premio"><div className="pregunta">Esta parada apunta a un lugar que ya no existe. Edita la ruta.</div><button className="btn" onClick={onExit}>Volver</button></div></section>;
  const picture = stop.img ? <img className="foto" src={stop.img} alt="Imagen de la parada"/> : <Illustration kind={stop.dib}/>;
  return <section className="foco">
    <div className="foco-top"><button className="cerrar" aria-label="Salir de la ruta" onClick={onExit}>×</button><div className="ruta-paseo">{roadmap.paradas.map((_, k) => <Fragment key={k}>{k > 0 && <b/>}<i className={k < index ? 'hecho' : k === index ? 'actual' : ''}/></Fragment>)}</div><div className="combo">{index + 1}/{roadmap.paradas.length}</div></div>
    <div className="escena entra" key={index}>
      <div className={`carta ruta-carta ${flipped ? 'girada' : ''}`} onClick={() => setFlipped(true)} {...swipe}>
        <div className="cara cristal"><div className="meta">Parada {index + 1} · {roadmap.nombre}</div><div className="ilustra">{picture}</div><div className="pregunta" style={{ fontSize: 19 }}>¿Qué había en esta parada?</div><button className="pista pista-btn">Recuérdalo y toca para girar · después, {cards.length} {cards.length === 1 ? 'tarjeta' : 'tarjetas'}</button></div>
        <div className="cara atras cristal" aria-hidden={!flipped}><div className="meta">Parada {index + 1} · respuesta</div><div className="mini-imagen">{picture}</div><div className="pregunta" style={{ fontSize: 20 }}>{place.n}</div><div className="resp pre">{stop.desc}</div><div className="pista">¿Te acordabas?</div></div>
      </div>
    </div>
    {flipped && <><div className="acciones dos"><button className="btn ghost" onClick={() => rate(false)}>No me acordaba</button><button className="btn" onClick={() => rate(true)}>Me acordaba</button></div><div className="pista-desliza">o desliza: ← no me acordaba · me acordaba →</div></>}
  </section>;
}
