import { EditorStore } from './core/store';
import type { NodeType } from './core/types';
import { mountCanvas } from './ui/canvas';
import { mountInspector } from './ui/inspector';
import { mountModals } from './ui/modals';
import { mountPreview } from './ui/preview';
import { mountToolbar } from './ui/toolbar';

const store = new EditorStore();

const toolbarEl = document.getElementById('app-toolbar') as HTMLElement;
const workspaceEl = document.getElementById('workspace') as HTMLElement;
const canvasRoot = document.getElementById('canvas-root') as HTMLElement;
const previewEl = document.getElementById('preview-pane') as HTMLElement;
const inspectorEl = document.getElementById('inspector-pane') as HTMLElement;
const announcerEl = document.getElementById('live-announcer') as HTMLElement;

const canvas = mountCanvas(canvasRoot, store);
const inspector = mountInspector(inspectorEl, store, {
  centerOnNodes: (ids) => canvas.centerOnNodes(ids),
});
const modals = mountModals(store);
mountPreview(previewEl, store);

function findOpenPosition(preferredX: number, preferredY: number, snapOn: boolean): { x: number; y: number } {
  const nodes = store.getState().doc.nodes;
  const collides = (x: number, y: number) =>
    nodes.some((n) => Math.abs(n.position.x - x) < 236 && Math.abs(n.position.y - y) < 120);

  let x = snapOn ? Math.round(preferredX / 20) * 20 : Math.round(preferredX);
  let y = snapOn ? Math.round(preferredY / 20) * 20 : Math.round(preferredY);
  if (!collides(x, y)) return { x, y };

  for (let ring = 1; ring <= 8; ring++) {
    const offsets: Array<[number, number]> = [
      [0, -ring * 130],
      [0, ring * 130],
      [ring * 250, 0],
      [-ring * 250, 0],
      [ring * 250, -ring * 130],
      [ring * 250, ring * 130],
    ];
    for (const [ox, oy] of offsets) {
      const cx = snapOn ? Math.round((x + ox) / 20) * 20 : Math.round(x + ox);
      const cy = snapOn ? Math.round((y + oy) / 20) * 20 : Math.round(y + oy);
      if (!collides(cx, cy)) return { x: cx, y: cy };
    }
  }
  return { x: x + 40, y: y + 40 };
}

function addNodeAtCenter(type: NodeType): void {
  const center = canvas.getViewportCenterWorld();
  const s = store.getState();
  const pos = findOpenPosition(center.x - 112, center.y - 52, s.snapToGrid);
  store.addNode(type, pos);
}

mountToolbar(toolbarEl, store, {
  openExport: () => modals.openExport(),
  openImport: () => modals.openImport(),
  addNodeAtCenter,
  focusDiagnostics: () => inspector.focusDiagnostics(),
});

// Keep workspace mode & live announcements in sync, and refit on preset/mode transitions
let lastMessage = '';
let lastPresetId = store.getState().activePresetId;
let lastViewMode = store.getState().viewMode;
function syncShell(): void {
  const state = store.getState();
  const modeChanged = state.viewMode !== lastViewMode;
  const presetChanged = state.activePresetId !== null && state.activePresetId !== lastPresetId;
  lastViewMode = state.viewMode;
  lastPresetId = state.activePresetId;

  workspaceEl.dataset.mode = state.viewMode;
  if (state.statusMessage && state.statusMessage !== lastMessage) {
    lastMessage = state.statusMessage;
    announcerEl.textContent = state.statusMessage;
  }
  if ((presetChanged || (modeChanged && state.viewMode !== 'preview')) && state.doc.nodes.length > 0) {
    requestAnimationFrame(() => canvas.fitView());
  }
}
syncShell();
store.subscribe(syncShell);
requestAnimationFrame(() => {
  if (store.getState().doc.nodes.length > 0) {
    canvas.fitView();
  }
});

// Global keyboard shortcuts (disabled while typing or inside open modal dialogs)
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName.toLowerCase() ?? '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
    return;
  }

  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();

  if (mod && key === 'z' && !e.shiftKey) {
    e.preventDefault();
    store.undo();
    return;
  }
  if ((mod && key === 'z' && e.shiftKey) || (mod && key === 'y')) {
    e.preventDefault();
    store.redo();
    return;
  }
  if (mod && key === 'd') {
    e.preventDefault();
    store.duplicateSelectedNode();
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (store.getState().selectedNodeIds.length > 0 || store.getState().selectedEdgeId) {
      e.preventDefault();
      store.deleteSelection();
    }
    return;
  }
  if (!mod && key === 'f') {
    e.preventDefault();
    canvas.fitView();
    return;
  }
  if (!mod && key === '0') {
    e.preventDefault();
    canvas.resetZoom();
    return;
  }
  if (!mod && (e.key === '+' || e.key === '=')) {
    e.preventDefault();
    canvas.zoomBy(0.15);
    return;
  }
  if (!mod && e.key === '-') {
    e.preventDefault();
    canvas.zoomBy(-0.15);
    return;
  }
  if (!mod && key === '1') {
    store.setViewMode('editor');
    return;
  }
  if (!mod && key === '2') {
    store.setViewMode('split');
    return;
  }
  if (!mod && key === '3') {
    store.setViewMode('preview');
  }
});
