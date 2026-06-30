# 챔피언스 코치 — Android 오버레이 앱 (Phase 2 MVP)

기획서 §6-4 / §7 의 **Tier 1 MVP**: 게임 위에 떠 있는 **코치 버블**을 탭하면
현재 화면을 1회 캡처 → 인식 → 엔진 호출 → **카드 + 음성**으로 다음 행동을 알려줍니다.

```
[버블 탭] → (자기 오버레이 숨김) → 화면 1회 캡처 → 인식 → 엔진(/advise) → 카드+TTS → 버블 복원
```

## 구성

| 파일 | 역할 | 기획서 |
|---|---|---|
| `MainActivity.kt` | 오버레이·화면캡처 권한 요청 → 서비스 시작 | §6-2 |
| `OverlayService.kt` | 포그라운드 서비스 + 버블/카드 + 탭 파이프라인 | §6-4 |
| `ScreenCapturer.kt` | MediaProjection → VirtualDisplay → ImageReader 1프레임 캡처 | §6-4 |
| `EngineClient.kt` | 엔진 서버 `/advise`·`/pick` 호출 (OkHttp) | §7 |
| `CoachTts.kt` | 한 줄 한국어 음성 | §6-3 |
| `Recognizer.kt` | **화면 → BattleState JSON (인식 레이어)** | §5-1 |

## 빌드 / 실행

> ⚠️ 이 레포에는 검증 가능한 **엔진·서버는 완성**돼 있고, Android 앱은 **소스 스캐폴드**입니다.
> APK 빌드에는 Android Studio(또는 Android SDK)가 필요하며, 이 저장소를 만든 환경에서는 컴파일하지 않았습니다.
> 아래 절차대로 Android Studio에서 열면 빌드됩니다.

1. **엔진 서버 먼저 실행** (PC에서):
   ```bash
   npm run serve          # http://localhost:8787
   ```
2. **서버 주소 설정** — `app/build.gradle.kts` 의 `ENGINE_BASE_URL`
   - 에뮬레이터: `http://10.0.2.2:8787` (기본값)
   - 실기기(같은 Wi-Fi): `http://<PC의 LAN IP>:8787`
   - 실기기는 평문 HTTP라 디버그 빌드에서 동작(릴리스는 cleartext 정책 필요).
3. **Android Studio** 에서 `android/` 폴더 열기 → Gradle sync → Run.
   - 첫 실행 시: ① "다른 앱 위에 표시" 허용 → ② "코칭 시작" → 화면 캡처 동의.
4. 게임으로 전환 → **우측 코치 버블 탭** → 카드 + 음성 확인.

## 인식 레이어 (가장 어려운 R&D)

`Recognizer.kt` 의 `DemoRecognizer` 는 **배관 검증용**으로 고정 예시 상태를 반환합니다.
즉 지금은 "버블 탭 → 엔진 추천 카드/음성"의 **전체 흐름이 시연**되지만, 화면을 실제로 읽지는 않습니다.

실제 인식은 후속 작업 (`UpstageRecognizer` 자리):
- **HP 숫자·텍스트 OCR** → Upstage Document OCR / Document Parse
- **포켓몬 식별(고정 스프라이트)** → 온디바이스 템플릿 매칭 / 소형 CNN(TFLite)
- 둘을 합쳐 `BattleState` JSON 조립 → 나머지(엔진/오버레이/TTS)는 그대로 동작.

## 주의 (기획서 §8-5)

- 실시간 화면 캡처·오버레이가 게임 약관과 충돌하지 않는지 사전 점검 필요.
- 배터리/지연 통제를 위해 **매 프레임이 아니라 탭 트리거 1회 캡처**만 수행합니다.
