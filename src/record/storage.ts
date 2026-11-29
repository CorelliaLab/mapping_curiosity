import type { SessionFile } from './session';

/**
 * Saving sessions: a JSON download, plus a best-effort copy in this browser's
 * storage so a lost download can be recovered from the viewer page.
 */
const PREFIX = 'mc-session:';

export function sessionFilename(s: SessionFile): string {
  const stamp = s.startedAt.replace(/[:.]/g, '-').slice(0, 19);
  const pid = s.participant.replace(/[^\w-]+/g, '_').slice(0, 40) || 'anon';
  return `session-${pid}-${stamp}.json`;
}

export function download(s: SessionFile): void {
  const blob = new Blob([JSON.stringify(s)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sessionFilename(s);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Returns false if the browser refused (private mode, quota). */
export function saveLocal(s: SessionFile): boolean {
  try {
    localStorage.setItem(PREFIX + sessionFilename(s), JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function listLocal(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

export function loadLocal(name: string): SessionFile | null {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    return raw ? (JSON.parse(raw) as SessionFile) : null;
  } catch {
    return null;
  }
}
