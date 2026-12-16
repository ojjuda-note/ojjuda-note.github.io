package kr.ojjuda.lifetime.recording;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.util.Arrays;



/** Private, no-backup local database. Keep the wrapping key in Android Keystore.
 * The random data key allows batching many map points without a Keystore IPC per point.
 */
final class Vault {
    private static final String ALIAS = "lifetime_device_activity_v1";
    private static Vault singleton;
    final SQLiteDatabase db;
    private final SecretKey dataKey;
    private final SecureRandom rng = new SecureRandom();
    private static final String CIPHER = "AES/GCM/NoPadding";
    static synchronized Vault open(Context c) {
        if (singleton != null) return singleton;
        try {
            singleton = new Vault(c.getApplicationContext());
            return singleton;
        } catch (Exception e) {
            throw new IllegalStateException("잠금 저장소를 열지 못했어요.");
        }
    }

    private Vault(Context c) throws Exception {
        db = SQLiteDatabase.openOrCreateDatabase(new java.io.File(c.getNoBackupFilesDir(), "motion.db"), null);
        db.execSQL("CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v BLOB NOT NULL)");
        db.execSQL("CREATE TABLE IF NOT EXISTS points(seq INTEGER PRIMARY KEY,d TEXT NOT NULL,v BLOB NOT NULL)");
        db.execSQL("CREATE INDEX IF NOT EXISTS by_day ON points(d,seq)");
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator kg = KeyGenerator.getInstance("AES","AndroidKeyStore");
            kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
            kg.generateKey();
        }
        SecretKey master = (SecretKey)ks.getKey(ALIAS, null);
        byte[] wrapped = raw("_key");
        if (wrapped != null) {
            dataKey = new SecretKeySpec(decrypt(master, "_key", wrapped), "AES");
        } else {
            byte[] bytes = new byte[32];
            rng.nextBytes(bytes);
            dataKey = new SecretKeySpec(bytes,"AES");
            save("_key", encrypt(master, "_key", bytes, true));
        }
    }

    private byte[] encrypt(SecretKey key, String label, byte[] data, boolean hardware) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        if (hardware) cipher.init(Cipher.ENCRYPT_MODE,key);
        else {
            byte[] iv = new byte[12]; rng.nextBytes(iv);
            cipher.init(Cipher.ENCRYPT_MODE,key,new GCMParameterSpec(128,iv));
        }
        cipher.updateAAD(label.getBytes(StandardCharsets.UTF_8));
        byte[] iv = cipher.getIV(), enc = cipher.doFinal(data);
        if (iv.length != 12) throw new IllegalStateException();
        byte[] result = Arrays.copyOf(iv,iv.length + enc.length);
        System.arraycopy(enc,0,result,iv.length,enc.length);
        return result;
    }
    private byte[] decrypt(SecretKey key, String label, byte[] blob) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,blob,0,12));
        cipher.updateAAD(label.getBytes(StandardCharsets.UTF_8));
        return cipher.doFinal(blob,12,blob.length-12);
    }
    private byte[] seal(String k,String s) {
        try { return encrypt(dataKey,k,s.getBytes(StandardCharsets.UTF_8),false); }
        catch(Exception e) { throw new IllegalStateException(); }
    }
    private String unseal(String k,byte[] b) {
        try { return new String(decrypt(dataKey,k,b),StandardCharsets.UTF_8); }
        catch(Exception e) { throw new IllegalStateException(); }
    }
    private byte[] raw(String k) {
        try (Cursor r = db.rawQuery("SELECT v FROM kv WHERE k=?",new String[]{k})) {
            return r.moveToFirst()?r.getBlob(0):null;
        }
    }
    private void save(String k,byte[] v) {
        db.execSQL("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)",new Object[]{k,v});
    }
    synchronized String read(String k,String fallback) {
        byte[] b = raw(k);
        return b != null ? unseal(k,b) : fallback;
    }
    synchronized void write(String k,String value) {
        save(k,seal(k,value));
    }
    synchronized void add(String d,String json) {
        db.execSQL("INSERT INTO points(d,v) VALUES(?,?)",new Object[]{d,seal("path/"+d,json)});
    }
    synchronized void erasePath(String d) {
        db.delete("points","d=?",new String[]{d});
        PathService.revision++;
    }
    synchronized String slice(String d,int offset) {
        StringBuilder b=new StringBuilder("[");
        try (Cursor r=db.rawQuery("SELECT v FROM points WHERE d=? ORDER BY seq LIMIT 240 OFFSET ?", new String[]{d,String.valueOf(offset)})){
            while(r.moveToNext()){
                if(b.length()>1)b.append(',');
                b.append(unseal("path/"+d,r.getBlob(0)));
            }
        }
        return b.append(']').toString();
    }
    synchronized boolean has(String d) {
        try (Cursor r = db.rawQuery("SELECT 1 FROM points WHERE d=? LIMIT 1",new String[]{d})) {
            return r.moveToFirst();
        }
    }
    synchronized String path(String d) {
        StringBuilder result = new StringBuilder("[");
        try (Cursor r = db.rawQuery("SELECT v FROM points WHERE d=? ORDER BY seq",new String[]{d})) {
            while(r.moveToNext()) {
                if(result.length()>1)result.append(',');
                result.append(unseal("path/"+d,r.getBlob(0)));
            }
        }
        return result.append(']').toString();
    }
    synchronized void clearAll() {
        db.beginTransaction();
        try {
            db.delete("points",null,null);
            db.delete("kv","k != '_key'",null);
            db.setTransactionSuccessful();
            PathService.revision++;
        } finally { db.endTransaction(); }
    }
}
