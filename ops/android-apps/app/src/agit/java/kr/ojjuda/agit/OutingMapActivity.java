package kr.ojjuda.agit;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/** Public map only. No external navigation can inherit a map permission. */
public final class OutingMapActivity extends Activity {
    private static final String ORIGIN = "https://ojjuda.kr";
    private static final int PERMISSION = 82;
    private WebView map;
    private GeolocationPermissions.Callback pending;
    private String pendingOrigin;
    private boolean foreground;

    @Override @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String uri = getIntent().getDataString();
        if (!Intent.ACTION_VIEW.equals(getIntent().getAction()) || uri == null
                || !uri.matches("ojjuda://agit-location/map([?]kind=(food|event|date))?")) {
            finish();
            return;
        }
        String kind = getIntent().getData().getQueryParameter("kind");
        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(0xffffffff);
        map = new WebView(this);
        root.addView(map, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        WebSettings settings = map.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(map, false);
        map.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return true;
                Uri dest = request.getUrl();
                if (directory(dest)) return false;
                if ("ojjuda.kr".equals(dest.getEncodedAuthority()) && "/world.html".equals(dest.getPath())) {
                    finish();
                } else if (request.hasGesture() && foreground && "https".equals(dest.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, dest)); }
                    catch (RuntimeException ignored) {
                        Toast.makeText(OutingMapActivity.this, "링크를 열지 못했어요.", Toast.LENGTH_SHORT).show();
                    }
                } else if (request.hasGesture() && foreground
                        && "ojjuda://agit-location/enable".equals(dest.toString())) {
                    openSettings();
                }
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                resolve(false);
                if (!directory(Uri.parse(url))) { view.stopLoading(); finish(); }
            }
        });
        map.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!foreground || !trustedPage() || !(ORIGIN.equals(origin) || (ORIGIN + "/").equals(origin))
                        || pending != null) {
                    callback.invoke(origin, false, false);
                    return;
                }
                pending = callback;
                pendingOrigin = origin;
                if (!DelegationService.allowed(OutingMapActivity.this)) {
                    requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,
                            Manifest.permission.ACCESS_FINE_LOCATION}, PERMISSION);
                } else checkSwitch();
            }
            @Override public void onGeolocationPermissionsHidePrompt() { resolve(false); }
        });
        map.loadUrl(ORIGIN + "/doori/?play_store=1&agit_embedded=1" + (kind == null ? "" : "&kind=" + kind));
    }
    private static boolean directory(Uri uri) {
        return "https".equals(uri.getScheme()) && "ojjuda.kr".equals(uri.getEncodedAuthority())
                && "/doori/".equals(uri.getEncodedPath());
    }
    private boolean trustedPage() {
        return map != null && map.getUrl() != null && directory(Uri.parse(map.getUrl()));
    }
    private void openSettings() {
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("ojjuda://agit-location/enable"),
                this, EnableLocationActivity.class));
    }
    private void checkSwitch() {
        if (pending == null) return;
        if (!EnableLocationActivity.enabled(this)) {
            resolve(false);
            openSettings();
        } else resolve(true);
    }
    private void resolve(boolean allow) {
        if (pending == null) return;
        GeolocationPermissions.Callback callback = pending;
        String origin = pendingOrigin;
        pending = null;
        pendingOrigin = null;
        callback.invoke(origin, allow && foreground && trustedPage() && DelegationService.allowed(this), false);
    }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] grants) {
        super.onRequestPermissionsResult(code, names, grants);
        if (code == PERMISSION) {
            if (DelegationService.allowed(this)) checkSwitch();
            else resolve(false);
        }
    }
    @Override protected void onStart() {
        super.onStart();
        foreground = true;
        if (map != null) map.onResume();
    }
    @Override protected void onStop() {
        foreground = false;
        resolve(false);
        if (map != null) map.onPause();
        super.onStop();
    }
    @Override protected void onDestroy() {
        resolve(false);
        if (map != null) {
            ((FrameLayout) map.getParent()).removeView(map);
            map.destroy();
            map = null;
        }
        super.onDestroy();
    }
}
