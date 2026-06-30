/**
 * Upstage Document OCR 클라이언트 (기획서 §5-1 Perception, HP/텍스트 인식).
 * 화면 캡처 이미지 → 단어 토큰 + 바운딩 박스. (라이브 검증: HP%/수치/이름 추출 확인)
 *
 * 엔드포인트: POST https://api.upstage.ai/v1/document-digitization  (model=ocr)
 */
import { readFile } from "node:fs/promises";
import { config } from "../config.js";

export interface OcrVertex {
  x: number;
  y: number;
}
export interface OcrWord {
  text: string;
  confidence: number;
  /** 박스 중심 좌표 (정렬·그룹핑용) */
  cx: number;
  cy: number;
  box: OcrVertex[];
}
export interface OcrResult {
  width: number;
  height: number;
  words: OcrWord[];
  fullText: string;
}

const OCR_URL = "https://api.upstage.ai/v1/document-digitization";

/** 이미지 파일 경로로 OCR. */
export async function ocrImageFile(path: string): Promise<OcrResult> {
  const buf = await readFile(path);
  return ocrImageBuffer(buf, path.split(/[\\/]/).pop() ?? "image.png");
}

/** 이미지 버퍼로 OCR. */
export async function ocrImageBuffer(buf: Uint8Array, filename = "image.png"): Promise<OcrResult> {
  if (!config.upstageApiKey) throw new Error("UPSTAGE_API_KEY 가 필요합니다 (.env)");
  const form = new FormData();
  form.append("document", new Blob([buf]), filename);
  form.append("model", "ocr");

  const res = await fetch(OCR_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.upstageApiKey}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Upstage OCR HTTP ${res.status}: ${await res.text()}`);

  const data = (await res.json()) as UpstageOcrResponse;
  const page = data.pages?.[0];
  const words: OcrWord[] = (page?.words ?? []).map((w) => {
    const vs = w.boundingBox.vertices;
    const cx = vs.reduce((s, v) => s + v.x, 0) / vs.length;
    const cy = vs.reduce((s, v) => s + v.y, 0) / vs.length;
    return { text: w.text, confidence: w.confidence, cx, cy, box: vs };
  });
  return {
    width: page?.width ?? 0,
    height: page?.height ?? 0,
    words,
    fullText: data.text ?? page?.text ?? "",
  };
}

interface UpstageOcrResponse {
  text?: string;
  pages?: {
    width: number;
    height: number;
    text?: string;
    words?: {
      text: string;
      confidence: number;
      boundingBox: { vertices: OcrVertex[] };
    }[];
  }[];
}
