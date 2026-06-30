package com.champions.coach

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * 엔진 서버(server/engine-server.ts) 호출 클라이언트.
 * 인식 레이어가 만든 BattleState/TeamPreview JSON 을 POST → 추천 결과를 받는다.
 *
 * 기획서 §7: 무거운 추론(수치+LLM)은 서버, 앱은 캡처·오버레이·TTS 만.
 * 주소는 BuildConfig.ENGINE_BASE_URL (에뮬레이터 10.0.2.2, 실기기는 PC LAN IP).
 */
class EngineClient(private val baseUrl: String = BuildConfig.ENGINE_BASE_URL) {

    private val http = OkHttpClient.Builder()
        .callTimeout(8, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    data class TurnResult(val oneLiner: String, val explanation: String?, val options: List<String>)
    data class PickResult(val picks: List<String>, val winCondition: String, val explanation: String?)

    /**
     * POST /recognize?advise=1 — 스크린샷 PNG 바이트를 보내면
     * 서버가 Upstage OCR → BattleState → 턴 추천까지 끝내서 돌려준다.
     * (앱은 캡처·전송만, 무거운 OCR/추론은 서버. 기획서 §7)
     */
    fun recognizeAndAdvise(png: ByteArray): TurnResult {
        val req = Request.Builder()
            .url("$baseUrl/recognize?advise=1")
            .post(png.toRequestBody("image/png".toMediaType()))
            .build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            require(resp.isSuccessful) { "인식 응답 ${resp.code}: $text" }
            val advice = JSONObject(text).optJSONObject("advice") ?: JSONObject()
            val arr = advice.optJSONArray("options")
            val opts = ArrayList<String>()
            if (arr != null) for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                opts.add(o.optString("moveName") + " " + o.optString("koLabel"))
            }
            return TurnResult(
                oneLiner = advice.optString("oneLiner"),
                explanation = advice.optStringOrNull("explanation"),
                options = opts,
            )
        }
    }

    /** POST /advise — 턴 추천. */
    fun advise(battleStateJson: String): TurnResult {
        val body = post("/advise", battleStateJson)
        val arr = body.optJSONArray("options")
        val opts = ArrayList<String>()
        if (arr != null) for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            opts.add(o.optString("moveName") + " " + o.optString("koLabel"))
        }
        return TurnResult(
            oneLiner = body.optString("oneLiner"),
            explanation = body.optStringOrNull("explanation"),
            options = opts,
        )
    }

    /** POST /pick — 선출 추천. */
    fun pick(teamPreviewJson: String): PickResult {
        val body = post("/pick", teamPreviewJson)
        val best = body.optJSONObject("best") ?: JSONObject()
        val arr = best.optJSONArray("pickNames")
        val names = ArrayList<String>()
        if (arr != null) for (i in 0 until arr.length()) names.add(arr.optString(i))
        return PickResult(
            picks = names,
            winCondition = body.optString("winCondition"),
            explanation = body.optStringOrNull("explanation"),
        )
    }

    private fun post(path: String, json: String): JSONObject {
        val req = Request.Builder()
            .url(baseUrl + path)
            .post(json.toRequestBody(jsonType))
            .build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            require(resp.isSuccessful) { "엔진 응답 ${resp.code}: $text" }
            return JSONObject(text)
        }
    }
}

private fun JSONObject.optStringOrNull(key: String): String? =
    if (isNull(key) || !has(key)) null else optString(key).ifBlank { null }
