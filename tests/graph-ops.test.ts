import { describe, expect, it } from 'vitest';
import {
  addEdge,
  autoLayoutGraph,
  createNode,
  deleteEdge,
  deleteNodes,
  duplicateNode,
  generateUniqueId,
  renameNodeId,
  slugifyId,
  updateEdge,
  updateNode,
} from '../src/core/graph-ops';
import type { GraphDocument } from '../src/core/types';

function emptyDoc(): GraphDocument {
  return {
    meta: { name: 'Test', description: '' },
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

describe('ID utilities', () => {
  it('slugifies names to snake_case, falls back to node, and suffixes reserved prototype keys', () => {
    expect(slugifyId('Cooldown Shield!')).toBe('cooldown_shield');
    expect(slugifyId('  Soul  --  Shards  ')).toBe('soul_shards');
    expect(slugifyId('!!!')).toBe('node');
    expect(slugifyId('Constructor')).toBe('constructor_node');
    expect(slugifyId('__proto__')).toBe('proto');
    expect(slugifyId('toString')).toBe('tostring_node');
    expect(slugifyId('prototype')).toBe('prototype_node');
  });

  it('generates unique IDs with numeric suffix', () => {
    expect(generateUniqueId('bones', ['bones', 'bones_2'])).toBe('bones_3');
    expect(generateUniqueId('Bone Charm', ['other'])).toBe('bone_charm');
  });
});

describe('node CRUD', () => {
  it('creates nodes with sensible defaults per type', () => {
    let doc = emptyDoc();
    const r = createNode(doc, 'resource', { x: 10, y: 20 });
    doc = r.doc;
    expect(r.node.type).toBe('resource');
    expect(r.node.dropAmount).toBe(10);
    expect(r.node.category).toBe('drop');
    expect(r.node.glyph).toBe('🦴');

    const i = createNode(doc, 'item', { x: 30, y: 40 });
    doc = i.doc;
    expect(i.node.craftOutputQty).toBe(1);
    expect(i.node.category).toBe('material');
    expect(i.node.glyph).toBe('⚒');

    const u = createNode(doc, 'upgrade', { x: 50, y: 60 });
    expect(u.node.maxRank).toBe(3);
    expect(u.node.costScaling).toEqual({ mode: 'linear', factor: 0.5 });
    expect(u.node.category).toBe('charm');
    expect(u.node.glyph).toBe('✦');
  });

  it('renames node ID, updates all connected edges, and rejects collisions or empties', () => {
    let doc = emptyDoc();
    const a = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'bones', name: 'Bones' });
    const b = createNode(a.doc, 'upgrade', { x: 200, y: 0 }, { id: 'shield', name: 'Shield' });
    const e = addEdge(b.doc, 'bones', 'shield', 'consumes', 20);
    doc = e.doc;

    const collision = renameNodeId(doc, 'bones', 'shield');
    expect(collision.error).toBeTruthy();
    expect(collision.doc).toBe(doc);

    const empty = renameNodeId(doc, 'bones', '   ');
    expect(empty.error).toBeTruthy();
    expect(empty.doc).toBe(doc);

    const renamed = renameNodeId(doc, 'bones', 'Skeleton Bones!');
    expect(renamed.error).toBeUndefined();
    expect(renamed.newId).toBe('skeleton_bones');
    expect(renamed.doc.nodes.map((n) => n.id)).toEqual(['skeleton_bones', 'shield']);
    expect(renamed.doc.edges[0]?.source).toBe('skeleton_bones');
    expect(renamed.doc.edges[0]?.target).toBe('shield');
  });

  it('clamps numeric node fields and preserves valid data on type conversion', () => {
    let doc = emptyDoc();
    const u = createNode(doc, 'upgrade', { x: 0, y: 0 }, {
      id: 'charm',
      name: 'Charm',
      description: 'Permanent charm',
      tags: ['defensive'],
      stats: [{ key: 'armor', value: 2, perRank: 1 }],
    });
    doc = updateNode(u.doc, 'charm', {
      type: 'item',
      maxRank: 0,
      dropAmount: -4,
      craftOutputQty: 0,
    });
    const node = doc.nodes[0]!;
    expect(node.type).toBe('item');
    expect(node.maxRank).toBe(1);
    expect(node.dropAmount).toBe(1);
    expect(node.craftOutputQty).toBe(1);
    expect(node.description).toBe('Permanent charm');
    expect(node.tags).toEqual(['defensive']);
    expect(node.stats).toEqual([{ key: 'armor', value: 2, perRank: 1 }]);
  });

  it('duplicates a node with unique ID and offset position', () => {
    let doc = emptyDoc();
    const u = createNode(doc, 'upgrade', { x: 100, y: 100 }, { id: 'bone_charm', name: 'Bone Charm' });
    const dup = duplicateNode(u.doc, 'bone_charm');
    expect(dup.node).toBeDefined();
    expect(dup.node?.id).not.toBe('bone_charm');
    expect(dup.node?.position).toEqual({ x: 140, y: 140 });
    expect(dup.doc.nodes).toHaveLength(2);
  });

  it('deletes nodes and every incident edge', () => {
    let doc = emptyDoc();
    const a = createNode(doc, 'resource', { x: 0, y: 0 }, { id: 'a' });
    const b = createNode(a.doc, 'item', { x: 100, y: 0 }, { id: 'b' });
    const c = createNode(b.doc, 'upgrade', { x: 200, y: 0 }, { id: 'c' });
    doc = addEdge(c.doc, 'a', 'b', 'consumes', 2).doc;
    doc = addEdge(doc, 'b', 'c', 'consumes', 1).doc;

    const next = deleteNodes(doc, ['b']);
    expect(next.nodes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(next.edges).toHaveLength(0);
  });
});

describe('edge CRUD', () => {
  it('allows self-loops, guards duplicate (source, target, kind), and allows distinct kinds', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'item', { x: 0, y: 0 }, { id: 'a' }).doc;
    doc = createNode(doc, 'upgrade', { x: 100, y: 0 }, { id: 'b' }).doc;

    const selfLoop = addEdge(doc, 'a', 'a', 'consumes', 1);
    expect(selfLoop.duplicate).toBe(false);
    expect(selfLoop.doc.edges).toHaveLength(1);

    const first = addEdge(selfLoop.doc, 'a', 'b', 'consumes', 5);
    const dup = addEdge(first.doc, 'a', 'b', 'consumes', 99);
    expect(dup.duplicate).toBe(true);
    expect(dup.edge.id).toBe(first.edge.id);
    expect(dup.doc.edges).toHaveLength(2);

    const req = addEdge(dup.doc, 'a', 'b', 'requires', 2);
    expect(req.duplicate).toBe(false);
    expect(req.doc.edges).toHaveLength(3);

    const conflict = updateEdge(req.doc, first.edge.id, { kind: 'requires' });
    expect(conflict.error).toBeTruthy();

    const clamped = updateEdge(req.doc, first.edge.id, { quantity: -3, minRank: 0 });
    expect(clamped.error).toBeUndefined();
    const updatedEdge = clamped.doc.edges.find((e) => e.id === first.edge.id);
    expect(updatedEdge?.quantity).toBe(1);
    expect(updatedEdge?.minRank).toBe(1);

    const removed = deleteEdge(clamped.doc, selfLoop.edge.id);
    expect(removed.edges).toHaveLength(2);
  });
});

