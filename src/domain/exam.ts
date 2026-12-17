import type { Flashcard } from '../model';

export type Outcome = 'bien' | 'mal' | 'blanco';
export function isCorrect(card: Flashcard, selection: number[]) {
  return card.afirm ? card.afirm.every((item, index) => item.ok === selection.includes(index)) : selection[0] === card.ok;
}
export function score(outcomes: Outcome[], total: number, penalty: number) {
  const ok = outcomes.filter(x => x === 'bien').length, bad = outcomes.filter(x => x === 'mal').length;
  const net = Math.max(0, ok - bad * penalty);
  return { ok, bad, blank: total - ok - bad, mark: total ? net / total * 10 : 0 };
}
