# 포켓몬 챔피언스 전략 코치 — 추론 엔진 (Phase 0–1)

> 내 6마리·상대 6마리를 입력받아 **최적 3마리 선출**을 추천하고, 배틀이 진행되는 동안 **상황을 인식해 다음 행동을 추천**하는 실시간 코칭 에이전트의 **두뇌(헤드리스 엔진)**.
>
> 기획서의 권장대로 **Phase 0–1(지식베이스 + 계산·추론 코어)** 을 먼저 구현했습니다. 인식/오버레이 같은 입출력 레이어가 없어도 *"JSON을 넣으면 올바른 추천이 나오는 엔진"* 이 CLI로 검증됩니다.

자연어 해설은 **Upstage Solar (`solar-pro3`)** API로 생성합니다. 단, **수치 계산은 절대 LLM에 맡기지 않고** 결정론적 엔진이 담당합니다 — LLM은 "근거 설명·예측·블러핑 판단"만.

---

## ✅ Upstage API 사용 가능 여부

**가능합니다.** Upstage Solar는 OpenAI 호환 API(`https://api.upstage.ai/v1`)이며, 본 프로젝트는 이를 그대로 사용합니다.

| 용도 | 모델 | 본 프로젝트 적용 |
|---|---|---|
| 선출/턴 해설 (자연어 추론) | `solar-pro3` (최신 `solar-pro4-preview`도 가용) | ✅ 구현됨 (`src/llm/`) |
| 미관측 정보 임베딩 보정 | `solar-embedding-1-large-passage` | 🔜 메타 레이어(§2-C) 확장 지점 |
| HP/화면 OCR (Perception) | Upstage **Document OCR / Document Parse** | 🔜 Phase 3 인식 레이어 후보 |

이미 검증된 동작 — `solar-pro3` 라이브 호출로 코치 해설이 생성됩니다(아래 예시).

---

## 빠른 시작

```bash
npm install

# 1) 단일 데미지 계산 (LLM 불필요) — 한국어 이름 그대로 입력 가능
npm run calc -- 한카리아스 지진 히드런

# 2) 선출 추천
npm run pick -- examples/team-preview.json

# 3) 턴 추천
npm run advise -- examples/battle-state.json

# 테스트
npm test
```

> **한국어 이름 지원**: 포켓몬/기술 id 는 영문(`garchomp`, `earthquake`)과 한국어(`한카리아스`, `지진`) 둘 다 입력할 수 있습니다. JSON 입력 파일에서도 마찬가지입니다. 등록 목록은 `npm run calc` 를 인자 없이 실행하면 한국어로 출력됩니다.

### API 키 설정 (선택 — 해설 레이어용)

```bash
cp .env.example .env
# .env 를 열어 UPSTAGE_API_KEY 를 채웁니다. (절대 커밋 금지: .env 는 .gitignore 처리됨)
```

키가 없으면 엔진은 **순수 수치 모드**로 동작합니다(추천·확률은 그대로, 자연어 해설만 생략). `--no-llm` 플래그로 강제 비활성화할 수 있습니다.

---

## 무엇이 들어있나 (기획서 → 코드 매핑)

| 기획서 | 모듈 | 설명 |
|---|---|---|
| §3 데미지 = 난수 | `src/engine/damage.ts` | 본가 공식 계승, **16 난수 롤 배열** 반환 + 확정/난수 N타 확률(DP 합성) |
| §4 타입 상성표 | `src/engine/typechart.ts` + `data/typechart.json` | 18×18, 테라 반영 |
| 실능력치 | `src/engine/stats.ts` | 레벨50 스탯 공식, 성격·EV·도구 배율·랭크·마비 |
| §2-B-3 스피드 라인 | `src/engine/speed.ts` | 스카프·순풍·트릭룸·마비 반영 선공 판정 |
| §2-A 선출 | `src/engine/teampick.ts` | 내3×상대6 매트릭스 → 위협 커버리지 최적 3선출 + 승리조건 |
| §2-B 배틀 | `src/engine/turn.ts` | 전 기술 데미지·선공·위협·교체까지 점수화 → Top 추천 + 한 줄 근거 |
| §5-3 LLM 해설 | `src/llm/` | Solar `solar-pro3` 자연어 해설 (수치는 그대로 인용) |
| §4 지식베이스 | `data/*.json` | 종족값·기술·특성·도구·레귤레이션 시드 DB |

### 아키텍처 (기획서 §5)

