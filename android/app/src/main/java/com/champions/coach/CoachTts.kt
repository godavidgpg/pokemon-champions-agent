package com.champions.coach

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * 한 줄 음성 코칭 (기획서 §6-3: "3초 안에 읽히는 한 줄").
 * 짧게, 직전 발화는 끊고 새 발화로 교체(QUEUE_FLUSH).
 */
class CoachTts(context: Context) : TextToSpeech.OnInitListener {
    private val tts = TextToSpeech(context.applicationContext, this)
    private var ready = false

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts.language = Locale.KOREAN
            tts.setSpeechRate(1.15f)
            ready = true
        }
    }

    fun speak(text: String) {
        if (!ready || text.isBlank()) return
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "coach")
    }

    fun shutdown() {
        tts.stop()
        tts.shutdown()
    }
}
