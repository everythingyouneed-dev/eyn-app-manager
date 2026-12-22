package dev.everythingyouneed.manager;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import com.getcapacitor.JSObject;

/** Hoort van Android hoe een installatie verloopt. */
public class InstallReceiver extends BroadcastReceiver {
    static final String NAME = "name";

    @Override
    @SuppressWarnings("deprecation") // de getypeerde getParcelableExtra vraagt Android 13
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) context.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }
        String name = String.valueOf(intent.getStringExtra(NAME));
        if (status == PackageInstaller.STATUS_SUCCESS) Packages.clean(context, name);
        ManagerPlugin.emit("installed", new JSObject().put("package", name)
            .put("ok", status == PackageInstaller.STATUS_SUCCESS)
            .put("aborted", status == PackageInstaller.STATUS_FAILURE_ABORTED)
            .put("message", String.valueOf(intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE))));
    }
}
