/**
 * 턴 추천 CLI (기획서 §2-B, 부록 A BattleState 입력).
 * 사용법: npm run advise -- examples/battle-state.json [--no-llm]
 */
import { readFileSync } from "node:fs";
import { adviseTurn } from "../engine/turn.js";
import { explainTurn } from "../llm/coach.js";
import { llmStatus } from "../llm/upstage.js";
import { db } from "../db/index.js";
import type { BattleState } from "../types.js";

async function main() {
  const path = process.argv[2];
  const noLlm = process.argv.includes("--no-llm");
  if (!path) {
    console.error("사용법: npm run advise -- <battle-state.json> [--no-llm]");
    process.exit(1);
  }

  const state = JSON.parse(readFileSync(path, "utf8")) as BattleState;
  const advice = adviseTurn(state);

  const meName = db.species(state.self.active.species).name_ko;
  const oppName = db.species(state.opp.active.species).name_ko;

  console.log("\n=== 턴 추천 (Battle) ===");
  console.log(`${meName} (나)  vs  ${oppName} (상대)`);
  console.log(
    `스피드: 내 ${advice.speed.selfSpeed} / 상대 ${advice.speed.oppSpeed} → 선공 ${advice.speed.first}` +
      (advice.speed.trickRoom ? " [트릭룸]" : "")
  );
  if (advice.threat) {
    console.log(`상대 위협: ${advice.threat.moveName} (${advice.threat.koLabel}, 최대 ${advice.threat.maxPct}%)`);
  }

  console.log("\n[ 내 기술 옵션 (점수순) ]");
  for (const o of advice.options) {
    console.log(
      `  ${pad(o.moveName, 14)} ${pad(o.koLabel, 14)} ${pad(`${o.minPct}~${o.maxPct}%`, 14)} | ${o.rationale}`
    );
  }

  if (advice.switchSuggestion) {
    console.log(`\n[ 교체 제안 ] ${advice.switchSuggestion.name}: ${advice.switchSuggestion.reason}`);
  }
  if (advice.cautions.length) {
    console.log("\n[ 주의 ]");
    for (const c of advice.cautions) console.log(`  - ${c}`);
  }

  console.log("\n" + advice.oneLiner);

  if (!noLlm) {
    const { enabled, model } = llmStatus();
    if (enabled) {
      process.stdout.write(`\n[Solar ${model}] 코치 해설...\n`);
      const text = await explainTurn(advice);
      if (text) console.log(text + "\n");
    } else {
      console.log("\n(LLM 비활성 — 순수 수치 엔진 결과)\n");
    }
  }
}

function pad(s: string, n: number): string {
  const len = [...s].reduce((a, c) => a + (c.charCodeAt(0) > 127 ? 2 : 1), 0);
  return s + " ".repeat(Math.max(0, n - len));
}

main();
