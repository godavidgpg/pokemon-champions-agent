/**
 * 배틀 턴 어드바이저 (기획서 §2-B, §5-3 Turn-Advisor).
 * BattleState → 내 액티브의 모든 기술 데미지 산출 → 선공/위협 반영 → Top 1~2 추천 + 한 줄 근거.
 */
import { db } from "../db/index.js";
import { calcDamage } from "./damage.js";
import { offenseScore, bestAttack } from "./matchup.js";
import { compareSpeed, type SpeedVerdict } from "./speed.js";
import { resolveInstance } from "./resolve.js";
import type { BattleState, PokemonInstance } from "../types.js";

export interface MoveOption {
  move: string;
  moveName: string;
  category: string;
  koLabel: string;
  ohkoChance: number;
  minPct: number;
  maxPct: number;
  score: number;
  rationale: string;
}

export interface SwitchOption {
  species: string;
  name: string;
  net: number;
  reason: string;
}

export interface TurnAdvice {
  speed: SpeedVerdict;
  threat: { move: string; moveName: string; koLabel: string; maxPct: number } | null;
  options: MoveOption[];
  switchSuggestion: SwitchOption | null;
  /** §6-3 한 줄 룰: "▶ 지진 → 확정 1타 / 단, … 주의" */
  oneLiner: string;
  cautions: string[];
}

export function adviseTurn(state: BattleState): TurnAdvice {
  const me = resolveInstance(state.self.active);
  const opp = resolveInstance(state.opp.active);
  const field = state.field;

  const speed = compareSpeed(me, opp, field);

  // 상대가 나에게 가하는 위협
  const oppBest = bestAttack(opp, me, field);
  const threat = oppBest.result
    ? {
        move: oppBest.result.move,
        moveName: db.move(oppBest.result.move).name_ko,
        koLabel: oppBest.result.koLabel,
        maxPct: oppBest.result.maxPct,
      }
    : null;
  const oppCanKO = oppBest.result ? oppBest.result.ohkoChance > 0 : false;
  const iMoveFirst = speed.first === "self";

  // 내 기술 옵션
  const options: MoveOption[] = [];
  for (const moveId of me.moves) {
    const move = safeMove(moveId);
    if (!move) continue;
    if (move.category === "Status") {
      options.push(statusOption(move.id, me, oppCanKO, iMoveFirst));
      continue;
    }
    const res = calcDamage(me, opp, move, { field });
    let score = offenseScore(res);
    // 선공 보너스: 내가 먼저 치는데 확정/고확률 처치면 매우 가치 높음
    if (iMoveFirst && res.ohkoChance > 0) score += 15;
    // 후공인데 상대가 날 죽이면, 못 죽이는 공격은 가치 하락
    if (!iMoveFirst && oppCanKO && res.ohkoChance < 1) score -= 10;

    const rationale = buildRationale(res, iMoveFirst, oppCanKO);
    options.push({
      move: move.id,
      moveName: move.name_ko,
      category: move.category,
      koLabel: res.koLabel,
      ohkoChance: res.ohkoChance,
      minPct: res.minPct,
      maxPct: res.maxPct,
      score: Math.round(score),
      rationale,
    });
  }
  options.sort((a, b) => b.score - a.score);

  // 교체 제안: 벤치 중 상대 액티브 대비 현재보다 확연히 좋은 매치업
  const switchSuggestion = evaluateSwitch(state, opp, options[0]?.score ?? 0);

  const cautions = buildCautions(state, speed, threat, oppCanKO, iMoveFirst);
  const oneLiner = buildOneLiner(options[0], switchSuggestion, cautions);

  return { speed, threat, options, switchSuggestion, oneLiner, cautions };
}

function safeMove(id: string) {
  try {
    return db.move(id);
  } catch {
    return null;
  }
}

