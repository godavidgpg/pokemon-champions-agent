import { describe, it, expect } from "vitest";
import { db } from "../src/db/index.js";
import { effectiveness } from "../src/engine/typechart.js";
import { computeStats, calcStat } from "../src/engine/stats.js";
import { calcDamage } from "../src/engine/damage.js";
import { compareSpeed } from "../src/engine/speed.js";
import { resolveInstance } from "../src/engine/resolve.js";
import { recommendPicks } from "../src/engine/teampick.js";
import { adviseTurn } from "../src/engine/turn.js";
import type { BattleState, PokemonInstance, TeamPreviewInput } from "../src/types.js";

const inst = (species: string, extra: Partial<PokemonInstance> = {}): PokemonInstance =>
  resolveInstance({ species, level: 50, moves: [], ...extra });

describe("타입 상성표", () => {
  it("불꽃 → 풀 = 2배", () => {
    expect(effectiveness("Fire", ["Grass"])).toBe(2);
  });
  it("땅 → 불꽃/강철(히드런) = 4배", () => {
    expect(effectiveness("Ground", ["Fire", "Steel"])).toBe(4);
  });
  it("땅 → 비행(랜드로스) = 0배", () => {
    expect(effectiveness("Ground", ["Ground", "Flying"])).toBe(0);
  });
  it("드래곤 → 페어리 = 0배", () => {
    expect(effectiveness("Dragon", ["Fairy"])).toBe(0);
  });
  it("테라 발동 시 방어 타입은 테라 단일 타입", () => {
    // 한카리아스(드래곤/땅)가 테라 불꽃 → 물 기술은 2배(불꽃 약점)
    expect(effectiveness("Water", ["Dragon", "Ground"], { teraType: "Fire" })).toBe(2);
  });
});

describe("실능력치 계산", () => {
  it("HP 공식: 한카리아스 252 HP = 215", () => {
    // base 108, ev 252, iv 31, lv 50 → (216+31+63)*0.5=155, +60 = 215
    expect(calcStat("hp", 108, 50, 252, 31)).toBe(215);
  });
  it("히드런 252 HP = 198", () => {
    expect(calcStat("hp", 91, 50, 252, 31)).toBe(198);
  });
  it("성격 보정 +스피드 1.1배 적용", () => {
    const neutral = calcStat("spe", 102, 50, 252, 31);
    const boosted = calcStat("spe", 102, 50, 252, 31, { plus: "spe", minus: "spa" });
    expect(boosted).toBe(Math.floor(neutral * 1.1));
  });
});

describe("데미지 난수 (§3)", () => {
  it("16개 롤을 반환한다", () => {
    const res = calcDamage(inst("garchomp"), inst("heatran"), "earthquake");
    expect(res.rolls).toHaveLength(16);
  });
  it("한카리아스 지진 → 히드런 4배 확정 1타", () => {
    const res = calcDamage(inst("garchomp"), inst("heatran"), "earthquake");
    expect(res.effectiveness).toBe(4);
    expect(res.koLabel).toBe("확정 1타");
    expect(res.ohkoChance).toBe(1);
    expect(res.minDamage).toBeGreaterThanOrEqual(res.defenderHp);
  });
  it("부유(로토무)는 땅 기술 무효", () => {
    const res = calcDamage(inst("garchomp"), inst("rotom_wash"), "earthquake");
    expect(res.immune).toBe(true);
    expect(res.maxDamage).toBe(0);
  });
  it("최저 롤(85) ≤ 최고 롤(100)", () => {
    const res = calcDamage(inst("garchomp"), inst("tyranitar"), "earthquake");
    expect(res.rolls[0]!).toBeLessThanOrEqual(res.rolls[15]!);
  });
  it("난수 롤 분포는 85~100 비율 안에 든다", () => {
    const res = calcDamage(inst("gholdengo"), inst("kingambit"), "makeitrain");
    // 최저/최고 비율이 대략 0.85 안팎
    expect(res.minDamage / res.maxDamage).toBeGreaterThan(0.8);
  });
});

describe("스피드 / 선공", () => {
  const field: BattleState["field"] = { weather: null, terrain: null, trickRoom: 0, tailwindSelf: 0, tailwindOpp: 0 };
  it("구애스카프 한카리아스는 히드런보다 선공", () => {
    const v = compareSpeed(inst("garchomp", { item: "choice_scarf" }), inst("heatran"), field);
    expect(v.first).toBe("self");
    expect(v.selfSpeed).toBeGreaterThan(v.oppSpeed);
  });
  it("트릭룸이면 느린 쪽이 선공", () => {
    const trField = { ...field, trickRoom: 5 };
    const v = compareSpeed(inst("amoonguss"), inst("flutter_mane"), trField);
    // 모지헝(30) < 디오라네(135) → 트릭룸에서 모지헝 선공
    expect(v.first).toBe("self");
  });
});

describe("선출 엔진 (§2-A)", () => {
  const input: TeamPreviewInput = {
    regulation: "M-B",
    format: "singles",
    pickCount: 3,
    myTeam: ["garchomp", "gholdengo", "great_tusk", "rotom_wash", "dragonite", "amoonguss"].map((s) => ({
      species: s, level: 50, moves: [],
    })),
    oppTeam: ["flutter_mane", "kingambit", "heatran", "landorus_therian", "tyranitar", "charizard_mega_y"].map((s) => ({
      species: s, level: 50, moves: [],
    })),
  };
  it("정확히 3마리를 추천한다", () => {
    const rec = recommendPicks(input);
    expect(rec.best.picks).toHaveLength(3);
  });
  it("모든 상대 6마리에 대한 커버리지를 만든다", () => {
    const rec = recommendPicks(input);
    expect(rec.best.coverage).toHaveLength(6);
  });
  it("최적 조합 점수 ≥ 대안 점수", () => {
    const rec = recommendPicks(input);
    for (const alt of rec.alternatives) expect(rec.best.score).toBeGreaterThanOrEqual(alt.score);
  });
});

describe("턴 어드바이저 (§2-B)", () => {
  const state: BattleState = {
    regulation: "M-B",
    format: "singles",
    field: { weather: null, terrain: null, trickRoom: 0, tailwindSelf: 0, tailwindOpp: 0 },
    self: {
      active: { species: "garchomp", level: 50, item: "choice_scarf", moves: ["earthquake", "outrage", "stoneedge", "scaleshot"], ev: { atk: 252, spe: 252 }, nature: { plus: "spe", minus: "spa" }, hpCur: 215, hpMax: 215 },
      bench: [{ species: "gholdengo", level: 50, moves: [] }],
    },
    opp: {
      active: { species: "heatran", level: 50, item: "leftovers", moves: [], hpPct: 100 },
      teamRemaining: [],
    },
  };
  it("최선의 기술로 지진(확정 1타)을 1순위 추천", () => {
    const advice = adviseTurn(state);
    expect(advice.options[0]!.move).toBe("earthquake");
    expect(advice.options[0]!.koLabel).toBe("확정 1타");
  });
  it("스카프 한카리아스가 선공", () => {
    const advice = adviseTurn(state);
    expect(advice.speed.first).toBe("self");
  });
  it("한 줄 추천 문자열을 만든다", () => {
    const advice = adviseTurn(state);
    expect(advice.oneLiner).toContain("지진");
  });
});
