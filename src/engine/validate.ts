import { HERO_BY_ID } from '../data/heroes';
import type { MatchupDatabase, MatchupEntry } from './types';

export interface ValidationResult<T> {
  ok: boolean;
  errors: string[];
  value?: T;
}

const DATA_TYPES = ['verified', 'limited', 'expert', 'unknown'];
const CONFIDENCES = ['high', 'moderate', 'low'];
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isNumOrNull = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v));

/** Validates imported matchup data. Nothing is imported unless every entry is valid. */
export function validateMatchupDb(input: unknown): ValidationResult<MatchupDatabase> {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['File is not a JSON object.'] };
  const o = input as Record<string, unknown>;
  if (typeof o.schemaVersion !== 'number') errors.push('Missing numeric "schemaVersion".');
  if (typeof o.databaseVersion !== 'string' || !o.databaseVersion) errors.push('Missing "databaseVersion" string.');
  if (!Array.isArray(o.matchups)) {
    errors.push('"matchups" must be an array.');
    return { ok: false, errors };
  }
  const seen = new Set<string>();
  o.matchups.forEach((raw, i) => {
    const where = `matchups[${i}]`;
    if (!raw || typeof raw !== 'object') { errors.push(`${where}: not an object.`); return; }
    const e = raw as Record<string, unknown>;
    if (typeof e.heroA !== 'string' || !HERO_BY_ID[e.heroA]) errors.push(`${where}: unknown heroA "${String(e.heroA)}".`);
    if (typeof e.heroB !== 'string' || !HERO_BY_ID[e.heroB]) errors.push(`${where}: unknown heroB "${String(e.heroB)}".`);
    if (e.heroA === e.heroB) errors.push(`${where}: mirror pairs are always 50 and cannot be stored.`);
    if (typeof e.heroA === 'string' && typeof e.heroB === 'string') {
      const k = [e.heroA, e.heroB].sort().join('|');
      if (seen.has(k)) errors.push(`${where}: duplicate pair ${k}.`);
      seen.add(k);
    }
    if (!isNumOrNull(e.baseScore) || (e.baseScore !== null && ((e.baseScore as number) < 0 || (e.baseScore as number) > 100))) errors.push(`${where}: baseScore must be null or 0-100.`);
    if (!isNumOrNull(e.observedWinRate) || (e.observedWinRate !== null && ((e.observedWinRate as number) < 0 || (e.observedWinRate as number) > 1))) errors.push(`${where}: observedWinRate must be null or 0-1.`);
    if (!isNumOrNull(e.sampleSize) || (e.sampleSize !== null && (!Number.isInteger(e.sampleSize) || (e.sampleSize as number) < 0))) errors.push(`${where}: sampleSize must be null or a whole number >= 0.`);
    if (e.observedWinRate !== null && e.observedWinRate !== undefined && !e.sampleSize) errors.push(`${where}: an observedWinRate needs a sampleSize.`);
    if (!DATA_TYPES.includes(e.dataType as string)) errors.push(`${where}: dataType must be one of ${DATA_TYPES.join(', ')}.`);
    if (!CONFIDENCES.includes(e.confidence as string)) errors.push(`${where}: confidence must be one of ${CONFIDENCES.join(', ')}.`);
    for (const f of ['heroAAdvantages', 'heroBAdvantages', 'heroAStrategy', 'heroBStrategy', 'keyInteractions', 'dangerousAbilities', 'priorityStatusEffects', 'recommendedCards', 'commonMistakes']) {
      if (!isStrArr(e[f])) errors.push(`${where}: "${f}" must be an array of strings.`);
    }
    if (!Array.isArray(e.sources)) errors.push(`${where}: "sources" must be an array.`);
    if (e.lastUpdated !== null && typeof e.lastUpdated !== 'string') errors.push(`${where}: lastUpdated must be null or a string.`);
    if (e.rulesVersion !== null && typeof e.rulesVersion !== 'string') errors.push(`${where}: rulesVersion must be null or a string.`);
  });
  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };
  return { ok: true, errors: [], value: input as MatchupDatabase };
}

export function emptyEntry(a: string, b: string): MatchupEntry {
  return {
    heroA: a, heroB: b, baseScore: null, observedWinRate: null, sampleSize: null, dataType: 'unknown', confidence: 'low',
    heroAAdvantages: [], heroBAdvantages: [], heroAStrategy: [], heroBStrategy: [], keyInteractions: [], dangerousAbilities: [],
    priorityStatusEffects: [], recommendedCards: [], commonMistakes: [], sources: [], lastUpdated: null, rulesVersion: null,
  };
}

/** Validates a full personal backup file. */
export function validateBackup(input: unknown): ValidationResult<Record<string, unknown>> {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['File is not a JSON object.'] };
  const o = input as Record<string, unknown>;
  if (o.app !== 'dice-throne-matchup') errors.push('This is not a Dice Throne Matchup backup (missing app marker).');
  if (typeof o.backupVersion !== 'number') errors.push('Missing numeric "backupVersion".');
  const data = o.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') { errors.push('Missing "data" object.'); return { ok: false, errors }; }
  if (data.rosters !== undefined) {
    if (!Array.isArray(data.rosters)) errors.push('"rosters" must be an array.');
    else (data.rosters as Array<Record<string, unknown>>).forEach((r, i) => {
      const ids = r?.heroIds as unknown;
      if (!Array.isArray(ids) || ids.length !== 3 || new Set(ids).size !== 3 || !ids.every((h) => typeof h === 'string' && HERO_BY_ID[h])) errors.push(`rosters[${i}]: needs exactly 3 distinct known heroes.`);
    }); 
  }
  if (data.matches !== undefined && !Array.isArray(data.matches)) errors.push('"matches" must be an array.');
  if (data.overrides !== undefined) {
    const ov = data.overrides as Record<string, unknown>;
    if (typeof ov !== 'object' || ov === null) errors.push('"overrides" must be an object.');
    else for (const [k, v] of Object.entries(ov)) {
      const [a, b] = k.split('|');
      if (!HERO_BY_ID[a] || !HERO_BY_ID[b]) errors.push(`overrides: unknown hero in "${k}".`);
      if (typeof v !== 'number' || v < 0 || v > 100) errors.push(`overrides["${k}"] must be 0-100.`);
    }
  }
  if (data.familiarity !== undefined) {
    const f = data.familiarity as Record<string, unknown>;
    if (typeof f !== 'object' || f === null) errors.push('"familiarity" must be an object.');
    else for (const [k, v] of Object.entries(f)) if (!HERO_BY_ID[k] || typeof v !== 'number' || v < 1 || v > 5) errors.push(`familiarity["${k}"] must be a known hero with a rating of 1-5.`);
  }
  return errors.length ? { ok: false, errors: errors.slice(0, 20) } : { ok: true, errors: [], value: o };
}
