/**
 * 환경설정 로더.
 * .env 파일을 (있으면) 읽어 process.env 에 주입한다. 외부 의존성 없음.
 */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    // 따옴표 제거
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    // .env 를 권위 있는 값으로 취급 (셸에 다른 키가 떠 있어도 프로젝트 .env 우선)
    process.env[key] = val;
  }
}

// .env 우선, 없으면 settings.json env(이미 셸에 주입됨)에서 가져옴
loadEnvFile(join(ROOT, ".env"));

export const config = {
  upstageApiKey: process.env.UPSTAGE_API_KEY ?? "",
  baseUrl: process.env.UPSTAGE_BASE_URL ?? "https://api.upstage.ai/v1",
  chatModel: process.env.UPSTAGE_CHAT_MODEL ?? "solar-pro3",
  /** LLM 해설 레이어 사용 여부. 키가 없으면 자동으로 false. */
  get llmEnabled(): boolean {
    const flag = process.env.ENABLE_LLM ?? "1";
    return flag !== "0" && this.upstageApiKey.length > 0;
  },
};
