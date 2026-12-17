package com.solfa.studio;

import android.util.Base64;
import android.system.Os;
import android.system.OsConstants;
import com.chaquo.python.PyObject;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONObject;

@CapacitorPlugin(name = "HomrNative")
public class HomrNativePlugin extends Plugin {
    private static final int MAX_IMAGE_BYTES = 5_000_000;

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
}
