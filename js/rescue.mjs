// Standalone-mode rescue screen: shown when saved data exists but cannot be read.
// Philosophy (same as the server's file law): refuse to boot, NEVER wipe — the raw bytes
// stay on screen for copy-out, and a known-good backup can be pasted straight back in.

import { el, clearNode } from './ui.mjs';
import { store } from './store.mjs';

export function renderRescue(root, err) {
  clearNode(root);
  const raw = typeof err?.raw === 'string' ? err.raw : '';

  const rawBox = el('textarea', { class: 'rescue-raw', readonly: 'readonly', 'aria-label': 'Your raw saved data' });
  rawBox.value = raw;

  const copyBtn = el('button', { class: 'btn rescue-copy', text: 'Copy raw data' });
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(raw);
      copyBtn.textContent = 'Copied ✓';
    } catch {
      rawBox.focus();
      rawBox.select();
      copyBtn.textContent = 'Select + copy by hand';
    }
  });

  const pasteBox = el('textarea', { class: 'rescue-paste', placeholder: 'Paste a Progression backup here…', 'aria-label': 'Paste a backup to restore' });
  const note = el('p', { class: 'rescue-note', text: '' });
  const importBtn = el('button', { class: 'btn rescue-import', text: 'Restore from pasted backup' });
  importBtn.addEventListener('click', async () => {
    try {
      await store.importState(pasteBox.value);
      location.reload();
    } catch (e) {
      note.textContent = e.message;
    }
  });

  root.append(
    el('div', { class: 'rescue' },
      el('h2', { text: 'Your saved data could not be read' }),
      el('p', { text: 'Nothing has been deleted. Copy the raw data below somewhere safe, then restore from a backup — your climbing waits right here.' }),
      copyBtn,
      rawBox,
      el('h3', { text: 'Restore' }),
      pasteBox,
      importBtn,
      note,
    ),
  );
}