function statusOption(
  moveId: string,
  me: PokemonInstance,
  oppCanKO: boolean,
  iMoveFirst: boolean
): MoveOption {
  const move = db.move(moveId);
  let score = 0;
  let rationale = "변화기";
  if (moveId === "protect") {
    score = oppCanKO ? 12 : 4;
    rationale = "방어로 정보 수집 / 도구·반동 안전";
  } else if (moveId === "swordsdance" || moveId === "trickroom") {
    // 안전할 때만(상대가 날 못 죽일 때) 셋업 가치
    score = oppCanKO && !iMoveFirst ? 2 : 18;
    rationale = oppCanKO ? "셋업은 리스크: 상대 처치권" : "안전한 셋업 타이밍";
  } else if (moveId === "spore") {
    score = 30;
    rationale = "버섯포자로 행동봉쇄 — 템포 장악";
  }
  return {
    move: moveId,
    moveName: move.name_ko,
    category: "Status",
    koLabel: "변화기",
    ohkoChance: 0,
    minPct: 0,
    maxPct: 0,
    score,
    rationale,
  };
}

function buildRationale(
  res: ReturnType<typeof calcDamage>,
  iMoveFirst: boolean,
  oppCanKO: boolean
): string {
  if (res.immune) return "무효 — 의미 없음";
  const parts: string[] = [res.koLabel];
  if (res.effectiveness > 1) parts.push("효과 굉장");
  else if (res.effectiveness < 1 && res.effectiveness > 0) parts.push("반감");
  if (iMoveFirst && res.ohkoChance >= 1) parts.push("선공 확정");
  if (!iMoveFirst && oppCanKO && res.ohkoChance < 1) parts.push("후공이라 반격 허용");
  return parts.join(" · ");
}

function evaluateSwitch(
  state: BattleState,
  opp: PokemonInstance,
  bestStayScore: number
): SwitchOption | null {
  let best: SwitchOption | null = null;
  for (const benchRaw of state.self.bench) {
    if (!db.hasSpecies(benchRaw.species)) continue;
    const bench = resolveInstance(benchRaw);
    const my = bestAttack(bench, opp, state.field);
    const incoming = bestAttack(opp, bench, state.field);
    const net = my.offenseScore - incoming.offenseScore;
    // 들어와서 상대를 위협하고(공격>30) 상대 한 방을 버티는(피격 OHKO 아님) 경우
    const survives = incoming.result ? incoming.result.ohkoChance < 1 : true;
    if (my.offenseScore >= 50 && survives && net > bestStayScore + 20) {
      if (!best || net > best.net) {
        best = {
          species: bench.species,
          name: db.species(bench.species).name_ko,
          net: Math.round(net),
          reason: `${db.species(bench.species).name_ko} 등장 시 ${my.result?.koLabel ?? ""} 위협, 상대 공격 버팀`,
        };
      }
    }
  }
  return best;
}

function buildCautions(
  state: BattleState,
  speed: SpeedVerdict,
  threat: TurnAdvice["threat"],
  oppCanKO: boolean,
  iMoveFirst: boolean
): string[] {
  const c: string[] = [];
  if (speed.trickRoom) c.push("트릭룸 발동 중 — 느린 쪽이 선공");
  if (!iMoveFirst && oppCanKO && threat) {
    c.push(`상대 ${threat.moveName} 후공 피격 시 ${threat.koLabel} (최대 ${threat.maxPct}%)`);
  }
  const opp = resolveInstance(state.opp.active);
  if (db.item(opp.item)?.id === "choice_scarf") c.push("상대 구애스카프 의심 — 스피드 라인 재계산");
  if (!opp.tera && state.opp.active.tera) c.push("상대 미발동 테라 보유 — 상성 반전 주의");
  return c;
}

function buildOneLiner(
  top: MoveOption | undefined,
  sw: SwitchOption | null,
  cautions: string[]
): string {
  if (sw && (!top || sw.net > top.score)) {
    return `▶ 교체: ${sw.name} — ${sw.reason}`;
  }
  if (!top) return "추천 행동 없음";
  const caution = cautions[0] ? ` / 단, ${cautions[0]}` : "";
  return `▶ ${top.moveName} → ${top.koLabel}${caution}`;
}
