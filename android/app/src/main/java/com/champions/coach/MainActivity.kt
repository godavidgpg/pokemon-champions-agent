package com.champions.coach

import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity

/**
 * 진입점 액티비티.
 * 1) "다른 앱 위에 표시" 권한(SYSTEM_ALERT_WINDOW) 확인/요청
 * 2) MediaProjection(화면 캡처) 권한 요청 — 세션마다 1회
 * 3) 승인 결과를 OverlayService 로 넘겨 포그라운드 서비스 + 버블 시작
 *
 * 기획서 §6-4: MediaProjection + SYSTEM_ALERT_WINDOW + 포그라운드 서비스 3종 조합.
 */
class MainActivity : AppCompatActivity() {

    private val projectionManager by lazy {
        getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    }

    // 화면 캡처 권한 다이얼로그 결과
    private val projectionLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            if (result.resultCode == RESULT_OK && result.data != null) {
                startOverlay(result.resultCode, result.data!!)
            } else {
                toast("화면 캡처 권한이 필요합니다")
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 96, 48, 48)
        }

        val grantOverlay = Button(this).apply {
            text = getString(R.string.grant_overlay)
            setOnClickListener { requestOverlayPermission() }
        }
        val start = Button(this).apply {
            text = getString(R.string.start_coach)
            setOnClickListener { requestProjection() }
        }
        val stop = Button(this).apply {
            text = getString(R.string.stop_coach)
            setOnClickListener { stopService(Intent(this@MainActivity, OverlayService::class.java)) }
        }
        root.addView(grantOverlay)
        root.addView(start)
        root.addView(stop)
        setContentView(root)
    }

    private fun requestOverlayPermission() {
        if (!Settings.canDrawOverlays(this)) {
            startActivity(
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
            )
        } else {
            toast("오버레이 권한이 이미 허용됨")
        }
    }

    private fun requestProjection() {
        if (!Settings.canDrawOverlays(this)) {
            toast("먼저 오버레이 권한을 허용하세요")
            requestOverlayPermission()
            return
        }
        // 시스템 화면 캡처 동의 다이얼로그 (세션당 1회)
        projectionLauncher.launch(projectionManager.createScreenCaptureIntent())
    }

    private fun startOverlay(resultCode: Int, data: Intent) {
        val intent = Intent(this, OverlayService::class.java).apply {
            action = OverlayService.ACTION_START
            putExtra(OverlayService.EXTRA_RESULT_CODE, resultCode)
            putExtra(OverlayService.EXTRA_RESULT_DATA, data)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
        toast("코칭 시작 — 화면 우측의 버블을 탭하세요")
        moveTaskToBack(true) // 게임으로 복귀하기 쉽게 홈으로
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
