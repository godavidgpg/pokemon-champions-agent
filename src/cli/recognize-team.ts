/**
 * 팀 프리뷰 인식 CLI (기획서 §2-A).
 * 사용법: npm run recognize-team -- <팀프리뷰.png>
 */
import { ocrImageFile } from "../recognition/ocr.js";
import { parseTeamPreview } from "../recognition/teampreview.js";

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("사용법: npm run recognize-team -- <팀프리뷰.png>");
    process.exit(1);
  }
  console.log(`[Upstage OCR] ${path} 분석 중...`);
  const ocr = await ocrImageFile(path);
  const r = parseTeamPreview(ocr);

  console.log(`\n[ 내 팀 인식 (${r.myTeam.length}마리) ]`);
  for (const m of r.myTeam) {
    const sp = m.speciesId ? `✅${m.speciesId}` : "❔미등록";
    const it = m.itemId ? `✅${m.itemId}` : m.itemKo ? `❔${m.itemKo}` : "-";
    console.log(`  ${pad(m.nameKo, 14)} ${pad(sp, 18)} 도구: ${it}`);
  }

  if (r.unknownMine.length) console.log(`\n[ DB 미등록(확장 필요) ] ${r.unknownMine.join(", ")}`);

  console.log(`\n[ 상대 팀 ] 이름 미표시 → 스프라이트 인식 대기`);
  for (const o of r.oppTeam) console.log(`  슬롯${o.index + 1}: 성별 ${o.genderKo ?? "?"}`);

  if (r.warnings.length) console.log("\n⚠ " + r.warnings.join("\n⚠ "));
}

function pad(s: string, n: number): string {
  const len = [...s].reduce((a, c) => a + (c.charCodeAt(0) > 127 ? 2 : 1), 0);
  return s + " ".repeat(Math.max(0, n - len));
}

main().catch((e) => {
  console.error("실패:", (e as Error).message);
  process.exit(1);
});
