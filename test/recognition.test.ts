import { describe, it, expect } from "vitest";
import { matchSpecies } from "../src/recognition/match.js";
import { parseBattleState } from "../src/recognition/parse.js";
import type { OcrResult, OcrWord } from "../src/recognition/ocr.js";

const word = (text: string, cx: number, cy: number): OcrWord => ({
  text,
  confidence: 0.95,
  cx,
  cy,
  box: [{ x: cx, y: cy }],
});

describe("이름 매칭 (퍼지)", () => {
  it("영문 OCR → id", () => {
    expect(matchSpecies("Garchomp")?.item.id).toBe("garchomp");
    expect(matchSpecies("Heatran")?.item.id).toBe("heatran");
  });
  it("한국어 OCR → id", () => {
    expect(matchSpecies("히드런")?.item.id).toBe("heatran");
    expect(matchSpecies("한카리아스")?.item.id).toBe("garchomp");
  });
  it("부분/오타 허용", () => {
    expect(matchSpecies("Landorus")?.item.id).toBe("landorus_therian");
    expect(matchSpecies("Charizard")?.item.id).toBe("charizard_mega_y");
  });
  it("관계없는 토큰은 null", () => {
    expect(matchSpecies("HP")).toBeNull();
    expect(matchSpecies("100%")).toBeNull();
  });
});

describe("OCR → BattleState 파싱", () => {
  // 화면 모사: 위쪽 상대(히드런, 100%), 아래쪽 나(한카리아스, 201/201)
  const ocr: OcrResult = {
    width: 600,
    height: 300,
    fullText: "",
    words: [
      word("Heatran", 100, 50),
      word("HP", 50, 106),
      word("100%", 120, 106),
      word("Garchomp", 120, 183),
      word("201", 55, 236),
      word("/", 95, 236),
      word("201", 130, 236),
    ],
  };

  it("% 는 상대, 실수치는 나 (기획서 §1)", () => {
    const { battleState } = parseBattleState(ocr);
    expect(battleState.self.active.species).toBe("garchomp");
    expect(battleState.self.active.hpCur).toBe(201);
    expect(battleState.self.active.hpMax).toBe(201);
    expect(battleState.opp.active.species).toBe("heatran");
    expect(battleState.opp.active.hpPct).toBe(100);
  });

  it("분리된 201 / 201 토큰을 cur/max 로 합친다", () => {
    const { debug } = parseBattleState(ocr);
    const abs = debug.hpReadings.find((r) => r.kind === "absolute");
    expect(abs?.cur).toBe(201);
    expect(abs?.max).toBe(201);
  });
});
