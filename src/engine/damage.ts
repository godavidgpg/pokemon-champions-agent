/**
 * 데미지 = 난수 (기획서 §3).
 * 본가 데미지 공식을 계승해 16 난수 롤 배열을 그대로 반환하고, 처치 확률을 산출한다.
 * R 은 85~100 사이 정수 16종(각 1/16), 적용은 floor(기본데미지 * R / 100).
 */
import { db } from "../db/index.js";
import { computeStats, effectiveStat } from "./stats.js";
import { effectiveness } from "./typechart.js";
import type { PokemonInstance, Move, BattleState, TypeName } from "../types.js";

/** 본가 라운딩: 소수부 > 0.5 면 올림, 아니면 버림. */
function pokeRound(x: number): number {
  return x % 1 > 0.5 ? Math.ceil(x) : Math.floor(x);
}

export interface DamageOptions {
  field?: BattleState["field"];
  isCrit?: boolean;
}

export interface DamageResult {
  move: string;
  moveType: TypeName;
  effectiveness: number;
  immune: boolean;
  rolls: number[]; // 16개, 오름차순. immune 이면 전부 0.
  minDamage: number;
  maxDamage: number;
  defenderHp: number; // KO 판정에 쓰는 현재 HP
  defenderHpMax: number;
  minPct: number;
  maxPct: number;
  ohkoChance: number; // 0~1
  /** "확정 1타" / "난수 1타 (75%)" / "확정 2타" / "난수 3타 (40%)" 등 */
  koLabel: string;
  koHitsGuaranteed: number; // 확정 처치까지 타수
}

const WEATHER_BOOST: Record<string, { up: TypeName; down: TypeName }> = {
  sun: { up: "Fire", down: "Water" },
  rain: { up: "Water", down: "Fire" },
};

function getMove(move: Move | string): Move {
  return typeof move === "string" ? db.move(move) : move;
}

function stabMultiplier(attacker: PokemonInstance, moveType: TypeName): number {
  const types = db.species(attacker.species).types;
  const natural = types.includes(moveType);
  const tera = attacker.teraActive && attacker.tera === moveType;
  if (tera && natural) return 2.0; // 일치+테라 일치
  if (tera || natural) return 1.5;
  return 1.0;
}

function defenderTypes(defender: PokemonInstance): TypeName[] {
  return db.species(defender.species).types;
}

function num(rec: Record<string, unknown> | undefined, key: string): number | undefined {
  const v = rec?.[key];
  return typeof v === "number" ? v : undefined;
}

/** 현재 HP(절대값) 추정: hpCur > hpPct > 풀피 순. */
export function currentHp(inst: PokemonInstance): number {
  const max = inst.hpMax ?? computeStats(inst).hp;
  if (typeof inst.hpCur === "number") return inst.hpCur;
  if (typeof inst.hpPct === "number") return Math.max(1, Math.round((max * inst.hpPct) / 100));
  return max;
}

/** n번 타격 누적 합이 hp 이상일 확률 (각 타 독립, 16롤 균등). */
function koProbabilityWithin(rolls: number[], hp: number, maxN = 4): number[] {
  const p = 1 / rolls.length;
  // dist[s] = 확률, s 는 cap(hp) 까지. hp 이상은 흡수 상태(dead).
  let alive: Map<number, number> = new Map([[0, 1]]);
  const within: number[] = [0];
  for (let n = 1; n <= maxN; n++) {
    const next = new Map<number, number>();
    let dead = within[n - 1]!;
    for (const [s, prob] of alive) {
      for (const r of rolls) {
        const ns = s + r;
        if (ns >= hp) dead += prob * p;
        else next.set(ns, (next.get(ns) ?? 0) + prob * p);
      }
    }
    within[n] = dead;
    alive = next;
    if (dead >= 0.999999) break;
  }
  return within;
}

function koLabel(rolls: number[], hp: number): { label: string; guaranteed: number } {
  const within = koProbabilityWithin(rolls, hp);
  for (let n = 1; n < within.length; n++) {
    const chance = within[n]!;
    if (chance <= 0) continue;
    const pct = Math.round(chance * 100);
    if (chance >= 0.999999) {
      return { label: `확정 ${n}타`, guaranteed: n };
    }
    // 첫 양(+) 확률 지점이 곧 최소 타수. 확정 타수는 더 뒤.
    let guaranteed = n;
    for (let m = n; m < within.length; m++) {
      if (within[m]! >= 0.999999) {
        guaranteed = m;
        break;
      }
      guaranteed = m;
    }
    return { label: `난수 ${n}타 (${pct}%)`, guaranteed };
  }
  return { label: "치명상 불가", guaranteed: Infinity };
}

