import { describe, expect, it } from 'vitest';
import { addEdge, createNode } from '../src/core/graph-ops';
import type { GraphDocument } from '../src/core/types';
import { validateGraph } from '../src/core/validator';

function emptyDoc(): GraphDocument {
  return {
    meta: { name: 'Validation Test', description: '' },
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

describe('validateGraph', () => {
  it('passes a clean DAG with valid root Resources (zero false-positive orphans)', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'bones', name: 'Bones' }).doc;
    doc = createNode(doc, 'upgrade', { x: 200, y: 0 }, { id: 'cooldown_shield', name: 'Cooldown Shield', maxRank: 3 }).doc;
    doc = createNode(doc, 'upgrade', { x: 400, y: 0 }, { id: 'thorns_aegis', name: 'Thorns Aegis', maxRank: 2 }).doc;
    doc = addEdge(doc, 'bones', 'cooldown_shield', 'consumes', 20).doc;
    doc = addEdge(doc, 'cooldown_shield', 'thorns_aegis', 'requires', 2).doc;

    const result = validateGraph(doc);
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
    expect(result.cycleNodeIds.size).toBe(0);
    expect(result.orphanNodeIds.size).toBe(0);
  });

  it('detects self-loops as circular dependency errors', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'item', { x: 0, y: 0 }, { id: 'loop', name: 'Loop' }).doc;
    const edge = addEdge(doc, 'loop', 'loop', 'consumes', 1);

    const result = validateGraph(edge.doc);
    expect(result.errorCount).toBe(1);
    expect(result.diagnostics[0]?.code).toBe('circular_dependency');
    expect(result.cycleNodeIds.has('loop')).toBe(true);
    expect(result.cycleEdgeIds.has(edge.edge.id)).toBe(true);
  });

  it('detects 2-node and 3-node mixed cycles without flagging feeder edges', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'bones', name: 'Bones' }).doc;
    doc = createNode(doc, 'item', { x: 200, y: 0 }, { id: 'a', name: 'A' }).doc;
    doc = createNode(doc, 'upgrade', { x: 400, y: 0 }, { id: 'b', name: 'B' }).doc;
    doc = createNode(doc, 'item', { x: 600, y: 0 }, { id: 'c', name: 'C' }).doc;
    const feeder = addEdge(doc, 'bones', 'a', 'consumes', 5);
    const e1 = addEdge(feeder.doc, 'a', 'b', 'consumes', 1);
    const e2 = addEdge(e1.doc, 'b', 'c', 'requires', 1);
    const e3 = addEdge(e2.doc, 'c', 'a', 'consumes', 1);

    const result = validateGraph(e3.doc);
    expect(result.errorCount).toBe(1);
    expect(result.cycleNodeIds).toEqual(new Set(['a', 'b', 'c']));
    expect(result.cycleEdgeIds).toEqual(new Set([e1.edge.id, e2.edge.id, e3.edge.id]));
    expect(result.cycleEdgeIds.has(feeder.edge.id)).toBe(false);
    expect(result.cycleNodeIds.has('bones')).toBe(false);
  });

  it('flags disconnected nodes, unused resources, and uncraftable items/upgrades', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'lonely', name: 'Lonely' }).doc;
    doc = createNode(doc, 'resource', { x: 0, y: 100 }, { id: 'bones', name: 'Bones' }).doc;
    doc = createNode(doc, 'resource', { x: 200, y: 100 }, { id: 'dead_end', name: 'Dead End' }).doc;
    doc = addEdge(doc, 'bones', 'dead_end', 'consumes', 1).doc;
    doc = createNode(doc, 'item', { x: 0, y: 200 }, { id: 'ghost_item', name: 'Ghost Item' }).doc;
    doc = createNode(doc, 'upgrade', { x: 200, y: 200 }, { id: 'end_charm', name: 'End Charm' }).doc;
    doc = addEdge(doc, 'ghost_item', 'end_charm', 'consumes', 1).doc;

    const result = validateGraph(doc);
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(3);

    const codes = new Set(result.diagnostics.map((d) => d.code));
    expect(codes).toEqual(
      new Set(['orphan_disconnected', 'orphan_unused_resource', 'orphan_uncraftable'])
    );
    expect(result.orphanNodeIds).toEqual(new Set(['lonely', 'dead_end', 'ghost_item']));
  });

  it('emits semantic warnings for consuming an Upgrade or unreachable minRank', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'bones', name: 'Bones' }).doc;
    doc = createNode(doc, 'upgrade', { x: 200, y: 0 }, { id: 'shield', name: 'Shield', maxRank: 2 }).doc;
    doc = createNode(doc, 'upgrade', { x: 400, y: 0 }, { id: 'aegis', name: 'Aegis', maxRank: 1 }).doc;
    doc = addEdge(doc, 'bones', 'shield', 'consumes', 10).doc;
    const consumesUpg = addEdge(doc, 'shield', 'aegis', 'consumes', 1);
    const badRank = addEdge(consumesUpg.doc, 'shield', 'aegis', 'requires', 4);

    const result = validateGraph(badRank.doc);
    expect(result.errorCount).toBe(0);
    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain('consumes_upgrade');
    expect(codes).toContain('unreachable_min_rank');
    expect(result.edgeDiagnostics.get(consumesUpg.edge.id)?.[0]?.code).toBe('consumes_upgrade');
    expect(result.edgeDiagnostics.get(badRank.edge.id)?.[0]?.code).toBe('unreachable_min_rank');
  });
});
