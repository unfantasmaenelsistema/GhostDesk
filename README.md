# GhostDesk

Aplicación web de **soporte remoto guiado** 100 % en el navegador (sin backend propio), escrita en español con **React**, **TypeScript**, **Tailwind CSS** y **PeerJS (WebRTC P2P)**.

Permite compartir pantalla en tiempo real, hablar por voz, enviar comandos rápidos por chat, transferir archivos directamente entre navegadores y guiar visualmente mediante puntero láser y anotaciones temporales.

---

## Características principales

### Modos de sesión
- **Compartir mi pantalla (Anfitrión):** genera un código corto fácil de dictar (por ejemplo, `SOP-4829`), enlace directo de invitación (`?id=SOP-4829`) y **código QR offline** sin depender de APIs externas.
- **Ver pantalla remota (Técnico / Guía):** conexión mediante código o enlace directo con nombre/alias opcional.
- **Aprobación manual explícita:** la persona que comparte debe aceptar o rechazar manualmente la solicitud antes de exponer su pantalla o abrir el canal de datos.

### Control de pantalla y guía visual
- **Pausa de privacidad:** oculta temporalmente la pantalla compartida y muestra una cortina de aviso al técnico (*«Pantalla en pausa por privacidad»*).
- **Cambio de pantalla en vivo:** permite alternar entre monitor, ventana o pestaña en caliente (`RTCRtpSender.replaceTrack`) sin cortar la sesión.
- **Zoom interactivo y arrastre:** acercamiento del `100 %` al `300 %` con rueda del ratón o botones, y arrastre alineado píxel a píxel con las anotaciones.
- **Ajuste de imagen y pantalla completa:** alterna entre ajustar a pantalla o tamaño original, además de modo pantalla completa (Fullscreen API).
- **Puntero láser y dibujo temporal:** anotaciones normalizadas que se desvanecen automáticamente y se sincronizan en tiempo real con la persona guiada.
- **Captura instantánea PNG:** descarga un fotograma de la pantalla remota con un clic.
- **Calidad y estadísticas reales:** presets de vídeo (*Ahorro*, *Equilibrada*, *Nitidez*) y lectura periódica de `RTCPeerConnection.getStats()` (resolución, FPS, bitrate y latencia RTT).

### Comunicación, archivos y herramientas
- **Audio bidireccional opcional:** micrófono activable/silenciable en cualquier momento mediante canales de audio independientes.
- **Chat P2P en tiempo real:** botón de copiado en cada mensaje, exportación a `.txt` y cajón de **comandos rápidos editables** guardados en `localStorage`.
- **Transferencia directa de archivos P2P:** subida por selector o *drag-and-drop* (hasta **25 MB**), envío fragmentado en bloques de 64 KB con progreso real y botón de descarga.
- **Notas privadas locales:** tercera pestaña en el panel lateral que se guarda automáticamente en el navegador (`localStorage`) y nunca se comparte con el otro participante, con opción de descarga `.txt`.
- **Historial local de sesiones:** registro automático en el navegador (máximo 30 sesiones) con fecha, código, duración, contadores y notas asociadas.
- **Grabación local opcional (`.webm`):** graba la sesión directamente en el navegador mediante `MediaRecorder` y avisa claramente a ambos extremos mientras está activa.
- **Alertas sonoras opcionales** (Web Audio API) y **PWA instalable** con manifiesto en español, iconos y aviso de estado sin conexión.

---

## Arquitectura y red

- **100 % client-side:** toda la lógica, el chat, los archivos, las notas, el historial y los códigos QR se procesan localmente en el navegador.
- **Señalización:** usa el servidor público por defecto de **PeerJS** con espacio de nombres propio (`guiap2p-v1-sop-XXXX`) para evitar colisiones.
- **Servidores STUN por defecto:**
  - `stun:stun.l.google.com:19302`
  - `stun:stun1.l.google.com:19302`
- **Servidor TURN opcional:** desde **Ajustes de Red** puedes añadir un servidor TURN propio (URL `turn:` / `turns:`, usuario y credencial) para redes corporativas o firewalls estrictos. La configuración se guarda exclusivamente en `localStorage`.

---

## Atajos de teclado

Los atajos se desactivan automáticamente cuando el foco está en un campo de texto o nota.

### Anfitrión (Compartir mi pantalla)
| Tecla | Acción |
| --- | --- |
| `M` | Silenciar o activar micrófono |
| `P` | Pausar o reanudar pantalla por privacidad |
| `Esc` | Cerrar ventanas modales |

### Técnico (Ver pantalla remota)
| Tecla | Acción |
| --- | --- |
| `M` | Silenciar o activar micrófono |
| `F` | Entrar o salir de pantalla completa |
| `L` | Activar o desactivar puntero láser |
| `D` | Activar o desactivar dibujo temporal |
| `R` | Restablecer zoom al 100 % |
| `Esc` | Volver al modo cursor normal o cerrar modales |

