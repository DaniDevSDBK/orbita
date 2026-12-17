package es.orbita.aprendizaje;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Lee y escribe en la carpeta que la persona elige con el selector de Android. No pide permisos de almacenamiento. */
@CapacitorPlugin(name = "Carpeta")
public class CarpetaPlugin extends Plugin {

    private static final int PERMISOS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    @PluginMethod
    public void elegir(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(PERMISOS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "elegida");
    }

    @ActivityCallback
    private void elegida(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("cancelado");
            return;
        }
        Uri uri = data.getData();
        getContext().getContentResolver().takePersistableUriPermission(uri, PERMISOS);
        JSObject out = new JSObject();
        out.put("uri", uri.toString());
        out.put("nombre", raiz(uri).getName());
        call.resolve(out);
    }

    @PluginMethod
    public void estado(PluginCall call) {
        DocumentFile root = raiz(Uri.parse(call.getString("uri", "")));
        JSObject out = new JSObject();
        out.put("disponible", root.canRead() && root.canWrite());
        out.put("nombre", root.getName() == null ? "Carpeta" : root.getName());
        call.resolve(out);
    }

    @PluginMethod
    public void listar(PluginCall call) {
        ejecutar(call, () -> {
            JSArray files = new JSArray();
            DocumentFile dir = carpeta(call, call.getString("ruta", ""), false);
            if (dir != null) {
                for (DocumentFile file : dir.listFiles()) {
                    if (!file.isFile() || file.getName() == null) continue;
                    JSObject item = new JSObject();
                    item.put("name", file.getName());
                    item.put("modified", file.lastModified());
                    files.put(item);
                }
            }
            JSObject out = new JSObject();
            out.put("ficheros", files);
            call.resolve(out);
        });
    }

    @PluginMethod
    public void leer(PluginCall call) {
        ejecutar(call, () -> {
            DocumentFile file = fichero(call, false);
            if (file == null) throw new FileNotFoundException("No existe el fichero");
            try (InputStream in = resolver().openInputStream(file.getUri()); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] block = new byte[65536];
                for (int n; (n = in.read(block)) > 0;) bytes.write(block, 0, n);
                JSObject out = new JSObject();
                out.put("datos", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
                call.resolve(out);
            }
        });
    }

    @PluginMethod
    public void escribir(PluginCall call) {
        ejecutar(call, () -> {
            byte[] data = Base64.decode(call.getString("datos", ""), Base64.DEFAULT);
            try (OutputStream out = resolver().openOutputStream(fichero(call, true).getUri(), "wt")) {
                out.write(data);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void olvidar(PluginCall call) {
        try {
            resolver().releasePersistableUriPermission(Uri.parse(call.getString("uri", "")), PERMISOS);
        } catch (SecurityException ignored) {
            // El permiso ya no existía.
        }
        call.resolve();
    }

    private interface Tarea {
        void run() throws IOException;
    }

    private void ejecutar(PluginCall call, Tarea task) {
        execute(() -> {
            try {
                task.run();
            } catch (IOException | RuntimeException error) {
                call.reject("No se pudo usar la carpeta: " + error.getMessage());
            }
        });
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private DocumentFile raiz(Uri uri) {
        return DocumentFile.fromTreeUri(getContext(), uri);
    }

    private DocumentFile carpeta(PluginCall call, String path, boolean create) throws IOException {
        DocumentFile dir = raiz(Uri.parse(call.getString("uri", "")));
        for (String part : path.split("/")) {
            if (part.isEmpty()) continue;
            if (part.equals("..")) throw new IOException("Ruta no válida");
            DocumentFile next = dir.findFile(part);
            if (next == null) {
                if (!create) return null;
                next = dir.createDirectory(part);
            }
            if (next == null || !next.isDirectory()) throw new IOException("No se pudo abrir " + part);
            dir = next;
        }
        return dir;
    }

    private DocumentFile fichero(PluginCall call, boolean create) throws IOException {
        String path = call.getString("ruta", "");
        int at = path.lastIndexOf('/');
        DocumentFile dir = carpeta(call, at < 0 ? "" : path.substring(0, at), create);
        String name = path.substring(at + 1);
        DocumentFile file = dir == null ? null : dir.findFile(name);
        // Con un tipo genérico Android respeta el nombre y la extensión tal cual.
        if (file == null && create) file = dir.createFile("application/octet-stream", name);
        if (file == null && create) throw new IOException("No se pudo crear " + name);
        return file;
    }
}
