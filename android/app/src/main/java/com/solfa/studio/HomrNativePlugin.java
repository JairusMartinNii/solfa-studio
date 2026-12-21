package com.solfa.studio;

import android.util.Base64;
import android.system.Os;
import android.system.OsConstants;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.chaquo.python.PyObject;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import org.json.JSONObject;

@CapacitorPlugin(name = "HomrNative")
public class HomrNativePlugin extends Plugin {
    private static final int MAX_IMAGE_BYTES = 5_000_000;
    private static final long MAX_UPDATE_BYTES = 500L * 1024 * 1024;

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        String address = call.getString("url");
        String version = call.getString("version");
        String expectedSha256 = call.getString("sha256");
        Integer expectedSizeValue = call.getInt("size");
        long expectedSize = expectedSizeValue == null ? 0 : expectedSizeValue.longValue();
        if (address == null || !address.startsWith("https://github.com/JairusMartinNii/solfa-studio/releases/download/") ||
            version == null || !version.matches("\\d+\\.\\d+\\.\\d+") || expectedSize < 1 || expectedSize > MAX_UPDATE_BYTES ||
            (expectedSha256 != null && !expectedSha256.isEmpty() && !expectedSha256.matches("(?i)[a-f0-9]{64}"))) {
            call.reject("The Android update details are invalid.");
            return;
        }

