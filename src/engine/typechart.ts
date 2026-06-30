/** 타입 상성 계산 (기획서 §4 타입 상성표). */
import { typeChart } from "../db/index.js";
import type { TypeName } from "../types.js";

/** 단일 공격타입 → 단일 방어타입 배율. */
export function typeMultiplier(attack: TypeName, defend: TypeName): number {
  const row = typeChart[attack];
  if (!row) return 1;
  const v = row[defend];
  return v === undefined ? 1 : v;
}

/** 공격타입 → 방어 포켓몬(복수 타입) 누적 배율. 테라 발동 시 방어 타입은 테라 타입 단일. */
export function effectiveness(
  attack: TypeName,
  defenderTypes: TypeName[],
  opts: { teraType?: TypeName } = {}
): number {
  const types = opts.teraType ? [opts.teraType] : defenderTypes;
  let mult = 1;
  for (const t of types) mult *= typeMultiplier(attack, t);
  return mult;
}

/** 공격 타입이 방어 포켓몬에게 효과가 굉장한지/별로인지 라벨. */
export function effectivenessLabel(mult: number): string {
  if (mult === 0) return "무효";
  if (mult >= 4) return "4배";
  if (mult > 1) return "효과가 굉장함";
  if (mult < 1) return "효과가 별로";
  return "보통";
}
