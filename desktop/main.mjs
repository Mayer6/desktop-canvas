import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  screen,
  session,
  shell,
} from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  standaloneOrigin,
  createSampler,
  desktopItems,
  exportName,
  exportScene,
  localRequest,
  makeDisplayReader,
  modeFor,
  placeFor,
  remoteSettings,
  trustedPage,
} from './host.mjs';

const standaloneName = 'Desktop Canvas Standalone';
const standalonePage = new URL('../dist/standalone/index.html', import.meta.url);
const standalone =
  process.argv.includes('--standalone') ||
  app.getName() === standaloneName ||
  (app.isPackaged &&
    existsSync(standalonePage) &&
    !existsSync(new URL('../dist/server.mjs', import.meta.url)));
const appName = standalone ? standaloneName : 'Desktop Canvas';
if (standalone) {
  // A registered standard scheme gives IndexedDB a stable origin even when
  // the application is moved. No HTTP listener, file:// access or CORS bypass.
  protocol.registerSchemesAsPrivileged([
    { scheme: 'canvas-app', privileges: { standard: true, secure: true } },
    {
      scheme: 'canvas-game',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}
const preload = fileURLToPath(new URL('./preload.cjs', import.meta.url));
const windows = new Map();
const settings = (() => {
  try {
    return standalone ? null : remoteSettings(process.env);
  } catch {
    return false;
  } finally {
    // Do not pass a remote secret on to child processes.
    delete process.env.CANVAS_REMOTE_VIEWER_TOKEN;
    delete process.env.CANVAS_REMOTE_URL;
    delete process.env.CANVAS_ADMIN_TOKEN;
    delete process.env.CANVAS_VIEWER_TOKEN;
  }
})();

app.setName(appName);
app.enableSandbox();
const explicitData =
  process.env.CANVAS_DESKTOP_DATA_DIR ||
  (standalone ? join(app.getPath('appData'), standaloneName) : undefined);
if (explicitData) {
  const dir = resolve(explicitData);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
}

let server, origin, remoteReader, editor, display, games, gameRules;
let shuttingDown = false;
const adminToken = randomBytes(32).toString('base64url');
const viewerToken = randomBytes(32).toString('base64url');

function policy(scriptSource) {
  return [
    "default-src 'none'",
    "base-uri 'none'",
    'script-src ' + scriptSource,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    standalone ? "connect-src 'none'" : "connect-src 'self'",
    standalone ? "frame-src 'self' canvas-game:" : "frame-src 'self'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join('; ');
}

function prepareSession(mode) {
  // Standalone windows share a local library. Server-backed windows have
  // separate origins of authority and isolated, in-memory sessions.
  const ses = session.fromPartition(standalone ? 'persist:canvas-standalone' : 'canvas-' + mode, {
    cache: false,
  });
  const permit = (contents, type, details) => {
    const record = windows.get(contents);
    if (!record || record.mode === 'wallpaper') return false;
    if (type === 'fullscreen') return true;
    return (
      type === 'pointerLock' &&
      standalone &&
      record.win.isFocused() &&
      Date.now() - record.lastClick < 1200 &&
      !details.isMainFrame &&
      Boolean(gameRules.gameAsset(details.requestingUrl)?.document)
    );
  };
  ses.setPermissionCheckHandler((contents, permission, _origin, details) =>
    permit(contents, permission, details),
  );
  ses.setPermissionRequestHandler((contents, permission, done, details) =>
    done(permit(contents, permission, details)),
  );
  ses.setDisplayMediaRequestHandler((_request, done) => done({}));
  ses.webRequest.onBeforeRequest((details, done) => {
    if (standalone && details.url.startsWith('canvas-game:')) {
      return done({ cancel: !gameRules.allowGameRequest(details) });
    }
    const local = localRequest(details.url, origin, mode, details.method);
    done({ cancel: !local || details.resourceType === 'subFrame' });
  });
  if (standalone) {
    ses.on('will-download', (event) => event.preventDefault());
    ses.protocol.handle('canvas-game', (request) => games.respond(request));
    ses.protocol.handle('canvas-app', async (request) => {
      if (!localRequest(request.url, origin, mode, request.method))
        return new Response(null, { status: 404 });
      const html = (await readFile(standalonePage, 'utf8')).replace(/\r\n?/g, '\n');
      // Trust only the exact inline scripts from the bundled single-file UI.
      const scripts = Array.from(
        html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),
        ([, source]) => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'",
      );

      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': policy(scripts.join(' ') || "'none'"),
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    });
    return ses;
  }
  ses.webRequest.onBeforeSendHeaders((details, done) => {
    const headers = details.requestHeaders;
    const url = new URL(details.url);
    if (url.origin === origin && url.pathname.startsWith('/api/')) {
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase() === 'authorization') delete headers[key];
      }
      headers.Authorization = 'Bearer ' + (mode === 'editor' ? adminToken : viewerToken);
    }
    done({ requestHeaders: headers });
  });
  ses.webRequest.onHeadersReceived((details, done) => {
    const headers = details.responseHeaders ?? {};
    if (details.resourceType === 'mainFrame') {
      // Add, rather than relax, the server's policy.
      const key =
        Object.keys(headers).find((k) => k.toLowerCase() === 'content-security-policy') ??
        'Content-Security-Policy';
      headers[key] = [...(headers[key] ?? []), policy("'self'")];
    }
    done({ responseHeaders: headers });
  });
  return ses;
}

const sessions = new Map();
function sessionFor(mode) {
  const key = standalone ? 'standalone' : mode;
  if (!sessions.has(key)) sessions.set(key, prepareSession(mode));
  return sessions.get(key);
}

function sender(event) {
  const record = windows.get(event.sender);
  if (
    !record ||
    record.win.isDestroyed() ||
    !event.senderFrame ||
    event.senderFrame !== event.sender.mainFrame ||
    !trustedPage(event.senderFrame.url, origin)
  ) {
    return null;
  }
  return record;
}

const sample = createSampler();
let sampling = false;
async function sendMetrics() {
  if (sampling || ![...windows.values()].some((record) => record.ready)) return;
  sampling = true;
  try {
    const metrics = await sample();
    for (const [contents, record] of windows) {
      if (record.ready && !contents.isDestroyed() && trustedPage(contents.getURL(), origin)) {
        contents.send('canvas:telemetry', { type: 'cd-desk-metrics', metrics });
      }
    }
  } catch {
    // A missing system reading never prevents a scene from rendering.
  } finally {
    sampling = false;
  }
}

let confirming = false;
let lastOpen = 0;
async function openPlace(record, id) {
  const place = placeFor(id);
  if (
    !place ||
    confirming ||
    Date.now() - lastOpen < 1000 ||
    record.mode === 'wallpaper' ||
    !record.win.isFocused()
  )
    return;
  confirming = true;
  lastOpen = Date.now();
  try {
    const { response } = await dialog.showMessageBox(record.win, {
      type: 'question',
      message: '打开本机的“' + place.label + '”文件夹？',
      detail: '系统文件管理器会打开这个位置。画布不能读取文件夹中的内容。',
      buttons: ['取消', '打开文件夹'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response !== 1 || record.win.isDestroyed()) return;
    const folder = app.getPath(place.id);
    if (!isAbsolute(folder) || /^[\\/]{2}/.test(folder) || !(await lstat(folder)).isDirectory()) {
      throw new Error('位置不可用');
    }
    const failure = await shell.openPath(folder);
    if (failure) throw new Error('位置不可用');
  } catch {
    if (!record.win.isDestroyed()) {
      await dialog.showMessageBox(record.win, {
        type: 'info',
        message: '无法打开这个本机文件夹。',
      });
    }
  } finally {
    confirming = false;
  }
}

async function saveScene(record, name, json, validateScene) {
  if (record?.mode !== 'editor' || !record.win.isFocused() || record.exporting) return false;
  record.exporting = true;
  try {
    const text = exportScene(json, validateScene);
    const { canceled, filePath } = await dialog.showSaveDialog(record.win, {
      title: '导出画布',
      defaultPath: exportName(name),
      filters: [{ name: '画布 JSON', extensions: ['json'] }],
      properties: ['showOverwriteConfirmation', 'createDirectory'],
    });
    if (canceled || !filePath) return false;
    if (!isAbsolute(filePath) || !filePath.toLowerCase().endsWith('.json')) {
      throw new Error('文件类型无效');
    }
    const temporary = join(dirname(filePath), '.canvas-' + randomBytes(16).toString('hex'));
    try {
      await writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
      await rename(temporary, filePath);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
    return true;
  } catch {
    throw new Error('导出失败，请检查场景格式，并保存为可写的 JSON 文件');
  } finally {
    record.exporting = false;
  }
}

function registerBridge(validateScene) {
  if (standalone) {
    ipcMain.handle('canvas:list-games', (event) => (sender(event) ? games.list() : []));
    ipcMain.handle('canvas:pick-game', async (event) => {
      const record = sender(event);
      if (record?.mode !== 'editor' || record.picking || !record.win.isFocused()) return null;
      record.picking = true;
      try {
        const { canceled, filePaths } = await dialog.showOpenDialog(record.win, {
          title: '选择可信的本地网页游戏专用文件夹（含 index.html）',
          buttonLabel: '允许从此文件夹加载游戏',
          properties: ['openDirectory', 'dontAddToRecent'],
        });
        if (canceled || filePaths.length !== 1 || record.win.isDestroyed()) return null;
        return await games.add(filePaths[0]);
      } catch {
        throw new Error(
          '无法添加游戏。请选择包含 index.html 的本地游戏专用文件夹，不支持符号链接。',
        );
      } finally {
        record.picking = false;
      }
    });
    ipcMain.handle('canvas:forget-game', async (event, id) => {
      const record = sender(event);
      if (record?.mode !== 'editor' || !record.win.isFocused() || typeof id !== 'string')
        throw new Error('请从画布库管理本机游戏');
      try {
        await games.forget(id);
      } catch {
        throw new Error('本机游戏清单更新失败');
      }
    });
  }

  ipcMain.handle('canvas:export', (event, name, json) =>
    saveScene(sender(event), name, json, validateScene),
  );
  ipcMain.on('canvas:ready', (event) => {
    const record = sender(event);
    if (!record || Date.now() - record.lastReady < 500) return;
    record.lastReady = Date.now();
    record.ready = true;
    event.sender.send('canvas:telemetry', {
      type: 'cd-desk-items',
      items: record.mode === 'wallpaper' ? [] : desktopItems(),
    });
    void sendMetrics();
  });
  ipcMain.on('canvas:place', (event, id) => {
    const record = sender(event);
    if (record) void openPlace(record, id);
  });
  ipcMain.handle('canvas:remote-display', (event) => {
    const record = sender(event);
    if (!record || !remoteReader) throw new Error('未配置远程播放');
    return remoteReader();
  });
  ipcMain.handle('canvas:show', async (event, mode) => {
    if (!sender(event) || (mode !== 'window' && mode !== 'wallpaper'))
      throw new Error('显示模式无效');
    await showDisplay(mode);
  });
  ipcMain.handle('canvas:editor', async (event) => {
    if (!sender(event)) return;
    await showEditor();
  });
  ipcMain.handle('canvas:close-display', (event) => {
    if (sender(event)) closeDisplay();
  });
}

function closeDisplay() {
  if (display && !display.isDestroyed()) display.close();
}

function playerBounds() {
  if (editor && !editor.isDestroyed()) return screen.getDisplayMatching(editor.getBounds()).bounds;
  return screen.getPrimaryDisplay().bounds;
}

function createWindow(mode) {
  const isEditor = mode === 'editor';
  const wallpaper = mode === 'wallpaper';
  const win = new BrowserWindow({
    show: false,
    title: isEditor ? appName : '桌面画布 · 播放',
    backgroundColor: '#10131c',
    ...(process.platform === 'linux'
      ? { icon: fileURLToPath(new URL('./icons/canvas.png', import.meta.url)) }
      : {}),
    ...(wallpaper
      ? {
          ...playerBounds(),
          type: 'desktop',
          frame: false,
          focusable: false,
          resizable: false,
          movable: false,
          skipTaskbar: true,
          hasShadow: false,
          enableLargerThanScreen: true,
        }
      : {
          width: isEditor ? 1440 : 1280,
          height: isEditor ? 900 : 760,
          minWidth: 420,
          minHeight: 300,
        }),
    webPreferences: {
      preload,
      session: sessionFor(mode),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      webSecurity: true,
      navigateOnDragDrop: false,
      spellcheck: false,
      devTools: !app.isPackaged,
      backgroundThrottling: !wallpaper,
      additionalArguments: [
        '--canvas-' + (isEditor ? 'editor' : wallpaper ? 'wallpaper' : 'window'),
        ...(standalone ? ['--canvas-standalone'] : []),
        ...(remoteReader ? ['--canvas-remote'] : []),
      ],
    },
  });

  const contents = win.webContents;
  windows.set(contents, { win, mode, ready: false, lastReady: 0 });
  if (standalone)
    contents.on('before-mouse-event', (_event, input) => {
      const record = windows.get(contents);
      if (record && input.type === 'mouseDown') record.lastClick = Date.now();
    });
  if (isEditor) {
    contents.on('will-prevent-unload', (event) => {
      const response = dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: '当前画布尚未保存',
        detail: '离开将丢失未保存的修改。',
        buttons: ['继续编辑', '放弃并离开'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (response === 1) event.preventDefault();
    });
  }
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('will-frame-navigate', (event) => {
    if (standalone && gameRules.allowGameNavigation(event)) return;
    if (event.isMainFrame ? !trustedPage(event.url, origin) : event.url !== 'about:srcdoc')
      event.preventDefault();
  });
  contents.on('will-redirect', (event) => event.preventDefault());
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'Escape' || !win.isFullScreen()) return;
    event.preventDefault();
    win.setFullScreen(false);
  });
  if (wallpaper) {
    win.setIgnoreMouseEvents(true);
    if (process.platform === 'linux') win.setMenuBarVisibility(false);
  }
  win.on('closed', () => {
    windows.delete(contents);
    if (display === win) display = null;
    if (editor === win) {
      editor = null;
      // A passive surface never outlives its visible controller.
      if (
        display &&
        !display.isDestroyed() &&
        windows.get(display.webContents)?.mode === 'wallpaper'
      ) {
        closeDisplay();
      }
    }
  });
  return win;
}

async function load(win, mode) {
  try {
    await win.loadURL(origin + (mode === 'editor' ? '/#/' : '/#/display'));
    if (win.isDestroyed()) return;
    if (mode === 'wallpaper') win.showInactive();
    else {
      win.show();
      if (mode === 'fullscreen') win.setFullScreen(true);
    }
  } catch {
    if (!win.isDestroyed()) win.destroy();
    throw new Error('本地画布界面未能载入');
  }
}

function bringForward(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

async function showEditor() {
  if (editor && !editor.isDestroyed()) return bringForward(editor);
  editor = createWindow('editor');
  await load(editor, 'editor');
}

async function showDisplay(requested) {
  const mode = modeFor(requested);
  if (mode === 'wallpaper' && !editor) await showEditor();
  if (display && !display.isDestroyed()) {
    const current = windows.get(display.webContents)?.mode;
    if (current === 'wallpaper' && mode === 'wallpaper') {
      display.setBounds(playerBounds());
      return;
    }
    if (current !== 'wallpaper' && mode !== 'wallpaper') {
      // Reuse the player when switching the full-screen fallback. Closing
      // the only window here would terminate an instance started via --display.
      bringForward(display);
      display.setFullScreen(mode === 'fullscreen');
      return;
    }
    closeDisplay();
  }
  display = createWindow(mode);
  await load(display, mode);
}

function installMenu() {
  const execute = (action) => () => {
    void action().catch(() => dialog.showErrorBox(appName, '无法打开画布窗口。'));
  };
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' }] : []),
      {
        label: '画布',
        submenu: [
          { label: '打开编辑器', accelerator: 'CmdOrCtrl+Shift+E', click: execute(showEditor) },
          {
            label: '打开播放窗口',
            accelerator: 'CmdOrCtrl+Shift+D',
            click: execute(() => showDisplay('window')),
          },
          {
            label: '在桌面展示',
            accelerator: 'CmdOrCtrl+Shift+B',
            click: execute(() => showDisplay('wallpaper')),
          },
          { label: '停止展示', click: closeDisplay },
          { type: 'separator' },
          { role: 'close', label: '关闭窗口' },
          ...(!mac ? [{ role: 'quit', label: '退出' }] : []),
        ],
      },
      { role: 'editMenu', label: '编辑' },
      {
        label: '窗口',
        submenu: [
          { role: 'togglefullscreen', label: '切换全屏' },
          { role: 'minimize', label: '最小化' },
          { role: 'zoom', label: '缩放' },
        ],
      },
    ]),
  );
}

