import { describe, expect, it } from 'vitest';
import {
  computeRankTable,
  computeScaledCost,
  computeStatsAtRank,
  sanitizePositiveInt,
} from '../src/core/scaling';
import type { CraftEdge, CraftNode } from '../src/core/types';

describe('sanitizePositiveInt', () => {
  it('rounds valid positive numbers and enforces integer >= 1', () => {
    expect(sanitizePositiveInt(10)).toBe(10);
    expect(sanitizePositiveInt(2.6)).toBe(3);
    expect(sanitizePositiveInt(0)).toBe(1);
    expect(sanitizePositiveInt(-12)).toBe(1);
    expect(sanitizePositiveInt(Number.NaN, 5)).toBe(5);
    expect(sanitizePositiveInt(Number.POSITIVE_INFINITY, 3)).toBe(3);
    expect(sanitizePositiveInt(0, 0)).toBe(1);
  });
});

describe('computeScaledCost', () => {
  it('keeps flat costs constant across ranks', () => {
    const scaling = { mode: 'flat' as const, factor: 2 };
    expect(computeScaledCost(20, 1, scaling)).toBe(20);
    expect(computeScaledCost(20, 2, scaling)).toBe(20);
    expect(computeScaledCost(20, 3, scaling)).toBe(20);
  });

  it('scales linearly with factor 0.5', () => {
    const scaling = { mode: 'linear' as const, factor: 0.5 };
    expect(computeScaledCost(20, 1, scaling)).toBe(20);
    expect(computeScaledCost(20, 2, scaling)).toBe(30);
    expect(computeScaledCost(20, 3, scaling)).toBe(40);
  });

  it('scales exponentially with multiplier mode', () => {
    const scaling = { mode: 'multiplier' as const, factor: 1.5 };
    expect(computeScaledCost(20, 1, scaling)).toBe(20);
    expect(computeScaledCost(20, 2, scaling)).toBe(30);
    expect(computeScaledCost(20, 3, scaling)).toBe(45);
  });

  it('uses custom multipliers with fallback to 1 for missing ranks', () => {
    const scaling = {
      mode: 'custom' as const,
      factor: 1,
      customMultipliers: [1, 2.5, 5],
    };
    expect(computeScaledCost(10, 1, scaling)).toBe(10);
    expect(computeScaledCost(10, 2, scaling)).toBe(25);
    expect(computeScaledCost(10, 3, scaling)).toBe(50);
    expect(computeScaledCost(10, 4, scaling)).toBe(10);
  });

  it('sanitizes invalid, negative, zero, NaN, and Infinite inputs safely', () => {
    expect(computeScaledCost(0, 2, { mode: 'linear', factor: 0.5 })).toBeGreaterThanOrEqual(1);
    expect(computeScaledCost(-10, -3, { mode: 'linear', factor: -5 })).toBe(1);
    expect(computeScaledCost(Number.NaN, 2, { mode: 'multiplier', factor: Number.NaN })).toBe(1);
    expect(
      computeScaledCost(10, 2, { mode: 'multiplier', factor: Number.POSITIVE_INFINITY })
    ).toBe(10);
    expect(
      computeScaledCost(10, 1, { mode: 'custom', factor: 1, customMultipliers: [-2, Number.NaN] })
    ).toBe(1);
    expect(
      computeScaledCost(10, 2, { mode: 'custom', factor: 1, customMultipliers: [-2, Number.NaN] })
    ).toBe(10);
  });
});

describe('computeStatsAtRank', () => {
  it('computes numeric per-rank deltas, preserves booleans/strings, and avoids float drift', () => {
    const stats = [
      { key: 'cooldown_sec', value: 12, perRank: -2, unit: 's' },
      { key: 'shield_charges', value: 1, perRank: 0 },
      { key: 'damage_mult', value: 0.1, perRank: 0.2 },
      { key: 'blocks_projectiles', value: true },
      { key: 'element', value: 'bone' },
    ];

    expect(computeStatsAtRank(stats, 1)).toEqual({
      cooldown_sec: 12,
      shield_charges: 1,
      damage_mult: 0.1,
      blocks_projectiles: true,
      element: 'bone',
    });

    expect(computeStatsAtRank(stats, 2)).toEqual({
      cooldown_sec: 10,
      shield_charges: 1,
      damage_mult: 0.3,
      blocks_projectiles: true,
      element: 'bone',
    });

    expect(computeStatsAtRank(stats, 3)).toEqual({
      cooldown_sec: 8,
      shield_charges: 1,
      damage_mult: 0.5,
      blocks_projectiles: true,
      element: 'bone',
    });
  });

  it('sanitizes non-finite numeric stat values to 0', () => {
    const stats = [{ key: 'broken', value: Number.NaN, perRank: Number.POSITIVE_INFINITY }];
    expect(computeStatsAtRank(stats, 3)).toEqual({ broken: 0 });
  });
});

describe('computeRankTable', () => {
  it('returns maxRank entries with scaled consumes, fixed requires, and resolved stats', () => {
    const node: CraftNode = {
      id: 'cooldown_shield',
      type: 'upgrade',
      name: 'Cooldown Shield',
      description: 'Blocks a hit on cooldown.',
      category: 'charm',
      tags: ['defensive'],
      icon: 'res://assets/icons/cooldown_shield.png',
      glyph: '🛡',
      stats: [{ key: 'cooldown_sec', value: 12, perRank: -2, unit: 's' }],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 3,
      costScaling: { mode: 'linear', factor: 0.5 },
      position: { x: 0, y: 0 },
    };

    const incoming: CraftEdge[] = [
      { id: 'e1', source: 'bones', target: 'cooldown_shield', kind: 'consumes', quantity: 20, minRank: 1 },
      { id: 'e2', source: 'bone_charm', target: 'cooldown_shield', kind: 'requires', quantity: 1, minRank: 1 },
    ];

    expect(computeRankTable(node, incoming)).toEqual([
      { rank: 1, consumes: { bones: 20 }, requires: { bone_charm: 1 }, stats: { cooldown_sec: 12 } },
      { rank: 2, consumes: { bones: 30 }, requires: { bone_charm: 1 }, stats: { cooldown_sec: 10 } },
      { rank: 3, consumes: { bones: 40 }, requires: { bone_charm: 1 }, stats: { cooldown_sec: 8 } },
    ]);
  });

  it('ignores reserved prototype keys in computeStatsAtRank', () => {
    const stats = [
      { key: '__proto__', value: 99 },
      { key: 'constructor', value: 'bad' },
      { key: 'prototype', value: true },
      { key: 'armor', value: 2 },
    ];
    const out = computeStatsAtRank(stats, 1);
    expect(Object.keys(out)).toEqual(['armor']);
    expect(out.armor).toBe(2);
  });

  it('handles edge source named constructor without reading Object.prototype', () => {
    const node: CraftNode = {
      id: 'target',
      type: 'upgrade',
      name: 'Target',
      description: '',
      category: 'charm',
      tags: [],
      icon: '',
      glyph: '✦',
      stats: [],
      dropAmount: 1,
      craftOutputQty: 1,
      maxRank: 1,
      costScaling: { mode: 'flat', factor: 1 },
      position: { x: 0, y: 0 },
    };
    const incoming: CraftEdge[] = [
      { id: 'e1', source: 'constructor', target: 'target', kind: 'consumes', quantity: 5, minRank: 1 },
    ];
    const rows = computeRankTable(node, incoming);
    expect(Object.hasOwn(rows[0]!.consumes, 'constructor')).toBe(true);
    expect(rows[0]!.consumes['constructor']).toBe(5);
  });
});
