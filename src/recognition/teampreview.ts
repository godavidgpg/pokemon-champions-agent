/**
 * 팀 프리뷰 화면 인식 (기획서 §2-A, §5-1).
 *
 * 실제 챔피언스 팀프리뷰 레이아웃(검증됨):
 *   - 왼쪽 = 내 팀: [이름 텍스트] + 그 아래 [도구 텍스트] + 성별. → OCR 로 100% 읽힘.
 *   - 오른쪽 = 상대: [스프라이트] + [타입 아이콘] + 성별, 이름 없음. → 스프라이트/타입아이콘 인식 필요(후속).
 *
 * 이 파서는 OCR 토큰만으로 "내 팀 6마리(이름+도구)"를 추출하고,
 * 상대는 성별/슬롯만 잡아 placeholder 로 둔다(스프라이트 인식이 채울 자리).
 */
import { resolveSpeciesId, resolveItemId, db } from "../db/index.js";
import { matchSpecies } from "./match.js";
import type { OcrResult, OcrWord } from "./ocr.js";

export interface MyPreviewSlot {
  nameKo: string;
  speciesId: string | null; // DB 미등록이면 null (Champions 전용 종)
  itemKo: string | null;
  itemId: string | null;
  cy: number;
}
export interface OppPreviewSlot {
  index: number;
  genderKo: string | null;
  recognized: false; // 스프라이트/타입아이콘 인식 전
}
export interface TeamPreviewRecognition {
  myTeam: MyPreviewSlot[];
  oppTeam: OppPreviewSlot[];
  unknownMine: string[]; // DB 에 없는 내 포켓몬 이름(데이터 확장 필요)
  warnings: string[];
}

const GENDER = new Set(["♀", "♂"]);

/** cy 로 행 클러스터링. */
function rows(words: OcrWord[], tol = 30): OcrWord[][] {
  const sorted = [...words].sort((a, b) => a.cy - b.cy);
  const out: OcrWord[][] = [];
  for (const w of sorted) {
    const r = out.find((g) => Math.abs(g[0]!.cy - w.cy) < tol);
    if (r) r.push(w);
    else out.push([w]);
  }
  return out;
}

export function parseTeamPreview(ocr: OcrResult): TeamPreviewRecognition {
  const W = ocr.width || 1995;
  const warnings: string[] = [];

  // 좌/우 컬럼 분리 (화면 폭 기준)
  const left = ocr.words.filter((w) => w.cx < W * 0.32 && !GENDER.has(w.text));
  const rightGenders = ocr.words.filter((w) => w.cx > W * 0.8 && GENDER.has(w.text));

  // 왼쪽: 이름 행(종족 매칭되는 토큰) → 바로 아래 토큰 = 도구
  const nameHits = left
    .map((w) => ({ w, hit: matchSpecies(w.text, 0.62) }))
    .filter((x) => x.hit)
    .sort((a, b) => a.w.cy - b.w.cy);

  const usedAsName = new Set(nameHits.map((n) => n.w));
  const myTeam: MyPreviewSlot[] = [];
  const unknownMine: string[] = [];

  for (const n of nameHits) {
    // 이 이름 아래 30~90px 사이에서 가장 가까운 비(非)이름 토큰을 도구로
    const itemTok = left
      .filter((w) => !usedAsName.has(w) && w.cy > n.w.cy + 10 && w.cy < n.w.cy + 95)
      .sort((a, b) => Math.abs(a.cy - n.w.cy) - Math.abs(b.cy - n.w.cy))[0];
    const nameKo = n.hit!.item.name_ko;
    myTeam.push({
      nameKo,
      speciesId: db.hasSpecies(n.hit!.item.id) ? n.hit!.item.id : resolveSpeciesIdOrNull(n.w.text),
      itemKo: itemTok?.text ?? null,
      itemId: resolveItemId(itemTok?.text),
      cy: n.w.cy,
    });
  }

  // 매칭 안 된(=DB 미등록) 이름 후보: 좌측에서 종족매칭 실패한 '이름처럼 생긴' 토큰
  // (도구/성별/UI 텍스트 제외). 휴리스틱: 길이 2~7 한글, 도구로 안 쓰인 것.
  const uiNoise = new Set(["포랑", "랭크배틀", "싱글배틀", "선택", "완료", "싸울", "포켓몬을", "3마리", "선택해", "주십시오."]);
  const itemTokens = new Set(myTeam.map((m) => m.itemKo).filter(Boolean) as string[]);
  for (const w of left) {
    const t = w.text.trim();
    if (uiNoise.has(t) || itemTokens.has(t) || /\d/.test(t)) continue;
    if (usedAsName.has(w)) continue;
    if (resolveItemId(t)) continue; // 등록된 도구명(생명의구슬 등)은 이름이 아님
    if (/(열매|점토|구슬|음식|나이트|스카프|안경|머리띠|조끼|에너지|구두|방울)$/.test(t)) continue; // 도구 접미사 휴리스틱
    if (/^[가-힣]{2,7}$/.test(t) && !myTeam.some((m) => m.nameKo === t)) {
      unknownMine.push(t);
    }
  }

  if (myTeam.length < 6) {
    warnings.push(`내 팀 ${myTeam.length}/6 인식 — 나머지는 DB 미등록(${unknownMine.join(", ") || "?"}) 가능성. Champions Pokédex 확장 필요.`);
  }

  // 오른쪽: 성별로 슬롯 추정 (이름 없음 → 스프라이트 인식 전 placeholder)
  const oppTeam: OppPreviewSlot[] = [0, 1, 2, 3, 4, 5].map((i) => ({
    index: i,
    genderKo: rightGenders[i]?.text ?? null,
    recognized: false as const,
  }));
  warnings.push("상대 팀은 화면에 이름이 없음 → 스프라이트/타입아이콘 인식 필요(미구현).");

  return { myTeam, oppTeam, unknownMine, warnings };
}

function resolveSpeciesIdOrNull(text: string): string | null {
  const id = resolveSpeciesId(text);
  return db.hasSpecies(id) ? id : null;
}
