import { sanitizePositiveInt } from './scaling';
import type {
  CostScaling,
  CraftEdge,
  CraftNode,
  EdgeKind,
  GraphDocument,
  NodeType,
  Position,
} from './types';

let edgeSeq = 1;

export const RESERVED_NODE_IDS = new Set([
  'constructor',
  'prototype',
  '__proto__',
  'tostring',
  'valueof',
  'hasownproperty',
]);

export function slugifyId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!slug) return 'node';
  return RESERVED_NODE_IDS.has(slug) ? `${slug}_node` : slug;
}

export function generateUniqueId(base: string, existingIds: Iterable<string>): string {
  const existing = new Set(existingIds);
  const slug = slugifyId(base);
  if (!existing.has(slug)) return slug;
  let counter = 2;
  while (existing.has(`${slug}_${counter}`)) {
    counter += 1;
  }
  return `${slug}_${counter}`;
}

export function defaultNodeConfig(type: NodeType): {
  name: string;
  category: string;
  glyph: string;
  dropAmount: number;
  craftOutputQty: number;
  maxRank: number;
  costScaling: CostScaling;
} {
  switch (type) {
    case 'resource':
      return {
        name: 'New Resource',
        category: 'drop',
        glyph: '🦴',
        dropAmount: 10,
        craftOutputQty: 1,
        maxRank: 1,
        costScaling: { mode: 'flat', factor: 1 },
      };
    case 'item':
      return {
        name: 'New Item',
        category: 'material',
        glyph: '⚒',
        dropAmount: 1,
        craftOutputQty: 1,
        maxRank: 1,
        costScaling: { mode: 'flat', factor: 1 },
      };
    case 'upgrade':
      return {
        name: 'New Upgrade',
        category: 'charm',
        glyph: '✦',
        dropAmount: 1,
        craftOutputQty: 1,
        maxRank: 3,
        costScaling: { mode: 'linear', factor: 0.5 },
      };
  }
}

export function createEdgeId(): string {
  edgeSeq += 1;
  return `edge_${Date.now().toString(36)}_${edgeSeq}`;
}

function sanitizeScaling(scaling: CostScaling): CostScaling {
  const factor = Number.isFinite(scaling.factor) ? Math.max(0, scaling.factor) : 0;
  const customMultipliers = scaling.customMultipliers?.map((m) =>
    Number.isFinite(m) && m > 0 ? m : 1
  );
  return customMultipliers
    ? { mode: scaling.mode, factor, customMultipliers }
    : { mode: scaling.mode, factor };
}

export function createNode(
  doc: GraphDocument,
  type: NodeType,
  position: Position,
  partial?: Partial<CraftNode>
): { doc: GraphDocument; node: CraftNode } {
  const defaults = defaultNodeConfig(type);
  const name = partial?.name?.trim() || defaults.name;
  const existingIds = doc.nodes.map((n) => n.id);
  const desiredBase = partial?.id ? partial.id : name;
  const id = generateUniqueId(desiredBase, existingIds);

  const node: CraftNode = {
    id,
    type,
    name,
    description: partial?.description ?? '',
    category: partial?.category ?? defaults.category,
    tags: partial?.tags ? [...partial.tags] : [],
    icon: partial?.icon ?? '',
    glyph: partial?.glyph ?? defaults.glyph,
    stats: partial?.stats ? partial.stats.map((s) => ({ ...s })) : [],
    dropAmount: sanitizePositiveInt(partial?.dropAmount ?? defaults.dropAmount, 1),
    craftOutputQty: sanitizePositiveInt(partial?.craftOutputQty ?? defaults.craftOutputQty, 1),
    maxRank: sanitizePositiveInt(partial?.maxRank ?? defaults.maxRank, 1),
    costScaling: sanitizeScaling(partial?.costScaling ?? defaults.costScaling),
    position: {
      x: Number.isFinite(position.x) ? Math.round(position.x) : 0,
      y: Number.isFinite(position.y) ? Math.round(position.y) : 0,
    },
  };

  return {
    doc: { ...doc, nodes: [...doc.nodes, node] },
    node,
  };
}

