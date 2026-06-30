/**
 * 엔진 HTTP 서버 (기획서 §7: 안드로이드 앱이 호출하는 백엔드).
 * 완성된 추론 엔진을 그대로 노출한다. 의존성 0 (node:http).
 *
 *   POST /pick    body: TeamPreviewInput  → 선출 추천(+Solar 해설)
 *   POST /advise  body: BattleState       → 턴 추천(+Solar 해설)
 *   GET  /health                          → 상태
 *
 * 실행: npm run serve   (기본 포트 8787, PORT 환경변수로 변경)
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { recommendPicks } from "../src/engine/teampick.js";
import { adviseTurn } from "../src/engine/turn.js";
import { explainPicks, explainTurn } from "../src/llm/coach.js";
import { llmStatus } from "../src/llm/upstage.js";
import type { TeamPreviewInput, BattleState } from "../src/types.js";

const PORT = Number(process.env.PORT ?? 8787);

function send(res: ServerResponse, code: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  });
  res.end(json);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});

    const url = req.url ?? "/";
    if (req.method === "GET" && url === "/health") {
      return send(res, 200, { ok: true, llm: llmStatus() });
    }

    if (req.method === "POST" && url === "/pick") {
      const input = JSON.parse(await readBody(req)) as TeamPreviewInput;
      const noLlm = "no_llm" in (input as unknown as Record<string, unknown>);
      const rec = recommendPicks(input);
      const explanation = noLlm ? null : await explainPicks(rec);
      return send(res, 200, { ...rec, explanation });
    }

    if (req.method === "POST" && url === "/advise") {
      const state = JSON.parse(await readBody(req)) as BattleState;
      const noLlm = "no_llm" in (state as unknown as Record<string, unknown>);
      const advice = adviseTurn(state);
      const explanation = noLlm ? null : await explainTurn(advice);
      return send(res, 200, { ...advice, explanation });
    }

    return send(res, 404, { error: "not found", routes: ["/health", "POST /pick", "POST /advise"] });
  } catch (err) {
    return send(res, 400, { error: (err as Error).message });
  }
});

server.listen(PORT, () => {
  const { enabled, model } = llmStatus();
  console.log(`[engine-server] http://localhost:${PORT}  (LLM ${enabled ? `on: ${model}` : "off"})`);
  console.log(`  POST /pick   POST /advise   GET /health`);
});
