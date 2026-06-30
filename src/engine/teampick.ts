/**
 * 선출 엔진 (기획서 §2-A, §5-3 Team-Pick).
 * 내 6 × 상대 6 매치업 매트릭스를 만들고, "모든 상대 위협을 덮는" 최적 3선출 조합을 점수화한다.
 * 결정론적 수치 스코어링 → LLM 해설은 별도 레이어(llm/)에서 얹는다.
 */
import { db } from "../db/index.js";
import { evaluatePair } from "./matchup.js";
import { resolveInstance } from "./resolve.js";
import { effectiveSpeed } from "./speed.js";
import type { PokemonInstance, TeamPreviewInput, TypeName } from "../types.js";

export interface CoverageCell {
  opp: string;
  oppName: string;
  bestPick: string;
  bestPickName: string;
  net: number;
}

export interface PickCombo {
  picks: string[]; // species id
  pickNames: string[];
  score: number; // 커버리지 합
  coverage: CoverageCell[];
  uncovered: string[]; // net < 0 인 상대 (위협 미해결)
  typeDiversity: number;
}

export interface PickRecommendation {
  best: PickCombo;
  alternatives: PickCombo[];
  matrix: { my: string[]; opp: string[]; net: number[][] };
  winCondition: string;
  notes: string[];
}

function combinations<T>(arr: T[], k: number): T[][] {
  const out: T[][] = [];
  const rec = (start: number, acc: T[]) => {
    if (acc.length === k) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      acc.push(arr[i]!);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

function typeSet(insts: PokemonInstance[]): Set<TypeName> {
  const s = new Set<TypeName>();
  for (const i of insts) for (const t of db.species(i.species).types) s.add(t);
  return s;
}

export function recommendPicks(input: TeamPreviewInput): PickRecommendation {
  const k = input.pickCount ?? 3;
  const field = neutralField();
  const my = input.myTeam.map(resolveInstance);
  const opp = input.oppTeam.map(resolveInstance);

  // 매트릭스: net[i][j] = 내 i 가 상대 j 에게 얼마나 유리한가
  const net: number[][] = my.map((m) =>
    opp.map((o) => evaluatePair(m, o, field).net)
  );

  const myIds = my.map((m) => m.species);
  const oppIds = opp.map((o) => o.species);
  const idx = my.map((_, i) => i);

  const combos: PickCombo[] = combinations(idx, k).map((combo) => {
    // 각 상대마다 내 픽 중 최고 net 으로 커버
    const coverage: CoverageCell[] = opp.map((o, j) => {
      let bestI = combo[0]!;
      for (const i of combo) if (net[i]![j]! > net[bestI]![j]!) bestI = i;
      return {
        opp: oppIds[j]!,
        oppName: db.species(oppIds[j]!).name_ko,
        bestPick: myIds[bestI]!,
        bestPickName: db.species(myIds[bestI]!).name_ko,
        net: net[bestI]![j]!,
      };
    });
    const score = coverage.reduce((s, c) => s + c.net, 0);
    const uncovered = coverage.filter((c) => c.net < 0).map((c) => c.oppName);
    const diversity = typeSet(combo.map((i) => my[i]!)).size;
    return {
      picks: combo.map((i) => myIds[i]!),
      pickNames: combo.map((i) => db.species(myIds[i]!).name_ko),
      score: score + diversity * 2, // 타입 다양성(수비 시너지) 소폭 가산
      coverage,
      uncovered,
      typeDiversity: diversity,
    };
  });

  combos.sort((a, b) => b.score - a.score);
  const best = combos[0]!;
  const alternatives = combos.slice(1, 4);

  // 승리 조건: best 픽 중 평균 net 이 가장 높은 에이스
  const ace = bestAce(best, net, myIds, opp.length);
  const winCondition =
    `${ace.name} 축으로 압박 — 상대 ${ace.coversName} 라인을 직접 처리. ` +
    (best.uncovered.length
      ? `단, ${best.uncovered.join(", ")} 는 불리하니 교체 사이클로 관리.`
      : `6마리 모두 무난히 상대 가능.`);

  const notes: string[] = [];
  // 스피드 컨트롤 메모
  const fastest = [...best.picks].sort(
    (a, b) =>
      effectiveSpeed(resolveInstance({ species: b, level: db.level(), moves: [] })) -
      effectiveSpeed(resolveInstance({ species: a, level: db.level(), moves: [] }))
  )[0]!;
  notes.push(`스피드 기준 선두는 ${db.species(fastest).name_ko}.`);
  if (best.uncovered.length) {
    notes.push(`주의: ${best.uncovered.join(", ")} 매치업은 net 마이너스.`);
  }

  return {
    best,
    alternatives,
    matrix: { my: myIds, opp: oppIds, net },
    winCondition,
    notes,
  };
}

function bestAce(
  combo: PickCombo,
  net: number[][],
  myIds: string[],
  oppCount: number
): { name: string; coversName: string } {
  let bestId = combo.picks[0]!;
  let bestAvg = -Infinity;
  let coversIdx = 0;
  for (const id of combo.picks) {
    const i = myIds.indexOf(id);
    const row = net[i]!;
    const avg = row.reduce((s, v) => s + v, 0) / oppCount;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestId = id;
      coversIdx = row.indexOf(Math.max(...row));
    }
  }
  return {
    name: db.species(bestId).name_ko,
    coversName: db.species(combo.coverage[coversIdx]?.opp ?? combo.picks[0]!).name_ko,
  };
}

function neutralField() {
  return { weather: null, terrain: null, trickRoom: 0, tailwindSelf: 0, tailwindOpp: 0 } as const;
}
