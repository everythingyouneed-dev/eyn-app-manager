package dev.everythingyouneed.manager;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.function.DoubleConsumer;
import javax.crypto.Cipher;
import javax.crypto.CipherInputStream;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Apps bekijken, downloaden en installeren. */
final class Packages {
    private Packages() { }

    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x));
        return s.toString();
    }

    /** Versie en sleutel van een geïnstalleerde app, of null. */
    @SuppressWarnings("deprecation") // GET_SIGNATURES en versionCode zijn er voor Android 8
    static JSObject info(Context c, String name) {
        PackageManager pm = c.getPackageManager();
        try {
            boolean p = Build.VERSION.SDK_INT >= 28;
            PackageInfo i = pm.getPackageInfo(name, p ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES);
            Signature[] s = !p ? i.signatures : i.signingInfo == null ? null : i.signingInfo.getApkContentsSigners();
            String cert = s == null || s.length == 0 ? "" : hex(MessageDigest.getInstance("SHA-256").digest(s[0].toByteArray()));
            return new JSObject().put("version", i.versionName).put("code", p ? i.getLongVersionCode() : i.versionCode).put("cert", cert);
        } catch (PackageManager.NameNotFoundException | NoSuchAlgorithmException e) { return null; }
    }

    private static File file(Context c, String name) throws IOException {
        if (!name.matches("[A-Za-z][\\w.]{2,150}")) throw new IOException("package");
        return new File(c.getCacheDir(), name + ".apk");
    }

    static void download(Context c, String name, String address, String sha256, String key, DoubleConsumer progress) throws Exception {
        // Alleen uit de releases van de App Manager zelf. Bestanden van voor de verhuizing staan er nog met de oude eigenaar.
        if (!address.startsWith("https://github.com/" + BuildConfig.REPO + "/releases/download/")
            && !address.startsWith("https://github.com/klaasvm/eyn-app-manager/releases/download/")) throw new IOException("url");
        File apk = file(c, name), part = new File(apk.getPath() + ".part");
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        HttpURLConnection h = connect(address);
        try (InputStream in = key == null ? h.getInputStream() : decrypt(h.getInputStream(), key); OutputStream out = new FileOutputStream(part)) {
            long total = h.getContentLengthLong(), done = 0;
            int shown = 0;
            byte[] buf = new byte[1 << 16];
            for (int n; (n = in.read(buf)) > 0; ) {
                out.write(buf, 0, n);
                md.update(buf, 0, n);
                done += n;
                int percent = total > 0 ? (int) (done * 100 / total) : 0;
                if (percent > shown) progress.accept((shown = percent) / 100.0);
            }
        } finally { h.disconnect(); }
        if (!hex(md.digest()).equalsIgnoreCase(sha256)) { part.delete(); throw new IOException("checksum"); }
        PackageInfo i = c.getPackageManager().getPackageArchiveInfo(part.getPath(), 0);
        if (i == null || !name.equals(i.packageName)) { part.delete(); throw new IOException("package"); }
        if (!part.renameTo(apk)) throw new IOException("rename");
    }

    /** Een privé-app staat versleuteld online: 16 bytes IV, dan AES-256-CTR (scripts/private.mjs). De checksum controleert het resultaat. */
    private static InputStream decrypt(InputStream in, String key) throws Exception {
        byte[] iv = new byte[16];
        for (int n = 0, r; n < iv.length; n += r) if ((r = in.read(iv, n, iv.length - n)) < 0) throw new IOException("iv");
        Cipher c = Cipher.getInstance("AES/CTR/NoPadding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(Base64.decode(key, Base64.DEFAULT), "AES"), new IvParameterSpec(iv));
        return new CipherInputStream(in, c);
    }

    /** GitHub stuurt een download door naar een andere host. */
    static HttpURLConnection connect(String address) throws IOException {
        for (int hops = 0; hops < 6; hops++) {
            HttpURLConnection h = (HttpURLConnection) new URL(address).openConnection();
            h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(15_000);
            h.setReadTimeout(30_000);
            int code = h.getResponseCode();
            if (code == 200) return h;
            String next = h.getHeaderField("Location");
            h.disconnect();
            if (code < 300 || code >= 400 || next == null || !next.startsWith("https://")) throw new IOException("HTTP " + code);
            address = next;
        }
        throw new IOException("redirects");
    }

    static void install(Context c, String name) throws IOException {
        File apk = file(c, name);
        if (!apk.isFile()) throw new IOException("missing");
        PackageInstaller installer = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(name);
        // Vanaf Android 12 hoeft Android voor een update niet opnieuw te vragen, als deze app hem eerder installeerde.
        if (Build.VERSION.SDK_INT >= 26) p.setInstallReason(PackageManager.INSTALL_REASON_USER);
        // Zegt eerlijk waar de app vandaan komt: uit een appwinkel, niet uit een los gedownload bestand.
        if (Build.VERSION.SDK_INT >= 33) p.setPackageSource(PackageInstaller.PACKAGE_SOURCE_STORE);
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(p);
        try (PackageInstaller.Session s = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("app", 0, apk.length())) {
                byte[] buf = new byte[1 << 16];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                s.fsync(out);
            }
            Intent answer = new Intent(c, InstallReceiver.class).putExtra(InstallReceiver.NAME, name);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            s.commit(PendingIntent.getBroadcast(c, id, answer, flags).getIntentSender());
        } catch (IOException | RuntimeException e) {
            installer.abandonSession(id);
            throw e;
        }
    }

    /** Installaties die bij een vorige keer bleven hangen. */
    static void forget(Context c) {
        PackageInstaller i = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo s : i.getMySessions()) try { i.abandonSession(s.getSessionId()); } catch (RuntimeException ignored) { /* al klaar */ }
    }
    static void clean(Context c, String name) { try { file(c, name).delete(); } catch (IOException ignored) { } }
}
