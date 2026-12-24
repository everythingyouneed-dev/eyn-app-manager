package dev.everythingyouneed.manager;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;

/** De brug tussen de schermen (apps/app/src/lib/host.ts) en Android. */
@CapacitorPlugin(name = "Manager")
public class ManagerPlugin extends Plugin {

    private static volatile ManagerPlugin current;
    private final ExecutorService pool = Executors.newSingleThreadExecutor();

    static void emit(String event, JSObject data) {
        ManagerPlugin p = current;
        if (p != null) p.notifyListeners(event, data, true);
    }

    @Override
    public void load() {
        current = this;
        Secrets.forget(getContext(), "token"); // testtoegang van voor 1.2.2
        link(getActivity().getIntent());
    }
    @Override protected void handleOnNewIntent(Intent intent) { link(intent); }
    @Override protected void handleOnDestroy() { if (current == this) current = null; }

    /** eyn-apps://phone-flows */
    private void link(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        if (u != null && "eyn-apps".equals(u.getScheme()) && u.getHost() != null) emit("open", new JSObject().put("id", u.getHost()));
    }

    @PluginMethod
    public void info(PluginCall call) throws JSONException {
        String grants = Secrets.get(getContext(), "grants");
        call.resolve(new JSObject().put("version", BuildConfig.VERSION_NAME).put("sdk", Build.VERSION.SDK_INT).put("notices", CheckService.enabled(getContext()))
            .put("grants", grants.isEmpty() ? new JSArray() : new JSArray(grants)));
    }

    /** {packages: [...]} → {apps: {pakket: {version, code, cert}}}; wat er niet staat, is niet geïnstalleerd. */
    @PluginMethod
    public void installed(PluginCall call) throws JSONException {
        JSArray names = call.getArray("packages", new JSArray());
        JSObject out = new JSObject();
        for (int i = 0; i < names.length(); i++) {
            JSObject a = Packages.info(getContext(), names.getString(i));
            if (a != null) out.put(names.getString(i), a);
        }
        call.resolve(new JSObject().put("apps", out));
    }

    /** {package, url, sha256, key?} Haalt een APK op en controleert hem. Meldt de voortgang met 'progress'. */
    @PluginMethod
    public void download(PluginCall call) {
        String name = call.getString("package", "");
        pool.execute(() -> {
            try {
                Packages.download(getContext(), name, call.getString("url", ""), call.getString("sha256", ""), call.getString("key"),
                    (p) -> emit("progress", new JSObject().put("package", name).put("p", p)));
                call.resolve();
            } catch (Exception e) { call.reject(e.getMessage() == null ? e.toString() : e.getMessage()); }
        });
    }

    /** {package} → {state: 'installing' | 'permission'}. Het resultaat komt met 'installed'. */
    @PluginMethod
    public void install(PluginCall call) {
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            call.resolve(new JSObject().put("state", "permission"));
            return;
        }
        pool.execute(() -> {
            try {
                Packages.install(getContext(), call.getString("package", ""));
                call.resolve(new JSObject().put("state", "installing"));
            } catch (Exception e) { call.reject(e.getMessage() == null ? e.toString() : e.getMessage()); }
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        Intent i = getContext().getPackageManager().getLaunchIntentForPackage(call.getString("package", ""));
        if (i != null) getActivity().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void uninstall(PluginCall call) {
        getActivity().startActivity(new Intent(Intent.ACTION_DELETE, Uri.parse("package:" + call.getString("package", ""))));
        call.resolve();
    }

    @PluginMethod
    public void link(PluginCall call) {
        try { getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(call.getString("url", "")))); } catch (ActivityNotFoundException ignored) { }
        call.resolve();
    }

    /** De instellingen van Play Protect, of anders de Play Store. */
    @PluginMethod
    public void protect(PluginCall call) {
        for (Intent i : new Intent[] { new Intent("com.google.android.gms.settings.VERIFY_APPS_SETTINGS"), getContext().getPackageManager().getLaunchIntentForPackage("com.android.vending") }) {
            if (i == null) continue;
            try { getActivity().startActivity(i); break; } catch (ActivityNotFoundException | SecurityException ignored) { /* de volgende */ }
        }
        call.resolve();
    }

    /** Dagelijks melden dat er updates zijn. */
    @PluginMethod
    public void notices(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on"));
        if (on && Build.VERSION.SDK_INT >= 33) getActivity().requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7);
        CheckService.set(getContext(), on);
        call.resolve();
    }

    /** {grants: [{app, grant}]} Toegang tot privé-apps, gekregen met een downloadcode. */
    @PluginMethod
    public void setGrants(PluginCall call) {
        try { Secrets.set(getContext(), "grants", call.getArray("grants", new JSArray()).toString()); call.resolve(); } catch (Exception e) { call.reject(e.toString()); }
    }
}
