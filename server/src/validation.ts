import { TAGS, type AgeBand, type Comparison, type Depth, type Mobility, type Pace, type Tag } from '@raahgir/engine';
import { HttpError } from './http';

/**
 * Turns untrusted JSON into typed input, failing with a message that names
 * the offending field. Small on purpose: the API surface is three endpoints.
 */

type Json = Record<string, unknown>;

const fail = (field: string, problem: string): never => {
  throw new HttpError(400, `${field} ${problem}`);
};

export function object(value: unknown, field: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(field, 'must be an object.');
  return value as Json;
}

export function string(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > maxLength) fail(field, `must be a non-empty string of at most ${maxLength} characters.`);
  return (value as string).trim();
}

export function number(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(field, `must be a number from ${min} to ${max}.`);
  return value as number;
}

export function integer(value: unknown, field: string, min: number, max: number): number {
  const parsed = number(value, field, min, max);
  if (!Number.isInteger(parsed)) fail(field, 'must be a whole number.');
  return parsed;
}

export function boolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') fail(field, 'must be true or false.');
  return value as boolean;
}

export function oneOf<T extends string>(value: unknown, field: string, options: readonly T[]): T {
  if (!options.includes(value as T)) fail(field, `must be one of: ${options.join(', ')}.`);
  return value as T;
}

export function list<T>(value: unknown, field: string, maxItems: number, item: (entry: unknown, field: string) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxItems) fail(field, `must be a list of at most ${maxItems} items.`);
  return (value as unknown[]).map((entry, index) => item(entry, `${field}[${index}]`));
}

export function date(value: unknown, field: string): string {
  const text = string(value, field, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) fail(field, 'must be a date like 2026-12-18.');
  return text;
}

export function clock(value: unknown, field: string): number {
  const text = string(value, field, 5);
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) return fail(field, 'must be a time like 08:30.');
  return Number(match[1]) * 60 + Number(match[2]);
}

export const tag = (value: unknown, field: string): Tag => oneOf(value, field, TAGS);
export const ageBand = (value: unknown, field: string): AgeBand => oneOf(value, field, ['child', 'teen', 'adult', 'senior'] as const);
export const mobility = (value: unknown, field: string): Mobility => oneOf(value, field, ['full', 'limited', 'wheelchair'] as const);
export const pace = (value: unknown, field: string): Pace => oneOf(value, field, ['relaxed', 'balanced', 'packed'] as const);
export const depth = (value: unknown, field: string): Depth => oneOf(value ?? 'standard', field, ['standard', 'deep'] as const);

export function comparison(value: unknown, field: string): Comparison {
  const json = object(value, field);
  return { preferred: string(json.preferred, `${field}.preferred`, 60), other: string(json.other, `${field}.other`, 60) };
}

/** Optional free text: undefined leaves a field alone, null or "" clears it. */
export function optionalText(value: unknown, field: string, maxLength: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > maxLength) fail(field, `must be text of at most ${maxLength} characters.`);
  const text = (value as string).trim();
  return text === '' ? null : text;
}

export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  return value === undefined ? undefined : boolean(value, field);
}

export function email(value: unknown, field: string): string {
  const text = string(value, field, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text)) fail(field, 'must be an email address.');
  return text;
}

/** A password is never trimmed: spaces are characters too. */
export function password(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) fail(field, 'is required.');
  return value as string;
}
