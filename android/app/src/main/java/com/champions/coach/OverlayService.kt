package com.champions.coach

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.PixelFormat
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 코칭 오버레이 포그라운드 서비스 (기획서 §6-4, Tier 1 MVP).
 *
 * 흐름: 버블 탭 → (자기 오버레이 숨김) → 화면 1회 캡처 → 인식 → 엔진 호출 → 카드+음성 → 버블 복원.
 *  - MediaProjection: 화면 캡처
 *  - SYSTEM_ALERT_WINDOW(WindowManager): 버블/카드
 *  - TTS: 한 줄 음성
 * "매 프레임 분석"이 아니라 트리거 1회 캡처라 배터리/지연을 통제한다.
 */
class OverlayService : Service() {

    companion object {
        const val ACTION_START = "start"
        const val EXTRA_RESULT_CODE = "code"
        const val EXTRA_RESULT_DATA = "data"
        private const val CHANNEL_ID = "coach"
        private const val NOTIF_ID = 1001
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var windowManager: WindowManager
    private val metrics = DisplayMetrics()

    private var projection: MediaProjection? = null
    private var capturer: ScreenCapturer? = null
    private var bubble: TextView? = null
    private var card: TextView? = null

    private val tts by lazy { CoachTts(this) }
    private val engine = EngineClient()

    private var busy = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action != ACTION_START) return START_NOT_STICKY

        startAsForeground()

        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        @Suppress("DEPRECATION")
        windowManager.defaultDisplay.getRealMetrics(metrics)

        val code = intent.getIntExtra(EXTRA_RESULT_CODE, Activity_RESULT_CANCELED)
        val data = intent.getParcelableExtraCompat(EXTRA_RESULT_DATA)
        if (data != null) {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            projection = mpm.getMediaProjection(code, data).also { mp ->
                mp.registerCallback(object : MediaProjection.Callback() {
                    override fun onStop() { stopSelf() }
                }, null)
                capturer = ScreenCapturer(mp, metrics).apply { start() }
            }
        }

        addBubble()
        return START_STICKY
    }

    // --- 포그라운드 (Android 14+: mediaProjection 타입 명시) ---
    private fun startAsForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Coach", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val notif: Notification = Notification.Builder(this, CHANNEL_ID)
            .setContentTitle(getString(R.string.notif_title))
            .setContentText(getString(R.string.notif_text))
            .setSmallIcon(android.R.drawable.ic_menu_compass)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    // --- 버블 ---
    private fun addBubble() {
        if (bubble != null) return
        bubble = TextView(this).apply {
            text = "코치"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("CC2962FF".toColorIntHex()))
            setPadding(36, 24, 36, 24)
            setOnClickListener { onCoachTap() }
        }
        windowManager.addView(bubble, bubbleParams())
    }

    private fun bubbleParams() = WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        overlayType(),
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
        PixelFormat.TRANSLUCENT
    ).apply {
        gravity = Gravity.END or Gravity.CENTER_VERTICAL
        x = 24
    }

    // --- 탭 → 캡처 → 인식 → 엔진 → 카드+음성 ---
    private fun onCoachTap() {
        if (busy) return
        busy = true
        // ① 자기 오버레이 숨김 (캡처에 버블이 찍히지 않도록 — §6-4 닷지)
        bubble?.visibility = View.GONE
        card?.let { runCatching { windowManager.removeView(it) }; card = null }

        capturer?.captureOnce { bitmap ->
            // ② 버블 복원
            bubble?.visibility = View.VISIBLE
            if (bitmap == null) {
                finishTap("화면 캡처 실패")
                return@captureOnce
            }
            // ③ 스크린샷 → 서버(Upstage OCR→BattleState→추천). 네트워크/인코딩은 백그라운드.
            scope.launch {
                val result = withContext(Dispatchers.IO) {
                    val png = bitmap.toPng()
                    runCatching { engine.recognizeAndAdvise(png) }.getOrNull()
                }
                if (result == null) {
                    finishTap("인식/엔진 호출 실패 — 서버 주소 확인")
                } else {
                    val line = result.explanation?.takeIf { it.isNotBlank() } ?: result.oneLiner
                    showCard(result.oneLiner, line)
                    tts.speak(firstSentence(line))
                    busy = false
                }
            }
        }
    }

    private fun finishTap(msg: String) {
        showCard(msg, msg)
        busy = false
    }

    // --- 카드 ---
    private fun showCard(title: String, detail: String) {
        card?.let { runCatching { windowManager.removeView(it) } }
        card = TextView(this).apply {
            text = "▶ $title\n$detail"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("E6101418".toColorIntHex()))
            setPadding(40, 32, 40, 32)
            textSize = 15f
        }
        val params = WindowManager.LayoutParams(
            (metrics.widthPixels * 0.9).toInt(),
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL; y = 80 }
        windowManager.addView(card, params)
        // 6초 후 자동 제거
        scope.launch {
            kotlinx.coroutines.delay(6000)
            card?.let { runCatching { windowManager.removeView(it) }; card = null }
        }
    }

    private fun overlayType() =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE

    override fun onDestroy() {
        super.onDestroy()
        bubble?.let { runCatching { windowManager.removeView(it) } }
        card?.let { runCatching { windowManager.removeView(it) } }
        capturer?.stop()
        projection?.stop()
        tts.shutdown()
    }
}

// --- 작은 헬퍼들 ---
private const val Activity_RESULT_CANCELED = 0

private fun firstSentence(text: String): String =
    text.split("\n", ". ", "。").firstOrNull()?.take(60) ?: text

private fun Bitmap.toPng(): ByteArray {
    val stream = java.io.ByteArrayOutputStream()
    compress(Bitmap.CompressFormat.PNG, 100, stream)
    return stream.toByteArray()
}

private fun String.toColorIntHex(): String = "#$this"

private fun Intent.getParcelableExtraCompat(key: String): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
        getParcelableExtra(key, Intent::class.java)
    else @Suppress("DEPRECATION") getParcelableExtra(key)
