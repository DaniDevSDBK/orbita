import { DefaultScheduler, Rating } from 'ts-fsrs';
import type { AppData, Flashcard } from '../model';
import { DEFAULT_RETENTION } from '../model';
import { topicOf } from './content';

export { Rating };
export const createScheduler = (retention = DEFAULT_RETENTION) => DefaultScheduler({ desiredRetention: retention });

/** Con qué probabilidad quieres recordar las tarjetas de un tema cuando toque repasarlas. */
export function retentionOf(data: AppData, card: Flashcard): number {
  const place = data.LUG.find(item => item.id === card.l);
  return Number(place && data.S.retencion?.[topicOf(data, place.r)]) || DEFAULT_RETENTION;
}

/** Una tarjeta sin su memoria completa (un fichero ajeno o dañado) no se puede calcular y tumbaría la pantalla. */
const isBroken = (state: any) => Number.isNaN(Date.parse(state.dueAt)) || !state.cardId || !state.scheduleStatus
  || ![state.state, state.stability, state.stabilityFast, state.difficulty, state.reps, state.lapses, state.scheduledDays].every(Number.isFinite);

export function ensureScheduledCard(card: Flashcard, scheduler: any) {
  if (!card.fsrs || isBroken(card.fsrs)) card.fsrs = scheduler.newCard({ cardId: String(card.id), now: new Date() });
  else card.fsrs = { ...card.fsrs, dueAt: new Date(card.fsrs.dueAt), lastReviewAt: card.fsrs.lastReviewAt ? new Date(card.fsrs.lastReviewAt) : null };
  return card.fsrs;
}

export function scheduleAnswer(card: Flashcard, grade: number, scheduler: any, now = new Date()) {
  return scheduler.review({ card: ensureScheduledCard(card, scheduler), grade, now });
}
