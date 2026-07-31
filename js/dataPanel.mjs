// Backup & transfer modal (the 💾 chip on the range). Export works in BOTH modes — it
// serializes the same facts file the server keeps in state.json, so a copy made on the
// Mac's LAN page pastes straight into the standalone phone app. Import is standalone-only
// (the LAN server owns its state.json on disk).

import { el } from './ui.mjs';
import { store } from './store.mjs';
import { sfx } from './sfx.mjs';
import { STANDALONE } from './mode.mjs';
import { factsFromView, stringifyState } from '../shared/engine.mjs';

export function openDataPanel() {
  if (document.getElementById('data-modal')) return;

  const exported = stringifyState(factsFromView(store.state));

  const exportBox = el('textarea', {
    class: 'data-text', id: 'data-export', readonly: 'readonly',
    'aria-label': 'Your data as JSON — copy this to back up or transfer',
  });
  exportBox.value = exported;

  const copyBtn = el('button', { class: 'btn btn-sky btn-small', id: 'data-copy', text: 'Copy' });
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(exported);
      copyBtn.textContent = 'Copied ✓';
    } catch {
      // http LAN pages have no clipboard API — select so one keystroke copies
      exportBox.focus();
      exportBox.select();
      try {
        if (document.execCommand('copy')) copyBtn.textContent = 'Copied ✓';
      } catch { /* selection stays; the player copies by hand */ }
    }
  });

  const close = () => scrim.remove();

  const children = [
    el('h3', { text: 'Backup & transfer' }),
    el('div', { class: 'muted center data-hint', text: 'Copy this anywhere safe — it is your whole mountain range.' }),
    el('div', { class: 'row' }, copyBtn),
    exportBox,
  ];

  if (STANDALONE) {
    const importBox = el('textarea', {
      class: 'data-text', id: 'data-import',
      placeholder: 'Paste a Progression backup here…',
      'aria-label': 'Paste a backup to import',
    });
    const note = el('div', { class: 'muted center data-note', id: 'data-note', text: '' });
    const importBtn = el('button', { class: 'btn btn-danger btn-small', id: 'data-import-go', text: 'Import…' });
    let armed = false;
    importBtn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        importBtn.textContent = 'Tap again: REPLACES everything';
        return;
      }
      try {
        await store.importState(importBox.value);
        location.reload(); // clean re-boot on the imported range
      } catch (e) {
        armed = false;
        importBtn.textContent = 'Import…';
        note.textContent = e.message;
      }
    });
    children.push(
      el('h3', { class: 'data-import-title', text: 'Import' }),
      importBox,
      el('div', { class: 'row' }, importBtn),
      note,
    );
  }

  children.push(
    el('div', { class: 'row' },
      el('button', { class: 'btn btn-ghost', id: 'data-close', text: 'Done' })),
  );

  const scrim = el('div', { class: 'modal-scrim', id: 'data-modal' },
    el('div', { class: 'panel modal data-modal' }, children));

  scrim.addEventListener('click', (e) => {
    if (e.target === scrim || e.target.id === 'data-close') {
      sfx.tap();
      close();
    }
  });

  document.body.append(scrim);
}
