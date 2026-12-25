import { describe, expect, it } from 'vitest';
import {
  exportToGodotJson,
  generateGodotLoaderScript,
  importFromGodotJson,
} from '../src/core/godot-io';
import { getPreset, listPresets, PRESET_IDS } from '../src/core/presets';
import { validateGraph } from '../src/core/validator';

describe('starter presets', () => {
  it('lists all three presets', () => {
    expect(PRESET_IDS).toEqual(['bone_reliquary', 'demo_diagnostics', 'blank']);
    expect(listPresets()).toHaveLength(3);
  });

  it('bone_reliquary is zero-error, zero-warning and contains the 2.5D survivors charm tree', () => {
    const doc = getPreset('bone_reliquary');
    const validation = validateGraph(doc);
    expect(validation.errorCount).toBe(0);
    expect(validation.warningCount).toBe(0);

    const ids = new Set(doc.nodes.map((n) => n.id));
    for (const expectedId of [
      'bones',
      'soul_shards',
      'cursed_iron',
      'bone_dust',
      'sanctified_core',
      'bone_charm',
      'cooldown_shield',
      'thorns_aegis',
      'spectral_dash',
      'vampiric_sigil',
    ]) {
      expect(ids.has(expectedId)).toBe(true);
    }

    const shield = doc.nodes.find((n) => n.id === 'cooldown_shield')!;
    expect(shield.type).toBe('upgrade');
    expect(shield.maxRank).toBe(3);
    const cdStat = shield.stats.find((s) => s.key === 'cooldown_sec');
    expect(cdStat?.value).toBe(12);
    expect(cdStat?.perRank).toBe(-2);
  });

  it('demo_diagnostics showcases at least one cycle error and two orphan warnings', () => {
    const doc = getPreset('demo_diagnostics');
    const validation = validateGraph(doc);
    expect(validation.errorCount).toBeGreaterThanOrEqual(1);
    expect(validation.warningCount).toBeGreaterThanOrEqual(2);
    expect(validation.cycleNodeIds.size).toBeGreaterThanOrEqual(2);
    expect(validation.orphanNodeIds.size).toBeGreaterThanOrEqual(2);
  });

  it('blank preset starts empty', () => {
    const doc = getPreset('blank');
    expect(doc.nodes).toHaveLength(0);
    expect(doc.edges).toHaveLength(0);
  });
});

