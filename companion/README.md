# Compañero de escritorio de Next Grace

Un script pequeño para el PC donde juegas. Vigila tu partida (`ER0000.sl2`) y, cada vez que el juego guarda, la lee **en tu PC** y sube solo el resumen de tus personajes a tu cuenta de Next Grace, el mismo que se sube al abrir el `.sl2` en la web, y la ficha ya leída (inventario, equipo, progreso). Así la web en el móvil, el consejero, el diario de sesiones y el conector de Claude están al día sin arrastrar el archivo.

- La partida nunca sale de tu PC: solo el resumen (nivel, equipo, progreso).
- No pide tu contraseña de Steam: entras con Steam en la web, como siempre, y autorizas un permiso que solo sirve para subir resúmenes. Puedes revocarlo en *Cuenta → Conexiones*.
- Lee la partida con el mismo código que la web (lo descarga de nextgrace.app al arrancar), así que las mejoras del lector llegan solas.

## Instalación (Windows)

1. Instala [Node.js](https://nodejs.org) 20 o superior (versión LTS).
2. Descarga `nextgrace-sync.mjs` (en la web: *Cuenta → Subida automática desde el PC → Descargar el compañero*) y guárdalo, por ejemplo, en `Documentos\NextGrace\`.
3. Abre una terminal en esa carpeta y ejecuta:

   ```
   node nextgrace-sync.mjs --once
   ```

   Se abre el navegador: entra con Steam y pulsa *Permitir*. Después lee la partida y sube el resumen.
4. Para que arranque solo al iniciar sesión en Windows, sin ventana:

   ```
   node nextgrace-sync.mjs --install
   ```

   Crea una tarea programada "NextGrace sync" (la ves en el Programador de tareas) y la arranca ya. El registro queda en `%APPDATA%\NextGrace\companion.log`. Para quitarlo: `node nextgrace-sync.mjs --uninstall`.

   Si instalaste una versión anterior a la 0.3.0, vuelve a ejecutar `--install`: quita el antiguo `NextGrace-sync.vbs` de la carpeta Inicio, que algunos antivirus (Bitdefender) bloqueaban.

## Opciones

| | |
|---|---|
| (sin opciones) | vigila la partida y sube el resumen cada vez que cambia |
| `--once` | lee y sube una vez y termina |
| `--save <ruta>` | otra partida (por defecto, la más reciente de `%APPDATA%\EldenRing\<steamid>\ER0000.sl2`) |
| `--login` / `--logout` | volver a entrar / olvidar la sesión en este PC |
| `--install` / `--uninstall` | arrancar al iniciar sesión (tarea programada) / dejar de hacerlo |

Solo se suben los personajes de la cuenta de Steam con la que entras (la de la partida).

## English

A small Node script (no dependencies, Node 20+) that watches `ER0000.sl2`, reads it on your PC with the site's own scripts and uploads only the character summaries with an OAuth token whose scope (`sync`) can do nothing else. Run `node nextgrace-sync.mjs --once` to sign in and test, `--install` to start it hidden at Windows log-on (a scheduled task; 0.3.0 replaced the Startup-folder `.vbs` that Bitdefender blocked).
