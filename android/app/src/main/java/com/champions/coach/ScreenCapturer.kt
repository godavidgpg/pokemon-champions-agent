package com.champions.coach

import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.os.Handler
import android.os.Looper
import android.util.DisplayMetrics

/**
 * MediaProjection → VirtualDisplay → ImageReader 로 전체 화면 1프레임을 캡처.
 * 기획서 §6-4: "매 프레임 분석 금지 — 트리거 시 1회 캡처"의 캡처 단위.
 *
 * captureOnce() 는 가장 최근 프레임 1장을 Bitmap 으로 콜백한다.
 */
class ScreenCapturer(
    private val projection: MediaProjection,
    private val metrics: DisplayMetrics,
) {
    private var imageReader: ImageReader? = null
    private var virtualDisplay: VirtualDisplay? = null
    private val handler = Handler(Looper.getMainLooper())

    fun start() {
        val w = metrics.widthPixels
        val h = metrics.heightPixels
        imageReader = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2)
        virtualDisplay = projection.createVirtualDisplay(
            "champions-coach-capture",
            w, h, metrics.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader!!.surface,
            null, handler
        )
    }

    /** 다음 사용 가능한 프레임 1장을 비트맵으로. 실패 시 null. */
    fun captureOnce(onResult: (Bitmap?) -> Unit) {
        val reader = imageReader ?: return onResult(null)
        // 약간의 지연 후 최신 프레임 취득 (버블 숨김 반영 시간 확보)
        handler.postDelayed({
            val image = reader.acquireLatestImage()
            if (image == null) {
                onResult(null)
            } else {
                onResult(runCatching { image.toBitmap(metrics.widthPixels, metrics.heightPixels) }.getOrNull())
                image.close()
            }
        }, 120)
    }

    fun stop() {
        virtualDisplay?.release()
        imageReader?.close()
        virtualDisplay = null
        imageReader = null
    }

    private fun Image.toBitmap(width: Int, height: Int): Bitmap {
        val plane = planes[0]
        val pixelStride = plane.pixelStride
        val rowStride = plane.rowStride
        val rowPadding = rowStride - pixelStride * width
        val bmp = Bitmap.createBitmap(
            width + rowPadding / pixelStride, height, Bitmap.Config.ARGB_8888
        )
        bmp.copyPixelsFromBuffer(plane.buffer)
        return if (rowPadding == 0) bmp else Bitmap.createBitmap(bmp, 0, 0, width, height)
    }
}
