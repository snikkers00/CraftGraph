import { describe, expect, it } from 'vitest';
import { addEdge, createNode, updateNode } from '../src/core/graph-ops';
import {
  craftNode,
  createInitialSimulation,
  evaluateRecipe,
  gatherResource,
  getActiveBuildSummary,
  sanitizeSimulationForGraph,
  setInventoryCount,
  simulateWave,
} from '../src/core/simulator';
import type { GraphDocument } from '../src/core/types';
import { validateGraph } from '../src/core/validator';

function buildSampleDoc(): GraphDocument {
  let doc: GraphDocument = {
    meta: { name: 'Sim Test', description: '' },
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
  doc = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'bones', name: 'Bones', dropAmount: 10 }).doc;
  doc = createNode(doc, 'item', { x: 180, y: 0 }, { id: 'bone_dust', name: 'Bone Dust', craftOutputQty: 2 }).doc;
  doc = createNode(doc, 'upgrade', { x: 360, y: 0 }, {
    id: 'bone_charm',
    name: 'Bone Charm',
    maxRank: 1,
    costScaling: { mode: 'flat', factor: 1 },
    stats: [{ key: 'armor', value: 1, perRank: 0 }],
  }).doc;
  doc = createNode(doc, 'upgrade', { x: 560, y: 0 }, {
    id: 'cooldown_shield',
    name: 'Cooldown Shield',
    maxRank: 3,
    costScaling: { mode: 'linear', factor: 0.5 },
    stats: [
      { key: 'cooldown_sec', value: 12, perRank: -2, unit: 's' },
      { key: 'shield_charges', value: 1, perRank: 0 },
    ],
  }).doc;
  doc = addEdge(doc, 'bones', 'bone_dust', 'consumes', 5).doc;
  doc = addEdge(doc, 'bones', 'bone_charm', 'consumes', 10).doc;
  doc = addEdge(doc, 'bone_charm', 'cooldown_shield', 'requires', 1).doc;
  doc = addEdge(doc, 'bones', 'cooldown_shield', 'consumes', 20).doc;
  return doc;
}

describe('inventory actions', () => {
  it('gathers resources, clamps manual counts, and simulates waves', () => {
    const doc = buildSampleDoc();
    let sim = createInitialSimulation();
    sim = gatherResource(sim, doc, 'bones', 3);
    expect(sim.inventory.bones).toBe(30);

    sim = simulateWave(sim, doc);
    expect(sim.inventory.bones).toBe(40);

    sim = setInventoryCount(sim, 'bones', -99);
    expect(sim.inventory.bones ?? 0).toBe(0);

    sim = setInventoryCount(sim, 'bones', Number.NaN);
    expect(sim.inventory.bones ?? 0).toBe(0);
  });
});

