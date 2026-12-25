import { computeScaledCost, computeStatsAtRank, sanitizePositiveInt } from './scaling';
import type {
  ActiveBuildItem,
  CraftBlockReason,
  CraftLogEntry,
  CraftNode,
  GraphDocument,
  RecipeEvaluation,
  RequirementStatus,
  SimulationState,
  ValidationResult,
} from './types';

let logSeq = 1;

function getOwnNum(record: Record<string, number>, key: string): number {
  if (!Object.hasOwn(record, key)) return 0;
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function setOwnNum(record: Record<string, number>, key: string, value: number): void {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function makeLogEntry(
  nodeId: string,
  nodeName: string,
  nodeType: CraftNode['type'],
  action: CraftLogEntry['action'],
  detail: string
): CraftLogEntry {
  logSeq += 1;
  return {
    id: `log_${Date.now().toString(36)}_${logSeq}`,
    timestamp: Date.now(),
    nodeId,
    nodeName,
    nodeType,
    action,
    detail,
  };
}

function appendLog(log: CraftLogEntry[], entry: CraftLogEntry): CraftLogEntry[] {
  return [entry, ...log].slice(0, 40);
}

export function createInitialSimulation(): SimulationState {
  return {
    inventory: {},
    unlockedRanks: {},
    log: [],
  };
}

export function sanitizeSimulationForGraph(
  sim: SimulationState,
  doc: GraphDocument
): SimulationState {
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));
  const inventory: Record<string, number> = {};
  const unlockedRanks: Record<string, number> = {};

  for (const [id, rawCount] of Object.entries(sim.inventory)) {
    if (!nodeMap.has(id)) continue;
    const count = Number.isFinite(rawCount) ? Math.max(0, Math.floor(rawCount)) : 0;
    if (count > 0) setOwnNum(inventory, id, count);
  }

  for (const [id, rawRank] of Object.entries(sim.unlockedRanks)) {
    const node = nodeMap.get(id);
    if (!node || node.type !== 'upgrade') continue;
    const maxRank = sanitizePositiveInt(node.maxRank, 1);
    const rank = Number.isFinite(rawRank) ? Math.max(0, Math.min(maxRank, Math.floor(rawRank))) : 0;
    if (rank > 0) setOwnNum(unlockedRanks, id, rank);
  }

  return {
    inventory,
    unlockedRanks,
    log: sim.log,
  };
}

export function gatherResource(
  sim: SimulationState,
  doc: GraphDocument,
  nodeId: string,
  multiplier = 1
): SimulationState {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node) return sim;
  const mult = sanitizePositiveInt(multiplier, 1);
  const delta = sanitizePositiveInt(node.dropAmount, 1) * mult;
  const current = getOwnNum(sim.inventory, nodeId);
  const nextInventory = { ...sim.inventory };
  setOwnNum(nextInventory, nodeId, current + delta);
  return {
    ...sim,
    inventory: nextInventory,
    log: appendLog(
      sim.log,
      makeLogEntry(node.id, node.name, node.type, 'gather', `+${delta} ${node.name}`)
    ),
  };
}

export function setInventoryCount(
  sim: SimulationState,
  nodeId: string,
  count: number
): SimulationState {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const nextInventory = { ...sim.inventory };
  if (safe === 0) {
    if (Object.hasOwn(nextInventory, nodeId)) {
      delete nextInventory[nodeId];
    }
  } else {
    setOwnNum(nextInventory, nodeId, safe);
  }
  return { ...sim, inventory: nextInventory };
}

export function simulateWave(sim: SimulationState, doc: GraphDocument): SimulationState {
  const resources = doc.nodes.filter((n) => n.type === 'resource');
  if (resources.length === 0) return sim;

  const inventory = { ...sim.inventory };
  const parts: string[] = [];
  for (const res of resources) {
    const amount = sanitizePositiveInt(res.dropAmount, 1);
    setOwnNum(inventory, res.id, getOwnNum(inventory, res.id) + amount);
    parts.push(`+${amount} ${res.name}`);
  }

  return {
    ...sim,
    inventory,
    log: appendLog(
      sim.log,
      makeLogEntry('wave', 'Wave Clear', 'resource', 'wave', parts.join(', '))
    ),
  };
}