```
[BattleState/TeamPreview JSON]
        │  (Perception 레이어 자리 — Phase 3+에서 화면 인식이 이 JSON을 채움)
        ▼
[결정론적 수치 엔진]  ── damage / speed / matchup / teampick / turn
        │  근거 JSON (확정·난수 %, 커버리지, 선공)
        ▼
[Solar 해설 레이어]   ── 자연어 한 줄/문단 (수치 불변)
        ▼
[CLI 출력]            ── 카드/한 줄 룰 (§6-3)
```

---

## 데이터 정확성 메모

- 종족값은 본가(SV) 기준 시드 12종(`data/pokemon.json`). 실서비스는 PokéAPI / pokemon-zone 전체 데이터로 교체합니다(기획서 §4).
- 데미지 공식은 본가 라운딩(소수부 >0.5 올림)과 적용 순서(weather→crit→random→STAB→상성→화상→기타)를 따릅니다. 프로덕션에서는 `@smogon/calc` 어댑터로 교체 가능하도록 입출력을 분리했습니다.

검증 예: `한카리아스(공182) 지진 → 히드런(방126/HP198)` = **328~388 (165.7%~196%) 확정 1타, 4배** — 본가 계산기와 일치.

---

## 엔진 서버 + Android 앱 (Phase 2 진행 중)

실시간 배틀에서 쓰려면 화면 인식·오버레이가 필요합니다. 그 첫 단계로:

- **엔진 서버** (`server/engine-server.ts`) — 완성된 추론 엔진을 HTTP로 노출. **지금 실행·검증 가능**.
  ```bash
  npm run serve     # http://localhost:8787
  curl -X POST localhost:8787/advise -H "Content-Type: application/json" --data @examples/battle-state.json
  curl -X POST localhost:8787/pick   -H "Content-Type: application/json" --data @examples/team-preview.json
  # 스크린샷 → OCR → BattleState → 추천 (이미지 바이트 전송)
  curl -X POST "localhost:8787/recognize?advise=1" -H "Content-Type: image/png" --data-binary @screenshot.png
  ```
- **인식 레이어** (`src/recognition/`) — **Upstage Document OCR** 로 화면을 읽어 BattleState 로 변환. **검증됨**.
  ```bash
  npm run recognize -- screenshot.png --advise
  ```
  - OCR 이 단어+바운딩박스를 주면(`ocr.ts`), 이름을 퍼지 매칭(`match.ts`)하고, **HP가 `%`면 상대·실수치(201/201)면 나**라는 규칙(기획서 §1)으로 self/opp 를 가른다(`parse.ts`).
  - ❌ Solar 비전(이미지 입력)은 미지원이라, 인식은 **OCR + 공간 파싱** 경로로 구현.
- **Android 오버레이 앱** (`android/`) — 게임 위 코치 버블 탭 → 화면 1회 캡처 → 인식 → 엔진 호출 → 카드+음성.
  MediaProjection + SYSTEM_ALERT_WINDOW + 포그라운드 서비스 + TTS 배관 완성(소스 스캐폴드). 빌드는 `android/README.md` 참고.
  화면→BattleState **인식 레이어**가 핵심 R&D로 남아 있으며(`Recognizer.kt`), 현재는 데모 인식기로 전체 흐름을 시연합니다.

## 실전에서 쓰는 법 (현재 버전)

- **선출 단계가 핵심**: 팀 프리뷰에서 양쪽 6마리가 공개되고 시간이 주어집니다. 내 6마리는 `examples/team-preview.json` 에 미리 저장해두고, 상대 6마리만 한국어로 바꿔 `npm run pick` → 추천 3선출.
- **턴 중**: 손 입력은 시간제한상 빠듯 — 연습/복기, 또는 어려운 한 수 확인용. 실시간 오버레이는 위 Android 앱이 목표.

## 로드맵 (기획서 §7)

- **Phase 0–1 (완료)**: 지식베이스 + 계산·추론 코어 + CLI/서버 검증 ✅
- **Phase 2 (진행 중)**: Android Tier 1 — 버블 탭 캡처 + 오버레이 + TTS + 엔진 연동 ✅ 배관 / ✅ OCR 인식(서버)
- **Phase 3**: 자동 트리거(perceptual hash) + HP OCR ✅(Upstage Document OCR) + 스프라이트 식별(팀프리뷰)
- **Phase 4**: 배틀 전반 인식 + 정보전 메타 레이어(임베딩)
- **Phase 5**: 더블(2v2)

---

## 보안

- API 키는 **환경변수/`.env`** 로만 주입하며 코드·데이터에 하드코딩하지 않습니다.
- `.env`, `*.key` 는 `.gitignore` 로 커밋에서 제외됩니다. 커밋 전 키 노출이 없음을 확인했습니다.

## 라이선스

MIT. 포켓몬 관련 명칭·데이터의 권리는 각 권리자에게 있으며 본 저장소는 비공식 학습·연구용입니다.
