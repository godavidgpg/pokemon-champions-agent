/** 1:1 매치업 평가 (기획서 §2-A-1 공격/방어 매트릭스). */
import { db } from "../db/index.js";
import { calcDamage, type DamageResult } from "./damage.js";
import { compareSpeed } from "./speed.js";
import { resolveInstance } from "./resolve.js";
import type { PokemonInstance, BattleState } from "../types.js";

const NEUTRAL_FIELD: BattleState["field"] = {
  weather: null,
  terrain: null,
  trickRoom: 0,
  tailwindSelf: 0,
  tailwindOpp: 0,
};

export interface BestMove {
  result: DamageResult | null;
  /** 처치 확률에 기반한 공격 점수 0~100 (높을수록 빨리 죽임). */
  offenseScore: number;
}

/** 공격자가 방어자에게 쓸 수 있는 최선의 공격기 + 그 결과. */
export function bestAttack(
  attacker: PokemonInstance,
  defender: PokemonInstance,
  field: BattleState["field"] = NEUTRAL_FIELD
): BestMove {
  const a = resolveInstance(attacker);
  const d = resolveInstance(defender);
  let best: DamageResult | null = null;
  let bestScore = -1;

  for (const moveId of a.moves) {
    const move = safeMove(moveId);
    if (!move || move.category === "Status") continue;
    const res = calcDamage(a, d, move, { field });
    const score = offenseScore(res);
    if (score > bestScore) {
      bestScore = score;
      best = res;
    }
  }
  return { result: best, offenseScore: Math.max(0, bestScore) };
}

function safeMove(id: string) {
  try {
    return db.move(id);
  } catch {
    return null;
  }
}

/** 처치 속도를 0~100 점수로. 확정1타=100, 난수1타=50~95, 2타=~40, 3타↓ 낮음. */
export function offenseScore(res: DamageResult | null): number {
  if (!res || res.immune || res.maxDamage === 0) return 0;
  if (res.ohkoChance >= 1) return 100;
  if (res.ohkoChance > 0) return 50 + res.ohkoChance * 45;
  const hits = res.koHitsGuaranteed;
  if (hits === 2) return 40;
  if (hits === 3) return 22;
  if (Number.isFinite(hits)) return Math.max(5, 18 - hits * 2);
  // 못 죽이는 경우 누적 비율로 소폭
  return Math.min(15, res.maxPct / 8);
}

export interface PairVerdict {
  myBest: BestMove;
  oppBest: BestMove;
  speedFirst: "self" | "opp" | "tie";
  /** 내가 이 매치업에서 유리한 정도 (-100 ~ +100). */
  net: number;
  summary: string;
}

/** 내 포켓몬 vs 상대 포켓몬 양방향 매치업. "내가 잡을 수 있는 수 ≥ 잡히는 수". */
export function evaluatePair(
  mine: PokemonInstance,
  opp: PokemonInstance,
  field: BattleState["field"] = NEUTRAL_FIELD
): PairVerdict {
  const myBest = bestAttack(mine, opp, field);
  const oppBest = bestAttack(opp, mine, field);
  const speed = compareSpeed(resolveInstance(mine), resolveInstance(opp), field);

  // 선공 보정: 내가 빠르면 내 처치를 먼저 실현하므로 가산.
  const speedBonus = speed.first === "self" ? 8 : speed.first === "opp" ? -8 : 0;
  const net = clampNet(myBest.offenseScore - oppBest.offenseScore + speedBonus);

  const myName = db.species(mine.species).name_ko;
  const oppName = db.species(opp.species).name_ko;
  const summary =
    `${myName} → ${oppName}: ${myBest.result?.koLabel ?? "-"} / ` +
    `피격 ${oppBest.result?.koLabel ?? "-"} / 선공 ${speed.first}`;

  return { myBest, oppBest, speedFirst: speed.first, net, summary };
}

function clampNet(x: number): number {
  return Math.max(-100, Math.min(100, Math.round(x)));
}
