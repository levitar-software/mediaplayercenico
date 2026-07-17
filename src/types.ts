export type TrackId = 'A' | 'B'
export type TrackEndAction = 'none' | 'next-on-b' | 'playlist'
export type TrackPlaybackMode = 'none' | 'repeat' | 'next-on-b' | 'playlist'
export type PlaybackRate = 0.5 | 1 | 2 | 4
export type PlaylistPackageAudioMode = 'bundled' | 'external'
export type TrackBDisplayMode = 'audio' | 'video' | 'image' | 'dmx'
export type ImageTransition = 'none' | 'fade'
export type UnavailableEffectOutputBehavior = 'fallbackToDefault' | 'blockAndWarn'
export type UnavailableMainTrackOutputBehavior = 'fallbackToDefault' | 'blockAndWarn'
export type LumikitProtocol = 'http' | 'https'
export type LumikitCueButtonMode = 'momentary' | 'toggle' | 'pressOnly'

export type WaveformStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface DesktopAudioFile {
  path: string
  name: string
  size: number
  lastModified: number
  objectUrl: string
}

export interface PersistedSoundEffectButton {
  id: string
  name: string
  volume: number
  repeatAlways: boolean
  outputDeviceId: string
  filePath: string | null
  fileName: string | null
  size: number | null
  lastModified: number | null
}

export interface SoundEffectButton {
  id: string
  name: string
  volume: number
  repeatAlways: boolean
  outputDeviceId: string
  audioFile: DesktopAudioFile | null
}

export interface LumikitIntegrationSettings {
  enabled: boolean
  host: string
  protocol: LumikitProtocol
  requestTimeoutMs: number
  showSuccessNotifications: boolean
  showErrorNotifications: boolean
}

export interface LumikitCueButton {
  id: string
  actionId: string
  label: string
  pressPathOrUrl: string
  releasePathOrUrl: string
  mode: LumikitCueButtonMode
  isActive: boolean
  color?: string
  enabled: boolean
  lastError?: string
}

export interface LumikitFader {
  id: string
  label: string
  value: number
  min: number
  max: number
  urlTemplate: string
  enabled: boolean
}

export interface PersistedLumikitState {
  settings: LumikitIntegrationSettings
  buttons: LumikitCueButton[]
  faders: LumikitFader[]
}

export interface RefreshedAudioFile extends DesktopAudioFile {
  sourcePath: string
}

export interface RefreshPlaylistResult {
  scannedCount: number
  unchangedCount: number
  updatedCount: number
  renamedCount: number
  missingCount: number
}

export interface RestorableAudioFile {
  path: string
  name?: string
  size?: number
  lastModified?: number
}

export interface ImportedPlaylistFile extends DesktopAudioFile {
  importedId: string
  importedStorageKey: string
  importedName: string
  importedNotes: string
}

export interface PlaylistItem {
  id: string
  file?: File
  filePath?: string
  storageKey: string
  insertionOrder: number
  name: string
  size: number
  lastModified: number
  notes: string
  extension: string
  duration: number | null
  objectUrl: string
  status: 'ready' | 'error'
  getWaveform: () => Promise<number[]>
}

export interface TrackState {
  trackId: TrackId
  loadedItem: PlaylistItem | null
  loadVersion: number
  isPlaying: boolean
  isPaused: boolean
  currentTime: number
  duration: number
  volume: number
  previewBrightness: number | null
  previewContrast: number | null
  previewCropEnabled: boolean
  previewCropX: number | null
  previewCropY: number | null
  previewCropTop: number | null
  previewCropRight: number | null
  previewCropBottom: number | null
  previewCropLeft: number | null
  previewRotation: number | null
  previewTextEnabled: boolean
  previewText: string
  previewTextX: number | null
  previewTextY: number | null
  previewTextWidth: number | null
  previewTextHeight: number | null
  previewTextFont: string | null
  previewTextFontSize: number | null
  previewTextAlign: 'left' | 'center' | 'right' | null
  previewTextBold: boolean
  previewTextItalic: boolean
  previewTextUnderline: boolean
  previewTextColor: string | null
  previewTextBackgroundColor: string | null
  previewTextOpacity: number | null
  playbackRate: PlaybackRate
  repeatEnabled: boolean
  endAction: TrackEndAction
  imageDisplayDuration: number
  imageTransition: ImageTransition
  error: string | null
}

export interface ExportPlaylistItem {
  id: string
  storageKey: string
  name: string
  notes: string
  filePath: string
  size: number
  lastModified: number
}

export interface ExportPlaylistTrackState {
  loadedItemId: string | null
  volume: number
  playbackRate: PlaybackRate
  repeatEnabled: boolean
  endAction: TrackEndAction
}

export interface ExportPlaylistRequest {
  playlistName: string
  includeAudioFiles: boolean
  items: ExportPlaylistItem[]
  assets?: ExportPlaylistItem[]
  tracks: Record<TrackId, ExportPlaylistTrackState>
  crossfadeSeconds: number
  stateSnapshot?: unknown
}

export interface SavePlaylistTarget {
  playlistName: string
  packagePath: string
  includeAudioFiles: boolean
}

export type ExportPlaylistResult =
  | {
      status: 'success'
      exportPath: string
      playlistName: string
      audioMode: PlaylistPackageAudioMode
    }
  | {
      status: 'cancelled'
    }
  | {
      status: 'error'
      message: string
    }

export type ImportPlaylistResult =
  | {
      status: 'success'
      playlistName: string
      packagePath: string
      audioMode: PlaylistPackageAudioMode
      items: ImportedPlaylistFile[]
      tracks: Record<TrackId, ExportPlaylistTrackState>
      crossfadeSeconds: number
      stateSnapshot?: unknown
    }
  | {
      status: 'cancelled'
    }
  | {
      status: 'error'
      message: string
    }

export type TrackPlayRequests = Record<TrackId, number>

export interface WaveformEntry {
  peaks: number[]
  status: WaveformStatus
}

export type WaveformCache = Record<string, WaveformEntry>
