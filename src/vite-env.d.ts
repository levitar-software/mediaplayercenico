/// <reference types="vite/client" />

import type {
  DesktopAudioFile,
  ExportPlaylistRequest,
  ExportPlaylistResult,
  ImportPlaylistResult,
  RefreshedAudioFile,
  RestorableAudioFile,
} from './types'

interface ProjectionDisplayInfo {
  id: number
  label: string
  isPrimary: boolean
  bounds: {
    x: number
    y: number
    width: number
    height: number
  }
  size: {
    width: number
    height: number
  }
  scaleFactor: number
}

interface ProjectionPlaybackRequest {
  filePath?: string | null
  objectUrl?: string | null
  name?: string
  mediaKind?: 'video' | 'image'
  currentTime: number
  isPlaying: boolean
  playbackRate: number
  brightness?: number
  contrast?: number
  cropEnabled?: boolean
  cropX?: number
  cropY?: number
  cropTop?: number
  cropRight?: number
  cropBottom?: number
  cropLeft?: number
  rotation?: number
  textEnabled?: boolean
  text?: string
  textX?: number
  textY?: number
  textWidth?: number
  textHeight?: number
  textFont?: string
  textFontSize?: number
  textAlign?: 'left' | 'center' | 'right'
  textBold?: boolean
  textItalic?: boolean
  textUnderline?: boolean
  textColor?: string
  textBackgroundColor?: string
  textOpacity?: number
  muted?: boolean
  volume?: number
  isBlackout?: boolean
  isEnded?: boolean
  imageTransition?: 'none' | 'fade'
}

interface VideoPreviewRequest {
  itemId?: string
  playlistId?: string
  filePath?: string | null
  objectUrl?: string | null
  name?: string
  mediaKind?: 'video' | 'image'
}

interface VideoPreviewSendToPlayerRequest {
  itemId: string
  playlistId?: string
  currentTime: number
  brightness?: number
  contrast?: number
  cropEnabled?: boolean
  cropX?: number
  cropY?: number
  cropTop?: number
  cropRight?: number
  cropBottom?: number
  cropLeft?: number
  rotation?: number
  textEnabled?: boolean
  text?: string
  textX?: number
  textY?: number
  textWidth?: number
  textHeight?: number
  textFont?: string
  textFontSize?: number
  textAlign?: 'left' | 'center' | 'right'
  textBold?: boolean
  textItalic?: boolean
  textUnderline?: boolean
  textColor?: string
  textBackgroundColor?: string
  textOpacity?: number
  projectionDisplayId?: number
}

type VideoPreviewSendToPlayerResult =
  | {
      status: 'sent'
    }
  | {
      status: 'error'
      message: string
    }

type LumikitRequestResult =
  | {
      status: 'success'
      statusCode: number
      ok: boolean
    }
  | {
      status: 'error'
      message: string
      timedOut?: boolean
    }

interface LocalAccessAddress {
  label: string
  url: string
}

type LocalAccessInfoResult =
  | {
      status: 'success'
      currentUrl: string
      addresses: LocalAccessAddress[]
    }
  | {
      status: 'error'
      message: string
    }

type ProjectionOperationResult =
  | {
      status: 'active'
      displayId: number
    }
  | {
      status: 'closed'
    }
  | {
      status: 'error'
      message: string
    }

interface PlayerDesktopApi {
  isDesktop: boolean
  selectAudioFolder: () => Promise<DesktopAudioFile[]>
  collectAudioFilesFromPath: (targetPath: string) => Promise<DesktopAudioFile[]>
  filterDirectoryPaths: (targetPaths: string[]) => Promise<string[]>
  getPathForFile: (file: File) => string
  selectAudioFiles: () => Promise<DesktopAudioFile[]>
  selectSingleAudioFile: () => Promise<DesktopAudioFile | null>
  restoreAudioFiles: (files: RestorableAudioFile[]) => Promise<DesktopAudioFile[]>
  refreshAudioFiles: (files: RestorableAudioFile[]) => Promise<RefreshedAudioFile[]>
  readAudioFile: (filePath: string) => Promise<ArrayBuffer>
  notifyStartupProgress: (progress: number, message: string) => void
  notifyStartupReady: () => void
  toggleFullscreen: () => Promise<boolean>
  setAlwaysOnTop: (shouldStayOnTop: boolean) => Promise<boolean>
  getInterfaceZoom: () => Promise<number>
  setInterfaceZoom: (zoomPercent: number) => Promise<number>
  resetInterfaceZoom: () => Promise<number>
  openExternalLink: (url: string) => Promise<boolean>
  readPlayerState: () => Promise<unknown>
  writePlayerState: (state: unknown) => Promise<boolean>
  getPlayerStatePath: () => Promise<string>
  exportPlaylistPackage: (request: ExportPlaylistRequest) => Promise<ExportPlaylistResult>
  savePlaylistPackageToPath: (packagePath: string, request: ExportPlaylistRequest) => Promise<ExportPlaylistResult>
  importPlaylistPackage: () => Promise<ImportPlaylistResult>
  getProjectionDisplays: () => Promise<ProjectionDisplayInfo[]>
  openProjection: (displayId: number, request: ProjectionPlaybackRequest) => Promise<ProjectionOperationResult>
  syncProjection: (request?: ProjectionPlaybackRequest | null) => Promise<ProjectionOperationResult>
  closeProjection: () => Promise<ProjectionOperationResult>
  setIdleProjectionSuppressed: (suppressed: boolean) => Promise<ProjectionOperationResult>
  openVideoPreview: (request: VideoPreviewRequest) => Promise<ProjectionOperationResult>
  closeVideoPreview: () => Promise<ProjectionOperationResult>
  sendVideoPreviewToPlayer: (request: VideoPreviewSendToPlayerRequest) => Promise<VideoPreviewSendToPlayerResult>
  onVideoPreviewSendToPlayer: (callback: (request: VideoPreviewSendToPlayerRequest) => void) => () => void
  onExternalFolderDrop: (callback: (payload: { path: string }) => void) => () => void
  getSystemVolume: () => Promise<number>
  setSystemVolume: (volume: number) => Promise<number>
  enableMicrophoneMode: () => Promise<number>
  listCaptureEndpoints: () => Promise<Array<{ id: string; label: string; state: 'active' | 'disabled' | 'unplugged' | 'notPresent' }>>
  lumikitRequest: (request: { url: string; method: 'GET' | 'POST'; timeoutMs: number }) => Promise<LumikitRequestResult>
  getLocalAccessInfo: () => Promise<LocalAccessInfoResult>
  getNativeMidiState: () => Promise<{
    available: boolean
    permission: 'granted' | 'denied' | 'unsupported' | 'error'
    inputs: Array<{ id: string; name: string; manufacturer?: string; state: 'connected' | 'disconnected' }>
    outputsCount: number
    selectedInputId: string
    enabled: boolean
    lastMessage: unknown
    lastNotice: string | null
  }>
  setNativeMidiEnabled: (enabled: boolean, preferredInputId?: string) => Promise<unknown>
  refreshNativeMidi: (preferredInputId?: string) => Promise<unknown>
  selectNativeMidiInput: (inputId?: string) => Promise<unknown>
  onNativeMidiState: (callback: (state: unknown) => void) => () => void
  onNativeMidiMessage: (callback: (message: unknown) => void) => () => void
}

declare global {
  interface Window {
    playerDesktop: PlayerDesktopApi
  }
}

export {}
