import type { CostScaling, CraftEdge, CraftNode, RankTableRow, StatDef } from './types';

function roundFloat(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function sanitizePositiveInt(value: number, fallback = 1): number {
  const safeFallback = Number.isFinite(fallback) && fallback >= 1 ? Math.round(fallback) : 1;
  if (!Number.isFinite(value)) return safeFallback;
  return Math.max(1, Math.round(value));
}

export function computeScaledCost(baseQty: number, rank: number, scaling: CostScaling): number {
  const base = sanitizePositiveInt(baseQty, 1);
  const r = sanitizePositiveInt(rank, 1);
  const rawFactor = scaling.factor;
  const factor = Number.isFinite(rawFactor) ? Math.max(0, rawFactor) : 1;

  let raw = base;
  switch (scaling.mode) {
    case 'flat':
      raw = base;
      break;
    case 'linear':
      raw = base * (1 + factor * (r - 1));
      break;
    case 'multiplier':
      raw = base * Math.pow(factor, r - 1);
      break;
    case 'custom': {
      const candidate = scaling.customMultipliers?.[r - 1];
      const mult =
        candidate !== undefined && Number.isFinite(candidate) ? candidate : 1;
      raw = base * mult;
      break;
    }
  }

  if (!Number.isFinite(raw)) return base;
  return Math.max(1, Math.round(raw));
}

const RESERVED_STAT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function computeStatsAtRank(
  stats: StatDef[],
  rank: number
): Record<string, number | string | boolean> {
  const r = sanitizePositiveInt(rank, 1);
  const result: Record<string, number | string | boolean> = {};

  for (const stat of stats) {
    const key = stat.key.trim();
    if (!key || RESERVED_STAT_KEYS.has(key)) continue;
    if (typeof stat.value === 'number') {
      const base = Number.isFinite(stat.value) ? stat.value : 0;
      const perRank =
        stat.perRank !== undefined && Number.isFinite(stat.perRank) ? stat.perRank : 0;
      result[key] = roundFloat(base + perRank * (r - 1));
    } else {
      result[key] = stat.value;
    }
  }

  return result;
}

export function computeRankTable(node: CraftNode, incomingEdges: CraftEdge[]): RankTableRow[] {
  const maxRank = node.type === 'upgrade' ? sanitizePositiveInt(node.maxRank, 1) : 1;
  const rows: RankTableRow[] = [];

  for (let rank = 1; rank <= maxRank; rank++) {
    const consumes: Record<string, number> = {};
    const requires: Record<string, number> = {};

    for (const edge of incomingEdges) {
      if (edge.target !== node.id) continue;
      if (edge.kind === 'consumes') {
        const qty =
          node.type === 'upgrade'
            ? computeScaledCost(edge.quantity, rank, node.costScaling)
            : sanitizePositiveInt(edge.quantity, 1);
        const prev = Object.hasOwn(consumes, edge.source) ? consumes[edge.source]! : 0;
        Object.defineProperty(consumes, edge.source, {
          value: prev + qty,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      } else {
        const minReq = sanitizePositiveInt(edge.minRank, 1);
        const prev = Object.hasOwn(requires, edge.source) ? requires[edge.source]! : 0;
        Object.defineProperty(requires, edge.source, {
          value: Math.max(prev, minReq),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }

    rows.push({
      rank,
      consumes,
      requires,
      stats: computeStatsAtRank(node.stats, rank),
    });
  }

  return rows;
}
