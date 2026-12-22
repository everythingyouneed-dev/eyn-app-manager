package dev.everythingyouneed.manager;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Het token van een tester en de toegang tot privé-apps, versleuteld met de Android Keystore. */
final class Secrets {
    private static final String KEY = "eyn-manager";
    private Secrets() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("secrets", Context.MODE_PRIVATE); }

    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.getKey(KEY, null) instanceof SecretKey k) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }

    static String token(Context c) { return get(c, "token"); }

    static String get(Context c, String name) {
        String raw = prefs(c).getString(name, "");
        if (raw.isEmpty()) return "";
        try {
            byte[] b = Base64.decode(raw, Base64.NO_WRAP);
            Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
            x.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, b, 0, 12));
            return new String(x.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8);
        } catch (Exception e) { return ""; } // bv. na het terugzetten van een back-up
    }

    static void set(Context c, String name, String value) throws Exception {
        if (value.isEmpty()) { prefs(c).edit().remove(name).apply(); return; }
        Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
        x.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = x.getIV(), data = x.doFinal(value.getBytes(StandardCharsets.UTF_8));
        byte[] all = Arrays.copyOf(iv, iv.length + data.length);
        System.arraycopy(data, 0, all, iv.length, data.length);
        prefs(c).edit().putString(name, Base64.encodeToString(all, Base64.NO_WRAP)).apply();
    }
}
