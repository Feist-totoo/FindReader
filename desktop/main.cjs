const { app, BrowserWindow, Menu } = require("electron");
const path = require("node:path");
app.setAppUserModelId("com.quark.reader");
if (!app.requestSingleInstanceLock()) app.quit();
let windowRef;
app.on("second-instance", () => {
  windowRef?.restore();
  windowRef?.focus();
});
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const win = (windowRef = new BrowserWindow({
    title: "觅览",
    width: 1200,
    height: 850,
    minWidth: 770,
    minHeight: 580,
    icon: path.join(__dirname, "icon.png"),
    backgroundColor: "#0b0c13",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  }));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.session.setPermissionRequestHandler((_, __, reply) =>
    reply(false),
  );
  win.webContents.on("will-navigate", (e, url) => {
    const dest = new URL(url);
    if (
      dest.protocol !== "file:" ||
      !["index.html", "reader.html"].some(
        (name) =>
          require("node:url").pathToFileURL(path.join(__dirname, name))
            .pathname === dest.pathname,
      )
    )
      e.preventDefault();
  });
  win.loadFile("index.html");
});
app.on("window-all-closed", () => app.quit());
