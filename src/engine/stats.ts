/** 실능력치 계산 (본가 스탯 공식). 챔피언스는 레벨 50 고정. */
import { db } from "../db/index.js";
import type { PokemonInstance, StatKey, StatTable, BoostKey } from "../types.js";

const ALL_STATS: StatKey[] = ["hp", "atk", "def", "spa", "spd", "spe"];

function natureMult(stat: BoostKey, nature?: { plus?: BoostKey; minus?: BoostKey }): number {
  if (!nature) return 1;
  if (nature.plus === stat && nature.minus !== stat) return 1.1;
  if (nature.minus === stat && nature.plus !== stat) return 0.9;
  return 1;
}

/** 한 능력치의 실수치. hp 와 그 외 공식이 다르다. */
export function calcStat(
  stat: StatKey,
  base: number,
  level: number,
  ev = 0,
  iv = 31,
  nature?: { plus?: BoostKey; minus?: BoostKey }
): number {
  const common = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  if (stat === "hp") {
    return common + level + 10;
  }
  return Math.floor((common + 5) * natureMult(stat as BoostKey, nature));
}

/** 인스턴스 → 6 실능력치. */
export function computeStats(inst: PokemonInstance): StatTable {
  const species = db.species(inst.species);
  const level = inst.level || db.level();
  const out = {} as StatTable;
  for (const stat of ALL_STATS) {
    const ev = inst.ev?.[stat] ?? 0;
    const iv = inst.iv?.[stat] ?? 31;
    out[stat] = calcStat(stat, species.base[stat], level, ev, iv, inst.nature);
  }
  return out;
}

const BOOST_TABLE = [2 / 8, 2 / 7, 2 / 6, 2 / 5, 2 / 4, 2 / 3, 1, 3 / 2, 2, 5 / 2, 3, 7 / 2, 4];

/** 랭크업/다운 배율 (-6 ~ +6). */
export function boostMultiplier(stage: number): number {
  const clamped = Math.max(-6, Math.min(6, stage));
  return BOOST_TABLE[clamped + 6]!;
}

/** 도구/특성 배율을 반영한 "전투 시점" 능력치 한 개. */
export function effectiveStat(inst: PokemonInstance, stat: BoostKey): number {
  const stats = computeStats(inst);
  let value = stats[stat];

  const boost = inst.boosts?.[stat] ?? 0;
  value = Math.floor(value * boostMultiplier(boost));

  const item = db.item(inst.item) as Record<string, unknown> | undefined;
  if (item) {
    const key = `${stat}Mult` as const;
    const mult = item[key];
    if (typeof mult === "number") value = Math.floor(value * mult);
  }

  // 마비: 속도 0.5배 (정신력 등 예외는 단순화)
  if (stat === "spe" && inst.status === "par") value = Math.floor(value * 0.5);

  return value;
}
