package dev.everythingyouneed.manager;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Kijkt één keer per dag of er updates zijn voor geïnstalleerde apps, en meldt dat. */
public class CheckService extends JobService {
    private static final int JOB = 1;
    private static final String CHANNEL = "updates";

    static boolean enabled(Context c) { return c.getSystemService(JobScheduler.class).getPendingJob(JOB) != null; }

    static void set(Context c, boolean on) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (!on) { s.cancel(JOB); return; }
        s.schedule(new JobInfo.Builder(JOB, new ComponentName(c, CheckService.class))
            .setPeriodic(24 * 3_600_000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean again = false;
            try { look(); } catch (Exception e) { again = true; } // geen verbinding: Android probeert het later opnieuw
            jobFinished(params, again);
        }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params) { return true; }

    private void look() throws Exception {
        String token = Secrets.token(this);
        HttpURLConnection h = Packages.connect(token.isEmpty()
            ? "https://raw.githubusercontent.com/" + BuildConfig.REPO + "/main/catalog/catalog.json"
            : "https://api.github.com/repos/" + BuildConfig.REPO + "/contents/catalog/catalog.json", token);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = h.getInputStream()) {
            byte[] buf = new byte[1 << 14];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        } finally { h.disconnect(); }

        List<String> names = new ArrayList<>();
        JSONArray apps = new JSONObject(out.toString("UTF-8")).getJSONArray("apps");
        for (int i = 0; i < apps.length(); i++) {
            JSONObject app = apps.getJSONObject(i);
            JSObject have = Packages.info(this, app.getString("package"));
            if (have == null || app.optBoolean("hidden")) continue;
            JSONArray releases = app.getJSONArray("releases");
            for (int j = 0; j < releases.length(); j++) {
                JSONObject r = releases.getJSONObject(j);
                if (r.getLong("from") <= System.currentTimeMillis() && r.optInt("minSdk") <= Build.VERSION.SDK_INT && r.getLong("code") > have.getLong("code")) {
                    names.add(app.getString("name") + " " + r.getString("version"));
                    break;
                }
            }
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (names.isEmpty()) { nm.cancel(JOB); return; }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Updates", NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(JOB, new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_apps).setColor(getColor(R.color.accent))
            .setContentTitle(getResources().getQuantityString(R.plurals.updates, names.size(), names.size()))
            .setContentText(String.join(", ", names)).setAutoCancel(true).setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)).build());
    }
}
