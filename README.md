# Pizzería v2 · App (web y Android)

Expo + react-native-web exportado como sitio estático, y el mismo build envuelto en
Capacitor para Android. Habla con la API v2 (`../api`).

## Desarrollo local

```bash
npm install
# API local (ver ../api/README.md), por ejemplo en http://127.0.0.1:8010
echo 'EXPO_PUBLIC_API_URL=http://127.0.0.1:8010/api/v2' > .env.development.local
npm run web          # http://localhost:8081 (la API debe permitir ese origen en CORS_ALLOWED_ORIGINS)
npm run check        # typecheck + pruebas
```

## Configuración (`.env`, ver `.env.example`)

| Variable | Para qué |
|---|---|
| `EXPO_PUBLIC_API_URL` | URL de la API. Si la app y la API están en el mismo dominio, déjala vacía: usa `/api/v2`. |
| `EXPO_PUBLIC_FIREBASE_*` | Avisos en el navegador (`VAPID_KEY` opcional). Sin ellas, el navegador no recibe avisos (Android sí, con `google-services.json`). |
| `EXPO_PUBLIC_UPDATE_MANIFEST_URL` | De dónde lee la app Android si hay versión nueva (por defecto, los releases de GitHub de la v1). |

Los avisos web ya están configurados en `.env` (no se versiona): app web **"Pizzería POS web"**
del proyecto `pizzeria-pos-64c96`, creada el 2026-12-15 con la cuenta de servicio. Si se pierde el
archivo, los valores están en Firebase Console → Configuración → General → Tus apps → Pizzería POS web.
Son datos públicos del cliente, no la cuenta de servicio. La clave VAPID es opcional: sin ella se usa
la de Firebase; para una propia, Cloud Messaging → Certificados push web → Generar par de claves.

## Publicar la web (nginx)

```bash
npm run build:web     # genera dist/ y revisa que esté completo
```

Sube el contenido de `dist/` a la carpeta pública. En nginx:

```nginx
location / { try_files $uri /index.html; }
location = /service-worker.js { add_header Cache-Control "no-cache"; }
location /_expo/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

Los avisos del navegador requieren HTTPS (o `localhost`).

## Android

- Mismo paquete que la v1 (`com.nata13dot.pizzeriapos`): se instala encima y la reemplaza.
- `android/app/google-services.json` es necesario para los avisos y **no se versiona**.
- La APK llama a la API desde el origen `https://localhost`: agrégalo a
  `CORS_ALLOWED_ORIGINS` de la API junto con el dominio de la web. La APK necesita
  `EXPO_PUBLIC_API_URL` completa (con https) al compilar.
- Necesita JDK 21 (se toma de `.tools/` aquí o de la v1) y el Android SDK en `~/Android/Sdk`.

```bash
npm run cap:apk                                   # APK de prueba en android/app/build/outputs/apk/debug/
npm run release:android -- --notes "Cambio 1|Cambio 2"   # compila versión 100+ en release/android/
```

**No publiques (`--publish`) hasta el día del cambio.** Publicar en el repositorio de la v1
hace que todos los equipos con la v1 se actualicen a la v2, que solo funciona con la API v2.

### Probar la APK en un teléfono por cable (API local)

1. API local con Firebase y el origen de la APK permitido:
   `FIREBASE_CREDENTIALS_PATH=… CORS_ALLOWED_ORIGINS=https://localhost php artisan serve --port=8010`
2. `adb reverse tcp:8010 tcp:8010` (el teléfono ve la API en su propio `localhost`).
3. `EXPO_PUBLIC_API_URL=http://localhost:8010/api/v2 npm run build:web && npx cap sync android`
   y `./gradlew assembleDebug` (con `ANDROID_HOME` y un JDK 21).
4. `adb install -r app/build/outputs/apk/debug/app-debug.apk`.

Solo las compilaciones *debug* permiten `http://localhost` (`android/app/src/debug/`);
la versión publicada exige HTTPS. Al terminar: `adb reverse --remove-all` y
`npm run build:web && npx cap sync android` para quitar la URL de prueba.

## Día del cambio (v1 → v2)

1. Respaldo de la base v1. Instalar la API v2 y correr las migraciones (ver `../api/README.md`).
2. Subir `dist/` a nginx en lugar de la web v1 (el service worker nuevo reemplaza al viejo y borra su caché).
3. `npm run release:android -- --skip-build --publish` para que las tablets se actualicen.
4. Cada empleado entra con su usuario nuevo y toca **Mi cuenta → Activar avisos**.
