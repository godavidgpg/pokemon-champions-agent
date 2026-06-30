package com.champions.coach

import android.graphics.Bitmap

/**
 * 화면 인식 레이어 (기획서 §5-1 Perception).
 * 캡처된 비트맵 → 엔진이 먹을 수 있는 BattleState/TeamPreview JSON 으로 변환.
 *
 * ✅ 기본 경로는 서버다: OverlayService 가 스크린샷 PNG 를 EngineClient.recognizeAndAdvise() 로
 *    보내면, 서버가 Upstage Document OCR → BattleState 파싱(src/recognition/*) → 추천까지 한다.
 *    (이미 src/recognition 으로 구현·검증됨: OCR 로 HP%/실수치/이름 추출)
 *
 * ⚠️ 이 파일은 "온디바이스 인식" 대안의 자리(현재 미연결)다. 향후 지연/비용을 더 줄이려면:
 *      - 팀프리뷰: 고정 스프라이트 템플릿 매칭 / 소형 CNN 분류기 (온디바이스 TFLite)
 *      - 배틀: HP 숫자 OCR + 상태이상 아이콘 분류를 온디바이스로 이식
 */
interface BattleRecognizer {
    /** 배틀 화면 → BattleState JSON. 인식 실패 시 null. */
    fun recognizeBattle(bitmap: Bitmap): String?
}

/**
 * [MVP 데모] 배관 검증용. 실제 인식 대신 고정 예시 상태를 반환한다.
 * → 캡처→엔진→카드→음성 흐름 전체를 지금 당장 시연 가능하게 만든다.
 * 실제 인식기로 교체하면 나머지(엔진/오버레이/TTS)는 그대로 동작한다.
 */
class DemoRecognizer : BattleRecognizer {
    override fun recognizeBattle(bitmap: Bitmap): String? = SAMPLE_BATTLE_STATE

    companion object {
        val SAMPLE_BATTLE_STATE = """
        {
          "regulation": "M-B", "format": "singles",
          "field": { "weather": null, "terrain": null, "trickRoom": 0, "tailwindSelf": 0, "tailwindOpp": 0 },
          "self": { "active": {
              "species": "한카리아스", "level": 50, "item": "choice_scarf",
              "moves": ["지진","스케일샷","역린","스톤에지"],
              "ev": {"atk":252,"spe":252}, "nature": {"plus":"spe","minus":"spa"},
              "hpCur": 215, "hpMax": 215 },
            "bench": [ {"species":"타부자고","level":50,"moves":[]}, {"species":"모지헝","level":50,"moves":[]} ] },
          "opp": { "active": {
              "species": "히드런", "level": 50, "item": "leftovers", "moves": [], "hpPct": 100,
              "tera": "Grass", "teraActive": false },
            "teamRemaining": ["디오라네","악비크니프","랜드로스(영물폼)"] }
        }
        """.trimIndent()
    }
}

/**
 * [후속] Upstage 기반 인식기 자리.
 * HP 숫자/텍스트는 Upstage Document OCR, 포켓몬 식별은 온디바이스 템플릿/CNN 으로 채운 뒤
 * 이 클래스에서 BattleState JSON 을 조립한다. 지금은 데모로 위임.
 */
class UpstageRecognizer(private val fallback: BattleRecognizer = DemoRecognizer()) : BattleRecognizer {
    override fun recognizeBattle(bitmap: Bitmap): String? {
        // TODO: bitmap → (1) HP/텍스트 OCR(Upstage Document AI) (2) 스프라이트 분류 → BattleState 조립
        return fallback.recognizeBattle(bitmap)
    }
}
