import { TAGS, type AgeBand, type Place, type Tag, type TasteWeights } from './model';

/**
 * Learning what one person enjoys from a few "this or that?" answers.
 *
 * Each place is a vector over TAGS. A person's taste is a weight per tag, and
 * the chance they prefer place A over B is σ(w·(xA − xB)) (Bradley-Terry).
 * Weights are fitted by maximum a posteriori estimation around a prior built
 * from what they told us, and the next question is the pair whose answer
 * would teach us the most.
 */

export interface Comparison {
  preferred: string;
  other: string;
}

const PRIOR_STRENGTH = 1;
const STATED_WEIGHT = 2;
const INTEREST_BIAS = -0.5;
const FIT_ITERATIONS = 300;
const LEARNING_RATE = 0.2;

const AGE_DEFAULTS: Record<AgeBand, Partial<TasteWeights>> = {
  child: { kids: 1.5, adventure: 0.5, quiet: -0.5, history: -0.3 },
  teen: { adventure: 0.6, photography: 0.4, quiet: -0.3 },
  adult: {},
  senior: { spiritual: 0.5, quiet: 0.5, adventure: -0.6 },
};

export function emptyTaste(): TasteWeights {
  return Object.fromEntries(TAGS.map((tag) => [tag, 0])) as TasteWeights;
}

/** Prior taste from age and the tags a person said they like or dislike. */
export function priorTaste(ageBand: AgeBand, liked: Tag[] = [], disliked: Tag[] = []): TasteWeights {
  const taste = { ...emptyTaste(), ...AGE_DEFAULTS[ageBand] };
  for (const tag of liked) taste[tag] += STATED_WEIGHT;
  for (const tag of disliked) taste[tag] -= STATED_WEIGHT;
  return taste;
}

export function features(place: Place): number[] {
  const scale = 1 / Math.sqrt(Math.max(1, place.tags.length));
  return TAGS.map((tag) => (place.tags.includes(tag) ? scale : 0));
}

/** How much a person would enjoy a place, ignoring time and fatigue, 0..1. */
export function interest(taste: TasteWeights, place: Place): number {
  // The planner asks this millions of times for the same few people and places; the answer never changes.
  let byPlace = INTEREST_CACHE.get(taste);
  if (!byPlace) {
    byPlace = new WeakMap();
    INTEREST_CACHE.set(taste, byPlace);
  }
  let value = byPlace.get(place);
  if (value === undefined) {
    value = sigmoid(dot(toVector(taste), features(place)) + INTEREST_BIAS);
    byPlace.set(place, value);
  }
  return value;
}
const INTEREST_CACHE = new WeakMap<TasteWeights, WeakMap<Place, number>>();

export function fitTaste(prior: TasteWeights, comparisons: Comparison[], places: Map<string, Place>): TasteWeights {
  const w0 = toVector(prior);
  const differences = comparisonDifferences(comparisons, places);
  const w = [...w0];

  for (let iteration = 0; iteration < FIT_ITERATIONS; iteration++) {
    const gradient = w.map((weight, i) => -PRIOR_STRENGTH * (weight - (w0[i] ?? 0)));
    for (const d of differences) {
      const residual = 1 - sigmoid(dot(w, d));
      d.forEach((value, i) => (gradient[i] = (gradient[i] ?? 0) + residual * value));
    }
    gradient.forEach((g, i) => (w[i] = (w[i] ?? 0) + LEARNING_RATE * g));
  }
  return fromVector(w);
}

/**
 * The most informative next question: the pair we are least sure about,
 * weighted by how uncertain our weights are in that direction
 * (Laplace approximation of the posterior).
 */
export function nextPair(taste: TasteWeights, comparisons: Comparison[], candidates: Place[], places: Map<string, Place>): [Place, Place] | undefined {
  const w = toVector(taste);
  const covariance = invert(posteriorPrecision(w, comparisonDifferences(comparisons, places)));
  const asked = new Set(comparisons.map(({ preferred, other }) => pairKey(preferred, other)));

  let best: { pair: [Place, Place]; score: number } | undefined;
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i]!;
      const b = candidates[j]!;
      if (a.category === b.category || asked.has(pairKey(a.id, b.id))) continue;

      const d = subtract(features(a), features(b));
      const p = sigmoid(dot(w, d));
      const score = p * (1 - p) * quadraticForm(covariance, d);
      if (!best || score > best.score) best = { pair: [a, b], score };
    }
  }
  return best?.pair;
}

/** Tags this person cares most about, strongest first. */
export function topTags(taste: TasteWeights, count: number): Tag[] {
  return [...TAGS].sort((a, b) => taste[b] - taste[a]).filter((tag) => taste[tag] > 0).slice(0, count);
}

function posteriorPrecision(w: number[], differences: number[][]): number[][] {
  const n = w.length;
  const precision = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? PRIOR_STRENGTH : 0)));
  for (const d of differences) {
    const p = sigmoid(dot(w, d));
    const weight = p * (1 - p);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) precision[i]![j]! += weight * d[i]! * d[j]!;
  }
  return precision;
}

function comparisonDifferences(comparisons: Comparison[], places: Map<string, Place>): number[][] {
  return comparisons.flatMap(({ preferred, other }) => {
    const a = places.get(preferred);
    const b = places.get(other);
    return a && b ? [subtract(features(a), features(b))] : [];
  });
}

/** Gauss-Jordan inversion; the matrices here are small (one row per tag) and positive definite. */
function invert(matrix: number[][]): number[][] {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];

    const pivotValue = a[col]![col]!;
    for (let k = 0; k < 2 * n; k++) a[col]![k]! /= pivotValue;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row]![col]!;
      for (let k = 0; k < 2 * n; k++) a[row]![k]! -= factor * a[col]![k]!;
    }
  }
  return a.map((row) => row.slice(n));
}

function quadraticForm(matrix: number[][], v: number[]): number {
  return v.reduce((sum, vi, i) => sum + vi * dot(matrix[i]!, v), 0);
}

const pairKey = (a: string, b: string) => [a, b].sort().join('|');
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
const subtract = (a: number[], b: number[]) => a.map((value, i) => value - (b[i] ?? 0));
const toVector = (taste: TasteWeights) => TAGS.map((tag) => taste[tag] ?? 0);
const fromVector = (w: number[]) => Object.fromEntries(TAGS.map((tag, i) => [tag, round(w[i] ?? 0)])) as TasteWeights;
const round = (value: number) => Math.round(value * 1000) / 1000;