export function updateNode(
  doc: GraphDocument,
  id: string,
  patch: Partial<Omit<CraftNode, 'id'>>
): GraphDocument {
  let changed = false;
  const nodes = doc.nodes.map((node) => {
    if (node.id !== id) return node;
    changed = true;
    const nextType = patch.type ?? node.type;
    const nextMaxRank = sanitizePositiveInt(patch.maxRank ?? node.maxRank, 1);
    return {
      ...node,
      ...patch,
      type: nextType,
      tags: patch.tags ? [...patch.tags] : node.tags,
      stats: patch.stats ? patch.stats.map((s) => ({ ...s })) : node.stats,
      dropAmount: sanitizePositiveInt(patch.dropAmount ?? node.dropAmount, 1),
      craftOutputQty: sanitizePositiveInt(patch.craftOutputQty ?? node.craftOutputQty, 1),
      maxRank: nextMaxRank,
      costScaling: sanitizeScaling(patch.costScaling ?? node.costScaling),
      position: patch.position
        ? {
            x: Number.isFinite(patch.position.x) ? Math.round(patch.position.x) : node.position.x,
            y: Number.isFinite(patch.position.y) ? Math.round(patch.position.y) : node.position.y,
          }
        : node.position,
    };
  });
  return changed ? { ...doc, nodes } : doc;
}

export function renameNodeId(
  doc: GraphDocument,
  oldId: string,
  rawNewId: string
): { doc: GraphDocument; newId: string; error?: string } {
  const existing = doc.nodes.find((n) => n.id === oldId);
  if (!existing) {
    return { doc, newId: oldId, error: `Node "${oldId}" not found.` };
  }

  const trimmed = rawNewId.trim();
  if (!trimmed) {
    return { doc, newId: oldId, error: 'ID cannot be empty.' };
  }

  const newId = slugifyId(trimmed);
  if (!/[a-z0-9]/.test(trimmed.toLowerCase())) {
    return { doc, newId: oldId, error: 'ID must contain letters or numbers.' };
  }

  if (newId === oldId) {
    return { doc, newId: oldId };
  }

  if (doc.nodes.some((n) => n.id === newId)) {
    return { doc, newId: oldId, error: `ID "${newId}" is already in use.` };
  }

  const nodes = doc.nodes.map((n) => (n.id === oldId ? { ...n, id: newId } : n));
  const edges = doc.edges.map((e) => {
    const src = e.source === oldId ? newId : e.source;
    const tgt = e.target === oldId ? newId : e.target;
    if (src === e.source && tgt === e.target) return e;
    return { ...e, source: src, target: tgt };
  });

  return { doc: { ...doc, nodes, edges }, newId };
}

export function deleteNodes(doc: GraphDocument, ids: string[]): GraphDocument {
  if (ids.length === 0) return doc;
  const idSet = new Set(ids);
  const nodes = doc.nodes.filter((n) => !idSet.has(n.id));
  if (nodes.length === doc.nodes.length) return doc;
  const edges = doc.edges.filter((e) => !idSet.has(e.source) && !idSet.has(e.target));
  return { ...doc, nodes, edges };
}

export function duplicateNode(
  doc: GraphDocument,
  id: string
): { doc: GraphDocument; node?: CraftNode } {
  const source = doc.nodes.find((n) => n.id === id);
  if (!source) return { doc };
  const result = createNode(
    doc,
    source.type,
    { x: source.position.x + 40, y: source.position.y + 40 },
    {
      ...source,
      id: `${source.id}_copy`,
      name: `${source.name} Copy`,
      tags: [...source.tags],
      stats: source.stats.map((s) => ({ ...s })),
      costScaling: {
        ...source.costScaling,
        customMultipliers: source.costScaling.customMultipliers
          ? [...source.costScaling.customMultipliers]
          : undefined,
      },
    }
  );
  return result;
}

export function addEdge(
  doc: GraphDocument,
  source: string,
  target: string,
  kind: EdgeKind,
  value = 1
): { doc: GraphDocument; edge: CraftEdge; duplicate: boolean } {
  const existing = doc.edges.find(
    (e) => e.source === source && e.target === target && e.kind === kind
  );
  if (existing) {
    return { doc, edge: existing, duplicate: true };
  }

  const safeValue = sanitizePositiveInt(value, 1);
  const edge: CraftEdge = {
    id: createEdgeId(),
    source,
    target,
    kind,
    quantity: kind === 'consumes' ? safeValue : 1,
    minRank: kind === 'requires' ? safeValue : 1,
  };

  return {
    doc: { ...doc, edges: [...doc.edges, edge] },
    edge,
    duplicate: false,
  };
}

