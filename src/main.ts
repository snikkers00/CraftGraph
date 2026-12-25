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

let addStagger = 0;
function addNodeAtCenter(type: NodeType): void {
  const center = canvas.getViewportCenterWorld();
  const offset = (addStagger % 5) * 24;
  addStagger += 1;
  const s = store.getState();
  const rawX = center.x - 106 + offset;
  const rawY = center.y - 46 + offset;
  store.addNode(type, {
    x: s.snapToGrid ? Math.round(rawX / 20) * 20 : Math.round(rawX),
    y: s.snapToGrid ? Math.round(rawY / 20) * 20 : Math.round(rawY),
  });
}

mountToolbar(toolbarEl, store, {
  openExport: () => modals.openExport(),
  openImport: () => modals.openImport(),
  addNodeAtCenter,
  focusDiagnostics: () => inspector.focusDiagnostics(),
});

// Keep workspace mode & live announcements in sync
let lastMessage = '';
function syncShell(): void {
  const state = store.getState();
  workspaceEl.dataset.mode = state.viewMode;
  if (state.statusMessage && state.statusMessage !== lastMessage) {
    lastMessage = state.statusMessage;
    announcerEl.textContent = state.statusMessage;
  }
}
syncShell();
store.subscribe(syncShell);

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
