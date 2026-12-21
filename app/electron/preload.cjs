// A small, explicit bridge: the page can ask to stay awake, notify and come to the front. Nothing else.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hah', {
  electron: true,
  setKeepAwake: (on) => ipcRenderer.send('hah:keep-awake', !!on),
  notify: (title, body) => ipcRenderer.send('hah:notify', String(title), String(body)),
  focus: () => ipcRenderer.send('hah:focus'),
});
