import type { StageFile } from '../stages/schema';

/** Stage drafts kept in this browser so the designer can hand them to the play page. */
export const DRAFT_PREFIX = 'mc-draft:';

export function saveDraft(s: StageFile): boolean {
  try {
    localStorage.setItem(DRAFT_PREFIX + s.id, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function loadDraft(id: string): StageFile | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + id);
    return raw ? (JSON.parse(raw) as StageFile) : null;
  } catch {
    return null;
  }
}

export function listDrafts(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(DRAFT_PREFIX))
      .map((k) => k.slice(DRAFT_PREFIX.length))
      .sort();
  } catch {
    return [];
  }
}
