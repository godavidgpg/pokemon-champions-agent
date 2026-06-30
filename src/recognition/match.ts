/**
 * OCR 토큰 → 포켓몬/기술 id 매칭 (기획서 §5-1).
 * 한국어(name_ko)·영문(id) 양쪽을, 정규화 + 부분일치 + 편집거리로 견고하게 매칭.
 */
import { db } from "../db/index.js";

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s_().·\-]/g, "")
    .replace(/[^0-9a-z가-힣]/g, "");
}

/** 편집 거리 (소문자 정규화 후). */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0]!;
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i]!;
      dp[i] = Math.min(
        dp[i]! + 1,
        dp[i - 1]! + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      prev = tmp;
    }
  }
  return dp[m]!;
}

export interface MatchCandidate {
  id: string;
  name_ko: string;
}

export interface MatchHit<T> {
  item: T;
  score: number; // 0~1 (1=완벽)
}

function scoreToken(token: string, candidates: string[]): number {
  const t = normalize(token);
  if (!t) return 0;
  let best = 0;
  for (const c of candidates) {
    const nc = normalize(c);
    if (!nc) continue;
    if (nc === t) return 1;
    if (nc.includes(t) || t.includes(nc)) {
      // 부분 일치: 길이 비율로 가중
      const ratio = Math.min(nc.length, t.length) / Math.max(nc.length, t.length);
      best = Math.max(best, 0.7 + 0.25 * ratio);
      continue;
    }
    const dist = levenshtein(t, nc);
    const sim = 1 - dist / Math.max(t.length, nc.length);
    best = Math.max(best, sim);
  }
  return best;
}

/** 토큰을 등록된 종족 중 가장 가까운 것으로. threshold 미만이면 null. */
export function matchSpecies(token: string, threshold = 0.55): MatchHit<MatchCandidate> | null {
  let best: MatchHit<MatchCandidate> | null = null;
  for (const s of db.allSpecies()) {
    const score = scoreToken(token, [s.id, s.name_ko]);
    if (!best || score > best.score) best = { item: { id: s.id, name_ko: s.name_ko }, score };
  }
  return best && best.score >= threshold ? best : null;
}

/**
 * 여러 OCR 토큰 중 종족으로 매칭되는 것들을 추려, 인접 토큰을 합쳐 본다.
 * (예: "Flutter", "Mane" 가 분리돼 와도 합쳐서 매칭)
 */
export function matchSpeciesFromTokens(
  tokens: { text: string; cy: number; cx: number }[],
  threshold = 0.6
): { id: string; name_ko: string; cy: number; cx: number; score: number }[] {
  const hits: { id: string; name_ko: string; cy: number; cx: number; score: number }[] = [];
  const used = new Set<number>();
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i)) continue;
    const single = tokens[i]!;
    // 같은 줄(±12px)인 다음 토큰과 결합 시도
    const next = tokens[i + 1];
    const combos: { text: string; idxs: number[] }[] = [{ text: single.text, idxs: [i] }];
    if (next && Math.abs(next.cy - single.cy) < 16) {
      combos.push({ text: `${single.text} ${next.text}`, idxs: [i, i + 1] });
    }
    let bestHit: { id: string; name_ko: string; score: number; idxs: number[] } | null = null;
    for (const c of combos) {
      const m = matchSpecies(c.text, threshold);
      if (m && (!bestHit || m.score > bestHit.score)) {
        bestHit = { id: m.item.id, name_ko: m.item.name_ko, score: m.score, idxs: c.idxs };
      }
    }
    if (bestHit) {
      hits.push({ id: bestHit.id, name_ko: bestHit.name_ko, cy: single.cy, cx: single.cx, score: bestHit.score });
      bestHit.idxs.forEach((k) => used.add(k));
    }
  }
  return hits;
}
