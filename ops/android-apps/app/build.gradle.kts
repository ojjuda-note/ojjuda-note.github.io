import java.time.LocalDate
import java.time.ZoneId

plugins { id("com.android.application") }

val prepareSeasonalResources by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir)
    commandLine("python3", "scripts/prepare_resources.py")
    val buildDay = providers.environmentVariable("OJJUDA_ICON_DATE")
        .orElse(LocalDate.now(ZoneId.of("Asia/Seoul")).toString()).get()
    environment("OJJUDA_ICON_DATE", buildDay)
    inputs.property("iconBuildDay", buildDay)
    inputs.files(rootProject.fileTree("../../brand/app-icons/seasonal") { include("**/summer.png", "**/default.png") })
    inputs.file(rootProject.file("../../shared/app-icons/calendar.json"))
    inputs.files(rootProject.fileTree("baselines") { include("*.json") })
    inputs.files(rootProject.fileTree("scripts") { include("prepare_resources.py", "launch_routes.py", "monthly_art.py") })
    inputs.file("src/sleep/moon.png")
    outputs.dir(layout.buildDirectory.dir("generated/seasonal"))
}

// Sleep uses a standalone player. Only bring in the common icon lifecycle.
val sleepIcons by tasks.registering(Sync::class) {
    from("src/seasonalShell/java") {
        include("kr/ojjuda/shell/SeasonalIcon*.java", "kr/ojjuda/shell/CalendarStore.java",
                "kr/ojjuda/shell/SeasonalApplication.java")
    }
    into(layout.buildDirectory.dir("generated/sleepIcons/java"))
}

val originalApps = listOf("agit", "park", "pajang")
val newerApps = listOf("lifetime", "star")
val appFlavors = originalApps + newerApps + "admin" + "sleep"

android {
    namespace = "kr.ojjuda.shell"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 24
        targetSdk = 36
        versionCode = providers.gradleProperty("releaseVersionCode").orElse("5").get().toInt()
        versionName = providers.gradleProperty("releaseVersionName").orElse("1.1.2").get()
    }
    flavorDimensions += "app"
    productFlavors {
        appFlavors.forEach { app ->
            create(app) {
                dimension = "app"
                applicationId = "kr.ojjuda.$app"
                if (app == "admin" || app == "sleep") {
                    if (app == "sleep") {
                        versionCode = 4
                        versionName = "1.0.3"
                    } else {
                        versionCode = 1
                        versionName = "1.0.0"
                    }
                } else if (app in newerApps) {
                    // Keep the existing -PnewAppVersion* release interface.
                    // Lifetime 2.0.9 was code 18; the watch/Health Connect sleep removal is code 19.
                    versionCode = providers.gradleProperty("newAppVersionCode")
                        .orElse(if (app == "lifetime") "19" else "5").get().toInt()
                    versionName = providers.gradleProperty("newAppVersionName")
                        .orElse(if (app == "lifetime") "2.0.10" else "1.0.3").get()
                }
            }
        }
    }
    sourceSets {
        getByName("sleep").java.srcDir(sleepIcons)
        getByName("main").manifest.srcFile(layout.buildDirectory.file("generated/seasonal/main/AndroidManifest.xml"))
        appFlavors.forEach { app ->
            getByName(app).manifest.srcFile(layout.buildDirectory.file("generated/seasonal/$app/AndroidManifest.xml"))
            getByName(app).res.srcDir(layout.buildDirectory.dir("generated/seasonal/$app/res"))
        }
        (appFlavors - "sleep").forEach { app ->
            getByName(app).java.srcDir("src/seasonalShell/java")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
        isCoreLibraryDesugaringEnabled = true
    }
    buildTypes {
        getByName("release") {
            signingConfig = null
            isMinifyEnabled = false
        }
        getByName("debug") { signingConfig = null }
    }
    lint { abortOnError = true }
}
// Never generate a debug keystore as a side effect of building this reconstruction.
androidComponents { beforeVariants(selector().withBuildType("debug")) { it.enable = false } }
tasks.named("preBuild").configure { dependsOn(prepareSeasonalResources) }
// The repository workflow file is owned by the Google account connection, which cannot be
// edited from this session. Until the proposed `ci/android-apps-5products.proposed.yml.txt`
// replaces it, building or linting the last existing flavor also builds the additional products.
listOf("bundlePajangRelease" to listOf("bundleLifetimeRelease", "bundleStarRelease", "bundleSleepRelease"),
       "lintPajangRelease" to listOf("lintLifetimeRelease", "lintStarRelease", "lintSleepRelease")).forEach { (owner, extra) ->
    tasks.matching { it.name == owner }.configureEach {
        dependsOn(extra.map { ":app:$it" })
    }
}
dependencies {
    add("sleepImplementation", "androidx.media3:media3-exoplayer:1.7.1")
    add("sleepImplementation", "androidx.media3:media3-ui:1.7.1")
    implementation(project(":core"))
    add("lifetimeImplementation", "com.google.android.gms:play-services-location:21.4.0")
    add("agitImplementation", "com.google.android.gms:play-services-location:21.4.0")
    (appFlavors - "sleep").forEach { app ->
        add("${app}Implementation", "com.google.androidbrowserhelper:androidbrowserhelper:2.7.4")
    }
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
}
