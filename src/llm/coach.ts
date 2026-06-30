/**
 * 코치 해설 생성 — 수치 엔진의 결과(JSON)를 Solar 가 자연어로 풀어준다.
 * "근거 설명·예측·블러핑 판단" 만 LLM 에 위임 (기획서 §5-3). 수치 계산은 절대 LLM 에 맡기지 않는다.
 */
import { solarChat } from "./upstage.js";
import type { PickRecommendation } from "../engine/teampick.js";
import type { TurnAdvice } from "../engine/turn.js";

const SYSTEM = `당신은 포켓몬 챔피언스(싱글) 실시간 전략 코치다.
주어진 '수치 엔진 결과(JSON)'는 이미 계산된 사실이다. 너는 그 수치를 신뢰하고, 수치를 바꾸지 말고, 오직 사람이 빠르게 이해할 자연어 해설만 작성한다.
규칙:
- 한국어, 군더더기 없이.
- 확정/난수 표현과 % 는 엔진 값 그대로 인용.
- 과장 금지. "의미 있는 분기"(불리 매치업, 교체·테라·메가 타이밍, 확정 처치 기회)에서만 강조.
- 너는 보조 코치다. 최종 선택은 플레이어 몫임을 전제로.`;

/** 선출 추천 해설 (3~5문장). LLM 비활성 시 null. */
export async function explainPicks(rec: PickRecommendation): Promise<string | null> {
  const payload = {
    추천_선출: rec.best.pickNames,
    커버리지: rec.best.coverage.map((c) => ({
      상대: c.oppName,
      담당: c.bestPickName,
      유불리: c.net,
    })),
    미해결_위협: rec.best.uncovered,
    승리조건_초안: rec.winCondition,
    메모: rec.notes,
  };
  return solarChat(
    [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content:
          `다음 선출 분석 결과를 코치 톤으로 해설해줘. ` +
          `왜 이 3마리인지, 어떻게 이기는지(승리조건), 무엇을 조심할지 순서로 3~5문장.\n\n` +
          JSON.stringify(payload, null, 2),
      },
    ],
    { maxTokens: 450 }
  );
}

/** 턴 추천 해설 (1~2문장, §6-3 짧게). LLM 비활성 시 null. */
export async function explainTurn(advice: TurnAdvice): Promise<string | null> {
  const payload = {
    선공: advice.speed.first,
    내_스피드: advice.speed.selfSpeed,
    상대_스피드: advice.speed.oppSpeed,
    상대_위협: advice.threat,
    내_기술_옵션: advice.options.slice(0, 3).map((o) => ({
      기술: o.moveName,
      판정: o.koLabel,
      점수: o.score,
    })),
    교체제안: advice.switchSuggestion,
    주의: advice.cautions,
  };
  return solarChat(
    [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content:
          `이번 턴 추천을 1~2문장으로 압축 해설해줘. 가장 가치 있는 행동과 핵심 주의 1개만.\n\n` +
          JSON.stringify(payload, null, 2),
      },
    ],
    { maxTokens: 200 }
  );
}
