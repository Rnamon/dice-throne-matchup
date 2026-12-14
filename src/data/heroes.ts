import type { Hero, Tier } from '../engine/types';

/**
 * The 45 heroes available as of 2026-12-14 (same roster as the DT Matrix app).
 * Excluded on purpose: Nexus heroes, Shield Maiden, unreleased/fan-made heroes, Adventures bosses, NPCs.
 * To add a hero later: add one line here and drop public/assets/heroes/<id>.webp.
 * Tier comes from dtacademy.dev/meta (see data/meta.ts for the source reference).
 */
const RAW: Array<[string, string, number, Tier]> = [
  ["Barbarian", "Season 1", 1, 'struggles'],
  ["Monk", "Season 1", 4, 'reliable'],
  ["Moon Elf", "Season 1", 2, 'struggles'],
  ["Ninja", "Season 1", 2, 'reliable'],
  ["Paladin", "Season 1", 5, 'situational'],
  ["Pyromancer", "Season 1", 3, 'meta'],
  ["Shadow Thief", "Season 1", 5, 'meta'],
  ["Treant", "Season 1", 6, 'struggles'],
  ["Artificer", "Season 2", 6, 'situational'],
  ["Cursed Pirate", "Season 2", 4, 'meta'],
  ["Gunslinger", "Season 2", 2, 'struggles'],
  ["Huntress", "Season 2", 5, 'struggles'],
  ["Samurai", "Season 2", 3, 'struggles'],
  ["Seraph", "Season 2", 3, 'struggles'],
  ["Tactician", "Season 2", 5, 'struggles'],
  ["Vampire Lord", "Season 2", 4, 'struggles'],
  ["Black Panther", "Marvel", 2, 'reliable'],
  ["Black Widow", "Marvel", 4, 'meta'],
  ["Captain Marvel", "Marvel", 2, 'situational'],
  ["Doctor Strange", "Marvel", 5, 'reliable'],
  ["Loki", "Marvel", 4, 'struggles'],
  ["Spider-Man", "Marvel", 2, 'meta'],
  ["Scarlet Witch", "Marvel", 4, 'situational'],
  ["Thor", "Marvel", 3, 'reliable'],
  ["Cyclops", "X-Men", 4, 'struggles'],
  ["Gambit", "X-Men", 6, 'meta'],
  ["Iceman", "X-Men", 4, 'situational'],
  ["Jean Grey", "X-Men", 6, 'reliable'],
  ["Psylocke", "X-Men", 3, 'struggles'],
  ["Rogue", "X-Men", 3, 'situational'],
  ["Storm", "X-Men", 4, 'struggles'],
  ["Wolverine", "X-Men", 2, 'situational'],
  ["Headless Horseman", "Outcasts", 4, 'reliable'],
  ["Necromancer", "Outcasts", 6, 'struggles'],
  ["Pale Lady", "Outcasts", 3, 'situational'],
  ["Raveness", "Outcasts", 3, 'meta'],
  ["Druid", "Vanguard", 4, 'reliable'],
  ["Duelist", "Vanguard", 3, 'situational'],
  ["Forgemaster", "Vanguard", 4, 'meta'],
  ["Sun Elf", "Vanguard", 3, 'struggles'],
  ["Santa", "Santa v Krampus", 2, 'struggles'],
  ["Krampus", "Santa v Krampus", 4, 'situational'],
  ["Alchemist", "Singles", 5, 'reliable'],
  ["Mystic Brawler", "Singles", 3, 'struggles'],
  ["Deadpool", "Singles", 3, 'situational'],
];

export const EXPANSION_COLORS: Record<string, string> = {"Season 1": "#B07A3C", "Season 2": "#4C8FB5", "Marvel": "#C4544A", "X-Men": "#5A6FD1", "Outcasts": "#7A4BA8", "Vanguard": "#3F9A82", "Santa v Krampus": "#4C9A5A", "Singles": "#8A85A8"};
export const EXPANSIONS: string[] = ["Season 1", "Season 2", "Marvel", "X-Men", "Outcasts", "Vanguard", "Santa v Krampus", "Singles"];

export const slugify = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const HEROES: Hero[] = RAW.map(([name, expansion, complexity, tier]) => ({
  id: slugify(name),
  name,
  expansion,
  complexity,
  color: EXPANSION_COLORS[expansion] ?? '#8A85A8',
  tier,
}));

export const HERO_BY_ID: Record<string, Hero> = Object.fromEntries(HEROES.map((h) => [h.id, h]));

export const heroName = (id: string): string => HERO_BY_ID[id]?.name ?? id;
