package com.doryotze.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Base64 as JBase64
import java.util.Date
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Local storage for the Android host — the same layout as the Windows version:
 *   data.json          all app data (no password)
 *   secret.dat.json    app password, AES-256-GCM encrypted with an Android Keystore key
 *   attachments/<id>.bin + <id>.json
 */
class DataStore(context: Context?, baseDir: File? = null) {
    val rootDir: File = baseDir ?: File(requireNotNull(context) { "context is required without baseDir" }.filesDir, "MailSender")
    val dataDir: File get() = rootDir
    val attachmentsDir: File get() = File(rootDir, "attachments")
    private val dataFile: File get() = File(rootDir, "data.json")
    private val secretFile: File get() = File(rootDir, "secret.dat.json")
    /** Android Keystore is the real key store; plain JVM unit tests have none (see [jvmTestMode]). */
    private val keyStore: KeyStore? = try { KeyStore.getInstance(KEYSTORE).apply { load(null) } } catch (_: Exception) { null }
    private val jvmTestMode: Boolean get() = keyStore == null

    var data: JSONObject = JSONObject()
        private set
    private var password: String = ""

    val hasPassword: Boolean get() = password.isNotEmpty()
    val passwordForHost: String get() = password
    val isPortable: Boolean get() = false

    init {
        rootDir.mkdirs()
        attachmentsDir.mkdirs()
        load()
    }

    // ---------------- Core data ----------------

    @Synchronized
    fun load() {
        data = try {
            if (dataFile.exists()) Normalizer.normalize(JSONObject(dataFile.readText(Charsets.UTF_8)))
            else Normalizer.normalize(JSONObject())
        } catch (e: Exception) {
            try {
                if (dataFile.exists()) dataFile.copyTo(File(rootDir, "data.json.damaged-" + stamp()), overwrite = true)
            } catch (_: Exception) { }
            Normalizer.normalize(JSONObject())
        }
        loadPassword()
    }