describe('Godot JSON v1.0 export/import', () => {
  it('exports schema_version 1.0 with toggles for _editor and precomputed ranks', () => {
    const doc = getPreset('bone_reliquary');

    const full = exportToGodotJson(doc, {
      includeEditorData: true,
      includePrecomputedRanks: true,
    });
    expect(full.schema_version).toBe('1.0');
    expect(full.graph_meta.name).toBe(doc.meta.name);
    expect(full.nodes.cooldown_shield?.ranks).toHaveLength(3);
    expect(full.nodes.cooldown_shield?.ranks?.[0]?.stats.cooldown_sec).toBe(12);
    expect(full.nodes.cooldown_shield?.ranks?.[1]?.stats.cooldown_sec).toBe(10);
    expect(full.nodes.cooldown_shield?.ranks?.[2]?.stats.cooldown_sec).toBe(8);
    expect(full._editor?.positions.bones).toEqual(doc.nodes.find((n) => n.id === 'bones')!.position);
    expect(full._editor?.glyphs.cooldown_shield).toBeTruthy();

    const lean = exportToGodotJson(doc, {
      includeEditorData: false,
      includePrecomputedRanks: false,
    });
    expect(lean._editor).toBeUndefined();
    expect(lean.nodes.cooldown_shield?.ranks).toBeUndefined();
  });

  it('performs lossless round-trip export -> import with _editor included', () => {
    const original = getPreset('bone_reliquary');
    const json = JSON.stringify(
      exportToGodotJson(original, { includeEditorData: true, includePrecomputedRanks: true }),
      null,
      2
    );
    const imported = importFromGodotJson(json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.doc.meta).toEqual(original.meta);
    expect(imported.doc.viewport).toEqual(original.viewport);
    expect(imported.doc.nodes).toHaveLength(original.nodes.length);
    expect(imported.doc.edges).toHaveLength(original.edges.length);

    for (const origNode of original.nodes) {
      const round = imported.doc.nodes.find((n) => n.id === origNode.id);
      expect(round).toEqual(origNode);
    }

    const origEdgeKeys = original.edges
      .map((e) => `${e.source}|${e.target}|${e.kind}|${e.quantity}|${e.minRank}`)
      .sort();
    const roundEdgeKeys = imported.doc.edges
      .map((e) => `${e.source}|${e.target}|${e.kind}|${e.quantity}|${e.minRank}`)
      .sort();
    expect(roundEdgeKeys).toEqual(origEdgeKeys);
  });

  it('imports minimal hand-edited JSON without _editor and auto-lays out positions', () => {
    const minimal = JSON.stringify({
      schema_version: '1.0',
      graph_meta: { name: 'Minimal' },
      nodes: {
        bones: { id: 'bones', type: 'resource', name: 'Bones' },
        charm: { id: 'charm', type: 'upgrade', name: 'Charm', max_rank: 2 },
      },
      recipes: {
        charm: {
          output_id: 'charm',
          output_qty: 1,
          consumes: [{ id: 'bones', qty: 15 }],
          requires: [],
        },
      },
    });
    const imported = importFromGodotJson(minimal);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.doc.nodes).toHaveLength(2);
    expect(imported.doc.edges).toHaveLength(1);
    const bones = imported.doc.nodes.find((n) => n.id === 'bones')!;
    const charm = imported.doc.nodes.find((n) => n.id === 'charm')!;
    expect(bones.position.x).toBeLessThan(charm.position.x);
    expect(bones.dropAmount).toBe(10);
    expect(charm.costScaling.mode).toBe('linear');
  });

  it('rejects malformed JSON and dangling node references cleanly', () => {
    const badJson = importFromGodotJson('{ not valid json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.errors.length).toBeGreaterThan(0);

    const dangling = importFromGodotJson(
      JSON.stringify({
        schema_version: '1.0',
        nodes: {
          bones: { id: 'bones', type: 'resource', name: 'Bones' },
        },
        recipes: {
          ghost: {
            output_id: 'ghost',
            consumes: [{ id: 'bones', qty: 5 }],
          },
        },
      })
    );
    expect(dangling.ok).toBe(false);
    if (!dangling.ok) expect(dangling.errors[0]).toMatch(/ghost/i);
  });

  it('preserves positional slots when custom_multipliers contains invalid entries', () => {
    const raw = JSON.stringify({
      schema_version: '1.0',
      nodes: {
        charm: {
          id: 'charm',
          type: 'upgrade',
          name: 'Charm',
          max_rank: 3,
          cost_scaling: { mode: 'custom', factor: 1, custom_multipliers: [1, 'bad', 3] },
        },
      },
      recipes: {},
    });
    const res = importFromGodotJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.doc.nodes[0]?.costScaling.customMultipliers).toEqual([1, 1, 3]);
  });

  it('suffixes reserved prototype node key "constructor" across nodes and recipes on import', () => {
    const raw = JSON.stringify({
      schema_version: '1.0',
      nodes: {
        constructor: { id: 'constructor', type: 'resource', name: 'Constructor' },
        charm: { id: 'charm', type: 'upgrade', name: 'Charm', max_rank: 2 },
      },
      recipes: {
        charm: {
          output_id: 'charm',
          output_qty: 1,
          consumes: [{ id: 'constructor', qty: 5 }],
          requires: [],
        },
      },
    });
    const res = importFromGodotJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.doc.nodes.some((n) => n.id === 'constructor')).toBe(false);
    expect(res.doc.nodes.some((n) => n.id === 'constructor_node')).toBe(true);
    expect(res.doc.edges[0]?.source).toBe('constructor_node');
  });

  it('generates a ready-to-paste Godot 4 GDScript loader helper with safety guards', () => {
    const gd = generateGodotLoaderScript();
    expect(gd).toContain('class_name CraftingDatabase');
    expect(gd).toContain('FileAccess.open');
    expect(gd).toContain('JSON.parse_string');
    expect(gd).toContain('func get_rank_data');
    expect(gd).toContain('func can_craft');
    expect(gd).toContain('recipes.has(target_id)');
    expect(gd).toContain('target_rank < 1');
    expect(gd).toContain('idx >= 0 and idx < mults.size()');
    expect(gd).toContain('consumes.is_empty()');
  });
});
