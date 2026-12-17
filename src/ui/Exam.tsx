import { useEffect, useRef, useState } from 'react';
import type { AppData, Flashcard } from '../model';
import { shuffle, topicOf, topics } from '../domain/content';
import { isCorrect, score, type Outcome } from '../domain/exam';
import { playSound } from '../domain/sounds';
import { questionText } from './Study';

export type ExamRun = { ids: string[]; title: string; penalty: number; deadline: number | null };

export function ExamSetup({ data, onStart }: { data: AppData; onStart: (run: ExamRun) => void }) {
  const [filter, setFilter] = useState('');
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState(5);
  const [penalty, setPenalty] = useState(0);
  const tags = [...new Set(data.LUG.flatMap(place => place.etq || []))];
  const choices = [{ value: '', label: 'Todo' },
    ...topics(data).map(topic => ({ value: `t:${topic.id}`, label: `Tema · ${topic.name}` })),
    ...Object.entries(data.REG).map(([id, region]) => ({ value: `r:${id}`, label: `Región · ${region.n}` })),
    ...tags.map(tag => ({ value: `e:${tag}`, label: `Etiqueta · ${tag}` }))];
  const kind = filter.slice(0, 1), key = filter.slice(2);
  const pool = data.TAR.filter(card => {
    if (card.suspendida || !(card.op?.length || card.afirm?.length)) return false;
    if (!filter) return true;
    const place = data.LUG.find(item => item.id === card.l); if (!place) return false;
    return kind === 'r' ? place.r === key : kind === 't' ? topicOf(data, place.r) === key : !!place.etq?.includes(key);
  });
  const seg = (items: [number, string][], value: number, set: (n: number) => void) =>
    <div className="seg">{items.map(([n, label]) => <button key={n} className={n === value ? 'on' : ''} aria-pressed={n === value} onClick={() => set(n)}>{label}</button>)}</div>;
  const history = [...(data.S.examenes || [])].reverse().slice(0, 5);
  return <>
    <h2>Examen</h2>
    <div className="cristal bloque">
      <label className="etq" style={{ display: 'block', marginTop: 0 }}>Tema, región o etiqueta
        <select style={{ marginTop: 6 }} value={filter} onChange={event => setFilter(event.target.value)}>{choices.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <div className="etq">Preguntas</div>{seg([[6, '6'], [10, '10'], [20, '20'], [0, 'Todas']], count, setCount)}
      <div className="etq">Tiempo</div>{seg([[0, 'Libre'], [5, '5 min'], [10, '10 min'], [20, '20 min']], minutes, setMinutes)}
      <div className="etq">Cada fallo resta</div>{seg([[0, 'Nada'], [1 / 4, '1/4'], [1 / 3, '1/3']], penalty, setPenalty)}
      <p className="peq faint">{pool.length ? `${pool.length} ${pool.length === 1 ? 'pregunta disponible' : 'preguntas disponibles'} con opciones.` : 'No hay tarjetas con opciones en esta selección.'}</p>
    </div>
    <button className="btn" disabled={!pool.length} onClick={() => onStart({
      ids: shuffle(pool).slice(0, count || pool.length).map(card => String(card.id)),
      title: choices.find(item => item.value === filter)?.label || 'Todo', penalty,
      deadline: minutes ? Date.now() + minutes * 60_000 : null,
    })}>Empezar</button>
    {history.length > 0 && <div className="cristal bloque" style={{ marginTop: 12 }}>{history.map((item: any, index: number) => <div className="fila peq" key={index}><span>{item.fecha} · {item.titulo}</span><span>{item.nota.toFixed(1).replace('.', ',')} / 10</span></div>)}</div>}
  </>;
}

type Props = { run: ExamRun; data: AppData; onAnswer: (card: Flashcard, correct: boolean) => void; onFinish: (mark: number) => void; onExit: () => void };

export function ExamRunner({ run, data, onAnswer, onFinish, onExit }: Props) {
  const [index, setIndex] = useState(0);
  const [selection, setSelection] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [now, setNow] = useState(Date.now());
  const [timeUp, setTimeUp] = useState(false);
  const saved = useRef(false);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, []);
  const expired = run.deadline != null && now >= run.deadline;
  useEffect(() => { if (expired && index < run.ids.length) setTimeUp(true); }, [expired]);
  const finished = timeUp || index >= run.ids.length;
  const result = score(outcomes, run.ids.length, run.penalty);
  useEffect(() => { if (finished && !saved.current) { saved.current = true; playSound('fin', data.S.sonido !== false); onFinish(result.mark); } }, [finished]);
  const card = data.TAR.find(item => String(item.id) === run.ids[index]);
  const order = useRef<{ index: number; value: number[] }>({ index: -1, value: [] });

  if (finished || !card) {
    const failed: Record<string, number> = {};
    outcomes.forEach((outcome, k) => {
      if (outcome !== 'mal') return;
      const place = data.LUG.find(item => item.id === data.TAR.find(c => String(c.id) === run.ids[k])?.l)?.n || 'Concepto';
      failed[place] = (failed[place] || 0) + 1;
    });
    return <section className="foco foco-scroll">
      <div className="foco-top"><button className="cerrar" aria-label="Cerrar resultado" onClick={onExit}>×</button><span className="peq faint">{timeUp ? 'Se acabó el tiempo' : run.title}</span><span/></div>
      <div className="premio"><div className="big" style={{ color: result.mark >= 8 ? 'var(--ok)' : result.mark >= 5 ? 'var(--warn)' : 'var(--bad)' }}>{result.mark.toFixed(1).replace('.', ',')}</div>
        <div className="muted">{result.ok} bien · {result.bad} mal · {result.blank} en blanco</div>
        <div className="cristal bloque" style={{ width: '100%', textAlign: 'left' }}>{Object.keys(failed).length ? Object.entries(failed).map(([name, n]) => <div className="fila peq" key={name}><span>{name}</span><span className="faint">{n} {n === 1 ? 'fallo' : 'fallos'} → al repaso</span></div>) : <span className="muted peq">Sin fallos</span>}</div>
      </div>
      <button className="btn" onClick={onExit}>Terminar</button>
    </section>;
  }
  const options = card.op || card.afirm!.map(item => item.t);
  if (order.current.index !== index) order.current = { index, value: shuffle(options.map((_, k) => k)) };
  const left = run.deadline == null ? null : Math.max(0, Math.ceil((run.deadline - now) / 1000));
  function check() {
    const correct = isCorrect(card!, selection);
    playSound(correct ? 'ok' : 'mal', data.S.sonido !== false);
    setOutcomes(value => [...value, correct ? 'bien' : 'mal']); setChecked(true); onAnswer(card!, correct);
  }
  function next() { setIndex(index + 1); setSelection([]); setChecked(false); }
  return <section className="foco foco-scroll">
    <div className="foco-top"><button className="cerrar" aria-label="Abandonar examen" onClick={() => { if (confirm('¿Abandonar el examen? No se guardará la nota.')) onExit(); }}>×</button><span className="peq faint">{index + 1}/{run.ids.length}</span><span className="combo">{left == null ? '' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</span></div>
    <div className="barra" style={{ margin: '0 0 18px' }}><i style={{ width: `${index / run.ids.length * 100}%` }}/></div>
    {card.img && <div className="ilustra"><img className="foto" src={card.img} alt="Imagen de la pregunta"/></div>}
    <div className="pregunta">{questionText(card)}</div>
    {card.code && <pre style={{ marginTop: 12 }}><code>{card.code}</code></pre>}
    {card.afirm && !checked && <div className="peq faint" style={{ marginTop: 10 }}>Puede haber varias correctas</div>}
    <div style={{ margin: '8px 0' }}>{order.current.value.map(k => {
      const right = card.afirm ? card.afirm[k].ok : k === card.ok, chosen = selection.includes(k);
      const state = checked ? right ? (chosen || !card.afirm ? 'bien' : 'falta') : chosen ? 'mal' : 'apagada' : chosen ? 'on' : '';
      return <button key={k} className={`opcion ${state}`} aria-pressed={chosen} disabled={checked} onClick={() => setSelection(value => card.afirm ? (value.includes(k) ? value.filter(i => i !== k) : [...value, k]) : [k])}>{options[k]}</button>;
    })}</div>
    {checked ? <>{card.r && <div className="explica pre">{card.r}</div>}<button className="btn" style={{ marginTop: 12 }} onClick={next}>{index + 1 < run.ids.length ? 'Siguiente' : 'Ver resultado'}</button></>
      : <div className="acciones"><button className="btn" disabled={!selection.length} onClick={check}>Comprobar</button><button className="btn ghost" onClick={() => { setOutcomes(value => [...value, 'blanco']); next(); }}>Dejar en blanco</button></div>}
  </section>;
}
