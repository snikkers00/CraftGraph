import { listPresets } from '../core/presets';
import type { EditorState, EditorStore } from '../core/store';
import type { NodeType, ViewMode } from '../core/types';

export interface ToolbarActions {
  openExport: () => void;
  openImport: () => void;
  addNodeAtCenter: (type: NodeType) => void;
  focusDiagnostics: () => void;
}

function positionPopoverUnderButton(btn: HTMLElement, pop: HTMLElement): void {
  const rect = btn.getBoundingClientRect();
  const margin = 8;
  const maxWidth = window.innerWidth - margin * 2;
  pop.style.maxWidth = `${maxWidth}px`;
  pop.style.left = `${Math.max(margin, Math.min(rect.left, window.innerWidth - 260))}px`;
  pop.style.top = `${Math.min(window.innerHeight - 160, rect.bottom + 6)}px`;
}

export function mountToolbar(
  el: HTMLElement,
  store: EditorStore,
  actions: ToolbarActions
): void {
  el.innerHTML = '';

  // Left group: Brand + presets popover + Add node buttons
  const left = document.createElement('div');
  left.className = 'toolbar-group';

  const brand = document.createElement('div');
  brand.className = 'brand-block';
  const mark = document.createElement('span');
  mark.className = 'brand-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = '◈';
  const title = document.createElement('h1');
  title.className = 'brand-title';
  title.textContent = 'CraftGraph';
  const nameChip = document.createElement('span');
  nameChip.className = 'graph-name-chip';
  nameChip.id = 'toolbar-graph-name';
  brand.append(mark, title, nameChip);

  const presetsBtn = document.createElement('button');
  presetsBtn.type = 'button';
  presetsBtn.id = 'btn-presets';
  presetsBtn.className = 'btn';
  presetsBtn.textContent = 'Presets ▾';
  presetsBtn.setAttribute('popovertarget', 'presets-popover');
  presetsBtn.setAttribute('aria-haspopup', 'menu');
  presetsBtn.setAttribute('aria-expanded', 'false');

  const presetsPopover = document.createElement('div');
  presetsPopover.id = 'presets-popover';
  presetsPopover.className = 'menu-popover';
  presetsPopover.setAttribute('popover', 'auto');

  const presetsMenu = document.createElement('div');
  presetsMenu.className = 'menu-list';
  presetsMenu.setAttribute('aria-label', 'Starter graph presets');

  const supportsPopover = Object.hasOwn(HTMLElement.prototype, 'popover');

  const isPopoverOpen = (): boolean => {
    if (supportsPopover) {
      try {
        return presetsPopover.matches(':popover-open');
      } catch {
        return false;
      }
    }
    return presetsPopover.classList.contains(':popover-open');
  };

  const closePresetsPopover = (): void => {
    if (supportsPopover && typeof presetsPopover.hidePopover === 'function') {
      try {
        presetsPopover.hidePopover();
      } catch {
        // ignore
      }
    } else {
      presetsPopover.classList.remove(':popover-open');
      presetsBtn.setAttribute('aria-expanded', 'false');
    }
  };

  for (const preset of listPresets()) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'menu-item';
    item.dataset.presetId = preset.id;
    const t = document.createElement('span');
    t.className = 'menu-item-title';
    t.textContent = preset.name;
    const sub = document.createElement('span');
    sub.className = 'menu-item-sub';
    sub.textContent = preset.subtitle;
    item.append(t, sub);
    item.addEventListener('click', () => {
      store.loadPreset(preset.id);
      closePresetsPopover();
    });
    presetsMenu.appendChild(item);
  }
  presetsPopover.appendChild(presetsMenu);

  presetsBtn.addEventListener('click', () => {
    positionPopoverUnderButton(presetsBtn, presetsPopover);
    if (!supportsPopover) {
      const open = presetsPopover.classList.toggle(':popover-open');
      presetsBtn.setAttribute('aria-expanded', String(open));
    }
  });

  if (supportsPopover) {
    presetsPopover.addEventListener('toggle', () => {
      const open = isPopoverOpen();
      presetsBtn.setAttribute('aria-expanded', String(open));
      if (open) positionPopoverUnderButton(presetsBtn, presetsPopover);
    });
  } else {
    document.addEventListener('click', (e) => {
      if (!presetsPopover.contains(e.target as Node) && e.target !== presetsBtn) {
        closePresetsPopover();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closePresetsPopover();
    });
  }

  const addResource = document.createElement('button');
  addResource.type = 'button';
  addResource.id = 'btn-add-resource';
  addResource.className = 'btn btn-add-resource';
  addResource.textContent = '+ Resource';
  addResource.addEventListener('click', () => actions.addNodeAtCenter('resource'));

  const addItem = document.createElement('button');
  addItem.type = 'button';
  addItem.id = 'btn-add-item';
  addItem.className = 'btn btn-add-item';
  addItem.textContent = '+ Item';
  addItem.addEventListener('click', () => actions.addNodeAtCenter('item'));

  const addUpgrade = document.createElement('button');
  addUpgrade.type = 'button';
  addUpgrade.id = 'btn-add-upgrade';
  addUpgrade.className = 'btn btn-add-upgrade';
  addUpgrade.textContent = '+ Upgrade';
  addUpgrade.addEventListener('click', () => actions.addNodeAtCenter('upgrade'));

  left.append(brand, presetsBtn, presetsPopover, addResource, addItem, addUpgrade);

  // Center group: Diagnostics + View Mode switch
  const center = document.createElement('div');
  center.className = 'toolbar-group';

  const diagBtn = document.createElement('button');
  diagBtn.type = 'button';
  diagBtn.id = 'btn-diagnostics';
  diagBtn.className = 'diag-pill is-clean';
  diagBtn.addEventListener('click', actions.focusDiagnostics);

  const modeSeg = document.createElement('div');
  modeSeg.className = 'segmented';
  modeSeg.setAttribute('role', 'group');
  modeSeg.setAttribute('aria-label', 'Workspace view mode');

  const modes: Array<{ id: ViewMode; label: string }> = [
    { id: 'editor', label: 'Editor' },
    { id: 'split', label: 'Split' },
    { id: 'preview', label: 'Preview' },
  ];
  const modeBtns = new Map<ViewMode, HTMLButtonElement>();
  for (const m of modes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = `btn-mode-${m.id}`;
    b.className = 'btn';
    b.textContent = m.label;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => store.setViewMode(m.id));
    modeBtns.set(m.id, b);
    modeSeg.appendChild(b);
  }

  center.append(diagBtn, modeSeg);

  // Right group: Undo/Redo, Layout, Snap, Import, Export
  const right = document.createElement('div');
  right.className = 'toolbar-group';

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.id = 'btn-undo';
  undoBtn.className = 'btn btn-icon';
  undoBtn.textContent = '↶';
  undoBtn.setAttribute('aria-label', 'Undo last change');
  undoBtn.addEventListener('click', () => store.undo());

  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.id = 'btn-redo';
  redoBtn.className = 'btn btn-icon';
  redoBtn.textContent = '↷';
  redoBtn.setAttribute('aria-label', 'Redo change');
  redoBtn.addEventListener('click', () => store.redo());

  const layoutBtn = document.createElement('button');
  layoutBtn.type = 'button';
  layoutBtn.id = 'btn-auto-layout';
  layoutBtn.className = 'btn';
  layoutBtn.textContent = 'Layout';
  layoutBtn.setAttribute('aria-label', 'Auto-layout graph left to right');
  layoutBtn.addEventListener('click', () => store.autoLayout());

  const snapBtn = document.createElement('button');
  snapBtn.type = 'button';
  snapBtn.id = 'btn-snap';
  snapBtn.className = 'btn btn-toggle';
  snapBtn.textContent = 'Snap';
  snapBtn.setAttribute('aria-label', 'Toggle 20px grid snapping');
  snapBtn.addEventListener('click', () => store.toggleSnap());

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.id = 'btn-import';
  importBtn.className = 'btn';
  importBtn.textContent = 'Import';
  importBtn.setAttribute('aria-label', 'Import recipe graph JSON');
  importBtn.addEventListener('click', actions.openImport);

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.id = 'btn-export';
  exportBtn.className = 'btn btn-primary';
  exportBtn.textContent = 'Export Godot JSON';
  exportBtn.addEventListener('click', actions.openExport);

  right.append(undoBtn, redoBtn, layoutBtn, snapBtn, importBtn, exportBtn);

  el.append(left, center, right);

  function sync(state: EditorState): void {
    nameChip.textContent = state.doc.meta.name;

    undoBtn.disabled = !state.canUndo;
    redoBtn.disabled = !state.canRedo;
    snapBtn.setAttribute('aria-pressed', String(state.snapToGrid));

    for (const [mode, b] of modeBtns) {
      b.setAttribute('aria-pressed', String(state.viewMode === mode));
    }

    const { errorCount, warningCount } = state.validation;
    diagBtn.classList.remove('is-clean', 'is-warn', 'is-error');
    if (errorCount > 0) {
      diagBtn.classList.add('is-error');
      diagBtn.textContent = `▲ ${errorCount} Cycle${errorCount === 1 ? '' : 's'} · ${warningCount} Warn`;
    } else if (warningCount > 0) {
      diagBtn.classList.add('is-warn');
      diagBtn.textContent = `! 0 Errors · ${warningCount} Warn`;
    } else {
      diagBtn.classList.add('is-clean');
      diagBtn.textContent = '✓ 0 Errors · 0 Warnings';
    }
    diagBtn.setAttribute(
      'aria-label',
      `Validation diagnostics: ${errorCount} errors and ${warningCount} warnings. Click to inspect.`
    );
  }

  sync(store.getState());
  store.subscribe(sync);
}
