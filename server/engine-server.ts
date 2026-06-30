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
import { ocrImageBuffer } from "../src/recognition/ocr.js";
import { parseBattleState } from "../src/recognition/parse.js";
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

function readBodyBuffer(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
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

    // 화면 스크린샷(이미지 바이트) → OCR → BattleState → (옵션) 턴 추천
    // body: 원본 이미지 바이트 (Content-Type: image/png 등).  ?advise=1 이면 추천까지.
    if (req.method === "POST" && url.startsWith("/recognize")) {
      const buf = await readBodyBuffer(req);
      if (buf.length === 0) return send(res, 400, { error: "empty image body" });
      const ocr = await ocrImageBuffer(new Uint8Array(buf));
      const recognized = parseBattleState(ocr);
      const wantAdvise = url.includes("advise=1");
      if (!wantAdvise) return send(res, 200, recognized);
      const advice = adviseTurn(recognized.battleState);
      const explanation = await explainTurn(advice);
      return send(res, 200, { recognized, advice: { ...advice, explanation } });
    }

    return send(res, 404, { error: "not found", routes: ["/health", "POST /pick", "POST /advise", "POST /recognize"] });
  } catch (err) {
    return send(res, 400, { error: (err as Error).message });
  }
});

server.listen(PORT, () => {
  const { enabled, model } = llmStatus();
  console.log(`[engine-server] http://localhost:${PORT}  (LLM ${enabled ? `on: ${model}` : "off"})`);
  console.log(`  POST /pick   POST /advise   GET /health`);
});
