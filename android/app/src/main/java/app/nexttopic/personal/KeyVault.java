package app.nexttopic.personal;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Keeps the GitHub token and the AI keys, encrypted with a key that never leaves Android's keystore. */
final class KeyVault {

    static final class Unreadable extends Exception {}

    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "nexttopic.vault.1";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;

    private final SharedPreferences prefs;

    KeyVault(Context context) {
        prefs = context.getSharedPreferences("vault", Context.MODE_PRIVATE);
    }

    void put(String name, String value) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = cipher.getIV();
        if (iv.length != IV_BYTES) throw new GeneralSecurityException("iv");
        byte[] sealed = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        byte[] all = Arrays.copyOf(iv, iv.length + sealed.length);
        System.arraycopy(sealed, 0, all, iv.length, sealed.length);
        // commit, not apply: the page may only say "saved" once it is on disk
        if (!prefs.edit().putString(name, Base64.encodeToString(all, Base64.NO_WRAP)).commit()) {
            throw new java.io.IOException("commit");
        }
    }

    /** Returns null when nothing is stored. Throws Unreadable when Android can no longer decrypt it. */
    String get(String name) throws Unreadable {
        String stored = prefs.getString(name, null);
        if (stored == null) return null;
        try {
            byte[] all = Base64.decode(stored, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, IV_BYTES));
            byte[] plain = cipher.doFinal(all, IV_BYTES, all.length - IV_BYTES);
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new Unreadable();
        }
    }

    void remove(String name) throws java.io.IOException {
        if (!prefs.edit().remove(name).commit()) throw new java.io.IOException("commit");
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (store.getKey(ALIAS, null) instanceof SecretKey found) return found;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        generator.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }
}
