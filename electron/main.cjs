const {app, BrowserWindow, shell} = require('electron');

const LIVE_APP_URL =
  process.env.SALIM_APP_URL ||
  'https://ais-pre-xzn36q2e2evu5zs7izi5tc-891826515149.europe-west2.run.app/';

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    title: 'سليم للنقل — نظام الإدارة والتشغيل والمحاسبة',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.loadURL(LIVE_APP_URL);

  win.webContents.setWindowOpenHandler(({url}) => {
    if (url.startsWith(LIVE_APP_URL) || url.startsWith('blob:')) {
      return {action: 'allow'};
    }
    shell.openExternal(url);
    return {action: 'deny'};
  });
}

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