async function launch(args) {
  if (args.includes('--wallpaper')) return showDisplay('wallpaper');
  if (args.includes('--display')) return showDisplay('window');
  return showEditor();
}

async function start() {
  if (settings === false)
    throw new Error('远程播放设置不正确，检查 CANVAS_REMOTE_URL 和只读令牌。');
  if (standalone) {
    const { validateScene } = await import('../dist/validator.mjs');
    gameRules = await import('./games.mjs');
    games = await gameRules.gameLibrary(app.getPath('userData'));
    origin = standaloneOrigin;
    registerBridge(validateScene);
  } else {
    const { startServer, validateScene } = await import('../dist/server.mjs');
    if (settings) remoteReader = makeDisplayReader(settings, validateScene);
    server = await startServer({
      host: '127.0.0.1',
      port: 0,
      dataDir: join(app.getPath('userData'), 'canvases'),
      adminToken,
      viewerToken,
    });
    origin = new URL(server.url).origin;
    registerBridge(validateScene);
  }
  installMenu();
  setInterval(sendMetrics, 1000).unref();
  const reposition = () => {
    if (
      display &&
      !display.isDestroyed() &&
      windows.get(display.webContents)?.mode === 'wallpaper'
    ) {
      display.setBounds(playerBounds());
    }
  };
  screen.on('display-metrics-changed', reposition);
  screen.on('display-removed', reposition);
  await launch(process.argv);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, args) => {
    if (origin) void launch(args).catch(() => dialog.showErrorBox(appName, '无法打开画布窗口。'));
  });
  app.on('activate', () => {
    if (origin && !shuttingDown && !editor && !display) void showEditor();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', (event) => {
    if (!server || shuttingDown) return;
    event.preventDefault();
    shuttingDown = true;
    // will-quit runs after every window has agreed to close. Finish SQLite
    // shutdown before ending the process, even under an active inspector.
    const timeout = setTimeout(() => app.exit(1), 5000);
    void server.close().then(
      () => {
        clearTimeout(timeout);
        app.exit(0);
      },
      () => app.exit(1),
    );
  });
  app
    .whenReady()
    .then(start)
    .catch(() => {
      dialog.showErrorBox(
        appName,
        settings === false
          ? '远程播放设置不正确，请检查服务地址和只读令牌。'
          : standalone
            ? '无法启动桌面画布单机版。请先构建单机版，并确认应用数据目录可写。'
            : '无法启动桌面画布。请先构建客户端和服务端，并确认应用数据目录可写。',
      );
      app.quit();
    });
}
