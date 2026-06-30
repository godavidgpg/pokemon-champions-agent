/**
 * Upstage Solar API 클라이언트 (OpenAI 호환). 기획서 §5-3 LLM 해설 레이어.
 * 결정론적 수치 엔진이 산출한 근거를 받아 "자연어 해설"만 생성한다.
 * 키가 없거나 ENABLE_LLM=0 이면 호출하지 않고 null 을 반환 → 엔진은 LLM 없이도 동작.
 */
import { config } from "../config.js";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  model?: string;
}

/** Solar 채팅 호출. 실패/비활성 시 null. */
export async function solarChat(
  messages: ChatMessage[],
  opts: ChatOptions = {}
): Promise<string | null> {
  if (!config.llmEnabled) return null;
  const url = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.upstageApiKey}`,
      },
      body: JSON.stringify({
        model: opts.model ?? config.chatModel,
        messages,
        temperature: opts.temperature ?? 0.4,
        max_tokens: opts.maxTokens ?? 400,
      }),
    });
    if (!res.ok) {
      console.error(`[upstage] HTTP ${res.status}: ${await res.text()}`);
      return null;
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch (err) {
    console.error("[upstage] request failed:", (err as Error).message);
    return null;
  }
}

export function llmStatus(): { enabled: boolean; model: string } {
  return { enabled: config.llmEnabled, model: config.chatModel };
}