export function updateEdge(
  doc: GraphDocument,
  edgeId: string,
  patch: Partial<Pick<CraftEdge, 'kind' | 'quantity' | 'minRank'>>
): { doc: GraphDocument; error?: string } {
  const current = doc.edges.find((e) => e.id === edgeId);
  if (!current) {
    return { doc, error: `Wire "${edgeId}" not found.` };
  }

  const nextKind = patch.kind ?? current.kind;
  if (nextKind !== current.kind) {
    const conflict = doc.edges.some(
      (e) =>
        e.id !== edgeId &&
        e.source === current.source &&
        e.target === current.target &&
        e.kind === nextKind
    );
    if (conflict) {
      return {
        doc,
        error: `A "${nextKind}" wire already connects these two nodes.`,
      };
    }
  }

  const edges = doc.edges.map((e) => {
    if (e.id !== edgeId) return e;
    return {
      ...e,
      kind: nextKind,
      quantity: sanitizePositiveInt(patch.quantity ?? e.quantity, 1),
      minRank: sanitizePositiveInt(patch.minRank ?? e.minRank, 1),
    };
  });

  return { doc: { ...doc, edges } };
}

export function deleteEdge(doc: GraphDocument, edgeId: string): GraphDocument {
  const edges = doc.edges.filter((e) => e.id !== edgeId);
  if (edges.length === doc.edges.length) return doc;
  return { ...doc, edges };
}

export function autoLayoutGraph(doc: GraphDocument): GraphDocument {
  if (doc.nodes.length === 0) return doc;

  const nodeIds = new Set(doc.nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();

  for (const n of doc.nodes) {
    inDegree.set(n.id, 0);
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }

  for (const e of doc.edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) continue;
    outgoing.get(e.source)!.push(e.target);
    incoming.get(e.target)!.push(e.source);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Kahn topological layering with cycle-breaking fallback
  const layer = new Map<string, number>();
  const queue: string[] = [];
  for (const n of doc.nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
      layer.set(n.id, 0);
    }
  }

  const visited = new Set<string>();
  while (visited.size < doc.nodes.length) {
    if (queue.length === 0) {
      // Pick the unvisited node with the smallest remaining in-degree (prefer resources first)
      const candidates = doc.nodes
        .filter((n) => !visited.has(n.id))
        .sort((a, b) => {
          const degDiff = (inDegree.get(a.id) ?? 0) - (inDegree.get(b.id) ?? 0);
          if (degDiff !== 0) return degDiff;
          return typeOrder(a.type) - typeOrder(b.type);
        });
      const pick = candidates[0]!;
      const maxParentLayer = (incoming.get(pick.id) ?? []).reduce(
        (max, src) => (visited.has(src) ? Math.max(max, layer.get(src) ?? 0) : max),
        -1
      );
      layer.set(pick.id, maxParentLayer + 1);
      queue.push(pick.id);
    }

    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    const curLayer = layer.get(current) ?? 0;

    for (const next of outgoing.get(current) ?? []) {
      if (!visited.has(next)) {
        const nextLayer = Math.max(layer.get(next) ?? 0, curLayer + 1);
        layer.set(next, nextLayer);
        const rem = (inDegree.get(next) ?? 1) - 1;
        inDegree.set(next, rem);
        if (rem <= 0) {
          queue.push(next);
        }
      }
    }
  }

  const columns = new Map<number, CraftNode[]>();
  for (const n of doc.nodes) {
    const col = layer.get(n.id) ?? 0;
    const list = columns.get(col) ?? [];
    list.push(n);
    columns.set(col, list);
  }

  const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
  const posMap = new Map<string, Position>();
  const DX = 310;
  const DY = 172;
  const ORIGIN_X = 80;
  const ORIGIN_Y = 90;

  let maxColLen = 1;
  for (const col of colKeys) {
    const items = columns.get(col) ?? [];
    if (items.length > maxColLen) maxColLen = items.length;
  }

  for (const col of colKeys) {
    const items = columns.get(col) ?? [];
    items.sort((a, b) => {
      const td = typeOrder(a.type) - typeOrder(b.type);
      if (td !== 0) return td;
      return a.name.localeCompare(b.name);
    });
    const yOffset = ((maxColLen - items.length) * DY) / 2;
    items.forEach((node, idx) => {
      posMap.set(node.id, {
        x: Math.round(ORIGIN_X + col * DX),
        y: Math.round(ORIGIN_Y + yOffset + idx * DY),
      });
    });
  }

  return {
    ...doc,
    nodes: doc.nodes.map((n) => ({
      ...n,
      position: posMap.get(n.id) ?? n.position,
    })),
  };
}

function typeOrder(type: NodeType): number {
  switch (type) {
    case 'resource':
      return 0;
    case 'item':
      return 1;
    case 'upgrade':
      return 2;
  }
}
