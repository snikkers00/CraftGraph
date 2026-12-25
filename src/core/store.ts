import {
  addEdge,
  autoLayoutGraph,
  createNode,
  deleteEdge,
  deleteNodes,
  duplicateNode,
  renameNodeId,
  updateEdge,
  updateNode,
} from './graph-ops';
import { exportToGodotJson, importFromGodotJson } from './godot-io';
import { getPreset, type PresetId } from './presets';
import {
  craftNode,
  createInitialSimulation,
  gatherResource,
  sanitizeSimulationForGraph,
  setInventoryCount,
  simulateWave,
} from './simulator';
import type {
  CraftEdge,
  CraftNode,
  EdgeKind,
  GraphDocument,
  GraphMeta,
  ImportResult,
  NodeType,
  Position,
  SimulationState,
  ValidationResult,
  ViewMode,
  ViewportState,
} from './types';
import { validateGraph } from './validator';

export const STORAGE_KEY = 'craftgraph.autosave.v1';
const MAX_HISTORY = 50;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface EditorState {
  doc: GraphDocument;
  validation: ValidationResult;
  sim: SimulationState;
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  viewMode: ViewMode;
  snapToGrid: boolean;
  canUndo: boolean;
  canRedo: boolean;
  lastSavedAt: string | null;
  statusMessage: string;
  activePresetId: PresetId | null;
}

export interface EditorStoreOptions {
  storage?: StorageLike | null;
  debounceMs?: number;
}

