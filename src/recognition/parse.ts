/**
 * OCR 결과 → BattleState (기획서 §5-1, 부록 A).
 *
 * 핵심 신호(기획서 §1): 내 포켓몬 HP 는 실수치(201/201), 상대는 % 표기.
 *  → cur/max 로 읽힌 포켓몬 = 나, % 로 읽힌 포켓몬 = 상대. (위치는 보조 판단)
 *
 * 한 장의 스크린샷으로는 액티브 2마리 + HP 까지가 현실적. 벤치/상대 잔여는 미상으로 둔다.
 */
import { db } from "../db/index.js";
import { matchSpeciesFromTokens } from "./match.js";
import type { OcrResult, OcrWord } from "./ocr.js";
import type { BattleState } from "../types.js";

interface HpReading {
  kind: "pct" | "absolute";
  pct?: number;
  cur?: number;
  max?: number;
  cy: number;
  cx: number;
}

export interface RecognizedBattle {
  battleState: BattleState;
  warnings: string[];
  debug: {
    speciesHits: { id: string; name_ko: string; cy: number; score: number }[];
    hpReadings: HpReading[];
  };
}

const NUM = /^\d{1,3}$/;
const PCT = /^(\d{1,3})%$/;
const ABS = /^(\d{1,3})\/(\d{1,3})$/;

/** cy 기준으로 같은 줄끼리 묶기. */
function groupRows(words: OcrWord[], tol = 16): OcrWord[][] {
  const sorted = [...words].sort((a, b) => a.cy - b.cy);
  const rows: OcrWord[][] = [];
  for (const w of sorted) {
    const row = rows.find((r) => Math.abs(r[0]!.cy - w.cy) < tol);
    if (row) row.push(w);
    else rows.push([w]);
  }
  for (const r of rows) r.sort((a, b) => a.cx - b.cx);
  return rows;
}

function parseHpReadings(words: OcrWord[]): HpReading[] {
  const out: HpReading[] = [];
  for (const row of groupRows(words)) {
    for (let i = 0; i < row.length; i++) {
      const t = row[i]!.text.trim();
      const pct = PCT.exec(t);
      if (pct) {
        out.push({ kind: "pct", pct: Number(pct[1]), cy: row[i]!.cy, cx: row[i]!.cx });
        continue;
      }
      const abs = ABS.exec(t.replace(/\s/g, ""));
      if (abs) {
        out.push({ kind: "absolute", cur: Number(abs[1]), max: Number(abs[2]), cy: row[i]!.cy, cx: row[i]!.cx });
        continue;
      }
      // "201" "/" "201" 처럼 분리된 경우
      if (NUM.test(t) && row[i + 1]?.text.trim() === "/" && row[i + 2] && NUM.test(row[i + 2]!.text.trim())) {
        out.push({
          kind: "absolute",
          cur: Number(t),
          max: Number(row[i + 2]!.text.trim()),
          cy: row[i]!.cy,
          cx: row[i]!.cx,
        });
        i += 2;
      }
    }
  }
  return out;
}

/** 종족 hit 에 가장 가까운(주로 아래쪽) HP 읽기를 연결. */
function nearestHp(cy: number, readings: HpReading[], usedSet: Set<number>): { idx: number; r: HpReading } | null {
  let bestIdx = -1;
  let bestR: HpReading | null = null;
  let bestD = Infinity;
  readings.forEach((r, idx) => {
    if (usedSet.has(idx)) return;
    const below = r.cy >= cy - 8; // 이름 아래/근처
    const d = Math.abs(r.cy - cy) + (below ? 0 : 60); // 위쪽은 페널티
    if (d < bestD) {
      bestD = d;
      bestIdx = idx;
      bestR = r;
    }
  });
  return bestR ? { idx: bestIdx, r: bestR } : null;
}

export function parseBattleState(ocr: OcrResult, regulation = "M-B"): RecognizedBattle {
  const warnings: string[] = [];

  const speciesHits = matchSpeciesFromTokens(
    ocr.words.map((w) => ({ text: w.text, cy: w.cy, cx: w.cx }))
  ).sort((a, b) => a.cy - b.cy);

  const hpReadings = parseHpReadings(ocr.words);

  // 종족마다 HP 연결
  const used = new Set<number>();
  const annotated = speciesHits.map((s) => {
    const hp = nearestHp(s.cy, hpReadings, used);
    if (hp) used.add(hp.idx);
    return { ...s, hp: hp?.r };
  });

  // self = 실수치(absolute) / opp = % (기획서 §1). 위치(아래=나)로 보조.
  let self = annotated.find((a) => a.hp?.kind === "absolute");
  let opp = annotated.find((a) => a.hp?.kind === "pct");

  // 신호가 부족하면 위치로: 위쪽=상대, 아래쪽=나
  if (!self || !opp) {
    const byPos = [...annotated].sort((a, b) => a.cy - b.cy);
    if (!opp && byPos.length) opp = byPos[0];
    if (!self && byPos.length > 1) self = byPos[byPos.length - 1];
    warnings.push("HP 표기(% vs 수치) 신호가 부족 — 화면 상/하 위치로 self/opp 추정");
  }

  if (!self) warnings.push("내 액티브 포켓몬을 인식하지 못함");
  if (!opp) warnings.push("상대 액티브 포켓몬을 인식하지 못함");

  const selfId = self?.id ?? "garchomp";
  const oppId = opp?.id ?? "heatran";

  const battleState: BattleState = {
    regulation,
    format: "singles",
    field: { weather: null, terrain: null, trickRoom: 0, tailwindSelf: 0, tailwindOpp: 0 },
    self: {
      active: {
        species: selfId,
        level: db.level(),
        moves: [], // sample set 으로 보강됨
        ...(self?.hp?.kind === "absolute"
          ? { hpCur: self.hp.cur, hpMax: self.hp.max }
          : {}),
      },
      bench: [],
    },
    opp: {
      active: {
        species: oppId,
        level: db.level(),
        moves: [],
        hpPct: opp?.hp?.kind === "pct" ? opp.hp.pct : 100,
      },
      teamRemaining: [],
    },
  };

  return {
    battleState,
    warnings,
    debug: {
      speciesHits: speciesHits.map((s) => ({ id: s.id, name_ko: s.name_ko, cy: Math.round(s.cy), score: Number(s.score.toFixed(2)) })),
      hpReadings,
    },
  };
}
