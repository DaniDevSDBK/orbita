import { useEffect, useRef, useState } from 'react';
import type { AppData, Flashcard } from './model';
import { createScheduler, Rating, retentionOf, scheduleAnswer } from './domain/review';
import { mergeData, stamp } from './domain/sync';
import { syncFolder, type Folder, type VaultSummary } from './domain/vault';
import { deviceId, savedFolder } from './folder';
import { playSound } from './domain/sounds';
import { dateKey, dueCards, intervalLabel, weakCards } from './domain/content';
import { normalize, type Store } from './storage';
import { imageFromBytes, onBackButton, onReminderTap, syncReminders, vibrate } from './platform';
import { Round, RouteWalk } from './ui/Study';
import { ExamRunner, ExamSetup, type ExamRun } from './ui/Exam';
import { MapView } from './ui/MapView';
import { Library, type Editing } from './ui/Library';
import { Settings } from './ui/Settings';
import { Jobs } from './ui/Jobs';
import { Project } from './ui/Project';
import { Mark } from './ui/Mark';
import { DEFAULT_RETENTION } from './model';

type Screen = 'hoy' | 'mapa' | 'ruta' | 'examen' | 'ajustes' | 'empleo' | 'biblioteca';
type Mode =
  | { kind: 'round'; key: number; ids: string[] }
  | { kind: 'summary'; total: number; failed: string[] }
  | { kind: 'walk'; key: number; routeId: string; start: number }
  | { kind: 'exam'; key: number; run: ExamRun }
  | { kind: 'project'; id: string };
type Toast = { message: string; undo?: () => void };

