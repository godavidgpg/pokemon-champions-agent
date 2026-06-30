/**
 * 선출 추천 CLI (기획서 §2-A).
 * 사용법: npm run pick -- examples/team-preview.json [--no-llm]
 */
import { readFileSync } from "node:fs";
import { recommendPicks } from "../engine/teampick.js";
import { explainPicks } from "../llm/coach.js";
import { llmStatus } from "../llm/upstage.js";
import type { TeamPreviewInput } from "../types.js";

async function main() {
  const path = process.argv[2];
  const noLlm = process.argv.includes("--no-llm");
  if (!path) {
    console.error("사용법: npm run pick -- <team-preview.json> [--no-llm]");
    process.exit(1);
  }

  const input = JSON.parse(readFileSync(path, "utf8")) as TeamPreviewInput;
  const rec = recommendPicks(input);

  console.log("\n=== 선출 추천 (Team Preview) ===");
  console.log(`레귤레이션: ${input.regulation} / ${input.format}`);
  console.log(`\n▶ 추천 3선출: ${rec.best.pickNames.join(", ")}  (점수 ${rec.best.score})`);
  console.log(`승리 조건: ${rec.winCondition}`);

  console.log("\n[ 상대별 커버리지 ]");
  for (const c of rec.best.coverage) {
    const tag = c.net >= 20 ? "유리" : c.net <= -20 ? "불리" : "호각";
    console.log(`  vs ${pad(c.oppName, 16)} → ${pad(c.bestPickName, 16)} net ${sign(c.net)} (${tag})`);
  }

  console.log("\n[ 대안 선출 ]");
  for (const alt of rec.alternatives) {
    console.log(`  ${alt.pickNames.join(", ")} (점수 ${alt.score}, 미해결 ${alt.uncovered.length})`);
  }

  if (rec.notes.length) console.log("\n메모: " + rec.notes.join(" / "));

  if (!noLlm) {
    const { enabled, model } = llmStatus();
    if (enabled) {
      process.stdout.write(`\n[Solar ${model}] 코치 해설 생성 중...\n`);
      const text = await explainPicks(rec);
      if (text) console.log("\n" + text + "\n");
    } else {
      console.log("\n(LLM 비활성 — 순수 수치 엔진 결과. .env 에 UPSTAGE_API_KEY 설정 시 해설 추가)\n");
    }
  }
}

function pad(s: string, n: number): string {
  const len = [...s].reduce((a, c) => a + (c.charCodeAt(0) > 127 ? 2 : 1), 0);
  return s + " ".repeat(Math.max(0, n - len));
}
function sign(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

main();