        new Thread(() -> {
            HttpURLConnection connection = null;
            File temporaryFile = null;
            try {
                URL url = new URL(address);
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(20_000);
                connection.setReadTimeout(60_000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream;q=0.9, */*;q=0.8");
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300 || !trustedUpdateHost(connection.getURL())) {
                    throw new IllegalStateException("GitHub did not provide a secure APK download.");
                }
                long contentLength = connection.getContentLengthLong();
                if (contentLength > MAX_UPDATE_BYTES || (contentLength > 0 && contentLength != expectedSize)) {
                    throw new IllegalStateException("The APK size did not match the release listing.");
                }

                File updateDirectory = new File(getContext().getCacheDir(), "updates");
                if (!updateDirectory.exists() && !updateDirectory.mkdirs()) {
                    throw new IllegalStateException("Could not prepare space for the update.");
                }
                temporaryFile = File.createTempFile("solfa-update-", ".part", updateDirectory);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long received = 0;
                long lastEvent = 0;
                byte[] buffer = new byte[64 * 1024];
                try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(temporaryFile)) {
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        received += count;
                        if (received > expectedSize || received > MAX_UPDATE_BYTES) {
                            throw new IllegalStateException("The APK download was larger than expected.");
                        }
                        output.write(buffer, 0, count);
                        digest.update(buffer, 0, count);
                        long now = System.currentTimeMillis();
                        if (now - lastEvent >= 250) {
                            JSObject progress = new JSObject();
                            progress.put("percent", Math.min(100, (int) (received * 100 / expectedSize)));
                            progress.put("receivedBytes", received);
                            progress.put("totalBytes", expectedSize);
                            notifyListeners("updateDownloadProgress", progress);
                            lastEvent = now;
                        }
                    }
                }
                if (received != expectedSize) {
                    throw new IllegalStateException("The APK download was incomplete. Check your connection and try again.");
                }
                String actualSha256 = hexDigest(digest.digest());
                if (expectedSha256 != null && !expectedSha256.isEmpty() && !actualSha256.equalsIgnoreCase(expectedSha256)) {
                    throw new IllegalStateException("The APK failed its integrity check. Please try again.");
                }
                File apk = new File(updateDirectory, "Solfa-Studio-" + version + ".apk");
                if (apk.exists() && !apk.delete()) {
                    throw new IllegalStateException("Could not replace the previous update download.");
                }
                if (!temporaryFile.renameTo(apk)) {
                    throw new IllegalStateException("Could not save the downloaded update.");
                }
                temporaryFile = null;
                JSObject result = new JSObject();
                result.put("path", apk.getAbsolutePath());
                result.put("size", received);
                call.resolve(result);
            } catch (Exception exception) {
                if (temporaryFile != null && temporaryFile.exists()) temporaryFile.delete();
                call.reject("Could not download the Android update: " + exception.getMessage(), exception);
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "SolfaUpdateDownload").start();
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        String path = call.getString("path");
        if (path == null) {
            call.reject("The downloaded update is missing.");
            return;
        }
        try {
            File updateDirectory = new File(getContext().getCacheDir(), "updates").getCanonicalFile();
            File apk = new File(path).getCanonicalFile();
            if (!apk.getParentFile().equals(updateDirectory) || !apk.isFile() || !apk.getName().matches("Solfa-Studio-\\d+\\.\\d+\\.\\d+\\.apk")) {
                throw new IllegalArgumentException("The downloaded update file is invalid.");
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(settings);
                JSObject result = new JSObject();
                result.put("settingsOpened", true);
                call.resolve(result);
                return;
            }
            Uri apkUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
            Intent installer = new Intent(Intent.ACTION_VIEW);
            installer.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(installer);
            JSObject result = new JSObject();
            result.put("settingsOpened", false);
            call.resolve(result);
        } catch (Exception exception) {
            call.reject("Could not open Android's update installer: " + exception.getMessage(), exception);
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("version", getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName);
            call.resolve(result);
        } catch (Exception exception) {
            call.reject("Could not read the app version.", exception);
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        try {
            if (Os.sysconf(OsConstants._SC_PAGESIZE) > 4096) {
                JSObject result = new JSObject();
                result.put("available", false);
                result.put("modelsReady", false);
                result.put("missingModels", 3);
                result.put(
                    "message",
                    "This device uses 16 KB memory pages, which the current OpenCV Android wheel does not support. No models were downloaded."
                );
                call.resolve(result);
                return;
            }
        } catch (Exception exception) {
            call.reject("Could not check Android memory page-size compatibility.", exception);
            return;
        }
        runPythonCall(call, "get_status");
    }

    @PluginMethod
    public void downloadModels(PluginCall call) {
        if (!requireCompatiblePageSize(call)) {
            return;
        }
        getBridge().execute(() -> {
            try {
                pythonModule();
            } catch (Exception exception) {
                call.reject("Could not start the offline Homr model download: " + exception.getMessage(), exception);
                return;
            }
            new Thread(() -> {
                try {
                    String json = pythonModule().callAttr(
                        "download_models",
                        getContext().getFilesDir().getAbsolutePath()
                    ).toJava(String.class);
                    call.resolve(statusResult(json));
                } catch (Exception exception) {
                    call.reject("Could not download the offline Homr models: " + exception.getMessage(), exception);
                }
            }, "SolfaModelDownload").start();
        });
    }

    @PluginMethod
    public void getDownloadProgress(PluginCall call) {
        getBridge().execute(() -> {
            try {
                String json = pythonModule().callAttr(
                    "get_download_progress",
                    getContext().getFilesDir().getAbsolutePath()
                ).toJava(String.class);
                JSONObject progress = new JSONObject(json);
                JSObject result = new JSObject();
                result.put("percent", progress.getInt("percent"));
                result.put("completed", progress.getInt("completed"));
                result.put("total", progress.getInt("total"));
                result.put("completedBytes", progress.getLong("completedBytes"));
                result.put("totalBytes", progress.getLong("totalBytes"));
                result.put("model", progress.getString("model"));
                result.put("state", progress.getString("state"));
                call.resolve(result);
            } catch (Exception exception) {
                call.reject("Could not read model download progress: " + exception.getMessage(), exception);
            }
        });
    }

    @PluginMethod
    public void transcribe(PluginCall call) {
        if (!requireCompatiblePageSize(call)) {
            return;
        }
        String dataUrl = call.getString("data");
        String mimeType = call.getString("mimeType");
        if (dataUrl == null || mimeType == null ||
            !(mimeType.equals("image/jpeg") || mimeType.equals("image/png"))) {
            call.reject("Expected one prepared PNG or JPEG score page.");
            return;
        }

        getBridge().execute(() -> {
            File imageFile = null;
            try {
                String prefix = "data:" + mimeType + ";base64,";
                if (!dataUrl.startsWith(prefix) || dataUrl.length() > 7_000_000) {
                    throw new IllegalArgumentException("The prepared score page is invalid or too large.");
                }
                byte[] imageBytes = Base64.decode(dataUrl.substring(prefix.length()), Base64.DEFAULT);
                if (!validImage(imageBytes, mimeType)) {
                    throw new IllegalArgumentException("The score page content does not match its image type.");
                }

                imageFile = File.createTempFile(
                    "solfa-score-",
                    mimeType.equals("image/png") ? ".png" : ".jpg",
                    getContext().getCacheDir()
                );
                try (FileOutputStream stream = new FileOutputStream(imageFile)) {
                    stream.write(imageBytes);
                }
                String xml = pythonModule().callAttr(
                    "transcribe_image",
                    getContext().getFilesDir().getAbsolutePath(),
                    imageFile.getAbsolutePath()
                ).toJava(String.class);
                JSObject result = new JSObject();
                result.put("musicXml", xml);
                call.resolve(result);
            } catch (Exception exception) {
                android.util.Log.e("SolfaStudio", "On-device transcription failed.", exception);
                call.reject("On-device Homr could not read this score page: " + exception.getMessage(), exception);
            } finally {
                if (imageFile != null && imageFile.exists() && !imageFile.delete()) {
                    android.util.Log.w("SolfaStudio", "Could not remove temporary score image.");
                }
            }
        });
    }

    private void runPythonCall(PluginCall call, String method) {
        getBridge().execute(() -> {
            try {
                String json = pythonModule().callAttr(
                    method,
                    getContext().getFilesDir().getAbsolutePath()
                ).toJava(String.class);
                call.resolve(statusResult(json));
            } catch (Exception exception) {
                call.reject("Could not start on-device Homr: " + exception.getMessage(), exception);
            }
        });
    }

    private boolean requireCompatiblePageSize(PluginCall call) {
        try {
            if (Os.sysconf(OsConstants._SC_PAGESIZE) > 4096) {
                call.reject(
                    "This device uses 16 KB memory pages, which the current OpenCV Android wheel does not support."
                );
                return false;
            }
            return true;
        } catch (Exception exception) {
            call.reject("Could not check Android memory page-size compatibility.", exception);
            return false;
        }
    }

    private PyObject pythonModule() {
        if (!Python.isStarted()) {
            Python.start(new AndroidPlatform(getContext()));
        }
        return Python.getInstance().getModule("solfa_omr");
    }

    private JSObject statusResult(String json) throws Exception {
        JSONObject status = new JSONObject(json);
        JSObject result = new JSObject();
        result.put("available", status.getBoolean("available"));
        result.put("modelsReady", status.getBoolean("modelsReady"));
        result.put("missingModels", status.getInt("missingModels"));
        return result;
    }

    private boolean validImage(byte[] bytes, String mimeType) {
        if (bytes.length == 0 || bytes.length > MAX_IMAGE_BYTES) {
            return false;
        }
        if (mimeType.equals("image/png")) {
            return bytes.length >= 8 &&
                (bytes[0] & 0xff) == 0x89 &&
                bytes[1] == 0x50 && bytes[2] == 0x4e && bytes[3] == 0x47 &&
                bytes[4] == 0x0d && bytes[5] == 0x0a && bytes[6] == 0x1a && bytes[7] == 0x0a;
        }
        return bytes.length >= 3 &&
            (bytes[0] & 0xff) == 0xff && (bytes[1] & 0xff) == 0xd8 && (bytes[2] & 0xff) == 0xff;
    }

    private boolean trustedUpdateHost(URL url) {
        String host = url.getHost().toLowerCase(Locale.ROOT);
        return "https".equalsIgnoreCase(url.getProtocol()) &&
            (host.equals("github.com") || host.endsWith(".githubusercontent.com"));
    }

    private String hexDigest(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) result.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return result.toString();
    }
}
