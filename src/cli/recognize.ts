/**
 * 화면 인식 CLI (기획서 §5-1).
 * 사용법: npm run recognize -- <스크린샷.png> [--advise]
 *   --advise 를 붙이면 인식한 BattleState 를 그대로 턴 어드바이저에 통과시켜 추천까지 출력.
 */
import { ocrImageFile } from "../recognition/ocr.js";
import { parseBattleState } from "../recognition/parse.js";
import { adviseTurn } from "../engine/turn.js";
import { db } from "../db/index.js";

async function main() {
  const path = process.argv[2];
  const doAdvise = process.argv.includes("--advise");
  if (!path) {
    console.error("사용법: npm run recognize -- <스크린샷.png> [--advise]");
    process.exit(1);
  }

  console.log(`[Upstage OCR] ${path} 분석 중...`);
  const ocr = await ocrImageFile(path);
  console.log(`인식 단어 ${ocr.words.length}개 (${ocr.width}x${ocr.height})`);

  const { battleState, warnings, debug } = parseBattleState(ocr);

  console.log("\n[ 인식된 포켓몬 ]");
  for (const s of debug.speciesHits) console.log(`  ${s.name_ko} (${s.id})  y=${s.cy}  score=${s.score}`);
  console.log("\n[ 인식된 HP ]");
  for (const r of debug.hpReadings) {
    console.log(`  ${r.kind === "pct" ? `${r.pct}%` : `${r.cur}/${r.max}`}  y=${Math.round(r.cy)}`);
  }

  const meName = db.species(battleState.self.active.species).name_ko;
  const oppName = db.species(battleState.opp.active.species).name_ko;
  console.log(`\n→ 추정: 나 = ${meName}, 상대 = ${oppName}`);
  if (warnings.length) console.log("⚠ " + warnings.join(" / "));

  console.log("\n[ BattleState JSON ]");
  console.log(JSON.stringify(battleState, null, 2));

  if (doAdvise) {
    const advice = adviseTurn(battleState);
    console.log("\n=== 턴 추천 ===");
    console.log(advice.oneLiner);
    for (const o of advice.options.slice(0, 3)) console.log(`  ${o.moveName}: ${o.koLabel} (${o.minPct}~${o.maxPct}%)`);
  }
}

main().catch((e) => {
  console.error("실패:", (e as Error).message);
  process.exit(1);
});
