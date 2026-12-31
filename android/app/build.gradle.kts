import org.gradle.api.DefaultTask
import org.gradle.api.file.DirectoryProperty
import org.gradle.api.tasks.InputDirectory
import org.gradle.api.tasks.OutputDirectory
import org.gradle.api.tasks.TaskAction
import org.gradle.api.tasks.PathSensitive
import org.gradle.api.tasks.PathSensitivity

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android") version "2.0.21"
}

android {
    namespace = "com.doryotze.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.doryotze.app"
        minSdk = 24
        targetSdk = 36
        versionCode = 10001
        versionName = "1.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += setOf(
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/DEPENDENCIES",
                "META-INF/*.SF",
                "META-INF/*.DSA",
                "META-INF/*.RSA",
                "META-INF/INDEX.LIST",
                "META-INF/versions/9/OSGI-INF/MANIFEST.MF"
            )
        }
    }
}

// Copies ../web (the shared UI) into app/src/main/assets/web before every build.
val syncWebAssets = tasks.register<DefaultTask>("syncWebAssets") {
    group = "custom"
    description = "Copies the shared web UI into the Android assets folder."
    val webDir = rootProject.layout.projectDirectory.dir("../web")
    val outDir = layout.projectDirectory.dir("src/main/assets/web")
    outputs.upToDateWhen { false }
    doLast {
        val projectRoot = rootProject.projectDir.parentFile
        val source = File(projectRoot, "web")
        val target = File(projectDir, "src/main/assets/web")
        if (!source.isDirectory) throw IllegalStateException("Shared UI folder not found: $source")
        target.deleteRecursively()
        target.mkdirs()
        source.copyRecursively(target, overwrite = true)
        // The index.html and css/js folder layout is preserved as-is.
        logger.lifecycle("synced web UI -> " + target)
    }
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.activity:activity:1.10.1")
    implementation("androidx.work:work-runtime:2.10.1")
    implementation("org.eclipse.angus:angus-mail:2.0.3")
    implementation("org.eclipse.angus:angus-activation:2.0.2")
    implementation("org.jetbrains.kotlin:kotlin-stdlib:2.0.21")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("jakarta.mail:jakarta.mail-api:2.1.3")
    testImplementation("org.eclipse.angus:angus-mail:2.0.3")
    testImplementation("org.eclipse.angus:angus-activation:2.0.2")
}
