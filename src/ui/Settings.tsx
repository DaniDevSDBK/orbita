import { useEffect, useState } from 'react';
import type { AppData } from '../model';
import { DEFAULT_RETENTION } from '../model';
import type { Folder, VaultSummary } from '../domain/vault';
import { shareable } from '../domain/vault';
import { mergeData } from '../domain/sync';
import { canPickFolder, forgetFolder, pickFolder, savedFolder } from '../folder';
import { dateKey, exportMarkdown, mergeTopic, topics } from '../domain/content';
import { parseMarkdown } from '../markdown';
import { isAppData, normalize } from '../storage';
import { imageFromBytes, isNative, readImage, requestReminderPermission, saveFile } from '../platform';

type Props = { data: AppData; change: (fn: (next: AppData) => void) => void; replace: (message: string, next: AppData) => void; toast: (message: string) => void; sync: (folder: Folder) => Promise<VaultSummary | null>; syncing: boolean; engine: 'sqlite' | 'local'; onJobs: () => void };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function describe(summary: VaultSummary) {
  const parts = [
    summary.reviews && plural(summary.reviews, 'repaso nuevo', 'repasos nuevos'), summary.changed && plural(summary.changed, 'cambio de otro dispositivo', 'cambios de otros dispositivos'),
    summary.removed && plural(summary.removed, 'elemento borrado', 'elementos borrados'), summary.imported.length && `leído: ${summary.imported.join(', ')}`, summary.exported.length && `escrito: ${summary.exported.join(', ')}`,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Todo estaba al día';
}

export function Settings({ data, change, replace, toast, sync, syncing, engine, onJobs }: Props) {
  const [vault, setVault] = useState<string | null>(null);
  const [result, setResult] = useState<{ text: string; problems: string[] } | null>(null);
  const [reading, setReading] = useState(false);
  const [retentionTopic, setRetentionTopic] = useState('');
  useEffect(() => { savedFolder().then(saved => setVault(saved?.name ?? null), () => setVault(null)); }, []);

  async function runSync(choose: boolean) {
    try {
      const folder = choose ? await pickFolder() : (await savedFolder(true))?.folder;
      if (!folder) return choose ? undefined : toast('Sin permiso para usar la carpeta. Vuelve a elegirla.');
      setVault(folder.name);
      const summary = await sync(folder);
      if (summary) setResult({ text: describe(summary), problems: summary.problems });
    } catch (error) { setResult({ text: 'No se pudo sincronizar', problems: [(error as Error).message] }); }
  }
  async function importAnki(file?: File) {
    if (!file) return;
    setReading(true);
    try {
      const [{ readAnki }, { openBytes }, bytes] = await Promise.all([import('../domain/anki'), import('../db/memory'), file.arrayBuffer()]);
      const base = await openBytes();
      let pack; try { pack = readAnki(new Uint8Array(bytes), base.open); } finally { base.close(); }
      const decks = pack.topics.map(item => item.tema).join(', ');
      if (!confirm(`${plural(pack.cards, 'tarjeta', 'tarjetas')} en ${decks}.\n\nSe traen el texto y la primera imagen de cada una. El calendario de repasos de Anki no se conserva${pack.audio ? `, ni el sonido de ${plural(pack.audio, 'tarjeta', 'tarjetas')}` : ''}.${pack.skipped ? `\n${plural(pack.skipped, 'tarjeta no se puede leer y se queda fuera', 'tarjetas no se pueden leer y se quedan fuera')}.` : ''}\n\n¿Importar?`)) return;
      const images: Record<string, string> = {};
      for (const [name, content] of Object.entries(pack.images)) { try { images[name] = await imageFromBytes(name, content); } catch { /* la tarjeta entra sin imagen */ } }
      const next = structuredClone(data), total = { added: 0, changed: 0 };
      for (const item of pack.topics) { const summary = mergeTopic(next, item, images); total.added += summary.added; total.changed += summary.changed; }
      next.TAR.forEach(card => { if (pack.suspended.has(String(card.id))) card.suspendida = true; });
      replace(`${plural(total.added, 'tarjeta nueva', 'tarjetas nuevas')}${total.changed ? ` · ${total.changed} cambiadas` : ''}`, next);
    } catch (error) { alert(`No se ha importado nada.\n\n${(error as Error).message}`); } finally { setReading(false); }
  }
  async function join(file?: File) {
    if (!file) return;
    try {
      const incoming = JSON.parse(await file.text()), value = incoming.datos || incoming;
      if (!isAppData(value)) throw new Error();
      const { data: next, summary } = mergeData(data, normalize(value));
      replace(`${plural(summary.changed, 'cambio', 'cambios')} · ${plural(summary.reviews, 'repaso nuevo', 'repasos nuevos')}`, next);
    } catch { toast('Ese fichero no es de Órbita'); }
  }
  const list = topics(data);
  const [topic, setTopic] = useState(list[0]?.id || '');
  const reminders = { activos: false, n: 6, desde: '09:00', hasta: '21:30', ...data.S.avisos };
  const save = (name: string, text: string, type: string) => saveFile(name, text, type).catch(error => toast(`No se pudo exportar: ${error.message || error}`));

  async function importFiles(files: File[]) {
    const markdown = files.filter(file => /\.(md|markdown)$/i.test(file.name));
    if (!markdown.length) return toast('Elige al menos un fichero .md');
    try {
      const images: Record<string, string> = {};
      for (const file of files.filter(file => !markdown.includes(file))) images[file.name.toLowerCase()] = await readImage(file);
      // Se fusiona sobre una copia: si un fichero falla, no se importa nada a medias.
      const next = structuredClone(data);
      const total = { added: 0, changed: 0, suspended: 0, missing: 0 };
      for (const file of markdown) {
        let summary;
        try { summary = mergeTopic(next, parseMarkdown(file.name, await file.text()), images); }
        catch (error) { throw new Error(`${file.name}: ${(error as Error).message}`); }
        total.added += summary.added; total.changed += summary.changed; total.suspended += summary.suspended; total.missing += summary.missingImages.length;
      }
      replace(`+${total.added} nuevas · ${total.changed} cambiadas · ${total.suspended} suspendidas${total.missing ? ` · faltan ${total.missing} imágenes` : ''}`, next);
    } catch (error) { alert(`No se ha importado nada.\n\n${(error as Error).message}`); }
  }
  async function restore(file?: File) {
    if (!file) return;
    try {
      const incoming = JSON.parse(await file.text());
      if (!isAppData(incoming)) throw new Error();
      if (!confirm('Restaurar esta copia reemplazará los datos actuales. ¿Continuar?')) return;
      replace('Copia restaurada', normalize(incoming));
    } catch { toast('Ese fichero no es una copia de Órbita'); }
  }
  async function toggleReminders(on: boolean) {
    if (on && !(await requestReminderPermission())) return toast('Android no ha dado permiso para mostrar notificaciones');
    change(next => { next.S.avisos = { ...reminders, activos: on }; });
  }
  const setReminder = (fields: object) => change(next => { next.S.avisos = { ...reminders, ...fields }; });

  const chosen = list.find(item => item.id === retentionTopic) || list[0];
  const retention = Math.round((Number(chosen && data.S.retencion?.[chosen.id]) || DEFAULT_RETENTION) * 100);
  return <>
    <h2>Ajustes</h2>
    <div className="cristal bloque">
      <div className="etq" style={{ marginTop: 0 }}>Tu carpeta y otros dispositivos</div>
      {canPickFolder ? <>
        <p className="muted peq">{vault ? <>Usando la carpeta <strong>{vault}</strong>{data.S.boveda?.fecha ? `, al día desde el ${new Date(data.S.boveda.fecha).toLocaleString('es', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}.</> : 'Elige una carpeta y Órbita guardará ahí tus temas en Markdown y lo necesario para unir tus dispositivos. Si esa carpeta la copia OneDrive, Syncthing u otro servicio, el resto va solo.'}</p>
        <button className="btn ghost" disabled={syncing} onClick={() => void runSync(!vault)}>{syncing ? 'Sincronizando…' : vault ? 'Sincronizar ahora' : 'Elegir carpeta'}</button>
        {vault && !syncing && <div className="acciones" style={{ marginTop: 8 }}><button className="lapiz" onClick={() => void runSync(true)}>Cambiar de carpeta</button><button className="lapiz" onClick={() => { void forgetFolder().then(() => { setVault(null); setResult(null); toast('Carpeta desconectada. Los ficheros siguen ahí.'); }); }}>Desconectar</button></div>}
        {result && <div className="peq resultado" role="status"><p>{result.text}</p>{result.problems.map(item => <p key={item} className="problema">{item}</p>)}</div>}
      </> : <p className="muted peq">Este navegador no deja usar una carpeta: funciona en Chrome, en Edge y en la app de Android. Aquí puedes unir dos dispositivos pasando un fichero.</p>}
      <div className="acciones dos" style={{ marginTop: 8 }}>
        <button className="btn ghost" onClick={() => save(`orbita-union-${dateKey()}.json`, JSON.stringify(shareable(data)), 'application/json')}>Enviar mis datos</button>
        <label className="btn ghost file-button" style={{ textAlign: 'center' }}>Unir un fichero<input type="file" accept="application/json,.json" onChange={event => { const input = event.currentTarget, file = input.files?.[0]; input.value = ''; void join(file); }}/></label>
      </div>
      <p className="peq faint" style={{ marginBottom: 0 }}>Al unir no se pisa nada: los repasos se suman y en cada tarjeta gana el último cambio.</p>
    </div>
    <div className="cristal bloque">
      <div className="etq" style={{ marginTop: 0 }}>Copia de seguridad</div>
      <p className="muted peq">Contenido, imágenes, progreso y candidaturas, en un solo fichero JSON.</p>
      <button className="btn ghost" onClick={() => save(`orbita-copia-${dateKey()}.json`, JSON.stringify(data, null, 2), 'application/json')}>Guardar copia</button>
      <label className="btn ghost file-button" style={{ marginTop: 8, textAlign: 'center' }}>Restaurar copia<input type="file" accept="application/json,.json" onChange={event => { const input = event.currentTarget, file = input.files?.[0]; void restore(file).finally(() => { input.value = ''; }); }}/></label>
    </div>
    <div className="cristal bloque">
      <div className="etq" style={{ marginTop: 0 }}>Temas en Markdown</div>
      <p className="muted peq">Elige uno o varios .md (y sus imágenes, si tienen). Reimportar conserva el historial; lo que ya no esté en el fichero se suspende, no se borra.</p>
      <label className="btn ghost file-button" style={{ textAlign: 'center' }}>Importar temas<input type="file" multiple accept={isNative ? undefined : '.md,.markdown,text/markdown,image/*'} onChange={event => { const input = event.currentTarget, files = Array.from(input.files || []); input.value = ''; if (files.length) void importFiles(files); }}/></label>
      <label className="btn ghost file-button" style={{ marginTop: 8, textAlign: 'center' }}>{reading ? 'Leyendo el paquete…' : 'Importar de Anki (.apkg)'}<input type="file" disabled={reading} accept={isNative ? undefined : '.apkg,.colpkg'} onChange={event => { const input = event.currentTarget, file = input.files?.[0]; input.value = ''; void importAnki(file); }}/></label>
      {list.length > 0 && <>
        <label className="etq" style={{ display: 'block' }}>Exportar tema<select style={{ marginTop: 6 }} value={topic} onChange={event => setTopic(event.target.value)}>{list.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => { const id = list.some(item => item.id === topic) ? topic : list[0].id; void save(`${id}.md`, exportMarkdown(data, id), 'text/markdown;charset=utf-8'); }}>Exportar a Markdown</button>
      </>}
    </div>
    <div className="cristal bloque">
      <div className="etq" style={{ marginTop: 0 }}>Avisos</div>
      {isNative ? <>
        <label className="fila"><span className="peq">Avisos a horas aleatorias</span><input type="checkbox" className="sw" checked={reminders.activos} onChange={event => void toggleReminders(event.target.checked)}/></label>
        {reminders.activos && <>
          <label className="etq" style={{ display: 'block' }}>{reminders.n} al día<input type="range" min="1" max="15" value={reminders.n} onChange={event => setReminder({ n: Number(event.target.value) })}/></label>
          <div className="fila"><span className="peq">Entre</span><span className="horas"><input type="time" aria-label="Desde" value={reminders.desde} onChange={event => event.target.value && setReminder({ desde: event.target.value })}/> y <input type="time" aria-label="Hasta" value={reminders.hasta} onChange={event => event.target.value && setReminder({ hasta: event.target.value })}/></span></div>
          <p className="peq faint">Se programan para hoy y los dos días siguientes, y se renuevan al abrir la app.</p>
        </>}
      </> : <p className="muted peq" style={{ margin: 0 }}>Los avisos están disponibles en la app de Android; el navegador no puede programarlos sin conexión.</p>}
    </div>
    <div className="cristal bloque">
      <div className="etq" style={{ marginTop: 0 }}>Sensaciones</div>
      <label className="fila"><span className="peq">Sonidos</span><input type="checkbox" className="sw" checked={data.S.sonido !== false} onChange={event => change(next => { next.S.sonido = event.target.checked; })}/></label>
      <label className="fila"><span className="peq">Vibración</span><input type="checkbox" className="sw" checked={data.S.vibracion !== false} onChange={event => change(next => { next.S.vibracion = event.target.checked; })}/></label>
    </div>
    <div className="cristal bloque">
      <label className="etq" style={{ display: 'block', marginTop: 0 }}>Meta diaria · {data.S.meta || 20} tarjetas<input type="range" min="5" max="60" step="5" value={data.S.meta || 20} onChange={event => change(next => { next.S.meta = Number(event.target.value); })}/></label>
      <label className="etq" style={{ display: 'block' }}>Tarjetas nuevas al día · {data.S.nuevasDia ?? 10}<input type="range" min="0" max="50" step="5" value={data.S.nuevasDia ?? 10} onChange={event => change(next => { next.S.nuevasDia = Number(event.target.value); })}/></label>
      <p className="peq faint" style={{ marginBottom: 0 }}>Cada nueva de hoy son varios repasos en las próximas semanas. Con 5-10 al día se sostiene; con 50, se acumula.</p>
    </div>
    {chosen && <div className="cristal bloque">
      <div className="etq" style={{ marginTop: 0 }}>Cuánto quieres recordar</div>
      <select aria-label="Tema" value={chosen.id} onChange={event => setRetentionTopic(event.target.value)}>{list.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <label className="etq" style={{ display: 'block' }}>{retention} % de las tarjetas<input type="range" min="80" max="96" value={retention} onChange={event => { const value = Number(event.target.value) / 100; change(next => { const all = { ...next.S.retencion }; if (value === DEFAULT_RETENTION) delete all[chosen.id]; else all[chosen.id] = value; next.S.retencion = all; }); }}/></label>
      <p className="peq faint" style={{ marginBottom: 0 }}>{retention >= 94 ? 'Para lo imprescindible: bastantes más repasos.' : retention <= 85 ? 'Para lo que solo quieres que te suene: muchos menos repasos.' : 'El equilibrio recomendado entre recordar y repasar.'} Se aplica desde el próximo repaso de cada tarjeta.</p>
    </div>}
    <div className="cristal bloque">
      <label className="etq" style={{ display: 'block', marginTop: 0 }}>Cómo responder
        <select style={{ marginTop: 6 }} value={data.S.modoRespuesta || 'auto'} onChange={event => change(next => { next.S.modoRespuesta = event.target.value; })}><option value="auto">Automático</option><option value="opciones">Siempre con opciones</option><option value="memoria">Siempre de memoria</option></select></label>
      <p className="peq faint" style={{ marginBottom: 0 }}>Automático: opciones mientras una tarjeta es nueva; de memoria cuando ya la vas sabiendo.</p>
    </div>
    <button className="btn ghost" onClick={onJobs}>Seguimiento de candidaturas</button>
    <details className="cristal bloque" style={{ marginTop: 12 }}>
      <summary>Privacidad</summary>
      <p className="muted peq">Órbita no recoge ni envía tus datos: no hay cuenta, anuncios, analítica ni servidor. Tus tarjetas, tu progreso y tus candidaturas se guardan en este dispositivo.</p>
      <p className="muted peq">Solo salen de aquí si tú guardas una copia, exportas un tema o eliges una carpeta que otro servicio copia. En Android, la copia de seguridad del sistema, si la tienes activada, puede incluir los datos de la app en tu cuenta de Google.</p>
      <p className="muted peq" style={{ marginBottom: 0 }}>Para borrarlo todo, desinstala la app o borra sus datos. Los ficheros de tu carpeta y tus copias los borras tú.</p>
    </details>
    <p className="centro peq faint">Órbita {__APP_VERSION__} · sin cuenta y sin conexión{engine === 'local' ? ' · guardado básico del navegador' : ''}</p>
  </>;
}
