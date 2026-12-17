import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import type { AppData } from './model';
import { dueCards, shuffle } from './domain/content';

export const isNative = Capacitor.isNativePlatform();

export async function saveFile(name: string, text: string, type: string) {
  if (isNative) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try { await Share.share({ title: name, files: [uri] }); }
    catch (error) { if (!/cancel/i.test(String((error as Error)?.message))) throw error; }
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function vibrate(pattern: number | number[], enabled = true) {
  if (enabled && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(pattern);
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };

/** Imagen que llega de un paquete o una carpeta. Si ya es pequeña se deja igual, para que sincronizar no la cambie. */
export async function imageFromBytes(name: string, bytes: Uint8Array): Promise<string> {
  const type = TYPES[name.split('.').pop()!.toLowerCase()] || 'image/png';
  const file = new File([bytes as BlobPart], name, { type });
  return bytes.length <= 160_000 && type !== 'image/svg+xml' ? asDataUrl(file) : readImage(file);
}

/** Lee una imagen y la reduce: en una tarjeta no hace falta más. */
export async function readImage(file: File, max = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode();
    const width = image.naturalWidth || max, height = image.naturalHeight || max / 2;
    const scale = Math.min(1, max / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#151a29'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .78);
  } catch { throw new Error(`No se pudo leer la imagen «${file.name}»`); }
  finally { URL.revokeObjectURL(url); }
}

const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

export function reminderTimes(count: number, from: string, to: string, now = new Date(), random = Math.random): Date[] {
  const start = minutes(from), end = minutes(to), out: Date[] = [];
  if (!(end > start) || count <= 0) return out;
  const slot = (end - start) / count;
  for (let day = 0; day < 3; day++) for (let i = 0; i < count; i++) {
    const at = new Date(now); at.setDate(at.getDate() + day);
    at.setHours(0, Math.floor(start + slot * (i + random())), 0, 0);
    if (at.getTime() > now.getTime() + 60_000) out.push(at);
  }
  return out;
}

export async function requestReminderPermission() {
  if (!isNative) return false;
  return (await LocalNotifications.requestPermissions()).display === 'granted';
}

let queue = Promise.resolve();
export function syncReminders(data: AppData) {
  if (!isNative) return;
  queue = queue.then(async () => {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map(({ id }) => ({ id })) });
    const config = data.S.avisos;
    if (!config?.activos || (await LocalNotifications.checkPermissions()).display !== 'granted') return;
    const active = data.TAR.filter(card => !card.suspendida && card.t !== 'crear');
    if (!active.length) return;
    const due = dueCards(data), pool = shuffle(due.length ? due : active);
    const times = reminderTimes(config.n, config.desde, config.hasta);
    if (!times.length) return;
    await LocalNotifications.schedule({ notifications: times.map((at, index) => {
      const card = pool[index % pool.length];
      return { id: index + 1, title: '¿Te acuerdas?', body: card.q.replace(/\{\{.+?\}\}/g, '______'), schedule: { at, allowWhileIdle: true }, isExactNotification: false, extra: { cardId: String(card.id) } };
    }) });
  }).catch(error => console.warn('No se pudieron programar los avisos', error));
}

export function onReminderTap(handler: (cardId: string) => void) {
  if (!isNative) return () => {};
  const listener = LocalNotifications.addListener('localNotificationActionPerformed', event => {
    const id = event.notification.extra?.cardId; if (id) handler(String(id));
  });
  return () => { void listener.then(handle => handle.remove()); };
}

export function onBackButton(handler: () => boolean) {
  if (!isNative) return () => {};
  const listener = NativeApp.addListener('backButton', () => { if (!handler()) void NativeApp.minimizeApp(); });
  return () => { void listener.then(handle => handle.remove()); };
}
