// Оболочка для Windows: открывает собранную игру в собственном окне без браузера
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');

// На ноутбуках с двумя видеокартами просим мощную
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setPath('userData', path.join(app.getPath('appData'), 'Лунатики2'));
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
      title: 'Лунатики2',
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
