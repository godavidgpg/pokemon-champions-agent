/**
 * 빠른 데미지 계산 CLI.
 * 사용법: npm run calc -- <공격포켓몬> <기술> <방어포켓몬>
 * 예:     npm run calc -- garchomp earthquake heatran
 * 세트는 sample_sets[0] 으로 자동 보강.
 */
import { db } from "../db/index.js";
import { resolveInstance } from "../engine/resolve.js";
import { calcDamage } from "../engine/damage.js";
import { effectivenessLabel } from "../engine/typechart.js";

function main() {
  const [, , atkId, moveId, defId] = process.argv;
  if (!atkId || !moveId || !defId) {
    console.error("사용법: npm run calc -- <공격포켓몬> <기술> <방어포켓몬>");
    console.error("예시:   npm run calc -- 한카리아스 지진 히드런");
    console.error("\n등록된 포켓몬:");
    for (const s of db.allSpecies()) console.error(`  ${s.name_ko}  (= ${s.id})`);
    process.exit(1);
  }

  const atk = resolveInstance({ species: atkId, level: db.level(), moves: [] });
  const def = resolveInstance({ species: defId, level: db.level(), moves: [] });
  const res = calcDamage(atk, def, moveId);

  const an = db.species(atkId).name_ko;
  const dn = db.species(defId).name_ko;
  const mn = db.move(moveId).name_ko;

  console.log(`\n${an}  ─[${mn}]→  ${dn}`);
  console.log(`타입 상성 : ${res.effectiveness}배 (${effectivenessLabel(res.effectiveness)})`);
  console.log(`데미지     : ${res.minDamage} ~ ${res.maxDamage}  (${res.minPct}% ~ ${res.maxPct}%)`);
  console.log(`처치 판정  : ${res.koLabel}`);
  console.log(`16 난수 롤 : [${res.rolls.join(", ")}]`);
  console.log(`방어 HP    : ${res.defenderHp} / ${res.defenderHpMax}\n`);
}

main();
