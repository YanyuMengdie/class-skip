import { termKey, termPrompt, type ReadingTerm } from './termPrompt';

export const TERM_LIMIT = 12;
export type TermDraft = {
  terms: ReadingTerm[];
  // Only this exact passage belongs to the shortcut. Never overwrite hand edits.
  inserted: string;
};

export function readTermDraft(raw: string): TermDraft {
  if (raw) {
    try {
      const draft = JSON.parse(raw);
      if (typeof draft?.inserted === 'string' && Array.isArray(draft.terms)
          && draft.terms.length > 0 && draft.terms.length <= TERM_LIMIT && draft.terms.every((t: ReadingTerm) =>
            t && Number.isInteger(t.start) && t.start >= 0 &&
            [t.text, t.quote, t.heading, t.sentence, t.messageId, t.variant].every(s => typeof s === 'string')
            && t.text.trim() && t.quote && t.sentence)) return draft;
    } catch { /* Discard unreadable local selection data, never the student's text. */ }
  }
  return { terms: [], inserted: '' };
}

export function includesTerm(terms: ReadingTerm[], text: string) {
  return terms.some(t => termKey(t.text) === termKey(text));
}

export function toggleTerm(terms: ReadingTerm[], term: ReadingTerm) {
  if (includesTerm(terms, term.text)) return terms.filter(t => termKey(t.text) !== termKey(term.text));
  return terms.length < TERM_LIMIT ? [...terms, term] : terms;
}

export function updateTermDraft(draft: TermDraft, input: string, terms: ReadingTerm[], compose: boolean, english: boolean) {
  const prev = input.trim() ? draft.inserted : '';
  if (prev && !input.includes(prev)) {
    // A customized question can retain its references or detach without losing edits.
    return { terms, input, inserted: compose && terms.length ? prev : '' };
  }
  const index = prev ? input.lastIndexOf(prev) : input.length;
  const before = input.slice(0, index);
  const after = input.slice(index + prev.length);
  const inserted = compose && terms.length
    ? (before ? '\n\n' : '') + termPrompt(terms, english)
    : '';
  return { terms, inserted, input: before + inserted + after };
}
