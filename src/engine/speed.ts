/** 스피드 라인 / 선공 판정 (기획서 §2-B-3). */
import { effectiveStat } from "./stats.js";
import type { PokemonInstance, BattleState } from "../types.js";

export interface SpeedContext {
  tailwind?: boolean; // 자기 진영 순풍
}

/** 도구(스카프)·랭크·마비·순풍 반영 실효 스피드. */
export function effectiveSpeed(inst: PokemonInstance, ctx: SpeedContext = {}): number {
  let spe = effectiveStat(inst, "spe"); // 스카프·boosts·마비 포함
  if (ctx.tailwind) spe *= 2;
  return Math.floor(spe);
}

export type FirstMover = "self" | "opp" | "tie";

export interface SpeedVerdict {
  selfSpeed: number;
  oppSpeed: number;
  trickRoom: boolean;
  first: FirstMover;
}

/** 내 액티브 vs 상대 액티브 선공 판정. 트릭룸이면 느린 쪽이 먼저. */
export function compareSpeed(
  self: PokemonInstance,
  opp: PokemonInstance,
  field: BattleState["field"]
): SpeedVerdict {
  const trickRoom = (field.trickRoom ?? 0) > 0;
  const selfSpeed = effectiveSpeed(self, { tailwind: (field.tailwindSelf ?? 0) > 0 });
  const oppSpeed = effectiveSpeed(opp, { tailwind: (field.tailwindOpp ?? 0) > 0 });

  let first: FirstMover;
  if (selfSpeed === oppSpeed) first = "tie";
  else {
    const selfFaster = selfSpeed > oppSpeed;
    const selfMovesFirst = trickRoom ? !selfFaster : selfFaster;
    first = selfMovesFirst ? "self" : "opp";
  }
  return { selfSpeed, oppSpeed, trickRoom, first };
}
