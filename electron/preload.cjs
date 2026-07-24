const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('playerDesktop', {
  isDesktop: true,
  selectAudioFolder: () => ipcRenderer.invoke('audio:select-folder'),
  collectAudioFilesFromPath: (targetPath) => ipcRenderer.invoke('audio:collect-from-path', targetPath),
  filterDirectoryPaths: (targetPaths) => ipcRenderer.invoke('audio:filter-directory-paths', targetPaths),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  selectAudioFiles: () => ipcRenderer.invoke('audio:select-files'),
  selectSingleAudioFile: () => ipcRenderer.invoke('audio:select-single-file'),
  restoreAudioFiles: (files) => ipcRenderer.invoke('audio:restore-files', files),
  refreshAudioFiles: (files) => ipcRenderer.invoke('audio:refresh-files', files),
  readAudioFile: (filePath) => ipcRenderer.invoke('audio:read-file', filePath),
  notifyStartupProgress: (progress, message) => ipcRenderer.send('app:startup-progress', { progress, message }),
  notifyStartupReady: () => ipcRenderer.send('app:startup-ready'),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  setAlwaysOnTop: (shouldStayOnTop) => ipcRenderer.invoke('window:set-always-on-top', shouldStayOnTop),
  getInterfaceZoom: () => ipcRenderer.invoke('window:get-interface-zoom'),
  setInterfaceZoom: (zoomPercent) => ipcRenderer.invoke('window:set-interface-zoom', zoomPercent),
  resetInterfaceZoom: () => ipcRenderer.invoke('window:reset-interface-zoom'),
  openExternalLink: (url) => ipcRenderer.invoke('app:open-external-link', url),
  readPlayerState: () => ipcRenderer.invoke('player-state:read'),
  writePlayerState: (state) => ipcRenderer.invoke('player-state:write', state),
  getPlayerStatePath: () => ipcRenderer.invoke('player-state:path'),
  exportPlaylistPackage: (request) => ipcRenderer.invoke('playlist:export', request),
  savePlaylistPackageToPath: (packagePath, request) => ipcRenderer.invoke('playlist:save-to-path', packagePath, request),
  importPlaylistPackage: () => ipcRenderer.invoke('playlist:import'),
  getProjectionDisplays: () => ipcRenderer.invoke('projection:list-displays'),
  openProjection: (displayId, request) => ipcRenderer.invoke('projection:open', displayId, request),
  syncProjection: (request) => ipcRenderer.invoke('projection:sync', request),
  closeProjection: () => ipcRenderer.invoke('projection:close'),
  setIdleProjectionSuppressed: (suppressed) => ipcRenderer.invoke('projection:set-idle-suppressed', suppressed),
  openVideoPreview: (request) => ipcRenderer.invoke('video-preview:open', request),
  closeVideoPreview: () => ipcRenderer.invoke('video-preview:close'),
  sendVideoPreviewToPlayer: (request) => ipcRenderer.invoke('video-preview:send-to-player', request),
  onVideoPreviewSendToPlayer: (callback) => {
    const listener = (_event, request) => callback(request)
    ipcRenderer.on('video-preview:send-to-player', listener)
    return () => ipcRenderer.removeListener('video-preview:send-to-player', listener)
  },
  onExternalFolderDrop: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('app:external-folder-drop', listener)
    return () => ipcRenderer.removeListener('app:external-folder-drop', listener)
  },
  getSystemVolume: () => ipcRenderer.invoke('system-volume:get'),
  setSystemVolume: (volume) => ipcRenderer.invoke('system-volume:set', volume),
  enableMicrophoneMode: () => ipcRenderer.invoke('system-volume:microphone-mode'),
  listCaptureEndpoints: () => ipcRenderer.invoke('audio:list-capture-endpoints'),
  lumikitRequest: (request) => ipcRenderer.invoke('lumikit:request', request),
  getLocalAccessInfo: () => ipcRenderer.invoke('app:get-local-access-info'),
  getNativeMidiState: () => ipcRenderer.invoke('midi:native:get-state'),
  setNativeMidiEnabled: (enabled, preferredInputId) => ipcRenderer.invoke('midi:native:set-enabled', enabled, preferredInputId),
  refreshNativeMidi: (preferredInputId) => ipcRenderer.invoke('midi:native:refresh', preferredInputId),
  selectNativeMidiInput: (inputId) => ipcRenderer.invoke('midi:native:select-input', inputId),
  onNativeMidiState: (callback) => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('midi:native-state', listener)
    return () => ipcRenderer.removeListener('midi:native-state', listener)
  },
  onNativeMidiMessage: (callback) => {
    const listener = (_event, message) => callback(message)
    ipcRenderer.on('midi:native-message', listener)
    return () => ipcRenderer.removeListener('midi:native-message', listener)
  },
})
