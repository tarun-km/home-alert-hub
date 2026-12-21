/**
 * Windows desktop app. Serves the built web app from a private app:// scheme (so ES modules,
 * the microphone and Web Audio work as on the web), keeps the PC awake while an alarm or
 * listener needs it, and allows the alarm to play without a click.
 */
const { app, BrowserWindow, ipcMain, Notification, powerSaveBlocker, protocol, net, shell, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DIST = path.join(__dirname, '..', 'dist');

// Alarms must be able to sound without a click first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Keep timers and audio running when the window is in the background.
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;
let blockerId = null;

function createWindow() {
  win = new BrowserWindow({
    width: 480,
    height: 940,
    useContentSize: true,
    minWidth: 360,
    minHeight: 600,
    backgroundColor: '#050505',
    title: 'Home Alert Hub',
    icon: path.join(__dirname, '..', 'build-resources', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.loadURL('app://local/index.html');
  // Links open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) e.preventDefault();
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // The microphone is needed for sound alerts and teaching sounds; notifications for alerts.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['media', 'notifications', 'wake-lock', 'speaker-selection'].includes(permission));
  });

  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('window-all-closed', () => app.quit());

ipcMain.on('hah:keep-awake', (_e, on) => {
  if (on && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
  if (!on && blockerId !== null) {
    powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
});

// Alerts are published from here, not from the page: ntfy.sh accepts installed apps but not web pages.
ipcMain.handle('hah:http', async (event, request) => {
  if (!event.senderFrame?.url.startsWith('app://local/')) throw new Error('Not allowed');
  const url = new URL(String(request?.url));
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Not allowed');
  const method = request.method === 'POST' ? 'POST' : 'GET';
  const body = method === 'POST' ? String(request.body ?? '').slice(0, 16384) : undefined;
  const res = await fetch(url, { method, headers: request.headers ?? {}, body, signal: AbortSignal.timeout(8000) });
  return { status: res.status, text: (await res.text()).slice(0, 65536) };
});

ipcMain.on('hah:notify', (_e, title, body) => {
  if (Notification.isSupported()) new Notification({ title: String(title), body: String(body), urgency: 'critical' }).show();
});

ipcMain.on('hah:focus', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.flashFrame(true);
});
