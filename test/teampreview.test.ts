import { describe, it, expect } from "vitest";
import { parseTeamPreview } from "../src/recognition/teampreview.js";
import type { OcrResult, OcrWord } from "../src/recognition/ocr.js";

const w = (text: string, cx: number, cy: number): OcrWord => ({
  text, confidence: 0.95, cx, cy, box: [{ x: cx, y: cy }],
});

// 실제 챔피언스 팀프리뷰 OCR 좌표(스크린샷 1995x1125 기준)
const ocr: OcrResult = {
  width: 1995, height: 1125, fullText: "",
  words: [
    w("포랑", 358, 132), w("Mon", 1771, 132),
    w("한카리아스", 223, 203), w("자뭉열매", 250, 251),
    w("번치코", 196, 334), w("번치코나이트", 275, 382),
    w("나인테일", 210, 465), w("빛의점토", 250, 513),
    w("따라큐", 195, 596), w("생명의구슬", 262, 643),
    w("누리레느", 209, 727), w("먹다남은음식", 275, 773),
    w("라이츄", 196, 857), w("라이츄나이트Y", 284, 904),
    w("♂", 1836, 391), w("♀", 1837, 522),
    w("0/3", 238, 991), w("선택", 412, 991), w("완료", 477, 991),
  ],
};

describe("팀 프리뷰 인식 (실제 좌표)", () => {
  const r = parseTeamPreview(ocr);

  it("내 팀 이름을 좌측 컬럼에서 읽고, DB 등록 종은 매칭한다", () => {
    const chomp = r.myTeam.find((m) => m.speciesId === "garchomp");
    expect(chomp).toBeTruthy();
    expect(chomp!.nameKo).toBe("한카리아스");
  });

  it("DB 미등록 챔피언스 종을 이름으로 정확히 잡아낸다", () => {
    for (const name of ["번치코", "나인테일", "따라큐", "누리레느", "라이츄"]) {
      expect(r.unknownMine).toContain(name);
    }
  });

  it("도구명을 이름으로 오인하지 않는다", () => {
    for (const item of ["자뭉열매", "번치코나이트", "빛의점토", "생명의구슬", "먹다남은음식", "라이츄나이트Y"]) {
      expect(r.unknownMine).not.toContain(item);
    }
  });

  it("상대 6슬롯 + 성별을 잡는다(이름은 미표시)", () => {
    expect(r.oppTeam).toHaveLength(6);
    expect(r.oppTeam[0]!.genderKo).toBe("♂");
    expect(r.oppTeam[1]!.genderKo).toBe("♀");
    expect(r.oppTeam.every((o) => o.recognized === false)).toBe(true);
  });
});
