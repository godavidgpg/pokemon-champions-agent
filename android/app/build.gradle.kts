plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.champions.coach"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.champions.coach"
        minSdk = 26          // MediaProjection + 오버레이 안정 동작 기준
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0"

        // 엔진 서버 주소. 에뮬레이터는 10.0.2.2, 실기기는 PC의 LAN IP 로 교체.
        buildConfigField("String", "ENGINE_BASE_URL", "\"http://10.0.2.2:8787\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    // 네트워킹: 가벼운 OkHttp (엔진 서버 호출)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
