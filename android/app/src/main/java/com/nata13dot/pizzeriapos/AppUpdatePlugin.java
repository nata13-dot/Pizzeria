package com.nata13dot.pizzeriapos;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Downloads a newer APK of this same app, checks it (SHA-256, package name,
 * version and signing certificate) and opens Android's installer for it.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private static final String APK_NAME = "pizzeria-update.apk";
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;
    private static final long MAX_APK_BYTES = 200L * 1024 * 1024;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled = false;

    private File updateDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private File apkFile() { return new File(updateDir(), APK_NAME); }

    private PackageInfo installed() throws PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), signatureFlag());
    }

    private static int signatureFlag() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    /** Version of the downloaded APK when it is a valid, newer build of this app; 0 otherwise. */
    private long downloadedVersion(long current) {
        File file = apkFile();
        if (!file.exists()) return 0;
        PackageInfo archive = getContext().getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(), 0);
        if (archive == null || !getContext().getPackageName().equals(archive.packageName) || PackageInfoCompat.getLongVersionCode(archive) <= current) {
            file.delete();
            return 0;
        }
        return PackageInfoCompat.getLongVersionCode(archive);
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            PackageInfo info = installed();
            long current = PackageInfoCompat.getLongVersionCode(info);
            JSObject result = new JSObject();
            result.put("versionCode", current);
            result.put("versionName", info.versionName);
            result.put("canInstall", canInstall());
            result.put("downloadedVersionCode", downloadedVersion(current));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("No se pudo leer la versión instalada.", "info", error);
        }
    }

    private static HttpURLConnection open(String address) throws IOException {
        URL url = new URL(address);
        if (!"https".equalsIgnoreCase(url.getProtocol())) throw new IOException("Solo se permiten descargas seguras (https).");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(true);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setUseCaches(false);
        connection.setRequestProperty("Cache-Control", "no-cache");
        connection.setRequestProperty("User-Agent", "PizzeriaPOS-Updater");
        int status = connection.getResponseCode();
        if (status < 200 || status >= 300) {
            connection.disconnect();
            throw new IOException("HTTP " + status);
        }
        // A redirect must not downgrade to plain http.
        if (!"https".equalsIgnoreCase(connection.getURL().getProtocol())) {
            connection.disconnect();
            throw new IOException("La descarga fue redirigida a una dirección insegura.");
        }
        return connection;
    }

    /** Fetched natively so redirects (GitHub releases) and CORS never get in the way. */
    @PluginMethod
    public void fetchManifest(PluginCall call) {
        String address = call.getString("url", "");
        executor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = open(address);
                try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        if (output.size() + read > MAX_MANIFEST_BYTES) throw new IOException("Manifest demasiado grande.");
                        output.write(buffer, 0, read);
                    }
                    JSObject result = new JSObject();
                    result.put("body", new String(output.toByteArray(), StandardCharsets.UTF_8));
                    call.resolve(result);
                }
            } catch (Exception error) {
                call.reject("No se pudo consultar si hay actualizaciones.", "network", error);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        String address = call.getString("url", "");
        String expectedHash = call.getString("sha256", "").toLowerCase();
        // No usar call.getLong: devuelve el valor por defecto si el número llegó como Integer (siempre que cabe en 32 bits).
        long expectedVersion = call.getData().optLong("versionCode", 0L);
        if (!expectedHash.matches("[0-9a-f]{64}") || expectedVersion <= 0) {
            call.reject("La información de la actualización no es válida.", "invalid");
            return;
        }
        cancelled = false;
        executor.execute(() -> {
            File part = new File(updateDir(), APK_NAME + ".part");
            File target = apkFile();
            HttpURLConnection connection = null;
            try {
                long current = PackageInfoCompat.getLongVersionCode(installed());
                if (expectedVersion <= current) {
                    call.reject("Esta versión ya está instalada.", "installed");
                    return;
                }
                if (downloadedVersion(current) == expectedVersion && sha256(target).equals(expectedHash)) {
                    call.resolve(ready(expectedVersion));
                    return;
                }
                connection = open(address);
                long total = connection.getContentLengthLong();
                if (total > MAX_APK_BYTES) throw new IOException("Archivo demasiado grande.");
                if (total > 0 && updateDir().getUsableSpace() < total + 5L * 1024 * 1024) {
                    call.reject("No hay espacio suficiente en el equipo.", "storage");
                    return;
                }
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long downloaded = 0;
                int lastPercent = -1;
                try (InputStream input = connection.getInputStream(); OutputStream output = new FileOutputStream(part)) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        if (cancelled) throw new InterruptedException();
                        output.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        downloaded += read;
                        if (downloaded > MAX_APK_BYTES) throw new IOException("Archivo demasiado grande.");
                        int percent = total > 0 ? (int) (downloaded * 100 / total) : -1;
                        if (percent != lastPercent) {
                            lastPercent = percent;
                            JSObject progress = new JSObject();
                            progress.put("downloaded", downloaded);
                            progress.put("total", total);
                            notifyListeners("progress", progress);
                        }
                    }
                }
                if (!hex(digest.digest()).equals(expectedHash)) {
                    part.delete();
                    call.reject("El archivo descargado está incompleto o dañado.", "checksum");
                    return;
                }
                String problem = verifyArchive(part, expectedVersion);
                if (problem != null) {
                    part.delete();
                    call.reject(problem, "package");
                    return;
                }
                target.delete();
                if (!part.renameTo(target)) throw new IOException("No se pudo guardar la actualización.");
                call.resolve(ready(expectedVersion));
            } catch (InterruptedException stopped) {
                part.delete();
                call.reject("Descarga cancelada.", "cancelled");
            } catch (Exception error) {
                part.delete();
                call.reject("No se pudo descargar la actualización.", "network", error);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        call.resolve();
    }

    /** Same package, the announced version, and the same signing certificate as the installed app. */
    private String verifyArchive(File file, long expectedVersion) throws PackageManager.NameNotFoundException {
        PackageManager manager = getContext().getPackageManager();
        PackageInfo archive = manager.getPackageArchiveInfo(file.getAbsolutePath(), signatureFlag());
        if (archive == null) return "El archivo descargado no es una aplicación válida.";
        if (!getContext().getPackageName().equals(archive.packageName)) return "El archivo descargado es de otra aplicación.";
        if (PackageInfoCompat.getLongVersionCode(archive) != expectedVersion) return "El archivo descargado no corresponde a la versión anunciada.";
        Signature[] expected = signatures(installed());
        Signature[] actual = signatures(archive);
        if (expected != null && actual != null && actual.length > 0 && !sameSignatures(expected, actual)) {
            return "El archivo descargado no está firmado por el mismo emisor de la app.";
        }
        return null;
    }

    private static Signature[] signatures(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (info.signingInfo == null) return null;
            return info.signingInfo.hasMultipleSigners() ? info.signingInfo.getApkContentsSigners() : info.signingInfo.getSigningCertificateHistory();
        }
        return info.signatures;
    }

    private static boolean sameSignatures(Signature[] expected, Signature[] actual) {
        for (Signature candidate : actual) {
            for (Signature known : expected) if (Arrays.equals(candidate.toByteArray(), known.toByteArray())) return true;
        }
        return false;
    }

    private static JSObject ready(long version) {
        JSObject result = new JSObject();
        result.put("versionCode", version);
        return result;
    }

    private static String sha256(File file) {
        try (InputStream input = new java.io.FileInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read);
            return hex(digest.digest());
        } catch (Exception error) {
            return "";
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) builder.append(String.format("%02x", value));
        return builder.toString();
    }

    /** Opens Android's installer; asks for the "install unknown apps" permission first when missing. */
    @PluginMethod
    public void install(PluginCall call) {
        File file = apkFile();
        JSObject result = new JSObject();
        if (!file.exists()) {
            call.reject("La actualización ya no está descargada.", "missing");
            return;
        }
        try {
            if (!canInstall()) {
                openPermissionSettings();
                result.put("started", false);
                result.put("needsPermission", true);
                call.resolve(result);
                return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(intent);
            result.put("started", true);
            result.put("needsPermission", false);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("No se pudo abrir el instalador.", "install", error);
        }
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            openPermissionSettings();
            call.resolve();
        } catch (Exception error) {
            call.reject("No se pudo abrir el permiso de instalación.", "settings", error);
        }
    }

    private void openPermissionSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(intent);
    }
}