---

## Tecnologías

- **React 19** + **TypeScript**
- **Vite 8**
- **Tailwind CSS v4**
- **PeerJS** (WebRTC P2P)
- **qrcode.react** (generación QR SVG offline)
- **lucide-react** (iconografía)
- **vite-plugin-pwa** (Service Worker y Web App Manifest)

---

## Requisitos previos

- **Node.js** 20 o superior
- **npm** (o pnpm / bun)
- Navegador moderno compatible con WebRTC. Para compartir pantalla (`getDisplayMedia`) se recomienda un navegador de escritorio (Chrome, Edge o Firefox).

---

## Instalación y uso en local

```bash
# 1. Instalar dependencias
npm install

# 2. Arrancar el servidor de desarrollo (puerto 3000)
npm run dev

# 3. Ejecutar verificación de tipos
npm run lint

# 4. Ejecutar pruebas unitarias
npx tsx --test src/utils/*.test.ts

# 5. Compilar para producción (genera la carpeta dist/)
npm run build

# 6. Previsualizar la compilación de producción
npm run preview
```

---

## Despliegue

Al ser una aplicación SPA estática, puedes desplegar el contenido de la carpeta `dist/` en cualquier alojamiento con **HTTPS** (requisito de los navegadores para `getDisplayMedia`, `getUserMedia`, Service Workers y la instalación como PWA), por ejemplo GitHub Pages, Netlify, Vercel o Cloudflare Pages.

- **Comando de build:** `npm run build`
- **Directorio de salida:** `dist`
- **Variables de entorno:** no requiere ninguna variable de entorno para funcionar.

---

## Estructura del proyecto

```text
├── public/                     # Iconos PWA (SVG, PNG y maskable)
├── src/
│   ├── components/
│   │   ├── AnnotationOverlay.tsx   # Canvas sincronizado para láser y dibujo
│   │   ├── ErrorBanner.tsx         # Errores claros en español
│   │   ├── HomeView.tsx            # Pantalla inicial (2 modos + historial)
│   │   ├── HostView.tsx            # Flujo de anfitrión y barra de control
│   │   ├── NetworkSettingsModal.tsx# Ajustes de STUN/TURN en localStorage
│   │   ├── OfflineIndicator.tsx    # Aviso de pérdida de conexión
│   │   ├── PWAInstallButton.tsx    # Botón de instalación / guía iOS
│   │   ├── QRInviteModal.tsx       # Código QR SVG offline
│   │   ├── SessionHistoryModal.tsx # Historial local de sesiones
│   │   ├── ShortcutsModal.tsx      # Referencia de atajos de teclado
│   │   ├── SidePanel.tsx           # Chat, Comandos, Archivos P2P y Notas
│   │   └── ViewerView.tsx          # Visor remoto con zoom/arrastre
│   ├── hooks/
│   │   ├── usePWAInstall.ts        # Detección y disparo de instalación PWA
│   │   ├── usePeerSession.ts       # Ciclo de vida PeerJS, audio, vídeo y datos
│   │   └── useSessionRecorder.ts   # Grabación local MediaRecorder (.webm)
│   ├── types/
│   │   └── session.ts              # Tipos compartidos y protocolo P2P
│   ├── utils/
│   │   ├── annotations.ts          # Geometría, desvanecimiento, zoom y paneo
│   │   ├── networkConfig.ts        # Validación y persistencia STUN/TURN
│   │   ├── sessionHistory.ts       # Historial local y notas privadas
│   │   ├── sessionUtils.ts         # IDs, enlaces, tamaños y errores ES
│   │   ├── snippets.ts             # Comandos rápidos editables
│   │   ├── sound.ts                # Alertas Web Audio API y alias del técnico
│   │   ├── webrtcStats.ts          # Lectura y formato de métricas WebRTC
│   │   └── *.test.ts               # Pruebas unitarias con node:test
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── vite.config.ts
└── tsconfig.json
```

---

## Privacidad y limitaciones conocidas

- **Sin servidor propio de medios ni base de datos:** GhostDesk no almacena vídeos, mensajes, archivos ni notas en ningún servidor externo. Todo el historial y las notas se quedan en tu navegador (`localStorage`).
- **Redes con NAT simétrico o firewalls estrictos:** si dos equipos no logran establecer conexión P2P directa mediante STUN, configura un servidor TURN propio en **Ajustes de Red**.
- **Navegadores móviles:** la mayoría no soportan captura de pantalla (`getDisplayMedia`), aunque sí pueden abrir el modo de visualización remota o escanear el código QR.