/** 단일 기술의 데미지 롤 + 처치 확률. */
export function calcDamage(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  move: Move | string,
  opts: DamageOptions = {}
): DamageResult {
  const mv = getMove(move);
  const level = attacker.level || db.level();
  const defTypes = defenderTypes(defender);
  const hpMax = defender.hpMax ?? computeStats(defender).hp;
  const hp = currentHp(defender);

  // 변화기 / 위력 0
  if (mv.category === "Status" || mv.power <= 0) {
    return zeroResult(mv, hp, hpMax, 1, false);
  }

  // 특성 면역 (부유/타오르는불꽃 등)
  const defAbility = db.ability(defender.ability) as Record<string, unknown> | undefined;
  const immuneTypes = (defAbility?.immuneTypes as TypeName[] | undefined) ?? [];
  if (immuneTypes.includes(mv.type)) {
    return zeroResult(mv, hp, hpMax, 0, true);
  }

  // 타입 상성 (테라 반영)
  const eff = effectiveness(mv.type, defTypes, {
    teraType: defender.teraActive ? defender.tera : undefined,
  });
  if (eff === 0) {
    return zeroResult(mv, hp, hpMax, 0, true);
  }

  // 공/방 실능력치
  const A = effectiveStat(attacker, mv.category === "Physical" ? "atk" : "spa");
  const D = effectiveStat(defender, mv.category === "Physical" ? "def" : "spd");

  // 기본 데미지
  const a = Math.floor((2 * level) / 5) + 2;
  const b = Math.floor((a * mv.power * A) / D);
  let base = Math.floor(b / 50) + 2;

  // targets (싱글 1) → weather → crit
  const weather = opts.field?.weather ?? null;
  if (weather && WEATHER_BOOST[weather]) {
    if (WEATHER_BOOST[weather]!.up === mv.type) base = pokeRound(base * 1.5);
    else if (WEATHER_BOOST[weather]!.down === mv.type) base = pokeRound(base * 0.5);
  }
  if (opts.isCrit) base = Math.floor(base * 1.5);

  const stab = stabMultiplier(attacker, mv.type);

  // 기타 배율 (other): life orb, expert belt(SE), multiscale, knockoff
  const atkItem = db.item(attacker.item) as Record<string, unknown> | undefined;
  let other = 1;
  const lifeOrb = num(atkItem, "damageMult");
  if (lifeOrb) other *= lifeOrb;
  const seMult = num(atkItem, "superEffectiveMult");
  if (seMult && eff > 1) other *= seMult;
  if (mv.id === "knockoff" && defender.item) other *= 1.5;
  // multiscale: 방어측 풀피
  const multiscale = defAbility?.multiscaleFull === true;
  if (multiscale && hp >= hpMax) other *= 0.5;

  // 화상 (물리, 공격자 화상, 오기·근성 단순화 무시)
  const burn = mv.category === "Physical" && attacker.status === "brn" ? 0.5 : 1;

  // 다단히트 기대 타수
  const hitCount = mv.hits ? expectedHits(mv.hits) : 1;

  const rolls: number[] = [];
  for (let R = 85; R <= 100; R++) {
    let dmg = Math.floor((base * R) / 100);
    dmg = pokeRound(dmg * stab);
    dmg = Math.floor(dmg * eff);
    if (burn !== 1) dmg = pokeRound(dmg * burn);
    if (other !== 1) dmg = pokeRound(dmg * other);
    dmg = Math.max(1, dmg) * hitCount;
    rolls.push(dmg);
  }
  rolls.sort((x, y) => x - y);

  const minDamage = rolls[0]!;
  const maxDamage = rolls[rolls.length - 1]!;
  const ohko = rolls.filter((r) => r >= hp).length / rolls.length;
  const ko = koLabel(rolls, hp);

  return {
    move: mv.id,
    moveType: mv.type,
    effectiveness: eff,
    immune: false,
    rolls,
    minDamage,
    maxDamage,
    defenderHp: hp,
    defenderHpMax: hpMax,
    minPct: round1((minDamage / hpMax) * 100),
    maxPct: round1((maxDamage / hpMax) * 100),
    ohkoChance: ohko,
    koLabel: ko.label,
    koHitsGuaranteed: ko.guaranteed,
  };
}

function expectedHits(hits: [number, number]): number {
  // 2~5 다단히트 본가 가중치: 2,3 각 37.5% / 4,5 각 12.5%
  if (hits[0] === 2 && hits[1] === 5) return 3;
  return Math.round((hits[0] + hits[1]) / 2);
}

function zeroResult(
  mv: Move,
  hp: number,
  hpMax: number,
  eff: number,
  immune: boolean
): DamageResult {
  return {
    move: mv.id,
    moveType: mv.type,
    effectiveness: eff,
    immune,
    rolls: new Array(16).fill(0),
    minDamage: 0,
    maxDamage: 0,
    defenderHp: hp,
    defenderHpMax: hpMax,
    minPct: 0,
    maxPct: 0,
    ohkoChance: 0,
    koLabel: immune ? "무효" : "변화기",
    koHitsGuaranteed: Infinity,
  };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