function cloneDoc(doc: GraphDocument): GraphDocument {
  return JSON.parse(JSON.stringify(doc)) as GraphDocument;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export class EditorStore {
  private doc: GraphDocument;
  private validation: ValidationResult;
  private sim: SimulationState;
  private selectedNodeIds: string[] = [];
  private selectedEdgeId: string | null = null;
  private viewMode: ViewMode = 'editor';
  private snapToGrid = true;
  private undoStack: GraphDocument[] = [];
  private redoStack: GraphDocument[] = [];
  private dragSnapshot: GraphDocument | null = null;
  private dragMoved = false;
  private lastSavedAt: string | null = null;
  private statusMessage = 'Loaded Bone Charm Reliquary preset.';
  private activePresetId: PresetId | null = 'bone_reliquary';

  private storage: StorageLike | null;
  private debounceMs: number;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(state: EditorState) => void>();

  constructor(options?: EditorStoreOptions) {
    this.storage = options?.storage === undefined ? getDefaultStorage() : options.storage;
    this.debounceMs = options?.debounceMs ?? 250;

    const loaded = this.loadFromStorage();
    if (loaded) {
      this.doc = loaded;
      this.activePresetId = null;
      this.statusMessage = `Restored "${loaded.meta.name}" from browser autosave.`;
    } else {
      this.doc = getPreset('bone_reliquary');
      this.activePresetId = 'bone_reliquary';
    }
    this.validation = validateGraph(this.doc);
    this.sim = createInitialSimulation();
  }

  private loadFromStorage(): GraphDocument | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const res = importFromGodotJson(raw);
      return res.ok ? res.doc : null;
    } catch {
      return null;
    }
  }

  private scheduleSave(): void {
    if (!this.storage) return;
    if (this.debounceMs <= 0) {
      this.flushSave();
      return;
    }
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSave();
    }, this.debounceMs);
  }

  private flushSave(): void {
    if (!this.storage) return;
    try {
      const serialized = JSON.stringify(
        exportToGodotJson(this.doc, {
          includeEditorData: true,
          includePrecomputedRanks: false,
        })
      );
      this.storage.setItem(STORAGE_KEY, serialized);
      this.lastSavedAt = new Date().toISOString();
    } catch {
      // Ignore storage quota errors in local-only mode
    }
  }

  private pushUndoSnapshot(snapshot: GraphDocument): void {
    this.undoStack.push(cloneDoc(snapshot));
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private applyDocMutation(
    nextDoc: GraphDocument,
    message: string,
    options?: { skipUndo?: boolean; prevSnapshot?: GraphDocument; clearPreset?: boolean }
  ): void {
    if (nextDoc === this.doc && !options?.prevSnapshot) return;
    if (!options?.skipUndo) {
      this.pushUndoSnapshot(options?.prevSnapshot ?? this.doc);
    }
    this.doc = nextDoc;
    this.validation = validateGraph(this.doc);
    this.sim = sanitizeSimulationForGraph(this.sim, this.doc);
    const nodeIds = new Set(this.doc.nodes.map((n) => n.id));
    this.selectedNodeIds = this.selectedNodeIds.filter((id) => nodeIds.has(id));
    if (this.selectedEdgeId && !this.doc.edges.some((e) => e.id === this.selectedEdgeId)) {
      this.selectedEdgeId = null;
    }
    if (options?.clearPreset !== false) {
      this.activePresetId = null;
    }
    this.statusMessage = message;
    this.scheduleSave();
    this.emit();
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  getState(): EditorState {
    return {
      doc: this.doc,
      validation: this.validation,
      sim: this.sim,
      selectedNodeIds: [...this.selectedNodeIds],
      selectedEdgeId: this.selectedEdgeId,
      viewMode: this.viewMode,
      snapToGrid: this.snapToGrid,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      lastSavedAt: this.lastSavedAt,
      statusMessage: this.statusMessage,
      activePresetId: this.activePresetId,
    };
  }

  subscribe(listener: (state: EditorState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // ---- Graph mutations ----

  addNode(type: NodeType, position: Position, partial?: Partial<CraftNode>): CraftNode {
    const res = createNode(this.doc, type, position, partial);
    this.selectedNodeIds = [res.node.id];
    this.selectedEdgeId = null;
    this.applyDocMutation(res.doc, `Added ${type} "${res.node.name}".`);
    return res.node;
  }

  updateNode(id: string, patch: Partial<Omit<CraftNode, 'id'>>, message?: string): void {
    const next = updateNode(this.doc, id, patch);
    if (next === this.doc) return;
    const node = next.nodes.find((n) => n.id === id);
    this.applyDocMutation(next, message ?? `Updated "${node?.name ?? id}".`);
  }

  renameNodeId(oldId: string, rawNewId: string): { newId: string; error?: string } {
    const res = renameNodeId(this.doc, oldId, rawNewId);
    if (res.error) return { newId: oldId, error: res.error };
    if (res.newId === oldId) return { newId: oldId };

    // Migrate active simulation inventory & ranks to new ID
    const inventory = { ...this.sim.inventory };
    if (inventory[oldId] !== undefined) {
      inventory[res.newId] = inventory[oldId];
      delete inventory[oldId];
    }
    const unlockedRanks = { ...this.sim.unlockedRanks };
    if (unlockedRanks[oldId] !== undefined) {
      unlockedRanks[res.newId] = unlockedRanks[oldId];
      delete unlockedRanks[oldId];
    }
    this.sim = { ...this.sim, inventory, unlockedRanks };
    this.selectedNodeIds = this.selectedNodeIds.map((id) => (id === oldId ? res.newId : id));

    this.applyDocMutation(res.doc, `Renamed ID "${oldId}" to "${res.newId}".`);
    return { newId: res.newId };
  }

  beginNodeDrag(): void {
    this.dragSnapshot = cloneDoc(this.doc);
    this.dragMoved = false;
  }

  moveNodes(updates: Array<{ id: string; position: Position }>): void {
    if (updates.length === 0) return;
    const posMap = new Map(updates.map((u) => [u.id, u.position]));
    let changed = false;
    const nodes = this.doc.nodes.map((node) => {
      const nextPos = posMap.get(node.id);
      if (!nextPos) return node;
      const rx = Math.round(nextPos.x);
      const ry = Math.round(nextPos.y);
      if (rx === node.position.x && ry === node.position.y) return node;
      changed = true;
      return { ...node, position: { x: rx, y: ry } };
    });
    if (!changed) return;
    this.dragMoved = true;
    this.doc = { ...this.doc, nodes };
    this.emit();
  }

  commitNodeMove(): void {
    if (!this.dragSnapshot) return;
    const prev = this.dragSnapshot;
    const moved = this.dragMoved;
    this.dragSnapshot = null;
    this.dragMoved = false;
    if (!moved) return;
    this.pushUndoSnapshot(prev);
    this.activePresetId = null;
    this.statusMessage = 'Moved node position.';
    this.scheduleSave();
    this.emit();
  }

  deleteSelection(): void {
    if (this.selectedEdgeId) {
      const edgeId = this.selectedEdgeId;
      this.selectedEdgeId = null;
      this.applyDocMutation(deleteEdge(this.doc, edgeId), 'Deleted wire.');
      return;
    }
    if (this.selectedNodeIds.length > 0) {
      const count = this.selectedNodeIds.length;
      const ids = [...this.selectedNodeIds];
      this.selectedNodeIds = [];
      this.applyDocMutation(
        deleteNodes(this.doc, ids),
        count === 1 ? 'Deleted node.' : `Deleted ${count} nodes.`
      );
    }
  }

  duplicateSelectedNode(): CraftNode | undefined {
    const id = this.selectedNodeIds[0];
    if (!id) return undefined;
    const res = duplicateNode(this.doc, id);
    if (!res.node) return undefined;
    this.selectedNodeIds = [res.node.id];
    this.selectedEdgeId = null;
    this.applyDocMutation(res.doc, `Duplicated "${res.node.name}".`);
    return res.node;
  }

  addEdge(
    source: string,
    target: string,
    kind: EdgeKind,
    value = 1
  ): { edge: CraftEdge; duplicate: boolean } {
    const res = addEdge(this.doc, source, target, kind, value);
    this.selectedNodeIds = [];
    this.selectedEdgeId = res.edge.id;
    if (res.duplicate) {
      this.statusMessage = `Selected existing ${kind} wire.`;
      this.emit();
      return { edge: res.edge, duplicate: true };
    }
    this.applyDocMutation(res.doc, `Connected "${source}" → "${target}" (${kind}).`);
    return { edge: res.edge, duplicate: false };
  }

  updateEdge(
    edgeId: string,
    patch: Partial<Pick<CraftEdge, 'kind' | 'quantity' | 'minRank'>>
  ): { error?: string } {
    const res = updateEdge(this.doc, edgeId, patch);
    if (res.error) return { error: res.error };
    this.applyDocMutation(res.doc, 'Updated wire properties.');
    return {};
  }

  deleteEdge(edgeId: string): void {
    if (this.selectedEdgeId === edgeId) this.selectedEdgeId = null;
    this.applyDocMutation(deleteEdge(this.doc, edgeId), 'Deleted wire.');
  }

  autoLayout(): void {
    const next = autoLayoutGraph(this.doc);
    this.applyDocMutation(next, 'Auto-laid out graph left to right.');
  }

  updateMeta(patch: Partial<GraphMeta>): void {
    const next: GraphDocument = {
      ...this.doc,
      meta: {
        name: patch.name !== undefined ? patch.name : this.doc.meta.name,
        description:
          patch.description !== undefined ? patch.description : this.doc.meta.description,
      },
    };
    this.applyDocMutation(next, 'Updated graph metadata.');
  }

  loadPreset(id: PresetId): void {
    const next = getPreset(id);
    this.selectedNodeIds = [];
    this.selectedEdgeId = null;
    this.sim = createInitialSimulation();
    this.activePresetId = id;
    this.applyDocMutation(next, `Loaded preset "${next.meta.name}".`, { clearPreset: false });
  }

  importJson(rawJson: string): ImportResult {
    const res = importFromGodotJson(rawJson);
    if (!res.ok) return res;
    this.selectedNodeIds = [];
    this.selectedEdgeId = null;
    this.sim = createInitialSimulation();
    this.applyDocMutation(res.doc, `Imported "${res.doc.meta.name}".`);
    return res;
  }

  // ---- History ----

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(cloneDoc(this.doc));
    this.doc = prev;
    this.validation = validateGraph(this.doc);
    this.sim = sanitizeSimulationForGraph(this.sim, this.doc);
    const nodeIds = new Set(this.doc.nodes.map((n) => n.id));
    this.selectedNodeIds = this.selectedNodeIds.filter((id) => nodeIds.has(id));
    if (this.selectedEdgeId && !this.doc.edges.some((e) => e.id === this.selectedEdgeId)) {
      this.selectedEdgeId = null;
    }
    this.activePresetId = null;
    this.statusMessage = 'Undid last change.';
    this.scheduleSave();
    this.emit();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(cloneDoc(this.doc));
    this.doc = next;
    this.validation = validateGraph(this.doc);
    this.sim = sanitizeSimulationForGraph(this.sim, this.doc);
    const nodeIds = new Set(this.doc.nodes.map((n) => n.id));
    this.selectedNodeIds = this.selectedNodeIds.filter((id) => nodeIds.has(id));
    if (this.selectedEdgeId && !this.doc.edges.some((e) => e.id === this.selectedEdgeId)) {
      this.selectedEdgeId = null;
    }
    this.activePresetId = null;
    this.statusMessage = 'Redid change.';
    this.scheduleSave();
    this.emit();
  }

  // ---- Selection & View ----

  selectNode(id: string, additive = false): void {
    this.selectedEdgeId = null;
    if (additive) {
      if (this.selectedNodeIds.includes(id)) {
        this.selectedNodeIds = this.selectedNodeIds.filter((nid) => nid !== id);
      } else {
        this.selectedNodeIds = [...this.selectedNodeIds, id];
      }
    } else {
      this.selectedNodeIds = [id];
    }
    this.emit();
  }

  selectEdge(id: string): void {
    this.selectedNodeIds = [];
    this.selectedEdgeId = id;
    this.emit();
  }

  clearSelection(): void {
    if (this.selectedNodeIds.length === 0 && this.selectedEdgeId === null) return;
    this.selectedNodeIds = [];
    this.selectedEdgeId = null;
    this.emit();
  }

  setViewport(vp: ViewportState): void {
    const zoom = Number.isFinite(vp.zoom) ? Math.max(0.25, Math.min(2, vp.zoom)) : 1;
    const x = Number.isFinite(vp.x) ? vp.x : 0;
    const y = Number.isFinite(vp.y) ? vp.y : 0;
    this.doc = { ...this.doc, viewport: { x, y, zoom } };
    this.scheduleSave();
    this.emit();
  }

  setViewMode(mode: ViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.statusMessage = `Switched to ${mode === 'preview' ? 'Player Preview' : mode === 'split' ? 'Split Preview' : 'Editor'} view.`;
    this.emit();
  }

  toggleSnap(): void {
    this.snapToGrid = !this.snapToGrid;
    this.statusMessage = `Grid snapping ${this.snapToGrid ? 'enabled' : 'disabled'}.`;
    this.emit();
  }

  // ---- Simulation ----

  gather(nodeId: string, multiplier = 1): void {
    this.sim = gatherResource(this.sim, this.doc, nodeId, multiplier);
    const node = this.doc.nodes.find((n) => n.id === nodeId);
    if (node) {
      this.statusMessage = `Gathered ${node.dropAmount * multiplier} ${node.name}.`;
    }
    this.emit();
  }

  setInventory(nodeId: string, count: number): void {
    this.sim = setInventoryCount(this.sim, nodeId, count);
    this.emit();
  }

  simulateWave(): void {
    this.sim = simulateWave(this.sim, this.doc);
    this.statusMessage = 'Simulated wave clear: added resource drops.';
    this.emit();
  }

  craft(nodeId: string): boolean {
    const res = craftNode(this.doc, this.sim, this.validation, nodeId);
    this.sim = res.sim;
    if (res.logEntry) {
      this.statusMessage = res.logEntry.detail;
    }
    this.emit();
    return res.crafted;
  }

  resetSimulation(): void {
    this.sim = createInitialSimulation();
    this.statusMessage = 'Reset simulated inventory and unlocked ranks.';
    this.emit();
  }

  announce(message: string): void {
    this.statusMessage = message;
    this.emit();
  }
}