describe('multi-rank crafting and evaluation', () => {
  it('crafts repeatable items and scales upgrade costs & stats per rank without consuming requires', () => {
    const doc = buildSampleDoc();
    const validation = validateGraph(doc);
    let sim = createInitialSimulation();
    sim = setInventoryCount(sim, 'bones', 85);

    // Craft repeatable item (yields 2 bone_dust for 5 bones)
    const dustRes = craftNode(doc, sim, validation, 'bone_dust');
    expect(dustRes.crafted).toBe(true);
    sim = dustRes.sim;
    expect(sim.inventory.bones).toBe(80);
    expect(sim.inventory.bone_dust).toBe(2);

    // Cooldown Shield blocked until Bone Charm unlocked
    const blocked = evaluateRecipe(doc, sim, validation, 'cooldown_shield');
    expect(blocked.canCraft).toBe(false);
    expect(blocked.blockReason).toBe('missing_prereq');

    // Unlock Bone Charm (10 bones -> 70 left)
    const charmRes = craftNode(doc, sim, validation, 'bone_charm');
    expect(charmRes.crafted).toBe(true);
    sim = charmRes.sim;
    expect(sim.inventory.bones).toBe(70);
    expect(sim.unlockedRanks.bone_charm).toBe(1);

    // Rank 1 Cooldown Shield (20 bones -> 50 left, cooldown 12s)
    const r1 = craftNode(doc, sim, validation, 'cooldown_shield');
    expect(r1.crafted).toBe(true);
    sim = r1.sim;
    expect(sim.inventory.bones).toBe(50);
    expect(sim.unlockedRanks.cooldown_shield).toBe(1);
    expect(sim.unlockedRanks.bone_charm).toBe(1); // prerequisite NOT consumed

    // Rank 2 Cooldown Shield costs 30 bones (linear 0.5), 20 left, cooldown 10s
    const evalR2 = evaluateRecipe(doc, sim, validation, 'cooldown_shield');
    expect(evalR2.canCraft).toBe(true);
    expect(evalR2.nextRank).toBe(2);
    expect(evalR2.currentStats.cooldown_sec).toBe(12);
    expect(evalR2.nextStats.cooldown_sec).toBe(10);

    const r2 = craftNode(doc, sim, validation, 'cooldown_shield');
    expect(r2.crafted).toBe(true);
    sim = r2.sim;
    expect(sim.inventory.bones).toBe(20);
    expect(sim.unlockedRanks.cooldown_shield).toBe(2);

    // Rank 3 needs 40 bones -> blocked with only 20
    const blockedR3 = craftNode(doc, sim, validation, 'cooldown_shield');
    expect(blockedR3.crafted).toBe(false);
    expect(blockedR3.reason).toBe('insufficient_ingredients');
    expect(blockedR3.sim.inventory.bones).toBe(20);

    // Give enough for rank 3, then hit max_rank_reached
    sim = setInventoryCount(sim, 'bones', 40);
    const r3 = craftNode(doc, sim, validation, 'cooldown_shield');
    expect(r3.crafted).toBe(true);
    sim = r3.sim;
    const maxed = evaluateRecipe(doc, sim, validation, 'cooldown_shield');
    expect(maxed.canCraft).toBe(false);
    expect(maxed.blockReason).toBe('max_rank_reached');

    // Active build summary shows unlocked permanent upgrades with resolved stats
    const summary = getActiveBuildSummary(doc, sim);
    expect(summary).toHaveLength(2);
    const shieldSummary = summary.find((s) => s.node.id === 'cooldown_shield');
    expect(shieldSummary?.rank).toBe(3);
    expect(shieldSummary?.stats.cooldown_sec).toBe(8);
  });

  it('allows crafting a synthesizable Resource (with incoming edges)', () => {
    let doc = buildSampleDoc();
    doc = createNode(doc, 'resource', { x: 200, y: 120 }, {
      id: 'refined_bone',
      name: 'Refined Bone',
      craftOutputQty: 3,
    }).doc;
    doc = addEdge(doc, 'bones', 'refined_bone', 'consumes', 10).doc;
    const validation = validateGraph(doc);
    let sim = setInventoryCount(createInitialSimulation(), 'bones', 10);

    const res = craftNode(doc, sim, validation, 'refined_bone');
    expect(res.crafted).toBe(true);
    expect(res.sim.inventory.bones ?? 0).toBe(0);
    expect(res.sim.inventory.refined_bone).toBe(3);
  });

  it('blocks cyclic nodes, orphan no-input recipes, and unreachable minRank prereqs', () => {
    let doc: GraphDocument = {
      meta: { name: 'Broken', description: '' },
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    doc = createNode(doc, 'item', { x: 0, y: 0 }, { id: 'cyc_a', name: 'Cyc A' }).doc;
    doc = createNode(doc, 'item', { x: 100, y: 0 }, { id: 'cyc_b', name: 'Cyc B' }).doc;
    doc = addEdge(doc, 'cyc_a', 'cyc_b', 'consumes', 1).doc;
    doc = addEdge(doc, 'cyc_b', 'cyc_a', 'consumes', 1).doc;
    doc = createNode(doc, 'upgrade', { x: 200, y: 0 }, { id: 'orphan_upg', name: 'Orphan Upg', maxRank: 1 }).doc;
    doc = createNode(doc, 'upgrade', { x: 300, y: 0 }, { id: 'locked_upg', name: 'Locked Upg', maxRank: 1 }).doc;
    doc = createNode(doc, 'upgrade', { x: 100, y: 150 }, { id: 'cap_one', name: 'Cap One', maxRank: 1 }).doc;
    doc = createNode(doc, 'resource', { x: 0, y: 150 }, { id: 'bones', name: 'Bones' }).doc;
    doc = addEdge(doc, 'bones', 'cap_one', 'consumes', 1).doc;
    doc = addEdge(doc, 'cap_one', 'locked_upg', 'requires', 3).doc;

    const validation = validateGraph(doc);
    const sim = setInventoryCount(createInitialSimulation(), 'bones', 100);

    const cycEval = evaluateRecipe(doc, sim, validation, 'cyc_a');
    expect(cycEval.canCraft).toBe(false);
    expect(cycEval.blockReason).toBe('in_cycle');

    const orphanEval = evaluateRecipe(doc, sim, validation, 'orphan_upg');
    expect(orphanEval.canCraft).toBe(false);
    expect(orphanEval.blockReason).toBe('no_inputs');

    const unreachableEval = evaluateRecipe(doc, sim, validation, 'locked_upg');
    expect(unreachableEval.canCraft).toBe(false);
    expect(unreachableEval.blockReason).toBe('missing_prereq');
    expect(unreachableEval.requirements[0]?.unreachable).toBe(true);

    expect(craftNode(doc, sim, validation, 'cyc_a').crafted).toBe(false);
    expect(craftNode(doc, sim, validation, 'orphan_upg').crafted).toBe(false);
  });

  it('sanitizes simulation state when nodes are deleted, converted, or maxRank shrinks', () => {
    let doc = buildSampleDoc();
    let sim = createInitialSimulation();
    sim = {
      inventory: { bones: 50, deleted_item: 12 },
      unlockedRanks: { cooldown_shield: 3, bone_charm: 1, ghost: 2 },
      log: [],
    };

    // Shrink cooldown_shield maxRank to 1 and convert bone_charm to item
    doc = updateNode(doc, 'cooldown_shield', { maxRank: 1 });
    doc = updateNode(doc, 'bone_charm', { type: 'item' });

    const sanitized = sanitizeSimulationForGraph(sim, doc);
    expect(sanitized.inventory).toEqual({ bones: 50 });
    expect(sanitized.unlockedRanks).toEqual({ cooldown_shield: 1 });
  });

  it('handles a node ID matching Object.prototype.constructor without NaN or string concatenation', () => {
    const doc: GraphDocument = {
      meta: { name: 'Proto Safety', description: '' },
      nodes: [
        {
          id: 'constructor',
          type: 'resource',
          name: 'Ctor',
          description: '',
          category: 'drop',
          tags: [],
          icon: '',
          glyph: '🦴',
          stats: [],
          dropAmount: 10,
          craftOutputQty: 1,
          maxRank: 1,
          costScaling: { mode: 'flat', factor: 1 },
          position: { x: 0, y: 0 },
        },
        {
          id: 'widget',
          type: 'item',
          name: 'Widget',
          description: '',
          category: 'material',
          tags: [],
          icon: '',
          glyph: '⚒',
          stats: [],
          dropAmount: 1,
          craftOutputQty: 1,
          maxRank: 1,
          costScaling: { mode: 'flat', factor: 1 },
          position: { x: 100, y: 0 },
        },
      ],
      edges: [
        { id: 'e1', source: 'constructor', target: 'widget', kind: 'consumes', quantity: 5, minRank: 1 },
      ],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    const validation = validateGraph(doc);
    let sim = createInitialSimulation();

    const beforeGather = evaluateRecipe(doc, sim, validation, 'widget');
    expect(beforeGather.requirements[0]?.have).toBe(0);
    expect(beforeGather.canCraft).toBe(false);

    sim = gatherResource(sim, doc, 'constructor');
    expect(sim.inventory['constructor']).toBe(10);

    sim = simulateWave(sim, doc);
    expect(sim.inventory['constructor']).toBe(20);
  });
});