    private fun stamp(): String = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())

    @Synchronized
    fun save() {
        Normalizer.normalize(data)
        val tmp = File(rootDir, "data.json.tmp")
        tmp.writeText(data.toString(), Charsets.UTF_8)
        if (!tmp.renameTo(dataFile)) {
            dataFile.writeText(data.toString(), Charsets.UTF_8)
            tmp.delete()
        }
    }

    @Synchronized
    fun replaceData(newData: JSONObject) {
        data = Normalizer.normalize(newData)
        save()
    }

    // ---------------- Password (Android Keystore) ----------------

    private fun getOrCreateKey(): SecretKey {
        val ks = keyStore ?: throw IllegalStateException("Android Keystore is not available.")
        (ks.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        gen.init(
            KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun loadPassword() {
        password = ""
        if (!secretFile.exists()) return
        if (jvmTestMode) {
            // Unit tests run on a desktop JVM without Android Keystore: keep the test password in a local file only.
            try { password = JSONObject(secretFile.readText(Charsets.UTF_8)).optString("plain", "") } catch (_: Exception) { password = "" }
            return
        }
        try {
            val o = JSONObject(secretFile.readText(Charsets.UTF_8))
            val iv = b64d(o.optString("iv"))
            val cipherText = b64d(o.optString("data"))
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            password = String(cipher.doFinal(cipherText), Charsets.UTF_8)
        } catch (e: Exception) {
            // The key may be gone after a restore to another phone — ask the user for the app password again.
            Log.w(TAG, "Stored app password could not be decrypted; it will be requested again.")
            password = ""
        }
    }

    @Synchronized
    fun savePassword(value: String) {
        if (jvmTestMode) {
            secretFile.writeText(JSONObject().put("plain", value).toString(), Charsets.UTF_8)
            password = value
            return
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        val o = JSONObject()
            .put("v", 1)
            .put("alg", "AES-256-GCM")
            .put("iv", b64e(iv))
            .put("data", b64e(encrypted))
        secretFile.writeText(o.toString(), Charsets.UTF_8)
        password = value
    }

    @Synchronized
    fun clearPassword() {
        password = ""
        try { if (secretFile.exists()) secretFile.delete() } catch (_: Exception) { }
    }

    // ---------------- Attachments ----------------

    private val idRegex = Regex("^[a-f0-9]{32}$")

    private fun validId(id: String?): Boolean = !id.isNullOrEmpty() && idRegex.matches(id)
    private fun binPath(id: String) = File(attachmentsDir, "$id.bin")
    private fun metaPath(id: String) = File(attachmentsDir, "$id.json")
    private fun newId(): String = java.util.UUID.randomUUID().toString().replace("-", "")

    private fun cleanFileName(name: String?): String {
        var n = (name ?: "").replace('\\', '/').substringAfterLast('/')
        val bad = "\\/:*?\"<>|\u0000"
        n = n.map { if (bad.contains(it) || it.code < 32) '_' else it }.joinToString("")
        n = n.trim().trimEnd('.')
        if (n.isBlank()) n = "attachment"
        return if (n.length > 180) n.take(180) else n
    }

    private fun cleanMime(mime: String?): String {
        val m = (mime ?: "").trim()
        if (m.isEmpty() || !Regex("^[\\w.+-]+/[\\w.+-]+$").matches(m)) return "application/octet-stream"
        return if (m.length > 120) "application/octet-stream" else m
    }

    fun storeAttachment(name: String?, mimeType: String?, bytes: ByteArray, inline: Boolean): JSONObject {
        val id = newId()
        val meta = JSONObject()
            .put("id", id)
            .put("name", cleanFileName(name))
            .put("size", bytes.size.toLong())
            .put("mimeType", cleanMime(mimeType))
            .put("inline", inline)
            .put("cid", if (inline) "img-$id@mailsender.local" else "")
        writeAttachment(meta, bytes)
        return meta
    }

    fun writeAttachment(meta: JSONObject, bytes: ByteArray) {
        val id = meta.string("id")
        if (!validId(id)) throw IllegalArgumentException("מזהה קובץ מצורף אינו תקין.")
        attachmentsDir.mkdirs()
        binPath(id).writeBytes(bytes)
        metaPath(id).writeText(meta.toString(), Charsets.UTF_8)
    }

    fun tryGetAttachmentMeta(id: String?): JSONObject? {
        if (!validId(id)) return null
        return try {
            val b = binPath(id!!); val m = metaPath(id)
            if (!b.exists() || !m.exists()) return null
            val meta = JSONObject(m.readText(Charsets.UTF_8))
            meta.put("id", id)
            meta.put("size", b.length())
            meta.put("name", cleanFileName(meta.string("name")))
            meta.put("mimeType", cleanMime(meta.string("mimeType")))
            val inline = meta.bool("inline")
            if (!inline) meta.put("cid", "") else if (meta.string("cid").isBlank()) meta.put("cid", "img-$id@mailsender.local")
            meta
        } catch (_: Exception) { null }
    }

    fun readAttachmentBytes(id: String?): ByteArray? {
        if (!validId(id)) return null
        val f = binPath(id!!)
        return if (f.exists()) f.readBytes() else null
    }

    fun copyAttachment(source: JSONObject): JSONObject {
        val bytes = readAttachmentBytes(source.string("id"))
            ?: throw IllegalStateException("הקובץ המצורף \"${source.string("name")}\" חסר בדיסק.")
        val id = newId()
        val inline = source.bool("inline")
        val copy = JSONObject()
            .put("id", id)
            .put("name", source.string("name"))
            .put("size", bytes.size.toLong())
            .put("mimeType", source.string("mimeType"))
            .put("inline", inline)
            .put("cid", if (inline) "img-$id@mailsender.local" else "")
        writeAttachment(copy, bytes)
        return copy
    }

    fun deleteAttachment(id: String?) {
        if (!validId(id)) return
        try { binPath(id!!).delete() } catch (_: Exception) { }
        try { metaPath(id!!).delete() } catch (_: Exception) { }
    }

    fun allAttachmentMetas(): List<JSONObject> {
        val files = attachmentsDir.listFiles { f -> f.isFile && f.name.endsWith(".json") } ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (f in files) {
            val meta = tryGetAttachmentMeta(f.nameWithoutExtension)
            if (meta != null) out.add(meta)
        }
        return out
    }

    fun persistDataForTests() = save()

    companion object {
        private fun b64e(b: ByteArray): String = JBase64.getEncoder().encodeToString(b)
        private fun b64d(s: String): ByteArray = JBase64.getDecoder().decode(s)
        private const val TAG = "DorYotze"
        const val KEY_ALIAS = "doryotze.app_password.v1"
        private const val KEYSTORE = "AndroidKeyStore"
    }
}
