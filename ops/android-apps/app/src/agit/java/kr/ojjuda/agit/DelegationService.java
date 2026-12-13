package kr.ojjuda.agit;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.RemoteException;
import androidx.browser.trusted.TrustedWebActivityCallbackRemote;
import com.google.androidbrowserhelper.locationdelegation.LocationDelegationExtraCommandHandler;
import com.google.androidbrowserhelper.trusted.ExtraCommandHandler;

/** Only the verified TWA client can call the service. No location is stored here. */
public final class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
    private final LocationDelegationExtraCommandHandler provider = new LocationDelegationExtraCommandHandler();

    public DelegationService() {
        registerExtraCommandHandler(this::locationCommand);
    }

    static boolean allowed(Context context) {
        return context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private Bundle locationCommand(Context context, String command, Bundle args,
                                   TrustedWebActivityCallbackRemote client) {
        // Do not try to launch a runtime dialog from a background service.
        // A tap in the active feature opens EnableLocationActivity if needed.
        if ("checkAndroidLocationPermission".equals(command) && client != null) {
            Bundle reply = new Bundle();
            reply.putBoolean("locationPermissionResult", allowed(context));
            try {
                client.runExtraCallback(command, reply);
                Bundle result = new Bundle();
                result.putBoolean(ExtraCommandHandler.EXTRA_COMMAND_SUCCESS, true);
                return result;
            } catch (RemoteException disconnected) {
                return Bundle.EMPTY;
            }
        }
        if ("stopLocation".equals(command) ||
                ("startLocation".equals(command) && client != null && allowed(context))) {
            return provider.handleExtraCommand(context, command, args == null ? Bundle.EMPTY : args, client);
        }
        return Bundle.EMPTY;
    }

    @Override public void onDestroy() {
        provider.handleExtraCommand(this, "stopLocation", Bundle.EMPTY, null);
        super.onDestroy();
    }
}
