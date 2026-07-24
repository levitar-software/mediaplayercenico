const noopUnsubscribe = () => {}

function unsupportedResult(message: string) {
  return {
    status: 'error' as const,
    message,
  }
}

export function ensureBrowserPlayerDesktop() {
  if (typeof window === 'undefined' || window.playerDesktop) {
    return
  }

  const browserApi: Window['playerDesktop'] = {
    isDesktop: false,
    selectAudioFolder: async () => [],
    collectAudioFilesFromPath: async () => [],
    filterDirectoryPaths: async (targetPaths) => targetPaths,
    getPathForFile: () => '',
    selectAudioFiles: async () => [],
    selectSingleAudioFile: async () => null,
    restoreAudioFiles: async () => [],
    refreshAudioFiles: async () => [],
    readAudioFile: async () => new ArrayBuffer(0),
    notifyStartupProgress: () => {},
    notifyStartupReady: () => {},
    toggleFullscreen: async () => false,
    setAlwaysOnTop: async () => false,
    getInterfaceZoom: async () => 100,
    setInterfaceZoom: async (zoomPercent) => zoomPercent,
    resetInterfaceZoom: async () => 100,
    openExternalLink: async () => false,
    readPlayerState: async () => null,
    writePlayerState: async () => true,
    getPlayerStatePath: async () => '',
    exportPlaylistPackage: async () => {
      throw new Error('Exportar playlists nao esta disponivel no preview web.')
    },
    savePlaylistPackageToPath: async () => {
      throw new Error('Salvar playlists em arquivo nao esta disponivel no preview web.')
    },
    importPlaylistPackage: async () => {
      throw new Error('Importar playlists nao esta disponivel no preview web.')
    },
    getProjectionDisplays: async () => [],
    openProjection: async () => unsupportedResult('Projecao externa indisponivel no preview web.'),
    syncProjection: async () => unsupportedResult('Projecao externa indisponivel no preview web.'),
    closeProjection: async () => ({ status: 'closed' as const }),
    setIdleProjectionSuppressed: async () => ({ status: 'closed' as const }),
    openVideoPreview: async () => ({ status: 'closed' as const }),
    closeVideoPreview: async () => ({ status: 'closed' as const }),
    sendVideoPreviewToPlayer: async () => ({
      status: 'error' as const,
      message: 'Preview de video indisponivel no preview web.',
    }),
    onVideoPreviewSendToPlayer: () => noopUnsubscribe,
    onExternalFolderDrop: () => noopUnsubscribe,
    getSystemVolume: async () => 100,
    setSystemVolume: async (volume) => volume,
    enableMicrophoneMode: async () => 5,
    listCaptureEndpoints: async () => [],
    lumikitRequest: async () => unsupportedResult('Integracao Lumikit indisponivel no preview web.'),
    getLocalAccessInfo: async () => {
      if (typeof window === 'undefined') {
        return {
          status: 'error' as const,
          message: 'Endereco local indisponivel neste ambiente.',
        }
      }

      const currentUrl = window.location.href
      let parsedUrl

      try {
        parsedUrl = new URL(currentUrl)
      } catch {
        return {
          status: 'error' as const,
          message: 'Endereco local indisponivel neste ambiente.',
        }
      }

      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return {
          status: 'error' as const,
          message: 'Este modo nao esta sendo servido por um endereco localhost.',
        }
      }

      return {
        status: 'success' as const,
        currentUrl,
        addresses: [
          {
            label: 'Este computador',
            url: parsedUrl.origin,
          },
        ],
      }
    },
    getNativeMidiState: async () => ({
      available: false,
      permission: 'unsupported' as const,
      inputs: [],
      outputsCount: 0,
      selectedInputId: '',
      enabled: false,
      lastMessage: null,
      lastNotice: 'MIDI nativo indisponivel no preview web.',
    }),
    setNativeMidiEnabled: async () => ({ available: false, enabled: false }),
    refreshNativeMidi: async () => ({ available: false, enabled: false }),
    selectNativeMidiInput: async () => ({ available: false, enabled: false }),
    onNativeMidiState: () => noopUnsubscribe,
    onNativeMidiMessage: () => noopUnsubscribe,
  }

  window.playerDesktop = browserApi
}