export function evaluateRecipe(
  doc: GraphDocument,
  sim: SimulationState,
  validation: ValidationResult,
  nodeId: string
): RecipeEvaluation {
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));
  const node = nodeMap.get(nodeId);
  if (!node) {
    return {
      nodeId,
      canCraft: false,
      blockReason: 'not_found',
      blockMessage: 'Recipe node no longer exists.',
      currentRank: 0,
      nextRank: 1,
      maxRank: 1,
      outputQty: 1,
      requirements: [],
      currentStats: {},
      nextStats: {},
    };
  }

  const incoming = doc.edges.filter((e) => e.target === nodeId && nodeMap.has(e.source));
  const isUpgrade = node.type === 'upgrade';
  const maxRank = isUpgrade ? sanitizePositiveInt(node.maxRank, 1) : 1;
  const currentRank = isUpgrade
    ? Math.max(0, Math.min(maxRank, getOwnNum(sim.unlockedRanks, node.id)))
    : 0;
  const nextRank = isUpgrade ? Math.min(maxRank, currentRank + 1) : 1;
  const outputQty = isUpgrade ? 1 : sanitizePositiveInt(node.craftOutputQty, 1);

  const currentStats = isUpgrade
    ? currentRank > 0
      ? computeStatsAtRank(node.stats, currentRank)
      : {}
    : computeStatsAtRank(node.stats, 1);
  const nextStats = isUpgrade
    ? computeStatsAtRank(node.stats, nextRank)
    : computeStatsAtRank(node.stats, 1);

  const requirements: RequirementStatus[] = incoming.map((edge) => {
    const source = nodeMap.get(edge.source)!;
    if (edge.kind === 'consumes') {
      const required = isUpgrade
        ? computeScaledCost(edge.quantity, nextRank, node.costScaling)
        : sanitizePositiveInt(edge.quantity, 1);
      const have =
        source.type === 'upgrade'
          ? getOwnNum(sim.unlockedRanks, source.id)
          : getOwnNum(sim.inventory, source.id);
      return {
        edgeId: edge.id,
        sourceId: source.id,
        sourceName: source.name,
        sourceType: source.type,
        sourceGlyph: source.glyph,
        kind: 'consumes',
        required,
        have,
        met: have >= required,
      };
    }

    const required = sanitizePositiveInt(edge.minRank, 1);
    const have =
      source.type === 'upgrade'
        ? getOwnNum(sim.unlockedRanks, source.id)
        : getOwnNum(sim.inventory, source.id);
    const unreachable =
      source.type === 'upgrade' && required > sanitizePositiveInt(source.maxRank, 1);
    return {
      edgeId: edge.id,
      sourceId: source.id,
      sourceName: source.name,
      sourceType: source.type,
      sourceGlyph: source.glyph,
      kind: 'requires',
      required,
      have,
      met: !unreachable && have >= required,
      unreachable,
    };
  });

  if (node.type === 'resource' && incoming.length === 0) {
    return {
      nodeId,
      canCraft: false,
      blockReason: 'pure_resource',
      blockMessage: 'Enemy drop resource (use +Gather).',
      currentRank,
      nextRank,
      maxRank,
      outputQty,
      requirements,
      currentStats,
      nextStats,
    };
  }

  if (validation.cycleNodeIds.has(node.id)) {
    return {
      nodeId,
      canCraft: false,
      blockReason: 'in_cycle',
      blockMessage: 'Blocked by circular recipe dependency.',
      currentRank,
      nextRank,
      maxRank,
      outputQty,
      requirements,
      currentStats,
      nextStats,
    };
  }

  if (incoming.length === 0) {
    return {
      nodeId,
      canCraft: false,
      blockReason: 'no_inputs',
      blockMessage: 'Uncraftable: no incoming recipe inputs.',
      currentRank,
      nextRank,
      maxRank,
      outputQty,
      requirements,
      currentStats,
      nextStats,
    };
  }

  if (isUpgrade && currentRank >= maxRank) {
    return {
      nodeId,
      canCraft: false,
      blockReason: 'max_rank_reached',
      blockMessage: 'Max rank reached.',
      currentRank,
      nextRank: maxRank,
      maxRank,
      outputQty,
      requirements,
      currentStats,
      nextStats: currentStats,
    };
  }

  const missingPrereq = requirements.find((r) => r.kind === 'requires' && !r.met);
  if (missingPrereq) {
    return {
      nodeId,
      canCraft: false,
      blockReason: 'missing_prereq',
      blockMessage: missingPrereq.unreachable
        ? `Prerequisite "${missingPrereq.sourceName}" Lv.${missingPrereq.required} exceeds its max rank.`
        : `Requires ${missingPrereq.sourceName} Lv.${missingPrereq.required}.`,
      currentRank,
      nextRank,
      maxRank,
      outputQty,
      requirements,
      currentStats,
      nextStats,
    };
  }

  const neededBySource = new Map<string, number>();
  for (const r of requirements) {
    if (r.kind !== 'consumes') continue;
    neededBySource.set(r.sourceId, (neededBySource.get(r.sourceId) ?? 0) + r.required);
  }
  for (const [sourceId, needed] of neededBySource) {
    const source = nodeMap.get(sourceId)!;
    const have =
      source.type === 'upgrade'
        ? getOwnNum(sim.unlockedRanks, sourceId)
        : getOwnNum(sim.inventory, sourceId);
    if (have < needed) {
      return {
        nodeId,
        canCraft: false,
        blockReason: 'insufficient_ingredients',
        blockMessage: `Not enough ${source.name} (${have}/${needed}).`,
        currentRank,
        nextRank,
        maxRank,
        outputQty,
        requirements,
        currentStats,
        nextStats,
      };
    }
  }

  return {
    nodeId,
    canCraft: true,
    currentRank,
    nextRank,
    maxRank,
    outputQty,
    requirements,
    currentStats,
    nextStats,
  };
}

