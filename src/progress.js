// Level progress in localStorage: best shells and fewest tides per level id.
const KEY = 'tidewright.progress.v1';

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

export function getProgress() {
  return read();
}

export function recordWin(id, shells, moves) {
  const all = read();
  const prev = all[id] || { shells: 0, best: Infinity };
  all[id] = { shells: Math.max(prev.shells, shells), best: Math.min(prev.best ?? Infinity, moves) };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Private mode or storage full: progress just isn't kept.
  }
  return all[id];
}

export function isUnlocked(levels, index) {
  if (index === 0) return true;
  return Boolean(read()[levels[index - 1].id]);
}