const radial: { label: string; x: number; y: number; lx: number; ly: number; go: Editing | 'walk' | 'browse'; icon: React.ReactNode }[] = [
  { label: 'Tarjeta', x: -160, y: 0, lx: -60, ly: 0, go: { kind: 'card' }, icon: <path d="M6 6h9.5A1 1 0 0 1 16.5 7v13a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V8.5A2.5 2.5 0 0 1 6 6zM7.5 3h9A3.5 3.5 0 0 1 20 6.5V17M10 10.5v6M7 13.5h6"/> },
  { label: 'Tema y lugar', x: -148, y: -61, lx: -55, ly: -23, go: { kind: 'create' }, icon: <><circle cx="5.5" cy="6.5" r="2.2"/><circle cx="17.5" cy="5.5" r="2.2"/><circle cx="11" cy="17.5" r="2.2"/><path d="M7.6 7.4 10 15.3M15.7 6.9l-3.9 8.6M7.7 6.3l7.6-.6M19 15v6M16 18h6"/></> },
  { label: 'Biblioteca', x: -113, y: -113, lx: -42, ly: -42, go: 'browse', icon: <><rect x="3.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="9.5" y="4" width="4.5" height="16" rx="1.2"/><path d="m15.6 5.6 3.9-1 3.6 14.7-3.9 1zM3.5 8h4.5M9.5 8h4.5"/></> },
  { label: 'Roadmap', x: -61, y: -148, lx: -23, ly: -55, go: { kind: 'roadmap' }, icon: <><circle cx="5" cy="19" r="2"/><path d="M7 19h7.5a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7H16M17 2.5v7M17 3h4l-1.2 1.7L21 6.5h-4"/></> },
  { label: 'Recorrer', x: 0, y: -160, lx: 0, ly: -60, go: 'walk', icon: <><circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/></> },
];

export default function App({ store }: { store: Store }) {
  const [data, setData] = useState<AppData>(store.data);
  const [screen, setScreen] = useState<Screen>('hoy');
  const [region, setRegion] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [orbitOpen, setOrbitOpen] = useState(false);
  const [schedulers, setSchedulers] = useState<Record<number, any>>({});
  const [toast, setToast] = useState<Toast | null>(store.warning ? { message: store.warning } : null);
  const [syncing, setSyncing] = useState(false);
  const [, setClock] = useState(0);
  const dataRef = useRef(data); dataRef.current = data;
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);
  const radialRef = useRef<HTMLDivElement>(null);
  const radialWasOpen = useRef(false);
  const notify = (message: string) => setToast({ message });

  const retentions = [...new Set<number>([DEFAULT_RETENTION, ...Object.values<number>(data.S.retencion || {}).map(Number)])];
  useEffect(() => {
    const missing = retentions.filter(value => !schedulers[value]);
    if (missing.length) void Promise.all(missing.map(async value => [value, await createScheduler(value)] as const)).then(made => setSchedulers(all => ({ ...all, ...Object.fromEntries(made) })));
  }, [retentions.join()]);
  const schedulerFor = (card: Flashcard) => schedulers[retentionOf(dataRef.current, card)] || schedulers[DEFAULT_RETENTION];
  const ready = retentions.every(value => schedulers[value]);
  useEffect(() => {
    void store.save(data).then(ok => { if (!ok) setToast({ message: 'No se pudo guardar (¿almacenamiento lleno?). Haz una copia desde Ajustes.' }); });
  }, [data]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), toast.undo || toast.message.length > 60 ? 6000 : 2400); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    const timer = setTimeout(() => syncReminders(dataRef.current), 800);
    return () => clearTimeout(timer);
  }, [JSON.stringify(data.S.avisos), data.TAR.length, mode === null]);
  useEffect(() => {
    // Al volver a la app (o pasar la medianoche) se refrescan pendientes, meta y racha.
    const refresh = () => {
      setClock(Date.now());
      setData(value => value.S.fechaActividad && value.S.fechaActividad !== dateKey() && value.S.hechasHoy ? normalize(value) : value);
    };
    const visible = () => { if (document.visibilityState === 'visible') { refresh(); syncReminders(dataRef.current); } void autoSync.current(); };
    document.addEventListener('visibilitychange', visible);
    const timer = setInterval(refresh, 60_000);
    return () => { document.removeEventListener('visibilitychange', visible); clearInterval(timer); };
  }, []);
  useEffect(() => onReminderTap(id => {
    if (dataRef.current.TAR.some(card => String(card.id) === id)) setMode({ kind: 'round', key: Date.now(), ids: [id] });
  }), []);
  const back = useRef<() => boolean>(() => false);
  back.current = () => {
    if (mode) { if (mode.kind !== 'exam' || confirm('¿Salir del examen?')) setMode(null); return true; }
    if (orbitOpen) { setOrbitOpen(false); return true; }
    if (editing) { setEditing(null); return true; }
    if (region) { setRegion(null); return true; }
    if (screen !== 'hoy') { setScreen('hoy'); return true; }
    return false;
  };
  useEffect(() => onBackButton(() => back.current()), []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') back.current(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (radialWasOpen.current === orbitOpen) return;
    radialWasOpen.current = orbitOpen;
    const items = radialRef.current?.querySelectorAll<HTMLButtonElement>('.item');
    if (!items?.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    items.forEach((item, index) => {
      const angle = index * 22.5, frames: Keyframe[] = [];
      for (let step = 0; step <= 14; step++) {
        const progress = step / 14, theta = (angle - 62 * (1 - progress)) * Math.PI / 180, r = 160 * progress;
        frames.push({ transform: `translate(${-r * Math.cos(theta)}px, ${-r * Math.sin(theta)}px) scale(${.35 + .65 * progress})`, opacity: Math.min(1, progress * 1.8) });
      }
      if (!orbitOpen) frames.reverse();
      item.getAnimations().forEach(animation => animation.cancel());
      item.animate(frames, { duration: orbitOpen ? 520 : 260, delay: orbitOpen ? index * 40 : (4 - index) * 18, easing: orbitOpen ? 'cubic-bezier(.22,1,.36,1)' : 'cubic-bezier(.5,0,.9,.6)', fill: 'backwards' });
    });
  }, [orbitOpen]);

  const change = (fn: (next: AppData) => void) => setData(value => { const next = structuredClone(value); fn(next); return stamp(value, next); });
  function replace(message: string, next: AppData) {
    const previous = dataRef.current;
    setData(stamp(previous, next));
    // Deshacer también es un cambio: se anota para que llegue a los demás dispositivos.
    setToast({ message, undo: () => { setData(value => stamp(value, structuredClone(previous))); notify('Deshecho'); } });
  }
  const busy = useRef(false);
  async function sync(folder: Folder): Promise<VaultSummary | null> {
    if (busy.current) return null;
    busy.current = true; setSyncing(true);
    try {
      const start = dataRef.current, { data: next, summary } = await syncFolder(folder, start, deviceId(), imageFromBytes);
      setData(value => {
        if (value === start) return next;
        // Se ha seguido usando la app mientras sincronizaba: se une, no se pisa.
        const joined = mergeData(value, next).data; joined.S.boveda = next.S.boveda; return joined;
      });
      return summary;
    } finally { busy.current = false; setSyncing(false); }
  }
  const lastSync = useRef(0);
  const autoSync = useRef<() => Promise<void>>(async () => {});
  autoSync.current = async () => {
    if (Date.now() - lastSync.current < 60_000) return;
    lastSync.current = Date.now();
    try {
      const saved = await savedFolder(); if (!saved?.folder) return;
      const summary = await sync(saved.folder);
      if (summary && document.visibilityState === 'visible' && summary.changed + summary.removed + summary.reviews + summary.imported.length) notify('Datos al día con tu carpeta');
    } catch (error) { console.warn('No se pudo sincronizar', error); }
  };
  useEffect(() => { void autoSync.current(); }, []);
  function destructive(message: string, fn: (next: AppData) => void) {
    const next = structuredClone(dataRef.current); fn(next); replace(message, next);
  }
  function record(card: Flashcard, grade: number, source: string) {
    if (!ready) return;
    vibrate(12, data.S.vibracion !== false);
    setData(value => {
      const next = structuredClone(value);
      const target = next.TAR.find(item => String(item.id) === String(card.id)); if (!target) return value;
      const now = new Date(), today = dateKey(now);
      if (!target.fsrs) next.S.nuevasHoy = { fecha: today, n: (next.S.nuevasHoy?.fecha === today ? Number(next.S.nuevasHoy.n) : 0) + 1 };
      target.fsrs = scheduleAnswer(target, grade, schedulerFor(target), now).card;
      if (next.S.fechaActividad !== today) {
        const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
        next.S.racha = next.S.fechaActividad === dateKey(yesterday) ? Number(next.S.racha || 0) + 1 : 1;
        next.S.hechasHoy = 0;
      }
      next.S.hechasHoy = Number(next.S.hechasHoy || 0) + 1;
      next.S.fechaActividad = today;
      next.S.revisiones = [...(next.S.revisiones || []), { id: String(card.id), at: now.toISOString(), grade, origen: source }];
      return next;
    });
  }

  const due = dueCards(data);
  const weak = weakCards(data);
  const upcoming = data.TAR.filter(card => !card.suspendida && card.t !== 'crear' && card.fsrs).map(card => new Date(card.fsrs.dueAt)).filter(date => date > new Date()).sort((a, b) => a.getTime() - b.getTime())[0];
  const preview = (card: Flashcard, value: number) => {
    const now = new Date();
    return intervalLabel(now, new Date(scheduleAnswer(structuredClone(card), value, schedulerFor(card), now).card.dueAt));
  };
  const routes = data.ROADMAPS.filter(route => route.paradas.length);
  const route = routes.find(item => item.id === data.S.rutaActiva) || routes[0];
  const positionOf = (id: string) => Number(data.S.posRutas?.[id] ?? (id === 'rm1' ? data.S.paradaRuta : 0) ?? 0) || 0;
  const stopNumber = route ? Math.min(positionOf(route.id), route.paradas.length - 1) + 1 : 0;

  function startReview(ids = due.slice(0, 5).map(card => String(card.id))) {
    if (!ids.length) return notify('No hay tarjetas pendientes');
    setMode({ kind: 'round', key: Date.now(), ids });
  }
  function startWalk(id = route?.id) {
    const target = data.ROADMAPS.find(item => item.id === id);
    if (!target?.paradas.length) return notify('Crea primero una ruta con alguna parada');
    playSound('toque', data.S.sonido !== false);
    setOrbitOpen(false);
    change(next => { next.S.rutaActiva = target.id; });
    setMode({ kind: 'walk', key: Date.now(), routeId: target.id, start: positionOf(target.id) });
  }
  function go(target: Screen) { setScreen(target); setRegion(null); setEditing(null); setOrbitOpen(false); }
  function edit(value: Editing) {
    if (value.kind === 'card' && !value.id && !data.LUG.length) { notify('Crea primero un lugar'); value = { kind: 'place' }; }
    setScreen('biblioteca'); setEditing(value); setOrbitOpen(false);
  }

  if (mode) {
    const close = () => setMode(null);
    let content = null;
    if (mode.kind === 'round') content = <Round key={mode.key} ids={mode.ids} data={data} preview={preview} onExit={close}
      onGrade={(card, value) => record(card, value, 'repaso')}
      onDone={failed => { playSound('fin', data.S.sonido !== false); setMode({ kind: 'summary', total: mode.ids.length, failed }); }}/>;
    if (mode.kind === 'summary') content = <section className="foco">
      <div className="premio"><div className="big">{Math.max(0, mode.total - mode.failed.length)}<span className="faint" style={{ fontSize: 30 }}>/{mode.total}</span></div>
        <div style={{ fontSize: 17, fontWeight: 600 }}>{mode.failed.length ? 'a la primera. Lo demás volverá pronto' : 'Todo a la primera'}</div>
        {mode.failed.length > 0 && <div className="cristal bloque fallos"><div className="peq faint">Lo que se te ha resistido</div>{mode.failed.map(id => <p key={id}>{data.TAR.find(card => String(card.id) === id)?.q.replace(/\{\{.+?\}\}/g, '______')}</p>)}</div>}
        <div className="muted">{Number(data.S.hechasHoy || 0) >= Number(data.S.meta || 20) ? 'Meta del día cumplida' : `Te quedan ${Number(data.S.meta || 20) - Number(data.S.hechasHoy || 0)} para la meta`} · {due.length} {due.length === 1 ? 'pendiente' : 'pendientes'}</div></div>
      {due.length > 0 && <button className="btn" onClick={() => startReview()}>Otra ronda</button>}
      <button className="btn ghost" style={{ marginTop: 10 }} onClick={close}>Suficiente por ahora</button>
    </section>;
    if (mode.kind === 'walk') {
      const target = data.ROADMAPS.find(item => item.id === mode.routeId);
      if (target) content = <RouteWalk key={mode.key} roadmap={target} start={mode.start} data={data} preview={preview} onExit={close}
        onGrade={(card, value) => record(card, value, 'ruta')}
        onStop={(place, remembered) => change(next => { next.S.paradasRecordadas = [...(next.S.paradasRecordadas || []), { lugar: place, remembered, at: new Date().toISOString() }]; })}
        onPosition={index => change(next => { next.S.posRutas = { ...next.S.posRutas, [target.id]: index }; })}/>;
    }
    if (mode.kind === 'exam') content = <ExamRunner key={mode.key} run={mode.run} data={data} onExit={close}
      onAnswer={(card, correct) => record(card, correct ? Rating.Good : Rating.Again, 'examen')}
      onFinish={mark => change(next => { next.S.examenes = [...(next.S.examenes || []), { at: new Date().toISOString(), fecha: dateKey(), titulo: mode.run.title, nota: mark }]; })}/>;
    if (mode.kind === 'project') content = <Project key={mode.id} id={mode.id} data={data} change={change} onExit={close} toast={notify}/>;
    return <main className="telefono"><div className="fondo"><i/><i/><i/></div>{ready ? content : <section className="foco"><div className="premio muted">Cargando…</div></section>}</main>;
  }

  const goal = Number(data.S.meta || 20), done = Number(data.S.hechasHoy || 0), progress = Math.min(1, done / goal);
  const routeLabel = route ? `${route.nombre} · parada ${stopNumber} de ${route.paradas.length}` : 'Crea tu primera ruta';
  const tabs: [Screen, string, React.ReactNode][] = [
    ['hoy', 'Hoy', <><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8"/></>],
    ['mapa', 'Mapa', <><circle cx="5" cy="7" r="1.6"/><circle cx="13" cy="5" r="1.6"/><circle cx="18" cy="13" r="1.6"/><circle cx="8" cy="18" r="1.6"/><path d="M6.4 6.6 11.4 5.3M14.2 6.2l2.7 5.4M16.6 14 9.5 17.4"/></>],
    ['examen', 'Examen', <><rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/></>],
    ['ajustes', 'Ajustes', <><path d="M5 7h8M17 7h2M5 17h2M11 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>],
  ];

  return <>
    <main className={`telefono ${orbitOpen ? 'radial-abierto' : ''}`}>
      <div className="fondo"><i/><i/><i/></div>
      <div className="estado"/>
      <section className="vista" key={screen} onTouchStart={event => { touchOrigin.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }} onTouchEnd={event => {
        const origin = touchOrigin.current; touchOrigin.current = null; if (!origin) return;
        if ((event.target as HTMLElement).closest('input, textarea, select, button, a, pre, .hoja')) return;
        const dx = event.changedTouches[0].clientX - origin.x, dy = event.changedTouches[0].clientY - origin.y;
        if (Math.abs(dx) < 70 || Math.abs(dy) > 60) return;
        const index = tabs.findIndex(tab => tab[0] === screen), next = tabs[index + (dx < 0 ? 1 : -1)];
        if (index >= 0 && next) go(next[0]);
      }}>
        {screen === 'hoy' && <>
          <div className="centro muted peq" style={{ marginTop: 14 }}>{new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</div>
          {!data.TAR.length ? <div className="vacio">
            <h2>{data.LUG.length ? "Añade tu primera tarjeta" : "¿Qué quieres aprender?"}</h2>
            <p className="muted">{data.LUG.length ? "Una pregunta y su respuesta bastan para empezar a repasar." : "Crea un tema con tu primer lugar, o trae tus apuntes en Markdown."}</p>
            <button className="btn" onClick={() => edit(data.LUG.length ? { kind: "card" } : { kind: "create" })}>{data.LUG.length ? "Crear tarjeta" : "Crear mi primer tema"}</button>
            <button className="btn ghost" onClick={() => go("ajustes")}>Importar apuntes o una copia</button>
          </div> : <>
          <div className="anillo-wrap">
            <svg viewBox="0 0 230 230" width="230" height="230" aria-hidden="true"><circle cx="115" cy="115" r="100" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="14"/><circle cx="115" cy="115" r="100" fill="none" stroke="#eef1f7" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 100 * progress} ${2 * Math.PI * 100}`} opacity={progress ? 1 : 0} style={{ transition: 'stroke-dasharray .9s cubic-bezier(.22,1,.36,1)' }}/></svg>
            <div className="anillo-centro"><div className="n">{done}<span className="faint" style={{ fontSize: 22 }}>/{goal}</span></div><div className="muted peq">{done >= goal ? 'meta cumplida' : 'tarjetas de hoy'}</div></div>
          </div>
          <div className="linea"><span>{data.S.racha || 0} {Number(data.S.racha) === 1 ? 'día seguido' : 'días seguidos'}</span><span>·</span><span>{due.length} {due.length === 1 ? 'repaso pendiente' : 'repasos pendientes'}</span></div>
          <button className="btn ruta-btn" onClick={() => route ? startWalk() : edit({ kind: 'roadmap' })}><div><div className="peq" style={{ opacity: .6 }}>{route ? 'Continuar ruta' : 'Rutas'}</div><div>{routeLabel}</div></div><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
          <button className="btn ghost" style={{ marginTop: 10 }} disabled={!due.length} onClick={() => startReview()}>{due.length ? `Repaso · ${Math.min(5, due.length)} ${due.length === 1 ? 'tarjeta que toca' : 'tarjetas que tocan'} hoy` : 'Repaso · estás al día'}</button>
          {!due.length && upcoming && <p className="centro peq faint">El próximo repaso toca dentro de {intervalLabel(new Date(), upcoming)}.</p>}
          {weak.length > 0 && <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => startReview(weak.slice(0, 5).map(card => String(card.id)))}>Reforzar lo que se me resiste · {weak.length}</button>}
          <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => go('ruta')}>Mis rutas · {data.ROADMAPS.length}</button>
          {data.CANDIDATURAS.length > 0 && <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => go('empleo')}>Búsqueda de empleo · {data.CANDIDATURAS.length}</button>}
          </>}
        </>}
        {screen === 'mapa' && <MapView data={data} region={region} onRegion={setRegion} onReview={startReview} onEditPlace={id => edit({ kind: 'place', id })} onProject={id => setMode({ kind: 'project', id })} onContinue={() => route ? startWalk() : edit({ kind: 'roadmap' })} routeLabel={routeLabel}/>}
        {screen === 'ruta' && <>
          <div className="titulo-fila cabecera"><button className="cerrar" aria-label="Volver" onClick={() => go('hoy')}>‹</button><h2>Mis rutas</h2></div>
          {data.ROADMAPS.map(item => <div className="rm-item" key={item.id}><div><strong>{item.nombre}</strong><div className="peq faint">{item.paradas.length} {item.paradas.length === 1 ? 'parada' : 'paradas'}{item.tema ? ` · ${item.tema}` : ''}</div></div><span className="rm-botones"><button className="lapiz" onClick={() => edit({ kind: 'roadmap', id: item.id })}>Editar</button><button className="lapiz" disabled={!item.paradas.length} onClick={() => startWalk(item.id)}>Recorrer ›</button></span></div>)}
          <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => edit({ kind: 'roadmap' })}>Nueva ruta</button>
        </>}
        {screen === 'biblioteca' && <Library data={data} editing={editing} setEditing={setEditing} change={change} destructive={destructive} toast={notify}/>}
        {screen === 'examen' && <ExamSetup data={data} onStart={run => setMode({ kind: 'exam', key: Date.now(), run })}/>}
        {screen === 'empleo' && <Jobs data={data} change={change} destructive={destructive} toast={notify} onBack={() => go('hoy')}/>}
        {screen === 'ajustes' && <Settings data={data} change={change} replace={replace} toast={notify} sync={sync} syncing={syncing} engine={store.engine} onJobs={() => go('empleo')}/>}
      </section>
      <nav className="pestanas cristal" aria-label="Navegación principal">
        <span className="marca-nav"><Mark/>Órbita</span>
        {tabs.map(([id, label, icon]) => <button key={id} className={screen === id ? 'activa' : ''} aria-current={screen === id ? 'page' : undefined} onClick={() => go(id)}><svg viewBox="0 0 24 24">{icon}</svg>{label}</button>)}
      </nav>
      {(screen === 'hoy' || screen === 'mapa' || orbitOpen) && <>
        <div className="velo-radial" onClick={() => setOrbitOpen(false)}/>
        <div className="radial" aria-label="Acciones rápidas" ref={radialRef}>
          {radial.map(item => <button key={item.label} className="item" aria-label={item.label} tabIndex={orbitOpen ? 0 : -1} style={{ '--x': `${item.x}px`, '--y': `${item.y}px`, '--lx': `${item.lx}px`, '--ly': `${item.ly}px` } as React.CSSProperties}
            onClick={() => { const target = item.go; if (target === 'walk') { if (route) startWalk(); else edit({ kind: 'roadmap' }); } else if (target === 'browse') go('biblioteca'); else edit(target); }}>
            <svg viewBox="0 0 24 24">{item.icon}</svg><span>{item.label}</span></button>)}
        </div>
        <button className="fab" aria-label={orbitOpen ? 'Cerrar acciones' : 'Abrir acciones'} aria-expanded={orbitOpen} onClick={() => setOrbitOpen(value => !value)}><svg className="ico-crear" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><svg className="ico-cerrar" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </>}
      {toast && <div className={`aviso-app ${toast.undo ? 'con-accion' : ''}`} role="status"><span>{toast.message}</span>{toast.undo && <button onClick={toast.undo}>Deshacer</button>}</div>}
    </main>
  </>;
}
