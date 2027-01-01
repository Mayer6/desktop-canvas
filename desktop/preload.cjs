'use strict';

// This file runs in an isolated, sandboxed world. It exposes no raw IPC,
// file access, shell, URLs or authentication material to the page.
const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  const listeners = new Set();
  const mode = process.argv.includes('--canvas-editor')
    ? 'editor'
    : process.argv.includes('--canvas-wallpaper')
      ? 'wallpaper'
      : 'window';

  ipcRenderer.on('canvas:telemetry', (_event, data) => {
    for (const listener of listeners) listener({ data });
  });

  contextBridge.exposeInMainWorld('desktopCanvas', {
    mode,
    standalone: process.argv.includes('--canvas-standalone'),
    remote: process.argv.includes('--canvas-remote'),
    ...(process.argv.includes('--canvas-standalone')
      ? {
          listGames: () => ipcRenderer.invoke('canvas:list-games'),
          ...(mode === 'editor'
            ? {
                pickGame: () => ipcRenderer.invoke('canvas:pick-game'),
                forgetGame: (id) => ipcRenderer.invoke('canvas:forget-game', id),
              }
            : {}),
        }
      : {}),
    webview: {
      addEventListener(type, listener) {
        if (type === 'message' && typeof listener === 'function' && listeners.size < 8) {
          listeners.add(listener);
        }
      },
      postMessage(message) {
        if (message?.type === 'cd-desk-ready') ipcRenderer.send('canvas:ready');
        if (
          message?.type === 'cd-desk-open' &&
          typeof message.id === 'string' &&
          message.id.length < 32
        ) {
          ipcRenderer.send('canvas:place', message.id);
        }
      },
    },
    saveScene(name, json) {
      if (
        mode !== 'editor' ||
        typeof name !== 'string' ||
        name.length > 512 ||
        typeof json !== 'string' ||
        json.length > 2 * 1024 * 1024
      ) {
        throw new TypeError('画布导出参数无效');
      }
      return ipcRenderer.invoke('canvas:export', name, json);
    },
    readDisplay: () => ipcRenderer.invoke('canvas:remote-display'),
    openDisplay(mode) {
      if (mode !== 'window' && mode !== 'wallpaper') throw new TypeError('未知的显示模式');
      return ipcRenderer.invoke('canvas:show', mode);
    },
    openEditor: () => ipcRenderer.invoke('canvas:editor'),
    closeDisplay: () => ipcRenderer.invoke('canvas:close-display'),
  });
}
