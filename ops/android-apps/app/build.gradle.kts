plugins { id("com.android.application") }

val prepareSeasonalResources by tasks.registering(Exec::class) {
    workingDir(rootProject.projectDir)
    commandLine("python3", "scripts/prepare_resources.py")
    inputs.files(rootProject.fileTree("../../brand/app-icons/seasonal") { include("**/*.png") })
    inputs.file(rootProject.file("../../shared/app-icons/calendar.json"))
    inputs.files(rootProject.fileTree("baselines") { include("*.json") })
    inputs.files(rootProject.fileTree("scripts") { include("prepare_resources.py", "launch_routes.py") })
    outputs.dir(layout.buildDirectory.dir("generated/seasonal"))
}

// agit, park and pajang switch a seasonal launcher icon; lifetime and star are plain TWAs.
val seasonalApps = listOf("agit", "park", "pajang")
val simpleApps = listOf("lifetime", "star")
val appFlavors = seasonalApps + simpleApps

android {
    namespace = "kr.ojjuda.shell"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 24
        targetSdk = 36
        versionCode = providers.gradleProperty("releaseVersionCode").orElse("2").get().toInt()
        versionName = providers.gradleProperty("releaseVersionName").orElse("1.1.0").get()
    }
    flavorDimensions += "app"
    productFlavors {
        appFlavors.forEach { app ->
            create(app) {
                dimension = "app"
                applicationId = "kr.ojjuda.$app"
                if (app in simpleApps) {
                    // New products start their own version line at 1.0.0.
                    versionCode = providers.gradleProperty("newAppVersionCode").orElse("1").get().toInt()
                    versionName = providers.gradleProperty("newAppVersionName").orElse("1.0.0").get()
                }
            }
        }
    }
    sourceSets {
        getByName("main").manifest.srcFile(layout.buildDirectory.file("generated/seasonal/main/AndroidManifest.xml"))
        appFlavors.forEach { app ->
            getByName(app).manifest.srcFile(layout.buildDirectory.file("generated/seasonal/$app/AndroidManifest.xml"))
            getByName(app).res.srcDir(layout.buildDirectory.dir("generated/seasonal/$app/res"))
        }
        // The seasonal launcher-icon machinery is compiled only for agit, park and pajang.
        seasonalApps.forEach { app ->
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
// replaces it, building or linting the last existing flavor also builds the two new products.
listOf("bundlePajangRelease" to listOf("bundleLifetimeRelease", "bundleStarRelease"),
       "lintPajangRelease" to listOf("lintLifetimeRelease", "lintStarRelease")).forEach { (owner, extra) ->
    tasks.matching { it.name == owner }.configureEach {
        dependsOn(extra.map { ":app:$it" })
    }
}
dependencies {
    implementation(project(":core"))
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.7.4")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
}
