// Оболочка для Windows: открывает собранную игру в собственном окне без браузера
const { app, BrowserWindow, Menu, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

// На ноутбуках с двумя видеокартами просим мощную
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const data = path.join(app.getPath('appData'), 'lunatiki2');
// Сборка до переименования хранила прогресс в папке со старым названием: переносим
const old = path.join(app.getPath('appData'), 'Лунатики2');
if (fs.existsSync(old) && !fs.existsSync(data)) {
  try {
    fs.renameSync(old, data);
  } catch {
    // Старая копия ещё запущена: начнём с чистого листа
  }
}
app.setPath('userData', data);
Menu.setApplicationMenu(null);

if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      width: 1280,
      height: 720,
      minWidth: 640,
      minHeight: 360,
      fullscreen: true,
      backgroundColor: '#05070c',
      title: 'Лунатики',
      icon: path.join(__dirname, 'icon.png'),
      webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    win.loadFile(path.join(__dirname, 'game.html'), process.argv.includes('--debug') ? { hash: 'debug' } : undefined);
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url);
      return { action: 'deny' };
    });
    app.on('second-instance', () => {
      if (win.isMinimized()) win.restore();
      win.focus();
    });
  });

app.on('window-all-closed', () => app.quit());
