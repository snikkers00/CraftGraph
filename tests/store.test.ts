import { describe, expect, it } from 'vitest';
import { getPreset } from '../src/core/presets';
import { EditorStore, STORAGE_KEY, type StorageLike } from '../src/core/store';

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('EditorStore', () => {
  it('initializes with bone_reliquary preset when storage is empty and persists changes', () => {
    const storage = createMemoryStorage();
    const store = new EditorStore({ storage, debounceMs: 0 });
    expect(store.getState().doc.meta.name).toBe(getPreset('bone_reliquary').meta.name);
    expect(store.getState().validation.errorCount).toBe(0);

    store.updateMeta({ name: 'My Custom Tree' });
    expect(storage.data.has(STORAGE_KEY)).toBe(true);

    const reloaded = new EditorStore({ storage, debounceMs: 0 });
    expect(reloaded.getState().doc.meta.name).toBe('My Custom Tree');
  });

  it('supports 50-step undo/redo and clears redo on new mutation', () => {
    const store = new EditorStore({ storage: createMemoryStorage(), debounceMs: 0 });
    store.loadPreset('blank');
    expect(store.getState().doc.nodes).toHaveLength(0);

    for (let i = 0; i < 55; i++) {
      store.addNode('resource', { x: i * 10, y: 0 }, { name: `Res ${i}` });
    }
    expect(store.getState().doc.nodes).toHaveLength(55);

    let undoCount = 0;
    while (store.getState().canUndo) {
      store.undo();
      undoCount += 1;
    }
    expect(undoCount).toBe(50);
    expect(store.getState().canRedo).toBe(true);

    store.redo();
    expect(store.getState().doc.nodes).toHaveLength(6);

    store.addNode('item', { x: 0, y: 100 }, { name: 'Branch Item' });
    expect(store.getState().canRedo).toBe(false);
  });

  it('batches live node dragging into a single undo snapshot via moveNodes + commitNodeMove', () => {
    const store = new EditorStore({ storage: createMemoryStorage(), debounceMs: 0 });
    const bonesStart = { ...store.getState().doc.nodes.find((n) => n.id === 'bones')!.position };

    store.beginNodeDrag();
    store.moveNodes([{ id: 'bones', position: { x: bonesStart.x + 20, y: bonesStart.y + 10 } }]);
    store.moveNodes([{ id: 'bones', position: { x: bonesStart.x + 50, y: bonesStart.y + 40 } }]);
    expect(store.getState().canUndo).toBe(false);

    store.commitNodeMove();
    expect(store.getState().canUndo).toBe(true);
    expect(store.getState().doc.nodes.find((n) => n.id === 'bones')!.position).toEqual({
      x: bonesStart.x + 50,
      y: bonesStart.y + 40,
    });

    store.undo();
    expect(store.getState().doc.nodes.find((n) => n.id === 'bones')!.position).toEqual(bonesStart);
  });

  it('migrates selection, inventory, and unlocked ranks when renaming a node ID', () => {
    const store = new EditorStore({ storage: createMemoryStorage(), debounceMs: 0 });
    store.setInventory('bones', 100);
    store.craft('bone_dust');
    store.craft('bone_charm');
    store.craft('cooldown_shield');

    store.selectNode('cooldown_shield');
    expect(store.getState().sim.unlockedRanks.cooldown_shield).toBe(1);

    const renamed = store.renameNodeId('cooldown_shield', 'aegis_barrier');
    expect(renamed.error).toBeUndefined();
    expect(store.getState().selectedNodeIds).toEqual(['aegis_barrier']);
    expect(store.getState().sim.unlockedRanks.aegis_barrier).toBe(1);
    expect(store.getState().sim.unlockedRanks.cooldown_shield).toBeUndefined();

    store.selectNode('bones');
    store.setInventory('bones', 42);
    store.renameNodeId('bones', 'femur_bones');
    expect(store.getState().sim.inventory.femur_bones).toBe(42);
    expect(store.getState().sim.inventory.bones).toBeUndefined();
  });

  it('clears deleted node from selection and simulation state', () => {
    const store = new EditorStore({ storage: createMemoryStorage(), debounceMs: 0 });
    store.setInventory('bones', 50);
    store.selectNode('bones');
    store.deleteSelection();

    expect(store.getState().selectedNodeIds).toEqual([]);
    expect(store.getState().sim.inventory.bones).toBeUndefined();
  });

  it('leaves current document intact when importJson fails', () => {
    const store = new EditorStore({ storage: createMemoryStorage(), debounceMs: 0 });
    const originalName = store.getState().doc.meta.name;

    const bad = store.importJson('{ broken');
    expect(bad.ok).toBe(false);
    expect(store.getState().doc.meta.name).toBe(originalName);
  });
});
