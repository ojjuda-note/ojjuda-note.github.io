package kr.ojjuda.agit;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import kr.ojjuda.play.AgitPlayLaunchUrl;

/** One app-private WebView for the account, five tabs and device location. */
public final class LauncherActivity extends Activity {
    private static final String ORIGIN = "https://ojjuda.kr";
    private static final String ENABLE = "ojjuda://agit-location/enable";
    private static final int PERMISSION = 82, FILES = 83;
    private WebView page;
    private GeolocationPermissions.Callback permission;
    private String requestingOrigin;
    private ValueCallback<Uri[]> picker;
    private boolean foreground;

    private static boolean own(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && "ojjuda.kr".equals(uri.getEncodedAuthority());
    }

    private static String entry(Intent intent) {
        String safe = AgitPlayLaunchUrl.normalize(intent.getDataString());
        Uri uri = Uri.parse(safe);
        if (!"/world.html".equals(uri.getPath())) return safe;
        // Old TWA capabilities are never accepted from a link.
        Uri.Builder launch = uri.buildUpon().path("/agit/app.html").clearQuery();
        for (String key : uri.getQueryParameterNames()) {
            if ("agit_location_settings".equals(key) || "agit_map".equals(key)) continue;
            for (String value : uri.getQueryParameters(key)) launch.appendQueryParameter(key, value);
        }
        return launch.build().toString();
    }

    @Override @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(0xffffffff);
        page = new WebView(this);
        root.addView(page, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        WebSettings settings = page.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(page, false);
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (own(uri)) return false;
                if (!request.isForMainFrame()) return !"https".equals(uri.getScheme());
                if (!foreground || !request.hasGesture()) return true;
                if (ENABLE.equals(uri.toString()) && onMap()) {
                    openLocationSettings();
                } else if ("https".equals(uri.getScheme()) || "tel".equals(uri.getScheme())
                        || "mailto".equals(uri.getScheme()) || "geo".equals(uri.getScheme())) {
                    try {
                        startActivity(new Intent("tel".equals(uri.getScheme()) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException | SecurityException unavailable) {
                        Toast.makeText(LauncherActivity.this, "링크를 열지 못했어요.", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                resolve(false);
                cancelPicker();
                if (!own(Uri.parse(url))) view.stopLoading();
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame() || !own(request.getUrl()) || isFinishing() || isDestroyed()) return;
                new AlertDialog.Builder(LauncherActivity.this).setMessage("오쭈다 라운지를 불러오지 못했어요. 연결을 확인해 주세요.")
                        .setPositiveButton("다시 시도", (dialog, which) -> view.loadUrl(request.getUrl().toString()))
                        .setNegativeButton("닫기", (dialog, which) -> finish()).show();
            }
        });
        page.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!foreground || !onMap() || !(ORIGIN.equals(origin) || (ORIGIN + "/").equals(origin))
                        || permission != null) {
                    callback.invoke(origin, false, false);
                    return;
                }
                permission = callback;
                requestingOrigin = origin;
                if (!DelegationService.allowed(LauncherActivity.this)) {
                    requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,
                            Manifest.permission.ACCESS_FINE_LOCATION}, PERMISSION);
                } else checkSwitch();
            }
            @Override public void onGeolocationPermissionsHidePrompt() { resolve(false); }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (!foreground || view.getUrl() == null || !own(Uri.parse(view.getUrl()))) return false;
                cancelPicker();
                picker = result;
                Intent chooser = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                String[] types = params.getAcceptTypes();
                if (types.length > 0 && types[0].contains("/")) chooser.putExtra(Intent.EXTRA_MIME_TYPES, types);
                try { startActivityForResult(chooser, FILES); }
                catch (ActivityNotFoundException unavailable) { cancelPicker(); }
                return true;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        if (state == null || page.restoreState(state) == null) page.loadUrl(entry(getIntent()));
    }

    private void cancelPicker() {
        if (picker != null) {
            ValueCallback<Uri[]> result = picker;
            picker = null;
            result.onReceiveValue(null);
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != FILES || picker == null) return;
        Uri[] selections = WebChromeClient.FileChooserParams.parseResult(result, data);
        if (selections != null) {
            for (Uri selection : selections) {
                if (selection == null || !"content".equals(selection.getScheme())
                        || (getPackageName() + ".fileprovider").equals(selection.getAuthority())) {
                    cancelPicker();
                    return;
                }
            }
        }
        ValueCallback<Uri[]> receiver = picker;
        picker = null;
        receiver.onReceiveValue(selections);
    }

    private boolean onMap() {
        if (page == null || page.getUrl() == null) return false;
        Uri current = Uri.parse(page.getUrl());
        return own(current) && ("/agit/app.html".equals(current.getEncodedPath()) || "/world.html".equals(current.getEncodedPath()))
                && "together".equals(current.getQueryParameter("tab"));
    }
    private void openLocationSettings() {
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(ENABLE), this, EnableLocationActivity.class));
    }
    private void checkSwitch() {
        if (permission == null) return;
        if (!EnableLocationActivity.enabled(this)) {
            resolve(false);
            openLocationSettings();
        } else resolve(true);
    }
    private void resolve(boolean allow) {
        if (permission == null) return;
        GeolocationPermissions.Callback callback = permission;
        String origin = requestingOrigin;
        permission = null;
        requestingOrigin = null;
        callback.invoke(origin, allow && foreground && onMap() && DelegationService.allowed(this), false);
    }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] grants) {
        super.onRequestPermissionsResult(code, names, grants);
        if (code == PERMISSION) {
            if (DelegationService.allowed(this)) checkSwitch();
            else resolve(false);
        }
    }
    private void back() {
        if (page != null && page.canGoBack()) page.goBack();
        else finish();
    }
    @Override public void onBackPressed() { back(); }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        page.saveState(state);
    }
    @Override protected void onStart() {
        super.onStart();
        foreground = true;
        page.onResume();
    }
    @Override protected void onStop() {
        foreground = false;
        resolve(false);
        page.onPause();
        super.onStop();
    }
    @Override protected void onDestroy() {
        resolve(false);
        cancelPicker();
        if (page != null) {
            ((FrameLayout) page.getParent()).removeView(page);
            page.destroy();
            page = null;
        }
        super.onDestroy();
    }
}