export function craftNode(
  doc: GraphDocument,
  sim: SimulationState,
  validation: ValidationResult,
  nodeId: string
): {
  sim: SimulationState;
  crafted: boolean;
  reason?: CraftBlockReason;
  logEntry?: CraftLogEntry;
} {
  const evaluation = evaluateRecipe(doc, sim, validation, nodeId);
  if (!evaluation.canCraft) {
    return { sim, crafted: false, reason: evaluation.blockReason };
  }

  const node = doc.nodes.find((n) => n.id === nodeId);
  if (!node) {
    return { sim, crafted: false, reason: 'not_found' };
  }

  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));
  const inventory = { ...sim.inventory };
  const unlockedRanks = { ...sim.unlockedRanks };

  for (const req of evaluation.requirements) {
    if (req.kind !== 'consumes') continue;
    const src = nodeMap.get(req.sourceId);
    if (!src) continue;
    if (src.type === 'upgrade') {
      const nextVal = Math.max(0, getOwnNum(unlockedRanks, src.id) - req.required);
      if (nextVal === 0) {
        if (Object.hasOwn(unlockedRanks, src.id)) delete unlockedRanks[src.id];
      } else {
        setOwnNum(unlockedRanks, src.id, nextVal);
      }
    } else {
      const nextVal = Math.max(0, getOwnNum(inventory, src.id) - req.required);
      if (nextVal === 0) {
        if (Object.hasOwn(inventory, src.id)) delete inventory[src.id];
      } else {
        setOwnNum(inventory, src.id, nextVal);
      }
    }
  }

  let logEntry: CraftLogEntry;
  if (node.type === 'upgrade') {
    setOwnNum(unlockedRanks, node.id, evaluation.nextRank);
    logEntry = makeLogEntry(
      node.id,
      node.name,
      node.type,
      'upgrade',
      `Upgraded ${node.name} to Lv.${evaluation.nextRank}/${evaluation.maxRank}`
    );
  } else {
    setOwnNum(inventory, node.id, getOwnNum(inventory, node.id) + evaluation.outputQty);
    logEntry = makeLogEntry(
      node.id,
      node.name,
      node.type,
      'craft',
      `Crafted ${evaluation.outputQty}× ${node.name}`
    );
  }

  return {
    sim: {
      inventory,
      unlockedRanks,
      log: appendLog(sim.log, logEntry),
    },
    crafted: true,
    logEntry,
  };
}

export function getActiveBuildSummary(
  doc: GraphDocument,
  sim: SimulationState
): ActiveBuildItem[] {
  const items: ActiveBuildItem[] = [];
  for (const node of doc.nodes) {
    if (node.type !== 'upgrade') continue;
    const maxRank = sanitizePositiveInt(node.maxRank, 1);
    const rank = Math.max(0, Math.min(maxRank, getOwnNum(sim.unlockedRanks, node.id)));
    if (rank <= 0) continue;
    items.push({
      node,
      rank,
      maxRank,
      stats: computeStatsAtRank(node.stats, rank),
    });
  }
  return items;
}