describe('autoLayoutGraph', () => {
  it('layers dependencies left-to-right and terminates cleanly on cycles', () => {
    let doc = emptyDoc();
    doc = createNode(doc, 'resource', { x: 500, y: 500 }, { id: 'bones' }).doc;
    doc = createNode(doc, 'item', { x: 0, y: 0 }, { id: 'bone_dust' }).doc;
    doc = createNode(doc, 'upgrade', { x: 0, y: 0 }, { id: 'cooldown_shield' }).doc;
    doc = addEdge(doc, 'bones', 'bone_dust', 'consumes', 5).doc;
    doc = addEdge(doc, 'bone_dust', 'cooldown_shield', 'consumes', 2).doc;

    const laidOut = autoLayoutGraph(doc);
    const byId = new Map(laidOut.nodes.map((n) => [n.id, n]));
    expect(byId.get('bones')!.position.x).toBeLessThan(byId.get('bone_dust')!.position.x);
    expect(byId.get('bone_dust')!.position.x).toBeLessThan(byId.get('cooldown_shield')!.position.x);

    // Cycle termination check
    const cyclic = addEdge(laidOut, 'cooldown_shield', 'bones', 'requires', 1).doc;
    const cyclicOut = autoLayoutGraph(cyclic);
    for (const node of cyclicOut.nodes) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
  });
});
