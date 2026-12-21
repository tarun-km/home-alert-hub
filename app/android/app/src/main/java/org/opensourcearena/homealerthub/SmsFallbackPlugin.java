package org.opensourcearena.homealerthub;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.telephony.SmsManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.List;

/**
 * SMS fallback: when push alerts cannot get through (no internet) or nobody answers,
 * Home Alert Hub texts the backup numbers directly, without needing anyone to press "send".
 * A bed-bound person cannot press "send", so the SMS app's compose screen is not an option.
 */
@CapacitorPlugin(
    name = "SmsFallback",
    permissions = { @Permission(strings = { Manifest.permission.SEND_SMS }, alias = "sms") }
)
public class SmsFallbackPlugin extends Plugin {

    @PluginMethod
    public void send(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionCallback");
            return;
        }
        doSend(call);
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            doSend(call);
        } else {
            call.reject("SMS permission denied");
        }
    }

    private void doSend(PluginCall call) {
        JSArray numbers = call.getArray("numbers");
        String text = call.getString("text", "Home Alert Hub: help needed");
        if (numbers == null || numbers.length() == 0) {
            call.reject("No numbers");
            return;
        }
        if (getContext().getPackageManager().checkPermission(Manifest.permission.SEND_SMS, getContext().getPackageName())
                != PackageManager.PERMISSION_GRANTED) {
            call.reject("SMS permission denied");
            return;
        }
        SmsManager sms = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? getContext().getSystemService(SmsManager.class)
                : SmsManager.getDefault();
        int sent = 0;
        List<String> errors = new ArrayList<>();
        for (int i = 0; i < numbers.length(); i++) {
            try {
                String number = numbers.getString(i).trim();
                if (number.isEmpty()) continue;
                ArrayList<String> parts = sms.divideMessage(text);
                sms.sendMultipartTextMessage(number, null, parts, null, null);
                sent++;
            } catch (Exception e) {
                errors.add(e.getMessage());
            }
        }
        JSObject result = new JSObject();
        result.put("sent", sent);
        result.put("errors", new JSArray(errors));
        call.resolve(result);
    }
}
