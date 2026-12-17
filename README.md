<div align="center">

<img src="docs/imagenes/portada.png" alt="Órbita. Aprende y que no se te olvide." width="100%">

<br><br>

Tarjetas, mapas y retos para aprender sin olvidar.<br>
**Gratis, sin cuenta, sin anuncios y sin conexión.**

<br>

<a href="https://github.com/DaniDevSDBK/orbita/releases/latest/download/orbita.apk"><img src="https://img.shields.io/badge/Descargar_para_Android-EEF1F7?style=for-the-badge&logo=android&logoColor=0A0D18" alt="Descargar para Android" height="46"></a>

<sub>Versión 1.1.3 · 1,8 MB · Android 8 o posterior · En español</sub>

<br>

<table>
<tr>
<td width="33%"><img src="docs/imagenes/captura-1.png" alt="Pantalla Hoy: cinco de veinte tarjetas hechas y el siguiente repaso"></td>
<td width="33%"><img src="docs/imagenes/captura-2.png" alt="Una pregunta respondida, con su explicación y cuándo volverá"></td>
<td width="33%"><img src="docs/imagenes/captura-3.png" alt="El mapa, con cada región dibujada como una constelación"></td>
</tr>
</table>

</div>

## Qué hace

- **Repasas lo que toca.** Cada tarjeta vuelve según cómo la recuerdes, con el algoritmo FSRS.
- **Ves lo que sabes.** Cada tema es un mapa: las regiones son constelaciones y las rutas llevan de un lugar a otro.
- **No solo recuerdas.** Hay retos que corriges con criterios y proyectos que entregas.
- **Te pones a prueba.** Exámenes con tiempo, penalización por fallo e historial.
- **Traes tus apuntes.** Importa temas en [Markdown](docs/formato-temas.md) y mazos de Anki.
- **Tus datos son tuyos.** Se guardan en tu dispositivo. Para usar varios, los une con una carpeta tuya, sin servidor.

## Instalar en Android

1. [Descarga la app](https://github.com/DaniDevSDBK/orbita/releases/latest/download/orbita.apk) y abre el fichero.
2. Android avisará de que no viene de Google Play. Es normal en una descarga directa: permite la instalación solo para tu navegador.
3. Abre Órbita. Al terminar, puedes volver a quitar ese permiso.

No desactives Play Protect ni ninguna otra protección del móvil.

**Para probarla en un minuto:** la app empieza vacía. Descarga el [tema de astronomía](ejemplos/astronomia.md) e impórtalo en **Ajustes → Importar temas**.

**Actualizaciones:** no se actualiza sola. Las versiones nuevas salen en [Releases](https://github.com/DaniDevSDBK/orbita/releases) y se instalan encima sin perder datos.

## Cómo está hecha

```mermaid
flowchart LR
    UI["Pantallas<br/>React"] --> DOM["Reglas<br/>repaso, examen, unión"]
    UI --> ST["Guardado"]
    ST --> W["Hilo aparte<br/>SQLite"]
    UI --> F["Tu carpeta<br/>Markdown"]
```

| Ruta | Qué es |
|---|---|
| `src/domain/` | Reglas sin interfaz: repasos, examen, unión de datos, carpeta y Anki |
| `src/db/` | SQLite: esquema, migraciones y repositorio, en un hilo aparte |
| `src/ui/` | Pantallas en React |
| `src/folder.ts` | La carpeta elegida, en el navegador y en Android |
| `android/` | Proyecto de Capacitor, con un complemento propio para acceder a la carpeta |
| `tests/` | Pruebas de las reglas, SQLite, la unión de dispositivos, la carpeta y Anki |

Algunas decisiones:

- **El mismo SQLite en todas partes.** Corre en WebAssembly sobre el almacenamiento privado del navegador, también dentro de la app de Android.
- **Unir dispositivos sin servidor.** Cada uno escribe solo su fichero, así el servicio que copia la carpeta no tiene conflictos que resolver. En cada tarjeta gana el último cambio; los repasos se suman.
- **Nada se borra por error.** Antes de reescribir un Markdown que ya existía se guarda una copia.

## Desarrollo

Con Node.js 24 o posterior:

```bash
npm ci
npm start      # http://localhost:4173
npm test
npm run build
```

Para Android hacen falta también el SDK y JDK 21 en `JAVA_HOME`:

```bash
npm run android:sync
cd android
./gradlew assembleDebug
```

## Límites conocidos

- En el navegador, elegir carpeta necesita Chrome o Edge, y Órbita solo puede estar abierta en una pestaña.
- La app de OneDrive para Android puede no dejar elegir carpetas completas. En ese caso, los datos se unen pasando un fichero.
- De Anki llegan el texto y la primera imagen. No llegan el sonido ni el calendario.

## Uso del código

El código está publicado para que se pueda leer. No tiene licencia abierta: © 2026 DaniDev, todos los derechos reservados. Si quieres usar una parte, [escríbeme](https://danidevsdbk.github.io/Portfolio.v2/). Los componentes de terceros conservan la suya: [AVISOS.md](AVISOS.md).
