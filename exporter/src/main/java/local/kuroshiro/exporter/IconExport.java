package local.kuroshiro.exporter;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.util.DisplayMetrics;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.HashSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class IconExport extends Instrumentation {
    private static final int SIZE = 512;

    @Override
    public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        try {
            result.putInt("exported", exportIcons());
            finish(Activity.RESULT_OK, result);
        } catch (Exception error) {
            result.putString("error", error.toString());
            finish(Activity.RESULT_CANCELED, result);
        }
    }

    private static void writeDrawable(ZipOutputStream zip, String path, Drawable drawable)
            throws Exception {
        if (drawable == null) {
            return;
        }
        Bitmap bitmap = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888);
        try {
            drawable.setBounds(0, 0, SIZE, SIZE);
            drawable.draw(new Canvas(bitmap));
            zip.putNextEntry(new ZipEntry(path));
            try {
                if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, zip)) {
                    throw new IllegalStateException("PNG encoding failed");
                }
            } finally {
                zip.closeEntry();
            }
        } finally {
            bitmap.recycle();
        }
    }

    private static Drawable sourceIcon(PackageManager packages, ResolveInfo app) {
        int resource = app.getIconResource();
        if (resource != 0) {
            try {
                // Read the app resource directly. Samsung's ResolveInfo.loadIcon can
                // return a bitmap from the currently applied One UI icon theme.
                Resources resources = packages.getResourcesForApplication(app.activityInfo.applicationInfo);
                return resources.getDrawableForDensity(resource, DisplayMetrics.DENSITY_XXXHIGH, null);
            } catch (Resources.NotFoundException | PackageManager.NameNotFoundException ignored) {
                // Fall back for packages with an unavailable icon resource.
            }
        }
        return app.activityInfo.loadUnbadgedIcon(packages);
    }

    private int exportIcons() throws Exception {
        File directory = getTargetContext().getFilesDir();
        File temporary = File.createTempFile("launcher-icons-", ".tmp", directory);
        File output = new File(directory, "launcher-icons.zip");
        PackageManager packages = getTargetContext().getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        JSONArray entries = new JSONArray();
        HashSet<String> seen = new HashSet<>();
        try {
            try (ZipOutputStream zip = new ZipOutputStream(new FileOutputStream(temporary))) {
                for (ResolveInfo app : packages.queryIntentActivities(launcher, 0)) {
                    String pkg = app.activityInfo.packageName;
                    String activity = app.activityInfo.name;
                    if (!seen.add(pkg + "/" + activity)) {
                        continue;
                    }
                    String key = "app_" + entries.length();
                    JSONObject entry = new JSONObject();
                    entry.put("package", pkg);
                    entry.put("activity", activity);
                    entry.put("key", key);
                    CharSequence label = app.loadLabel(packages);
                    entry.put("label", label == null ? pkg : label.toString());
                    try {
                        Drawable icon = sourceIcon(packages, app);
                        writeDrawable(zip, key + "/full.png", icon);
                        if (icon instanceof AdaptiveIconDrawable) {
                            AdaptiveIconDrawable adaptive = (AdaptiveIconDrawable) icon;
                            writeDrawable(zip, key + "/mono.png", adaptive.getMonochrome());
                            writeDrawable(zip, key + "/foreground.png", adaptive.getForeground());
                        }
                    } catch (Exception error) {
                        entry.put("error", error.toString());
                    }
                    entries.put(entry);
                }
                if (entries.length() == 0) {
                    throw new IllegalStateException("No launchable activities found");
                }
                zip.putNextEntry(new ZipEntry("apps.json"));
                zip.write(entries.toString(2).getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
            Files.move(temporary.toPath(), output.toPath(),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            return entries.length();
        } finally {
            Files.deleteIfExists(temporary.toPath());
        }
    }
}
