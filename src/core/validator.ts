import type { CraftNode, Diagnostic, GraphDocument, ValidationResult } from './types';

export function validateGraph(doc: GraphDocument): ValidationResult {
  const nodeMap = new Map<string, CraftNode>();
  const adj = new Map<string, string[]>();
  const inCount = new Map<string, number>();
  const outCount = new Map<string, number>();

  for (const node of doc.nodes) {
    nodeMap.set(node.id, node);
    adj.set(node.id, []);
    inCount.set(node.id, 0);
    outCount.set(node.id, 0);
  }

  const validEdges = doc.edges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target));
  for (const edge of validEdges) {
    adj.get(edge.source)!.push(edge.target);
    outCount.set(edge.source, (outCount.get(edge.source) ?? 0) + 1);
    inCount.set(edge.target, (inCount.get(edge.target) ?? 0) + 1);
  }

  // Tarjan's Strongly Connected Components
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string): void {
    indices.set(v, nextIndex);
    lowlink.set(v, nextIndex);
    nextIndex += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      while (stack.length > 0) {
        const w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
        if (w === v) break;
      }
      sccs.push(component);
    }
  }

  for (const node of doc.nodes) {
    if (!indices.has(node.id)) {
      strongConnect(node.id);
    }
  }

  const diagnostics: Diagnostic[] = [];
  const cycleNodeIds = new Set<string>();
  const cycleEdgeIds = new Set<string>();
  const orphanNodeIds = new Set<string>();
  const nodeDiagnostics = new Map<string, Diagnostic[]>();
  const edgeDiagnostics = new Map<string, Diagnostic[]>();

  function pushDiagnostic(diag: Diagnostic): void {
    diagnostics.push(diag);
    for (const nid of diag.nodeIds) {
      const list = nodeDiagnostics.get(nid) ?? [];
      list.push(diag);
      nodeDiagnostics.set(nid, list);
    }
    for (const eid of diag.edgeIds) {
      const list = edgeDiagnostics.get(eid) ?? [];
      list.push(diag);
      edgeDiagnostics.set(eid, list);
    }
  }

  const selfLoopNodes = new Set(
    validEdges.filter((e) => e.source === e.target).map((e) => e.source)
  );

  let cycleIdx = 0;
  for (const component of sccs) {
    const isSelfLoop = component.length === 1 && selfLoopNodes.has(component[0]!);
    if (component.length <= 1 && !isSelfLoop) continue;

    cycleIdx += 1;
    const compSet = new Set(component);
    const compEdges = validEdges
      .filter((e) => compSet.has(e.source) && compSet.has(e.target))
      .map((e) => e.id);

    for (const nid of component) cycleNodeIds.add(nid);
    for (const eid of compEdges) cycleEdgeIds.add(eid);

    const names = component.map((id) => nodeMap.get(id)?.name ?? id).join(' ↔ ');
    pushDiagnostic({
      id: `cycle_${cycleIdx}`,
      severity: 'error',
      code: 'circular_dependency',
      message: isSelfLoop
        ? `Circular self-dependency on "${nodeMap.get(component[0]!)?.name ?? component[0]}".`
        : `Circular recipe dependency: ${names}.`,
      nodeIds: [...component],
      edgeIds: compEdges,
    });
  }

  // Domain-aware orphan checks
  for (const node of doc.nodes) {
    const inc = inCount.get(node.id) ?? 0;
    const out = outCount.get(node.id) ?? 0;

    if (inc === 0 && out === 0) {
      orphanNodeIds.add(node.id);
      pushDiagnostic({
        id: `orphan_disc_${node.id}`,
        severity: 'warning',
        code: 'orphan_disconnected',
        message: `"${node.name}" is disconnected (no incoming or outgoing wires).`,
        nodeIds: [node.id],
        edgeIds: [],
      });
    } else if (node.type === 'resource' && out === 0 && inc >= 1) {
      orphanNodeIds.add(node.id);
      pushDiagnostic({
        id: `orphan_unused_${node.id}`,
        severity: 'warning',
        code: 'orphan_unused_resource',
        message: `Resource "${node.name}" is crafted but never used by any recipe.`,
        nodeIds: [node.id],
        edgeIds: [],
      });
    } else if ((node.type === 'item' || node.type === 'upgrade') && inc === 0 && out >= 1) {
      orphanNodeIds.add(node.id);
      pushDiagnostic({
        id: `orphan_uncraft_${node.id}`,
        severity: 'warning',
        code: 'orphan_uncraftable',
        message: `${node.type === 'upgrade' ? 'Upgrade' : 'Item'} "${node.name}" has no recipe inputs and cannot be crafted.`,
        nodeIds: [node.id],
        edgeIds: [],
      });
    }
  }

  // Semantic advisories
  for (const edge of validEdges) {
    const sourceNode = nodeMap.get(edge.source)!;
    const targetNode = nodeMap.get(edge.target)!;

    if (edge.kind === 'consumes' && sourceNode.type === 'upgrade') {
      pushDiagnostic({
        id: `sem_consume_upg_${edge.id}`,
        severity: 'warning',
        code: 'consumes_upgrade',
        message: `"${targetNode.name}" consumes permanent upgrade "${sourceNode.name}". Switch this wire to "Requires" instead.`,
        nodeIds: [edge.source, edge.target],
        edgeIds: [edge.id],
      });
    }

    if (edge.kind === 'requires' && sourceNode.type === 'upgrade' && edge.minRank > sourceNode.maxRank) {
      pushDiagnostic({
        id: `sem_unreachable_rank_${edge.id}`,
        severity: 'warning',
        code: 'unreachable_min_rank',
        message: `"${targetNode.name}" requires "${sourceNode.name}" Lv.${edge.minRank}, which exceeds its max rank (${sourceNode.maxRank}).`,
        nodeIds: [edge.source, edge.target],
        edgeIds: [edge.id],
      });
    }
  }

  diagnostics.sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === 'error' ? -1 : 1;
  });

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return {
    diagnostics,
    errorCount,
    warningCount,
    cycleNodeIds,
    cycleEdgeIds,
    orphanNodeIds,
    nodeDiagnostics,
    edgeDiagnostics,
  };
}
