# AdminBot

Bot de WhatsApp para **administrar grupos**, hecho con [Baileys](https://github.com/WhiskeySockets/Baileys) y pensado para correr en **Termux** (Android). Se vincula con **código QR** o con **código de 8 dígitos**, y se maneja desde un panel en la terminal.

- Todos los comandos están en la carpeta `commands/`, **un comando por archivo**.
- `.menu` muestra el menú completo.
- Panel de control en la terminal con inicio, consola, sesiones, actualización y personalización.

## Requisitos

- **Node.js 22.18 o superior** (las fuentes `.ts` se ejecutan directamente con Node, sin compilar).
- **git** (solo para instalar y actualizar).

En Termux:

```bash
pkg update && pkg upgrade -y
pkg install -y git nodejs-lts
node -v   # debe ser 22.18 o mayor
```

## Instalación en Termux

```bash
git clone https://github.com/lyanvalentinmail-prog/Adminbot.git
cd Adminbot
npm install
npm start
```

`npm start` abre el panel de control. La primera vez:

1. Elige **1 · Start**.
2. Elige cómo vincular:
   - **Código QR**: escanea el QR desde WhatsApp › Dispositivos vinculados › Vincular un dispositivo.
   - **Código de 8 dígitos**: escribe el número del bot (con código de país, sin `+`) y en el móvil entra en WhatsApp › Dispositivos vinculados › Vincular con el número de teléfono.
3. Cuando el estado sea **Conectado**, el bot ya responde en los grupos donde esté.

Para que puedas usar los comandos de dueño desde tu número, entra en **6 · Personalizar bot › Dueños** y añade tu número.

## Panel de control

| Opción | Qué hace |
| --- | --- |
| 1 · Start | Inicia el bot (QR o código), o lo reinicia/detiene si ya está en marcha. |
| 2 · Consola del bot | Logs en vivo y dashboard (grupos, actividad, moderación, RAM, disco). |
| 3 · Sesiones | Ver, crear y elegir la sesión de WhatsApp que usa el bot. |
| 4 · Eliminar sesiones | Borrar vinculaciones guardadas. |
| 5 · Actualizar bot | `git pull` y, si hace falta, `npm install`. |
| 6 · Personalizar bot | Nombre, prefijo, dueños, grupos, logs, reinicio automático, mantenimiento. |
| 7 · Eliminar datos | Base de datos, sesiones, ajustes, caché o todo (pide confirmación). |
| 0 · Salir | Cierra el panel y detiene el bot. |

Atajos por argumento: `npm start -- start`, `npm start -- consola`, `npm start -- personalizar`, etc.

### Personalizar bot › Grupos de administración

Esta sección **solo aparece cuando el bot está vinculado** (conectado a WhatsApp), porque la lista de grupos con sus nombres la envía el propio bot.

Permite elegir dos grupos, que se muestran **por nombre**:

- **Grupo de comandos**: el grupo donde se escriben los comandos.
- **Grupo a administrar**: el grupo donde el bot los aplica.

Ejemplo: si el grupo de comandos es *Staff* y el grupo a administrar es *Comunidad*, al responder a un sticker con `.locks` en *Staff* ese sticker queda bloqueado en *Comunidad*. Lo mismo con `.kick`, `.warn`, `.antilink`, `.close`, etc.

Si no se elige grupo de comandos, cada comando se aplica en el grupo donde se escribe. También puedes elegir el grupo desde WhatsApp con `.setgroup`.

## Comandos

El prefijo por defecto es `.` (se cambia en Personalizar bot › Prefijo o con `.setprefix`). Cuando un comando pide un usuario, puedes etiquetarlo, escribir su número o responder a su mensaje.

### Advertencias
| Comando | Uso |
| --- | --- |
| `.warn` | `<etiquetar/número> [motivo]` |
| `.unwarn` | `<etiquetar/número>` |
| `.warns` | `<etiquetar/número>` (sin datos: las tuyas) |
| `.clearwarns` | `<etiquetar/número>` |
| `.warnlimit` | `<número>` |

### Sanciones
| Comando | Uso |
| --- | --- |
| `.ban` | `<etiquetar/número> [motivo]` |
| `.unban` | `<etiquetar/número>` |
| `.tempban` | `<etiquetar/número> <tiempo>` |
| `.kick` | `<etiquetar/número> [motivo]` |
| `.mute` | `<etiquetar/número> <tiempo>` |
| `.unmute` | `<etiquetar/número>` |

### Anti
| Comando | Uso |
| --- | --- |
| `.anti` | estado de las protecciones |
| `.antilink` | `on/off` |
| `.antispam` | `on/off` |
| `.antiflood` | `on/off` |
| `.antibot` | `on/off` |
| `.antitag` | `on/off` |
| `.antipalabra` | `on/off`: borra mensajes que contienen palabras prohibidas. |
| `.addpalabra` | `<palabra>` para añadirla; sin argumentos muestra la lista. |
| `.delpalabra` | `<palabra>` para quitarla de la lista. |

Ejemplo: `.addpalabra ejemplo` y `.antipalabra on`. Se borra el mensaje completo cuando incluye la palabra como palabra completa (también en pies de foto o video); no distingue mayúsculas ni tildes, pero sí la `ñ`. La lista es por grupo y solo pueden modificarla los administradores. Los administradores, dueños y usuarios en whitelist están exentos. El bot necesita ser administrador para borrar mensajes.

### Bloqueadores
| Comando | Uso |
| --- | --- |
| `.antisticker` | `on/off` |
| `.antigif` | `on/off` |
| `.antifoto` | `on/off` |
| `.antivideo` | `on/off` |
| `.antiaudio` | `on/off` |
| `.antidocument` | `on/off` |
| `.antivoice` | `on/off` |
| `.locks` | sin cita bloquea stickers, GIF, fotos, videos, audios, notas de voz y documentos; citando un sticker bloquea solo ese sticker. `.locks lista` muestra los stickers individuales. |
| `.unlocks` | sin cita desactiva todos los bloqueadores multimedia y borra la lista de stickers individuales; citando un sticker desbloquea solo ese sticker. |

`.antisticker on` y `.locks` reconocen también stickers Lottie y mensajes que contienen tanto un sticker como audio. Los audios o notas de voz enviados como mensajes separados no se consideran stickers: usa `.antiaudio on` y `.antivoice on`, o `.locks` para bloquear toda la multimedia. No se ha comprobado con un sticker con sonido real; su representación puede variar según WhatsApp y Baileys.

Al activar un anti o bloqueo, el bot también intenta borrar los mensajes que coinciden en el **historial disponible** del grupo administrado. Conserva en memoria hasta 300 mensajes por chat, recibidos mientras está conectado o entregados por la sincronización de WhatsApp; el historial no persiste al reiniciar y no puede recuperar lo que WhatsApp no entregue. La respuesta indica solicitudes enviadas y fallos, no una confirmación de que todos los participantes dejaron de ver el mensaje: WhatsApp puede limitar el borrado de mensajes antiguos. El bot necesita ser administrador. Los administradores, dueños y usuarios en whitelist están exentos; la revisión de historial no expulsa ni silencia retroactivamente.

### Control del grupo
| Comando | Uso |
| --- | --- |
| `.close` | cierra el grupo |
| `.open` | abre el grupo |
| `.time` | `<número>` (minutos, o `30s`, `2h`, `1d`) |
| `.clear` | `<número>` de mensajes |
| `.setadmin` | `<número/etiquetar>` |
| `.tagall` | `[mensaje]` |

### Info de usuarios
| Comando | Uso |
| --- | --- |
| `.userinfo` | `<etiquetar/número>` |
| `.id` | del chat o `<etiquetar/número>` |
| `.infogroup` | datos del grupo |
| `.modlogs` | `<etiquetar/número>` |
| `.logs` | registros del grupo |
| `.report` | `<etiquetar/número> [motivo]` |

### Config
| Comando | Uso |
| --- | --- |
| `.setwelcome` | `<texto>` (variables: `@user`, `@group`, `@count`…) |
| `.setgoodbye` | `<texto>` |
| `.setlog` | `<canal>` |
| `.setprefix` | `<símbolo>` |
| `.backup` | envía una copia de seguridad |
| `.maintenance` | `on/off` |
| `.setgroup` | elige el grupo a administrar |

### Configuración avanzada
| Comando | Uso |
| --- | --- |
| `.maxwarn` | `<número>` |
| `.warnaction` | `<acción>`: `kick`, `ban`, `mute` o `none` |
| `.antispamlimit` | `<número>` |
| `.antifloodlimit` | `<número>` |
| `.whitelist` | `<etiquetar/número>` |
| `.unwhitelist` | `<etiquetar/número>` |
| `.resetsettings` | restablece la configuración del grupo |

### Utilidades y ayuda
| Comando | Uso |
| --- | --- |
| `.menu` | menú completo o `[categoría]` |
| `.help` | ayuda general o `<comando>` |
| `.commands` | lista de comandos |
| `.ping` | latencia |
| `.botinfo` | información del bot |
| `.uptime` | tiempo encendido |

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm start` | Abre el panel de control. |
| `npm run bot` | Inicia solo el bot (sin panel). |
| `npm run qr` | Inicia el bot vinculando por QR. |
| `npm run code` | Inicia el bot vinculando por código (`npm run code -- --phone=59899123456`). |
| `npm run reset` | Elimina los datos del bot (pide confirmación; `-- --yes` para omitirla). |
| `npm test` | Pruebas de humo (sin conexión a WhatsApp). |
| `npm run build` | Revisa los tipos con TypeScript. |

## Estructura

```
commands/        un comando por archivo, organizados por categoría
lib/             motor del bot (ajustes, base de datos, moderación, eventos…)
lib/panel/       panel de control de la terminal
config.ts        configuración en caliente
handler.ts       procesa cada mensaje y ejecuta el comando
index.ts         proceso del bot (Baileys)
launcher.ts      panel de control (npm start)
tests/           pruebas de humo
```

Los datos del bot (`sessions/`, `database/`, `settings.json`, `tmp/`) se crean en la carpeta del proyecto y no se suben al repositorio.
