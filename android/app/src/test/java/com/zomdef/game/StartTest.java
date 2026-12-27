package com.zomdef.game;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.support.customtabs.IAuthTabCallback;
import android.support.customtabs.ICustomTabsCallback;
import android.support.customtabs.ICustomTabsService;

import androidx.core.content.FileProvider;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowPackageManager;
import org.robolectric.shadows.ShadowPausedAsyncTask;
import org.robolectric.util.ReflectionHelpers;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Starts the app on a pretended phone and looks at what it asks the browser to show. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36)
public class StartTest {
    private static final String BROWSER = "com.android.chrome";
    private final Application app = RuntimeEnvironment.getApplication();
    private final List<Uri> pictures = new ArrayList<>();

    /** A browser that can show a website full screen, and says yes to everything. */
    private final ICustomTabsService.Stub browser = new ICustomTabsService.Stub() {
        @Override public boolean warmup(long flags) { return true; }
        @Override public boolean newSession(ICustomTabsCallback c) { return true; }
        @Override public boolean newSessionWithExtras(ICustomTabsCallback c, Bundle e) { return true; }
        @Override public boolean mayLaunchUrl(ICustomTabsCallback c, Uri u, Bundle e, List<Bundle> o) { return true; }
        @Override public void prefetch(ICustomTabsCallback c, Uri u, Bundle e) { }
        @Override public void prefetchWithMultipleUrls(ICustomTabsCallback c, List<Uri> u, Bundle e) { }
        @Override public Bundle extraCommand(String n, Bundle a) { return null; }
        @Override public boolean updateVisuals(ICustomTabsCallback c, Bundle b) { return true; }
        @Override public boolean requestPostMessageChannel(ICustomTabsCallback c, Uri o) { return true; }
        @Override public boolean requestPostMessageChannelWithExtras(ICustomTabsCallback c, Uri o, Bundle e) { return true; }
        @Override public int postMessage(ICustomTabsCallback c, String m, Bundle e) { return 0; }
        @Override public boolean validateRelationship(ICustomTabsCallback c, int r, Uri o, Bundle e) { return true; }
        @Override public boolean receiveFile(ICustomTabsCallback c, Uri u, int p, Bundle e) { pictures.add(u); return true; }
        @Override public boolean isEngagementSignalsApiAvailable(ICustomTabsCallback c, Bundle e) { return false; }
        @Override public boolean setEngagementSignalsCallback(ICustomTabsCallback c, IBinder b, Bundle e) { return false; }
        @Override public boolean newAuthTabSession(IAuthTabCallback c, Bundle e) { return false; }
        @Override public int getInterfaceVersion() { return VERSION; }
    };

    @Before
    public void phone() {
        ShadowPausedAsyncTask.overrideExecutor(Runnable::run); // (the start picture is handed over at once)
        ReflectionHelpers.<Map<?, ?>>getStaticField(FileProvider.class, "sCache").clear(); // (every test has folders of its own)
        ShadowPackageManager pm = shadowOf(app.getPackageManager());
        ComponentName tab = new ComponentName(BROWSER, "Tab"), service = new ComponentName(BROWSER, "Service");
        IntentFilter web = new IntentFilter(Intent.ACTION_VIEW);
        web.addCategory(Intent.CATEGORY_BROWSABLE);
        web.addCategory(Intent.CATEGORY_DEFAULT);
        web.addDataScheme("http");
        web.addDataScheme("https");
        PackageInfo chrome = new PackageInfo();
        chrome.packageName = BROWSER;
        chrome.signingInfo = Shadow.newInstanceOf(SigningInfo.class);
        shadowOf(chrome.signingInfo).setSignatures(new Signature[] {new Signature("00")});
        pm.installPackage(chrome);
        pm.addActivityIfNotPresent(tab);
        pm.addIntentFilterForActivity(tab, web);
        IntentFilter tabs = new IntentFilter("android.support.customtabs.action.CustomTabsService");
        tabs.addCategory("androidx.browser.trusted.category.TrustedWebActivities");
        tabs.addCategory("androidx.browser.trusted.category.TrustedWebActivitySplashScreensV1");
        tabs.addCategory(Intent.CATEGORY_DEFAULT);
        pm.addServiceIfNotPresent(service);
        pm.addIntentFilterForService(service, tabs);
        shadowOf(app).setComponentNameAndServiceForBindService(service, browser);
    }

    private Intent start(Intent with) {
        with.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); // (as the home screen and other apps do it)
        ActivityController<LauncherActivity> c = Robolectric.buildActivity(LauncherActivity.class, with).setup();
        c.get().onEnterAnimationComplete();
        shadowOf(Looper.getMainLooper()).idle();
        Intent next = shadowOf(c.get()).getNextStartedActivity();
        c.pause().stop().destroy();
        assertNotNull("nothing was opened", next);
        assertEquals(BROWSER, next.getPackage());
        assertTrue("full screen", next.getBooleanExtra("android.support.customtabs.extra.LAUNCH_AS_TRUSTED_WEB_ACTIVITY", false));
        return next;
    }

    @Test
    public void opensTheGameFullScreen() {
        Intent i = start(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER));
        assertEquals("https://" + app.getString(R.string.host) + "/?source=play", i.getDataString());
        assertEquals("the start picture goes to the browser", 1, pictures.size());
        assertEquals("com.zomdef.game.files", pictures.get(0).getAuthority());
    }

    @Test
    public void opensAnInviteOfAFriend() {
        String link = "https://" + app.getString(R.string.host) + "/?join=ABCDE";
        assertEquals(link, start(new Intent(Intent.ACTION_VIEW, Uri.parse(link))).getDataString());
    }
}
