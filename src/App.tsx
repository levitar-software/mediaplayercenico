import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import './App.css'
import { getActionDefinition, groupActionsByCategory, type AppActionDefinition } from './actions/actionRegistry'
import { CrossfaderControl } from './components/CrossfaderControl'
import { LumikitPanel } from './components/LumikitPanel'
import { MicrophoneManagerPanel } from './components/MicrophoneManagerPanel'
import { Playlist } from './components/Playlist'
import { SoundEffectsPanel } from './components/SoundEffectsPanel'
import { TrackPlayer, type TrackPlayerHandle } from './components/TrackPlayer'
import { VideoTrackPlayer } from './components/VideoTrackPlayer'
import { MidiActionBridge } from './midi/midiActionBridge'
import { DEFAULT_MIDI_SETTINGS, getDefaultMidiBindingMode, normalizeMidiSettings } from './midi/midiBindingsStorage'
import { MidiLearnManager } from './midi/midiLearnManager'
import { MidiManager } from './midi/midiManager'
import type { MidiBinding, MidiBindingMode, MidiLearnDraft, MidiManagerState, MidiSettings, NormalizedMidiMessage } from './midi/midiTypes'
import anuncioBoasVindasSound from '../assets/audios/anuncio-boasvindas.mp3'
import anuncioDespedidaSound from '../assets/audios/anuncio-despedida.mp3'
import anuncioInicioSound from '../assets/audios/anuncio-inicio.mp3'
import anuncioIntervaloSound from '../assets/audios/anuncio-intervalo.mp3'
import anuncioSinoSound from '../assets/audios/anuncio-sino.mp3'
import campainhaSound from '../assets/audios/campainha.mp3'
import fxIcon from '../assets/fx.png'
import gravacaoIcon from '../assets/gravacao.png'
import iluminacaoDmxIcon from '../assets/iluminacao-dmx.png'
import imagePlayerIcon from '../assets/imagem.png'
import levitarSoftwareLogo from '../assets/logo-levitar-software.png'
import noteIcon from '../assets/notaMusical.png'
import videoPlayerIcon from '../assets/videoplayer.png'
import type {
  DesktopAudioFile,
  ExportPlaylistResult,
  ExportPlaylistTrackState,
  ImageTransition,
  ImportPlaylistResult,
  LumikitCueButton,
  LumikitIntegrationSettings,
  PersistedLumikitState,
  PlaybackRate,
  PlaylistItem,
  PersistedSoundEffectButton,
  RefreshPlaylistResult,
  RestorableAudioFile,
  SavePlaylistTarget,
  SoundEffectButton,
  TrackBDisplayMode,
  TrackEndAction,
  TrackId,
  TrackPlaybackMode,
  TrackPlayRequests,
  TrackState,
  UnavailableEffectOutputBehavior,
  WaveformCache,
} from './types'
import { createPlaylistItemsFromDesktopFiles, createPlaylistItemsFromDroppedFiles, createPlaylistItemsFromImportedFiles } from './utils/audioFiles'
import { AudioDeviceManager, type AudioOutputDevice } from './utils/audioDeviceManager'
import { formatTime } from './utils/format'
import { getFaderGain, getMasterFaderGain } from './utils/masterFaderGain'
import { getCombinedOutputVolume, getFaderOutputVolume } from './utils/outputVolume'
import { DEFAULT_AUDIO_OUTPUT_DEVICE_ID, OutputBusManager, OutputBusUnavailableError } from './utils/outputBusManager'
import {
  DEFAULT_FADER_MIDDLE_CLICK_ACTION,
  DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS,
  DEFAULT_FADER_WHEEL_SENSITIVITY,
  DEFAULT_MOUSE_WHEEL_FADERS_ENABLED,
  getInterruptedFadeTarget,
  getLastAudibleVolume,
  getMiddleClickFadeTarget,
  normalizeFaderMiddleClickAction,
  normalizeFaderMiddleClickFadeSeconds,
  FADER_WHEEL_SENSITIVITY_OPTIONS,
  getFaderWheelStep,
  getNextFaderWheelValue,
  normalizeFaderWheelSensitivity,
  type FaderMiddleClickAction,
  type FaderWheelSensitivity,
} from './utils/faderWheel'
import {
  buildLumikitUrl,
  createDefaultLumikitCueButtons,
  getLumikitBaseUrl,
  normalizeLumikitCueButton,
  normalizeLumikitHostInput,
  normalizeLumikitSettings,
  normalizePersistedLumikitState,
  requestLumikitUrl,
} from './utils/lumikitClient'
import { clearShortcutBinding, createShortcutBindingFromInput, formatShortcutBindingLabel, getShortcutGestureKey, isShortcutBindingAssigned, normalizeKeyboardEvent } from './shortcuts/keyboardInputAdapter'
import { getDefaultShortcutBindings, getShortcutActionDefinition, groupShortcutActionsByCategory, SHORTCUT_FADER_STEP, shortcutActionRegistry } from './shortcuts/shortcutRegistry'
import { ShortcutManager } from './shortcuts/shortcutManager'
import { normalizeShortcutBindings } from './shortcuts/shortcutStorage'
import type { ShortcutBinding, ShortcutConflictState } from './shortcuts/shortcutTypes'

const DEFAULT_CROSSFADE_SECONDS = 5
const MIN_CROSSFADE_SECONDS = 1
const MAX_CROSSFADE_SECONDS = 15
const DEFAULT_MICROPHONE_MODE_TARGET_VOLUME_PERCENT = 5
const DEFAULT_MICROPHONE_MODE_FADE_SECONDS = 1
const MIN_MICROPHONE_MODE_FADE_SECONDS = 1
const MAX_MICROPHONE_MODE_FADE_SECONDS = 30
const DEFAULT_EFFECTS_VOLUME = 0.8
const EFFECT_BUTTON_COUNT = 10
const PLAYER_STATE_VERSION = 11
const MIDI_RELATIVE_STEP = 0.05
const DEFAULT_PLAYLIST_TAB_NAME = 'Playlist 1'
const DEFAULT_INTERFACE_ZOOM_PERCENT = 100
const INTERFACE_ZOOM_PRESETS = [90, 100, 110, 125, 150] as const
const SOUND_EFFECT_AUDIO_EXTENSIONS = new Set(['MP3', 'WAV'])
const DEFAULT_UNAVAILABLE_EFFECT_OUTPUT_BEHAVIOR: UnavailableEffectOutputBehavior = 'blockAndWarn'
const DEFAULT_ALLOW_DIRECT_OUTPUT_SWITCH_WHILE_PLAYING = false
const VIDEO_EXTENSIONS = new Set(['MP4', 'M4V', 'MOV', 'WEBM', 'AVI', 'MKV', 'MPEG'])
const IMAGE_EXTENSIONS = new Set(['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'BMP', 'SVG'])
const FOLDER_IMPORT_MEDIA_KINDS = ['audio', 'video', 'image'] as const
const SYSTEM_ACCESS_PASSWORD = 'guto'
const FOLDER_IMPORT_MEDIA_LABELS: Record<FolderImportMediaKind, string> = {
  audio: 'Áudio',
  video: 'Vídeos',
  image: 'Imagens',
}
const clampVolume = (volume: number) => Math.min(1, Math.max(0, volume))
const clampMicrophoneModeTargetVolumePercent = (volume: number) => Math.min(100, Math.max(0, Math.round(volume)))
const clampMicrophoneModeFadeSeconds = (seconds: number) =>
  Math.min(MAX_MICROPHONE_MODE_FADE_SECONDS, Math.max(MIN_MICROPHONE_MODE_FADE_SECONDS, Math.round(seconds)))
const clampPreviewVisualAdjustment = (value: number) => Math.min(2, Math.max(0.4, value))
const clampPreviewCropAxis = (value: number) => Math.min(100, Math.max(0, value))
const clampPreviewTextOpacity = (value: number) => Math.min(1, Math.max(0, value))
const clampPreviewTextSize = (value: number) => Math.min(96, Math.max(14, value))
const normalizePreviewTextColor = (value?: string) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null
const normalizePreviewTextAlign = (value?: string): TrackState['previewTextAlign'] =>
  value === 'center' || value === 'right' || value === 'left' ? value : null
const normalizePreviewTextFont = (value?: string) =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim().slice(0, 80) : null
const normalizeAudioOutputDeviceId = (value?: string | null) =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : DEFAULT_AUDIO_OUTPUT_DEVICE_ID
const normalizePreviewRotation = (value: number) => {
  const normalized = ((Math.round(value / 90) * 90) % 360 + 360) % 360
  return normalized
}
const clampCrossfadeSeconds = (seconds: number) =>
  Math.min(MAX_CROSSFADE_SECONDS, Math.max(MIN_CROSSFADE_SECONDS, seconds))
const normalizeInterfaceZoomPercent = (value?: number | null): InterfaceZoomPercent =>
  INTERFACE_ZOOM_PRESETS.find((option) => option === value) ?? DEFAULT_INTERFACE_ZOOM_PERCENT
const DEFAULT_MIDI_MANAGER_STATE: MidiManagerState = {
  availability: 'idle',
  permission: 'idle',
  isEnabled: false,
  isSupported: false,
  isSecureContext: false,
  requestMidiAccessAvailable: false,
  selectedInputId: null,
  connectedInputIds: [],
  inputs: [],
  outputsCount: 0,
  lastMessage: null,
  lastNotice: null,
  currentOrigin: null,
}

function formatMidiMessageSummary(message: Pick<NormalizedMidiMessage, 'type' | 'channel' | 'controller' | 'note' | 'inputName'>) {
  const controlLabel =
    typeof message.controller === 'number'
      ? `CC ${message.controller}`
      : typeof message.note === 'number'
        ? `Note ${message.note}`
        : message.type === 'programChange'
          ? 'Program Change'
          : message.type === 'pitchBend'
            ? 'Pitch Bend'
            : message.type

  return `${controlLabel}, Canal ${message.channel}, ${message.inputName}`
}

function formatMidiBindingSummary(binding: MidiBinding) {
  const controlLabel =
    typeof binding.controller === 'number'
      ? `CC ${binding.controller}`
      : typeof binding.note === 'number'
        ? `Note ${binding.note}`
        : binding.type === 'programChange'
          ? 'Program Change'
          : binding.type === 'pitchBend'
            ? 'Pitch Bend'
            : binding.type

  return `${controlLabel} / Canal ${binding.channel ?? '-'} / ${binding.inputName ?? 'Qualquer dispositivo'}`
}

function normalizeMidiBindingModeByAction(actionId: string, value: string): MidiBindingMode {
  const action = getActionDefinition(actionId)
  const fallback = getDefaultMidiBindingMode(actionId)

  if (value === 'absolute' || value === 'relative') {
    return action?.controlType === 'absolute' || action?.controlType === 'fader' ? value : fallback
  }

  if (value === 'increment' || value === 'decrement') {
    return action?.controlType === 'increment' || action?.controlType === 'decrement' ? value : fallback
  }

  if (value === 'trigger' || value === 'toggle' || value === 'hold') {
    return value
  }

  return fallback
}

function getMidiBindingModeOptions(action: AppActionDefinition) {
  switch (action.controlType) {
    case 'absolute':
    case 'fader':
      return [
        { value: 'absolute', label: 'Absoluto' },
        { value: 'relative', label: 'Relativo' },
      ] as const
    case 'increment':
      return [{ value: 'increment', label: 'Incremento' }] as const
    case 'decrement':
      return [{ value: 'decrement', label: 'Decremento' }] as const
    case 'toggle':
      return [
        { value: 'toggle', label: 'Toggle' },
        { value: 'trigger', label: 'Trigger' },
      ] as const
    default:
      return [
        { value: 'trigger', label: 'Trigger' },
        { value: 'hold', label: 'Hold' },
      ] as const
  }
}

function normalizeNativeMidiStateSnapshot(candidate: unknown): NativeMidiStateSnapshot | null {
  if (!candidate || typeof candidate !== 'object') {
    return null
  }

  const state = candidate as Record<string, unknown>
  const inputs = Array.isArray(state.inputs)
    ? state.inputs.flatMap((input) => {
        if (!input || typeof input !== 'object') {
          return []
        }

        const summary = input as Record<string, unknown>
        if (typeof summary.id !== 'string' || typeof summary.name !== 'string') {
          return []
        }

        return [
          {
            id: summary.id,
            name: summary.name,
            manufacturer: typeof summary.manufacturer === 'string' ? summary.manufacturer : undefined,
            state: summary.state === 'disconnected' ? ('disconnected' as const) : ('connected' as const),
          },
        ]
      })
    : []

  return {
    available: Boolean(state.available),
    permission:
      state.permission === 'denied' || state.permission === 'unsupported' || state.permission === 'error' ? state.permission : 'granted',
    inputs,
    outputsCount: typeof state.outputsCount === 'number' && Number.isFinite(state.outputsCount) ? state.outputsCount : 0,
    selectedInputId: typeof state.selectedInputId === 'string' ? state.selectedInputId : '',
    enabled: Boolean(state.enabled),
    lastMessage: state.lastMessage ?? null,
    lastNotice: typeof state.lastNotice === 'string' ? state.lastNotice : null,
  }
}

function normalizeNativeMidiMessage(candidate: unknown): NormalizedMidiMessage | null {
  if (!candidate || typeof candidate !== 'object') {
    return null
  }

  const message = candidate as Record<string, unknown>

  if (
    typeof message.inputId !== 'string' ||
    typeof message.inputName !== 'string' ||
    typeof message.channel !== 'number' ||
    typeof message.type !== 'string'
  ) {
    return null
  }

  return {
    inputId: message.inputId,
    inputName: message.inputName,
    channel: Number(message.channel),
    type:
      message.type === 'noteOn' ||
      message.type === 'noteOff' ||
      message.type === 'controlChange' ||
      message.type === 'programChange' ||
      message.type === 'pitchBend'
        ? message.type
        : 'unknown',
    note: typeof message.note === 'number' ? Number(message.note) : undefined,
    controller: typeof message.controller === 'number' ? Number(message.controller) : undefined,
    value: typeof message.value === 'number' ? Number(message.value) : undefined,
    normalizedValue: typeof message.normalizedValue === 'number' ? Number(message.normalizedValue) : undefined,
    velocity: typeof message.velocity === 'number' ? Number(message.velocity) : undefined,
    rawData: Array.isArray(message.rawData) ? message.rawData.map((value) => Number(value)) : [],
    timestamp: typeof message.timestamp === 'number' ? Number(message.timestamp) : Date.now(),
  }
}

type FolderImportMediaKind = (typeof FOLDER_IMPORT_MEDIA_KINDS)[number]

interface FolderImportSelectionState {
  source:
    | {
        kind: 'desktop'
        files: DesktopAudioFile[]
      }
    | {
        kind: 'dropped-folder'
        files: File[]
      }
  target:
    | {
        mode: 'replace-active'
        folderName?: string
      }
    | {
        mode: 'prepend-active'
        folderName: string
      }
    | {
        mode: 'new-playlist'
        playlistName: string
      }
  counts: Record<FolderImportMediaKind, number>
  enabled: Record<FolderImportMediaKind, boolean>
}

interface PersistedTrackState {
  fileKey: string | null
  volume: number
  playbackRate: PlaybackRate
  repeatEnabled: boolean
  endAction: TrackEndAction
  imageTransition: ImageTransition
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
}

interface PersistedPlaylistFileState {
  path: string
  name: string
  size: number
  lastModified: number
}

interface PersistedEffectsState {
  enabled: boolean
  volume: number
  defaultOutputDeviceId: string
  alternativeDefaultOutputDeviceId: string
  unavailableEffectOutputBehavior: UnavailableEffectOutputBehavior
  allowDirectOutputSwitchWhilePlaying: boolean
  buttons: PersistedSoundEffectButton[]
}

interface SoundEffectPlaybackInstance {
  audio: HTMLAudioElement & {
    setSinkId?: (sinkId: string) => Promise<void>
  }
  objectUrl: string
  manualStop: boolean
}

type SoundEffectPlaybackState = 'idle' | 'loading' | 'playing' | 'paused'

interface VideoAutoProjectionRequest {
  token: number
  displayId?: number
}

interface PlaylistTabState {
  id: string
  name: string
  items: PlaylistItem[]
  saveTarget: SavePlaylistTarget | null
  color: string
}

interface PersistedPlaylistTabState {
  id: string
  name: string
  color: string
  saveTarget: SavePlaylistTarget | null
  sessionItems: PersistedPlaylistFileState[]
  playlistOrder: string[]
  notesByItemKey: Record<string, string>
}

type SettingsTabId = 'audio' | 'interface' | 'video-image' | 'shortcuts' | 'integrations'
type AudioSettingsSubTabId = 'audio-output'
type ShortcutSettingsSubTabId = 'shortcut-bindings' | 'mouse' | 'midi'
type IntegrationSettingsSubTabId = 'lumikit-show'
type SettingsMessageTone = 'success' | 'error' | 'info'
type InterfaceZoomPercent = (typeof INTERFACE_ZOOM_PRESETS)[number]

interface SettingsMessageDialogState {
  source: string
  title: string
  message: string
  tone: SettingsMessageTone
}

interface LocalAccessAddressView {
  label: string
  url: string
}

interface NativeMidiStateSnapshot {
  available: boolean
  permission: 'granted' | 'denied' | 'unsupported' | 'error'
  inputs: Array<{
    id: string
    name: string
    manufacturer?: string
    state: 'connected' | 'disconnected'
  }>
  outputsCount: number
  selectedInputId: string
  enabled: boolean
  lastMessage: unknown
  lastNotice: string | null
}

interface PersistedPlayerState {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | typeof PLAYER_STATE_VERSION
  sessionItems: PersistedPlaylistFileState[]
  playlistOrder: string[]
  notesByItemKey: Record<string, string>
  playlistTabs: PersistedPlaylistTabState[]
  activePlaylistId: string
  tracks: Record<TrackId, PersistedTrackState>
  crossfadeSeconds: number
  microphoneModeTargetVolumePercent: number
  microphoneModeFadeSeconds: number
  effects: PersistedEffectsState
  trackBDisplayMode: TrackBDisplayMode
  isRecordingPanelVisible: boolean
  trackAOutputDeviceId: string
  trackBOutputDeviceId: string
  privatePreviewOutputDeviceId: string
  privatePreviewPosition: {
    x: number
    y: number
  }
  mouseWheelFadersEnabled: boolean
  mouseWheelFaderSensitivity: FaderWheelSensitivity
  faderMiddleClickAction: FaderMiddleClickAction
  faderMiddleClickFadeSeconds: number
  unavailableMainTrackOutputBehavior: UnavailableEffectOutputBehavior
  customShortcuts: ShortcutBinding[]
  midiSettings: MidiSettings
  lumikit: PersistedLumikitState
  lockPassword: string
  startupProjectorBlackoutEnabled: boolean
  interfaceZoomPercent: InterfaceZoomPercent
}

type PrivatePreviewPlayerState = {
  itemName: string
  isPlaying: boolean
  currentTime: number
  duration: number
  volume: number
}

type PrivatePreviewPosition = {
  x: number
  y: number
}

function normalizePrivatePreviewPosition(position?: Partial<PrivatePreviewPosition> | null): PrivatePreviewPosition {
  return {
    x: position && Number.isFinite(position.x) ? Number(position.x) : 0,
    y: position && Number.isFinite(position.y) ? Number(position.y) : 0,
  }
}

function createPlaylistTab(
  name: string,
  items: PlaylistItem[] = [],
  saveTarget: SavePlaylistTarget | null = null,
  color = 'black',
): PlaylistTabState {
  const cryptoValue =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

  return {
    id: `playlist-${cryptoValue}`,
    name,
    items,
    saveTarget,
    color,
  }
}

function normalizeSavePlaylistTarget(target?: Partial<SavePlaylistTarget> | null): SavePlaylistTarget | null {
  if (
    !target ||
    typeof target.playlistName !== 'string' ||
    typeof target.packagePath !== 'string' ||
    typeof target.includeAudioFiles !== 'boolean'
  ) {
    return null
  }

  const playlistName = target.playlistName.trim()
  const packagePath = target.packagePath.trim()

  if (!playlistName || !packagePath) {
    return null
  }

  return {
    playlistName,
    packagePath,
    includeAudioFiles: target.includeAudioFiles,
  }
}

function normalizePersistedPlaylistFiles(sessionItems: unknown): PersistedPlaylistFileState[] {
  return Array.isArray(sessionItems)
    ? sessionItems.flatMap((item) =>
        item &&
        typeof item === 'object' &&
        typeof item.path === 'string' &&
        typeof item.name === 'string' &&
        typeof item.size === 'number' &&
        Number.isFinite(item.size) &&
        typeof item.lastModified === 'number' &&
        Number.isFinite(item.lastModified)
          ? [
              {
                path: item.path,
                name: item.name,
                size: item.size,
                lastModified: item.lastModified,
              },
            ]
          : [],
      )
    : []
}

function normalizePersistedNotesByItemKey(
  notesByItemKey: unknown,
  legacyNotesByStorageKey?: unknown,
): Record<string, string> {
  const rawNotes =
    notesByItemKey && typeof notesByItemKey === 'object'
      ? notesByItemKey
      : legacyNotesByStorageKey && typeof legacyNotesByStorageKey === 'object'
        ? legacyNotesByStorageKey
        : null

  return rawNotes && typeof rawNotes === 'object'
    ? Object.fromEntries(
        Object.entries(rawNotes).filter(
          (entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string',
        ),
      )
    : {}
}

function serializePlaylistItemsForPersistence(playlistItems: PlaylistItem[]): PersistedPlaylistFileState[] {
  return playlistItems.flatMap((item) =>
    item.filePath
      ? [
          {
            path: item.filePath,
            name: item.name,
            size: Number(item.storageKey.split('::')[1] ?? 0),
            lastModified: Number(item.storageKey.split('::')[2] ?? 0),
          },
        ]
      : [],
  )
}

function serializePlaylistOrderForPersistence(playlistItems: PlaylistItem[]) {
  return playlistItems.map(getPlaylistItemPersistKey)
}

function serializePlaylistNotesForPersistence(playlistItems: PlaylistItem[]) {
  return Object.fromEntries(
    playlistItems
      .map((item) => [getPlaylistItemPersistKey(item), item.notes.trim()] as const)
      .filter((entry) => entry[1].length > 0),
  )
}

function createPersistedPlaylistTabSnapshot(tab: PlaylistTabState): PersistedPlaylistTabState {
  return {
    id: tab.id,
    name: tab.name.trim() || DEFAULT_PLAYLIST_TAB_NAME,
    color: tab.color,
    saveTarget: normalizeSavePlaylistTarget(tab.saveTarget),
    sessionItems: serializePlaylistItemsForPersistence(tab.items),
    playlistOrder: serializePlaylistOrderForPersistence(tab.items),
    notesByItemKey: serializePlaylistNotesForPersistence(tab.items),
  }
}

function getNextPlaylistTabName(tabs: PlaylistTabState[]) {
  return `Playlist ${tabs.length + 1}`
}

const emptyTrack = (trackId: TrackId): TrackState => ({
  trackId,
  loadedItem: null,
  loadVersion: 0,
  isPlaying: false,
  isPaused: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  previewBrightness: null,
  previewContrast: null,
  previewCropEnabled: false,
  previewCropX: null,
  previewCropY: null,
  previewCropTop: null,
  previewCropRight: null,
  previewCropBottom: null,
  previewCropLeft: null,
  previewRotation: null,
  previewTextEnabled: false,
  previewText: '',
  previewTextX: null,
  previewTextY: null,
  previewTextWidth: null,
  previewTextHeight: null,
  previewTextFont: null,
  previewTextFontSize: null,
  previewTextAlign: null,
  previewTextBold: false,
  previewTextItalic: false,
  previewTextUnderline: false,
  previewTextColor: null,
  previewTextBackgroundColor: null,
  previewTextOpacity: null,
  playbackRate: 1,
  repeatEnabled: false,
  endAction: 'none',
  imageDisplayDuration: 5,
  imageTransition: 'none',
  error: null,
})

function revokePlaylistObjectUrls(items: PlaylistItem[], protectedObjectUrls = new Set<string>()) {
  for (const item of items) {
    if (item.objectUrl.startsWith('blob:') && !protectedObjectUrls.has(item.objectUrl)) {
      URL.revokeObjectURL(item.objectUrl)
    }
  }
}

function getPlaylistItemPersistKey(item: Pick<PlaylistItem, 'filePath' | 'storageKey'>) {
  return typeof item.filePath === 'string' && item.filePath.trim().length > 0 ? item.filePath : item.storageKey
}

function getPlaylistItemMatchKeys(item: Pick<PlaylistItem, 'filePath' | 'storageKey'>) {
  const keys = [getPlaylistItemPersistKey(item)]

  if (item.storageKey && !keys.includes(item.storageKey)) {
    keys.push(item.storageKey)
  }

  return keys
}

function stripSortableExtension(name: string) {
  return name.replace(/\.(mp3|wav|mp4|m4v|mov|webm|avi|mkv|mpeg|jpg|jpeg|png|gif|webp|bmp|svg)$/i, '')
}

function comparePlaylistItemsAlphabetically(left: PlaylistItem, right: PlaylistItem) {
  const byName = stripSortableExtension(left.name).localeCompare(stripSortableExtension(right.name), 'pt-BR', {
    sensitivity: 'base',
  })

  if (byName !== 0) {
    return byName
  }

  return left.insertionOrder - right.insertionOrder
}

function assignInsertionOrderFromSequence(items: PlaylistItem[]) {
  return items.map((item, index) => ({
    ...item,
    insertionOrder: index,
  }))
}

function createDefaultPersistedSoundEffectButtons(): PersistedSoundEffectButton[] {
  return Array.from({ length: EFFECT_BUTTON_COUNT }, (_unused, index) => ({
    id: `effect-${index + 1}`,
    name: `Card ${index + 1} Vazio`,
    volume: 1,
    repeatAlways: false,
    outputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
    filePath: null,
    fileName: null,
    size: null,
    lastModified: null,
  }))
}

function createDefaultSoundEffectButtons(): SoundEffectButton[] {
  return createDefaultPersistedSoundEffectButtons().map((button) => ({
    id: button.id,
    name: button.name,
    volume: button.volume,
    repeatAlways: button.repeatAlways,
    outputDeviceId: button.outputDeviceId,
    audioFile: null,
  }))
}

function getDefaultSoundEffectButtonName(buttonId: string) {
  return createDefaultPersistedSoundEffectButtons().find((button) => button.id === buttonId)?.name ?? ''
}

function normalizePersistedSoundEffectButton(
  button: Partial<PersistedSoundEffectButton> | undefined,
  index: number,
): PersistedSoundEffectButton {
  const fallback = createDefaultPersistedSoundEffectButtons()[index] ?? {
    id: `effect-${index + 1}`,
    name: `Card ${index + 1} Vazio`,
    volume: 1,
    repeatAlways: false,
    outputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
    filePath: null,
    fileName: null,
    size: null,
    lastModified: null,
  }

  return {
    id: typeof button?.id === 'string' && button.id.trim().length > 0 ? button.id : fallback.id,
    name: typeof button?.name === 'string' && button.name.trim().length > 0 ? button.name.trim() : fallback.name,
    volume: clampVolume(typeof button?.volume === 'number' ? button.volume : fallback.volume),
    repeatAlways: typeof button?.repeatAlways === 'boolean' ? button.repeatAlways : fallback.repeatAlways,
    outputDeviceId: normalizeAudioOutputDeviceId(button?.outputDeviceId ?? fallback.outputDeviceId),
    filePath: typeof button?.filePath === 'string' && button.filePath.trim().length > 0 ? button.filePath : null,
    fileName: typeof button?.fileName === 'string' && button.fileName.trim().length > 0 ? button.fileName : null,
    size: typeof button?.size === 'number' && Number.isFinite(button.size) ? button.size : null,
    lastModified:
      typeof button?.lastModified === 'number' && Number.isFinite(button.lastModified) ? button.lastModified : null,
  }
}

function normalizePersistedEffectsState(state?: Partial<PersistedEffectsState>): PersistedEffectsState {
  const fallbackButtons = createDefaultPersistedSoundEffectButtons()
  const normalizedButtons = fallbackButtons.map((_unusedButton, index) =>
    normalizePersistedSoundEffectButton(
      Array.isArray(state?.buttons) ? (state?.buttons[index] as Partial<PersistedSoundEffectButton> | undefined) : undefined,
      index,
    ),
  )

  return {
    enabled: Boolean(state?.enabled),
    volume: clampVolume(typeof state?.volume === 'number' ? state.volume : DEFAULT_EFFECTS_VOLUME),
    defaultOutputDeviceId: normalizeAudioOutputDeviceId(state?.defaultOutputDeviceId),
    alternativeDefaultOutputDeviceId: normalizeAudioOutputDeviceId(state?.alternativeDefaultOutputDeviceId),
    unavailableEffectOutputBehavior: normalizeUnavailableEffectOutputBehavior(state?.unavailableEffectOutputBehavior),
    allowDirectOutputSwitchWhilePlaying:
      typeof state?.allowDirectOutputSwitchWhilePlaying === 'boolean'
        ? state.allowDirectOutputSwitchWhilePlaying
        : DEFAULT_ALLOW_DIRECT_OUTPUT_SWITCH_WHILE_PLAYING,
    buttons: normalizedButtons.map((button, index) => {
      const fallbackButton = fallbackButtons[index]
      const isLegacyEmptyCardName = button.filePath === null && button.name === `Efeito ${index + 1}`

      return {
        ...fallbackButton,
        ...button,
        name: isLegacyEmptyCardName ? fallbackButton.name : button.name,
      }
    }),
  }
}

function buildSoundEffectButton(button: PersistedSoundEffectButton, audioFile: DesktopAudioFile | null): SoundEffectButton {
  return {
    id: button.id,
    name: button.name,
    volume: clampVolume(button.volume),
    repeatAlways: button.repeatAlways,
    outputDeviceId: normalizeAudioOutputDeviceId(button.outputDeviceId),
    audioFile,
  }
}

function normalizeTrackEndAction(action: unknown): TrackEndAction {
  return action === 'next-on-a' || action === 'next-on-b' ? 'next-on-b' : action === 'playlist' ? 'playlist' : 'none'
}

function normalizeImageTransition(transition: unknown): ImageTransition {
  return transition === 'fade' ? 'fade' : 'none'
}

function normalizePlaybackRate(value: unknown): PlaybackRate {
  return value === 0.5 || value === 2 || value === 4 ? value : 1
}

function normalizeTrackBDisplayMode(value: unknown): TrackBDisplayMode {
  return value === 'video' || value === 'image' || value === 'dmx' ? value : 'audio'
}

function normalizeUnavailableEffectOutputBehavior(value: unknown): UnavailableEffectOutputBehavior {
  return value === 'fallbackToDefault' || value === 'blockAndWarn' ? value : DEFAULT_UNAVAILABLE_EFFECT_OUTPUT_BEHAVIOR
}

function normalizeUnavailableMainTrackOutputBehavior(value: unknown): UnavailableEffectOutputBehavior {
  return value === 'fallbackToDefault' || value === 'blockAndWarn' ? value : DEFAULT_UNAVAILABLE_EFFECT_OUTPUT_BEHAVIOR
}

function isVideoPlaylistItem(item: Pick<PlaylistItem, 'extension'> | null | undefined) {
  return Boolean(item && VIDEO_EXTENSIONS.has(item.extension.toUpperCase()))
}

function isImagePlaylistItem(item: Pick<PlaylistItem, 'extension'> | null | undefined) {
  return Boolean(item && IMAGE_EXTENSIONS.has(item.extension.toUpperCase()))
}

function isVisualPlaylistItem(item: Pick<PlaylistItem, 'extension'> | null | undefined) {
  return isVideoPlaylistItem(item) || isImagePlaylistItem(item)
}

function isSoundEffectAudioPlaylistItem(item: Pick<PlaylistItem, 'extension'> | null | undefined) {
  return Boolean(item && SOUND_EFFECT_AUDIO_EXTENSIONS.has(item.extension.toUpperCase()))
}

function getDesktopFileExtension(fileName: string) {
  return fileName.split('.').at(-1)?.toUpperCase() ?? ''
}

function getFolderImportMediaKind(file: Pick<DesktopAudioFile, 'name'> | Pick<File, 'name'>): FolderImportMediaKind {
  const extension = getDesktopFileExtension(file.name)

  if (IMAGE_EXTENSIONS.has(extension)) {
    return 'image'
  }

  if (VIDEO_EXTENSIONS.has(extension)) {
    return 'video'
  }

  return 'audio'
}

function countFolderImportMediaKinds(files: Array<Pick<DesktopAudioFile, 'name'> | Pick<File, 'name'>>) {
  const counts: Record<FolderImportMediaKind, number> = {
    audio: 0,
    video: 0,
    image: 0,
  }

  for (const file of files) {
    counts[getFolderImportMediaKind(file)] += 1
  }

  return counts
}

function getDesktopFolderName(files: Array<Pick<DesktopAudioFile, 'path'>>, fallback: string) {
  const firstPath = files[0]?.path?.trim() ?? ''

  return (
    firstPath
      .split(/[/\\]/)
      .filter(Boolean)
      .at(-2) ?? fallback
  )
}

function formatFoundCount(count: number) {
  return count === 1 ? '1 encontrado' : `${count} encontrados`
}

function normalizePersistedTrackState(track?: Partial<PersistedTrackState>): PersistedTrackState {
  return {
    fileKey: typeof track?.fileKey === 'string' ? track.fileKey : null,
    volume: clampVolume(typeof track?.volume === 'number' ? track.volume : 0.8),
    playbackRate: normalizePlaybackRate(track?.playbackRate),
    repeatEnabled: Boolean(track?.repeatEnabled),
    endAction: normalizeTrackEndAction(track?.endAction),
    imageTransition: normalizeImageTransition(track?.imageTransition),
    previewBrightness: typeof track?.previewBrightness === 'number' ? clampPreviewVisualAdjustment(track.previewBrightness) : null,
    previewContrast: typeof track?.previewContrast === 'number' ? clampPreviewVisualAdjustment(track.previewContrast) : null,
    previewCropEnabled: Boolean(track?.previewCropEnabled),
    previewCropX: typeof track?.previewCropX === 'number' ? clampPreviewCropAxis(track.previewCropX) : null,
    previewCropY: typeof track?.previewCropY === 'number' ? clampPreviewCropAxis(track.previewCropY) : null,
    previewCropTop: typeof track?.previewCropTop === 'number' ? clampPreviewCropAxis(track.previewCropTop) : null,
    previewCropRight: typeof track?.previewCropRight === 'number' ? clampPreviewCropAxis(track.previewCropRight) : null,
    previewCropBottom: typeof track?.previewCropBottom === 'number' ? clampPreviewCropAxis(track.previewCropBottom) : null,
    previewCropLeft: typeof track?.previewCropLeft === 'number' ? clampPreviewCropAxis(track.previewCropLeft) : null,
    previewRotation: typeof track?.previewRotation === 'number' && Number.isFinite(track.previewRotation) ? track.previewRotation : null,
    previewTextEnabled: Boolean(track?.previewTextEnabled),
    previewText: typeof track?.previewText === 'string' ? track.previewText : '',
    previewTextX: typeof track?.previewTextX === 'number' && Number.isFinite(track.previewTextX) ? track.previewTextX : null,
    previewTextY: typeof track?.previewTextY === 'number' && Number.isFinite(track.previewTextY) ? track.previewTextY : null,
    previewTextWidth:
      typeof track?.previewTextWidth === 'number' && Number.isFinite(track.previewTextWidth) ? track.previewTextWidth : null,
    previewTextHeight:
      typeof track?.previewTextHeight === 'number' && Number.isFinite(track.previewTextHeight) ? track.previewTextHeight : null,
    previewTextFont: normalizePreviewTextFont(track?.previewTextFont ?? undefined),
    previewTextFontSize: typeof track?.previewTextFontSize === 'number' ? clampPreviewTextSize(track.previewTextFontSize) : null,
    previewTextAlign: normalizePreviewTextAlign(track?.previewTextAlign ?? undefined),
    previewTextBold: Boolean(track?.previewTextBold),
    previewTextItalic: Boolean(track?.previewTextItalic),
    previewTextUnderline: Boolean(track?.previewTextUnderline),
    previewTextColor: normalizePreviewTextColor(track?.previewTextColor ?? undefined),
    previewTextBackgroundColor: normalizePreviewTextColor(track?.previewTextBackgroundColor ?? undefined),
    previewTextOpacity: typeof track?.previewTextOpacity === 'number' ? clampPreviewTextOpacity(track.previewTextOpacity) : null,
  }
}

function createPersistedTrackStateFromTrack(track: TrackState): PersistedTrackState {
  return normalizePersistedTrackState({
    fileKey: track.loadedItem ? getPlaylistItemPersistKey(track.loadedItem) : null,
    volume: track.volume,
    playbackRate: track.playbackRate,
    repeatEnabled: track.repeatEnabled,
    endAction: track.endAction,
    imageTransition: track.imageTransition,
    previewBrightness: track.previewBrightness,
    previewContrast: track.previewContrast,
    previewCropEnabled: track.previewCropEnabled,
    previewCropX: track.previewCropX,
    previewCropY: track.previewCropY,
    previewCropTop: track.previewCropTop,
    previewCropRight: track.previewCropRight,
    previewCropBottom: track.previewCropBottom,
    previewCropLeft: track.previewCropLeft,
    previewRotation: track.previewRotation,
    previewTextEnabled: track.previewTextEnabled,
    previewText: track.previewText,
    previewTextX: track.previewTextX,
    previewTextY: track.previewTextY,
    previewTextWidth: track.previewTextWidth,
    previewTextHeight: track.previewTextHeight,
    previewTextFont: track.previewTextFont,
    previewTextFontSize: track.previewTextFontSize,
    previewTextAlign: track.previewTextAlign,
    previewTextBold: track.previewTextBold,
    previewTextItalic: track.previewTextItalic,
    previewTextUnderline: track.previewTextUnderline,
    previewTextColor: track.previewTextColor,
    previewTextBackgroundColor: track.previewTextBackgroundColor,
    previewTextOpacity: track.previewTextOpacity,
  })
}

function createEmptyPersistedTrackState(): PersistedTrackState {
  return createPersistedTrackStateFromTrack(emptyTrack('A'))
}

function getPersistedPlayerStateCandidate(state: unknown): Partial<PersistedPlayerState> | null {
  return state && typeof state === 'object' ? (state as Partial<PersistedPlayerState>) : null
}

function normalizePersistedPlayerState(state?: Partial<PersistedPlayerState> | null): PersistedPlayerState | null {
  const hasLegacyPlaylistOrder = Array.isArray(state?.playlistOrder)
  const hasPersistedTabs = Array.isArray(state?.playlistTabs)

  if (
    (state?.version !== 1 &&
      state?.version !== 2 &&
      state?.version !== 3 &&
      state?.version !== 4 &&
      state?.version !== 5 &&
      state?.version !== 6 &&
      state?.version !== 7 &&
      state?.version !== 8 &&
      state?.version !== 9 &&
      state?.version !== 10 &&
      state?.version !== PLAYER_STATE_VERSION) ||
    (!hasLegacyPlaylistOrder && !hasPersistedTabs)
  ) {
    return null
  }

  const sessionItems = normalizePersistedPlaylistFiles(state.sessionItems)
  const playlistOrder = Array.isArray(state.playlistOrder)
    ? state.playlistOrder.filter((itemKey): itemKey is string => typeof itemKey === 'string')
    : []

  const legacyNotesByStorageKey = (state as Partial<{ notesByStorageKey: Record<string, string> }>).notesByStorageKey
  const notesByItemKey = normalizePersistedNotesByItemKey(state.notesByItemKey, legacyNotesByStorageKey)
  const normalizedPersistedTabs = Array.isArray(state.playlistTabs)
    ? state.playlistTabs.flatMap((tab, index) => {
        if (!tab || typeof tab !== 'object') {
          return []
        }

        const tabName =
          typeof tab.name === 'string' && tab.name.trim().length > 0 ? tab.name.trim() : `Playlist ${index + 1}`
        const tabColor = typeof tab.color === 'string' && tab.color.trim().length > 0 ? tab.color : 'black'
        const tabId =
          typeof tab.id === 'string' && tab.id.trim().length > 0 ? tab.id.trim() : `playlist-restored-${index + 1}`

        return [
          {
            id: tabId,
            name: tabName,
            color: tabColor,
            saveTarget: normalizeSavePlaylistTarget(tab.saveTarget),
            sessionItems: normalizePersistedPlaylistFiles(tab.sessionItems),
            playlistOrder: Array.isArray(tab.playlistOrder)
              ? tab.playlistOrder.filter((itemKey) => typeof itemKey === 'string')
              : [],
            notesByItemKey: normalizePersistedNotesByItemKey(tab.notesByItemKey),
          },
        ]
      })
    : []
  const playlistTabs =
    normalizedPersistedTabs.length > 0
      ? normalizedPersistedTabs
      : [
          {
            id: 'playlist-restored-default',
            name: DEFAULT_PLAYLIST_TAB_NAME,
            color: 'black',
            saveTarget: null,
            sessionItems,
            playlistOrder,
            notesByItemKey,
          },
        ]
  const activePlaylistId =
    typeof state.activePlaylistId === 'string' && playlistTabs.some((tab) => tab.id === state.activePlaylistId)
      ? state.activePlaylistId
      : playlistTabs[0]?.id ?? 'playlist-restored-default'
  const activePlaylist = playlistTabs.find((tab) => tab.id === activePlaylistId) ?? playlistTabs[0]

  return {
    version: PLAYER_STATE_VERSION,
    sessionItems: activePlaylist?.sessionItems ?? sessionItems,
    playlistOrder: activePlaylist?.playlistOrder ?? playlistOrder,
    notesByItemKey: activePlaylist?.notesByItemKey ?? notesByItemKey,
    playlistTabs,
    activePlaylistId,
    tracks: {
      A: normalizePersistedTrackState(state.tracks?.A),
      B: normalizePersistedTrackState(state.tracks?.B),
    },
    crossfadeSeconds: clampCrossfadeSeconds(
      typeof state.crossfadeSeconds === 'number' ? state.crossfadeSeconds : DEFAULT_CROSSFADE_SECONDS,
    ),
    microphoneModeTargetVolumePercent: clampMicrophoneModeTargetVolumePercent(
      typeof state.microphoneModeTargetVolumePercent === 'number'
        ? state.microphoneModeTargetVolumePercent
        : DEFAULT_MICROPHONE_MODE_TARGET_VOLUME_PERCENT,
    ),
    microphoneModeFadeSeconds: clampMicrophoneModeFadeSeconds(
      typeof state.microphoneModeFadeSeconds === 'number'
        ? state.microphoneModeFadeSeconds
        : DEFAULT_MICROPHONE_MODE_FADE_SECONDS,
    ),
    effects: normalizePersistedEffectsState(state.effects),
    trackBDisplayMode: normalizeTrackBDisplayMode(state.trackBDisplayMode),
    isRecordingPanelVisible: typeof state.isRecordingPanelVisible === 'boolean' ? state.isRecordingPanelVisible : false,
    trackAOutputDeviceId: normalizeAudioOutputDeviceId(state.trackAOutputDeviceId),
    trackBOutputDeviceId: normalizeAudioOutputDeviceId(state.trackBOutputDeviceId),
    privatePreviewOutputDeviceId: normalizeAudioOutputDeviceId(state.privatePreviewOutputDeviceId),
    privatePreviewPosition: normalizePrivatePreviewPosition(state.privatePreviewPosition),
    mouseWheelFadersEnabled:
      typeof state.mouseWheelFadersEnabled === 'boolean'
        ? state.mouseWheelFadersEnabled
        : DEFAULT_MOUSE_WHEEL_FADERS_ENABLED,
    mouseWheelFaderSensitivity: normalizeFaderWheelSensitivity(state.mouseWheelFaderSensitivity),
    faderMiddleClickAction: normalizeFaderMiddleClickAction(state.faderMiddleClickAction),
    faderMiddleClickFadeSeconds: normalizeFaderMiddleClickFadeSeconds(state.faderMiddleClickFadeSeconds),
    unavailableMainTrackOutputBehavior: normalizeUnavailableMainTrackOutputBehavior(state.unavailableMainTrackOutputBehavior),
    customShortcuts: normalizeShortcutBindings(state.customShortcuts),
    midiSettings: normalizeMidiSettings(state.midiSettings),
    lumikit: normalizePersistedLumikitState(state.lumikit),
    lockPassword: typeof state.lockPassword === 'string' ? state.lockPassword : '',
    startupProjectorBlackoutEnabled:
      typeof state.startupProjectorBlackoutEnabled === 'boolean' ? state.startupProjectorBlackoutEnabled : true,
    interfaceZoomPercent: normalizeInterfaceZoomPercent(state.interfaceZoomPercent),
  }
}

async function readPersistedPlayerState(): Promise<PersistedPlayerState | null> {
  return normalizePersistedPlayerState(getPersistedPlayerStateCandidate(await window.playerDesktop.readPlayerState()))
}

function writePersistedPlayerState(state: PersistedPlayerState) {
  void window.playerDesktop.writePlayerState(state)
}

function orderPlaylistItemsWithState(items: PlaylistItem[], persistedState: PersistedPlayerState | null) {
  if (!persistedState) {
    return items
  }

  const usedItemIds = new Set<string>()
  const orderedItems: PlaylistItem[] = []

  for (const itemKey of persistedState.playlistOrder) {
    const item = items.find((candidate) => {
      if (usedItemIds.has(candidate.id)) {
        return false
      }

      return getPlaylistItemMatchKeys(candidate).includes(itemKey)
    })

    if (!item) {
      continue
    }

    usedItemIds.add(item.id)
    orderedItems.push(item)
  }

  return [...orderedItems, ...items.filter((item) => !usedItemIds.has(item.id))]
}

function applyPersistedNotesToItems(items: PlaylistItem[], persistedState: PersistedPlayerState | null) {
  if (!persistedState) {
    return items
  }

  return items.map((item) => ({
    ...item,
    notes:
      getPlaylistItemMatchKeys(item)
        .map((itemKey) => persistedState.notesByItemKey[itemKey])
        .find((notes) => typeof notes === 'string') ?? item.notes,
  }))
}

function createTracksFromPersistedState(items: PlaylistItem[], persistedState: PersistedPlayerState) {
  const nextTracks = {
    A: emptyTrack('A'),
    B: emptyTrack('B'),
  }

  for (const trackId of ['A', 'B'] as const) {
    const persistedTrack = persistedState.tracks[trackId]
    const persistedFileKey = persistedTrack.fileKey
    const loadedItem = persistedFileKey
      ? items.find((item) => getPlaylistItemMatchKeys(item).includes(persistedFileKey)) ?? null
      : null

    nextTracks[trackId] = {
      ...emptyTrack(trackId),
      volume: persistedTrack.volume,
      playbackRate: persistedTrack.playbackRate,
      repeatEnabled: persistedTrack.repeatEnabled,
      endAction: persistedTrack.endAction,
      imageTransition: persistedTrack.imageTransition,
      previewBrightness: persistedTrack.previewBrightness,
      previewContrast: persistedTrack.previewContrast,
      previewCropEnabled: persistedTrack.previewCropEnabled,
      previewCropX: persistedTrack.previewCropX,
      previewCropY: persistedTrack.previewCropY,
      previewCropTop: persistedTrack.previewCropTop,
      previewCropRight: persistedTrack.previewCropRight,
      previewCropBottom: persistedTrack.previewCropBottom,
      previewCropLeft: persistedTrack.previewCropLeft,
      previewRotation: persistedTrack.previewRotation,
      previewTextEnabled: persistedTrack.previewTextEnabled,
      previewText: persistedTrack.previewText,
      previewTextX: persistedTrack.previewTextX,
      previewTextY: persistedTrack.previewTextY,
      previewTextWidth: persistedTrack.previewTextWidth,
      previewTextHeight: persistedTrack.previewTextHeight,
      previewTextFont: persistedTrack.previewTextFont,
      previewTextFontSize: persistedTrack.previewTextFontSize,
      previewTextAlign: persistedTrack.previewTextAlign,
      previewTextBold: persistedTrack.previewTextBold,
      previewTextItalic: persistedTrack.previewTextItalic,
      previewTextUnderline: persistedTrack.previewTextUnderline,
      previewTextColor: persistedTrack.previewTextColor,
      previewTextBackgroundColor: persistedTrack.previewTextBackgroundColor,
      previewTextOpacity: persistedTrack.previewTextOpacity,
      loadedItem,
      duration: loadedItem?.duration ?? 0,
    }
  }

  return nextTracks
}

function createPersistedPlayerStateSnapshot(
  playlistTabs: PlaylistTabState[],
  activePlaylistId: string,
  tracks: Record<TrackId, PersistedTrackState>,
  crossfadeSeconds: number,
  effects: PersistedEffectsState,
  trackBDisplayMode: TrackBDisplayMode,
  isRecordingPanelVisible: boolean,
  mainTrackOutputs: {
    trackAOutputDeviceId: string
    trackBOutputDeviceId: string
    privatePreviewOutputDeviceId: string
    privatePreviewPosition: PrivatePreviewPosition
  },
  customShortcuts: ShortcutBinding[],
  midiSettings: MidiSettings,
  mouseWheelFaderSettings: {
    enabled: boolean
    sensitivity: FaderWheelSensitivity
    middleClickAction: FaderMiddleClickAction
    middleClickFadeSeconds: number
  },
  lumikit: PersistedLumikitState,
  lockPassword: string,
  startupProjectorBlackoutEnabled: boolean,
  interfaceZoomPercent: InterfaceZoomPercent,
  microphoneModeTargetVolumePercent = DEFAULT_MICROPHONE_MODE_TARGET_VOLUME_PERCENT,
  microphoneModeFadeSeconds = DEFAULT_MICROPHONE_MODE_FADE_SECONDS,
): PersistedPlayerState {
  const activePlaylist =
    playlistTabs.find((tab) => tab.id === activePlaylistId) ??
    playlistTabs[0] ??
    createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)
  const persistedPlaylistTabs = playlistTabs.length > 0 ? playlistTabs.map(createPersistedPlaylistTabSnapshot) : [createPersistedPlaylistTabSnapshot(activePlaylist)]
  const activePersistedPlaylist =
    persistedPlaylistTabs.find((tab) => tab.id === activePlaylist.id) ?? createPersistedPlaylistTabSnapshot(activePlaylist)

  return {
    version: PLAYER_STATE_VERSION,
    sessionItems: activePersistedPlaylist.sessionItems,
    playlistOrder: activePersistedPlaylist.playlistOrder,
    notesByItemKey: activePersistedPlaylist.notesByItemKey,
    playlistTabs: persistedPlaylistTabs,
    activePlaylistId: activePlaylist.id,
    tracks: {
      A: normalizePersistedTrackState(tracks.A),
      B: normalizePersistedTrackState(tracks.B),
    },
    crossfadeSeconds: clampCrossfadeSeconds(crossfadeSeconds),
    microphoneModeTargetVolumePercent: clampMicrophoneModeTargetVolumePercent(microphoneModeTargetVolumePercent),
    microphoneModeFadeSeconds: clampMicrophoneModeFadeSeconds(microphoneModeFadeSeconds),
    effects: {
      enabled: effects.enabled,
      volume: clampVolume(effects.volume),
      defaultOutputDeviceId: normalizeAudioOutputDeviceId(effects.defaultOutputDeviceId),
      alternativeDefaultOutputDeviceId: normalizeAudioOutputDeviceId(effects.alternativeDefaultOutputDeviceId),
      unavailableEffectOutputBehavior: normalizeUnavailableEffectOutputBehavior(effects.unavailableEffectOutputBehavior),
      allowDirectOutputSwitchWhilePlaying: effects.allowDirectOutputSwitchWhilePlaying,
      buttons: effects.buttons.map((button, index) =>
        normalizePersistedSoundEffectButton(
          {
            ...button,
            name: button.name,
          },
          index,
        ),
      ),
    },
    trackBDisplayMode,
    isRecordingPanelVisible,
    trackAOutputDeviceId: normalizeAudioOutputDeviceId(mainTrackOutputs.trackAOutputDeviceId),
    trackBOutputDeviceId: normalizeAudioOutputDeviceId(mainTrackOutputs.trackBOutputDeviceId),
    privatePreviewOutputDeviceId: normalizeAudioOutputDeviceId(mainTrackOutputs.privatePreviewOutputDeviceId),
    privatePreviewPosition: normalizePrivatePreviewPosition(mainTrackOutputs.privatePreviewPosition),
    mouseWheelFadersEnabled: mouseWheelFaderSettings.enabled,
    mouseWheelFaderSensitivity: normalizeFaderWheelSensitivity(mouseWheelFaderSettings.sensitivity),
    faderMiddleClickAction: normalizeFaderMiddleClickAction(mouseWheelFaderSettings.middleClickAction),
    faderMiddleClickFadeSeconds: normalizeFaderMiddleClickFadeSeconds(mouseWheelFaderSettings.middleClickFadeSeconds),
    unavailableMainTrackOutputBehavior: normalizeUnavailableEffectOutputBehavior(effects.unavailableEffectOutputBehavior),
    customShortcuts: normalizeShortcutBindings(customShortcuts),
    midiSettings: normalizeMidiSettings(midiSettings),
    lumikit: normalizePersistedLumikitState(lumikit),
    lockPassword: typeof lockPassword === 'string' ? lockPassword : '',
    startupProjectorBlackoutEnabled,
    interfaceZoomPercent: normalizeInterfaceZoomPercent(interfaceZoomPercent),
  }
}

function createFactoryPersistedPlayerState(): PersistedPlayerState {
  const defaultPlaylistTab = createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)

  return createPersistedPlayerStateSnapshot(
    [defaultPlaylistTab],
    defaultPlaylistTab.id,
    {
      A: createEmptyPersistedTrackState(),
      B: createEmptyPersistedTrackState(),
    },
    DEFAULT_CROSSFADE_SECONDS,
    normalizePersistedEffectsState(),
    'audio',
    false,
    {
      trackAOutputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
      trackBOutputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
      privatePreviewOutputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
      privatePreviewPosition: { x: 0, y: 0 },
    },
    getDefaultShortcutBindings(),
    normalizeMidiSettings(DEFAULT_MIDI_SETTINGS),
    {
      enabled: DEFAULT_MOUSE_WHEEL_FADERS_ENABLED,
      sensitivity: DEFAULT_FADER_WHEEL_SENSITIVITY,
      middleClickAction: DEFAULT_FADER_MIDDLE_CLICK_ACTION,
      middleClickFadeSeconds: DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS,
    },
    normalizePersistedLumikitState(),
    '',
    true,
    DEFAULT_INTERFACE_ZOOM_PERCENT,
    DEFAULT_MICROPHONE_MODE_TARGET_VOLUME_PERCENT,
  )
}

function createTracksFromImportedPlaylist(
  items: PlaylistItem[],
  importedTracks: Record<TrackId, ExportPlaylistTrackState>,
) {
  const itemById = new Map(items.map((item) => [item.id, item]))

  return {
    A: {
      ...emptyTrack('A'),
      volume: clampVolume(importedTracks.A.volume),
      playbackRate: importedTracks.A.playbackRate,
      repeatEnabled: importedTracks.A.repeatEnabled,
      endAction: importedTracks.A.endAction,
      loadedItem: importedTracks.A.loadedItemId ? itemById.get(importedTracks.A.loadedItemId) ?? null : null,
      duration: importedTracks.A.loadedItemId ? itemById.get(importedTracks.A.loadedItemId)?.duration ?? 0 : 0,
    },
    B: {
      ...emptyTrack('B'),
      volume: clampVolume(importedTracks.B.volume),
      playbackRate: importedTracks.B.playbackRate,
      repeatEnabled: importedTracks.B.repeatEnabled,
      endAction: importedTracks.B.endAction,
      loadedItem: importedTracks.B.loadedItemId ? itemById.get(importedTracks.B.loadedItemId) ?? null : null,
      duration: importedTracks.B.loadedItemId ? itemById.get(importedTracks.B.loadedItemId)?.duration ?? 0 : 0,
    },
  }
}

function getPlaylistItemIndex(items: PlaylistItem[], loadedItem: PlaylistItem | null) {
  if (!loadedItem) {
    return -1
  }

  return items.findIndex((item) => item.id === loadedItem.id)
}

interface TrackBAudioRedirectPromptState {
  itemId: string
  itemName: string
  playlistId?: string
}

interface VisualMediaRedirectPromptState {
  itemId: string
  itemName: string
  target: 'video' | 'image'
  source: 'audio-track' | 'video-player' | 'image-player'
  playlistId?: string
}

interface ProjectionReplacePromptState {
  source: 'video' | 'image'
}

async function restorePlaylistItemsFromPersistedState(persistedState: PersistedPlayerState) {
  if (persistedState.sessionItems.length === 0) {
    return []
  }

  const restorableFiles: RestorableAudioFile[] = persistedState.sessionItems.map((item) => ({
    path: item.path,
    name: item.name,
    size: item.size,
    lastModified: item.lastModified,
  }))
  const restoredFiles = await window.playerDesktop.restoreAudioFiles(restorableFiles)
  const nextItems = await createPlaylistItemsFromDesktopFiles(restoredFiles)

  return assignInsertionOrderFromSequence(
    orderPlaylistItemsWithState(applyPersistedNotesToItems(nextItems, persistedState), persistedState),
  )
}

async function restorePlaylistItemsFromPersistedTab(persistedTab: PersistedPlaylistTabState) {
  return restorePlaylistItemsFromPersistedState({
    ...createFactoryPersistedPlayerState(),
    sessionItems: persistedTab.sessionItems,
    playlistOrder: persistedTab.playlistOrder,
    notesByItemKey: persistedTab.notesByItemKey,
    playlistTabs: [persistedTab],
    activePlaylistId: persistedTab.id,
  })
}

async function restorePlaylistTabsFromPersistedState(
  persistedState: PersistedPlayerState,
  onTabRestored?: (completedCount: number, totalCount: number, restoredTabName: string, pendingTabNames: string[]) => void,
) {
  const pendingTabNames = new Set(persistedState.playlistTabs.map((tab) => tab.name))
  let completedCount = 0
  const restoredTabs = await Promise.all(
    persistedState.playlistTabs.map(async (persistedTab) => {
      const restoredTab = {
        id: persistedTab.id,
        name: persistedTab.name,
        color: persistedTab.color,
        saveTarget: normalizeSavePlaylistTarget(persistedTab.saveTarget),
        items: await restorePlaylistItemsFromPersistedTab(persistedTab),
      }

      completedCount += 1
      pendingTabNames.delete(persistedTab.name)
      onTabRestored?.(completedCount, persistedState.playlistTabs.length, persistedTab.name, [...pendingTabNames])
      return restoredTab
    }),
  )
  const nextTabs = restoredTabs.length > 0 ? restoredTabs : [createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)]
  const nextActivePlaylistId =
    nextTabs.find((tab) => tab.id === persistedState.activePlaylistId)?.id ?? nextTabs[0]?.id ?? ''

  return {
    tabs: nextTabs,
    activePlaylistId: nextActivePlaylistId,
  }
}

async function restoreSoundEffectButtonsFromPersistedState(persistedState: PersistedPlayerState) {
  const persistedButtons = persistedState.effects.buttons
  const restorableFiles: RestorableAudioFile[] = persistedButtons.flatMap((button) =>
    button.filePath
      ? [
          {
            path: button.filePath,
            name: button.fileName ?? undefined,
            size: button.size ?? undefined,
            lastModified: button.lastModified ?? undefined,
          },
        ]
      : [],
  )

  if (restorableFiles.length === 0) {
    return persistedButtons.map((button) => buildSoundEffectButton(button, null))
  }

  const restoredFiles = await window.playerDesktop.restoreAudioFiles(restorableFiles)
  const restoredFilesByPath = new Map(restoredFiles.map((file) => [file.path, file] as const))

  return persistedButtons.map((button) => buildSoundEffectButton(button, button.filePath ? restoredFilesByPath.get(button.filePath) ?? null : null))
}

async function refreshPlaylistItems(items: PlaylistItem[]) {
  const trackedFiles = items.flatMap((item) =>
    item.filePath
      ? [
          {
            path: item.filePath,
            name: item.name,
            size: item.size,
            lastModified: item.lastModified,
          },
        ]
      : [],
  )

  if (trackedFiles.length === 0) {
    return null
  }

  const currentItemsByPath = new Map(
    items
      .filter((item): item is PlaylistItem & { filePath: string } => typeof item.filePath === 'string' && item.filePath.length > 0)
      .map((item) => [item.filePath, item] as const),
  )
  const currentOrderById = new Map(items.map((item, index) => [item.id, index] as const))
  const refreshedFiles = await window.playerDesktop.refreshAudioFiles(trackedFiles)
  const refreshedBySourcePath = new Map(refreshedFiles.map((file) => [file.sourcePath, file] as const))
  const sourcePathByPath = new Map(refreshedFiles.map((file) => [file.path, file.sourcePath] as const))
  const refreshedItems = (await createPlaylistItemsFromDesktopFiles(refreshedFiles))
    .map((item) => {
      const sourcePath = item.filePath ? sourcePathByPath.get(item.filePath) : undefined
      const previousItem = sourcePath ? currentItemsByPath.get(sourcePath) ?? null : null

      if (!previousItem) {
        return item
      }

      return {
        ...item,
        id: previousItem.id,
        notes: previousItem.notes,
        insertionOrder: previousItem.insertionOrder,
      }
    })
    .sort((left, right) => {
      const leftIndex = currentOrderById.get(left.id) ?? Number.MAX_SAFE_INTEGER
      const rightIndex = currentOrderById.get(right.id) ?? Number.MAX_SAFE_INTEGER
      return leftIndex - rightIndex
    })

  const summary = trackedFiles.reduce<RefreshPlaylistResult>(
    (nextSummary, candidate) => {
      const refreshedFile = refreshedBySourcePath.get(candidate.path)

      if (!refreshedFile) {
        nextSummary.missingCount += 1
        return nextSummary
      }

      const wasRenamed = refreshedFile.path !== candidate.path
      const wasUpdated =
        refreshedFile.size !== candidate.size ||
        refreshedFile.lastModified !== candidate.lastModified ||
        refreshedFile.name !== candidate.name

      if (wasRenamed) {
        nextSummary.renamedCount += 1
      }

      if (wasUpdated) {
        nextSummary.updatedCount += 1
      }

      if (!wasRenamed && !wasUpdated) {
        nextSummary.unchangedCount += 1
      }

      return nextSummary
    },
    {
      scannedCount: trackedFiles.length,
      unchangedCount: 0,
      updatedCount: 0,
      renamedCount: 0,
      missingCount: 0,
    },
  )

  return {
    items: refreshedItems,
    summary,
  }
}

function App() {
  const privatePreviewPlayerRef = useRef<HTMLDivElement | null>(null)
  const trackPlayerRefs = useRef<Record<TrackId, TrackPlayerHandle | null>>({
    A: null,
    B: null,
  })
  const videoTrackPlayerRef = useRef<TrackPlayerHandle | null>(null)
  const imageTrackPlayerRef = useRef<TrackPlayerHandle | null>(null)
  const privatePreviewAudioRef = useRef<HTMLAudioElement | null>(null)
  const tracksRef = useRef<Record<TrackId, TrackState>>({
    A: emptyTrack('A'),
    B: emptyTrack('B'),
  })
  const videoTrackRef = useRef<TrackState>(emptyTrack('B'))
  const imageTrackRef = useRef<TrackState>(emptyTrack('B'))
  const crossfadeFrameRef = useRef<number | null>(null)
  const microphoneFadeFrameRef = useRef<number | null>(null)
  const volumeFadeFramesRef = useRef<Record<string, number | null>>({})
  const volumeFadeValuesRef = useRef<Record<string, number>>({})
  const volumeFadeTargetsRef = useRef<Record<string, number | null>>({})
  const microphoneModePreviousVolumesRef = useRef<number | null>(null)
  const lastTrackAudibleVolumeRef = useRef<Record<TrackId, number>>({
    A: 0.8,
    B: 0.8,
  })
  const playlistItemsRef = useRef<PlaylistItem[]>([])
  const playlistTabsRef = useRef<PlaylistTabState[]>([])
  const activePlaylistIdRef = useRef('')
  const persistedStateRef = useRef<PersistedPlayerState | null>(null)
  const bellAudioRef = useRef<HTMLAudioElement | null>(null)
  const audioDeviceManagerRef = useRef<AudioDeviceManager | null>(null)
  const outputBusManagerRef = useRef<OutputBusManager | null>(null)
  const shortcutManagerRef = useRef<ShortcutManager | null>(null)
  const midiManagerRef = useRef<MidiManager | null>(null)
  const midiActionBridgeRef = useRef<MidiActionBridge | null>(null)
  const midiLearnManagerRef = useRef(new MidiLearnManager())
  const audioOutputDevicesRef = useRef<AudioOutputDevice[]>([])
  const knownAudioOutputDeviceLabelsRef = useRef<Record<string, string>>({
    [DEFAULT_AUDIO_OUTPUT_DEVICE_ID]: 'Saída padrão do sistema',
  })
  const customShortcutsRef = useRef<ShortcutBinding[]>(getDefaultShortcutBindings())
  const midiSettingsRef = useRef<MidiSettings>(normalizeMidiSettings(DEFAULT_MIDI_SETTINGS))
  const soundEffectButtonsRef = useRef<SoundEffectButton[]>([])
  const lumikitSettingsRef = useRef<LumikitIntegrationSettings>(normalizeLumikitSettings())
  const lumikitCommandThrottleRef = useRef<Record<string, number>>({})
  const unavailableEffectOutputBehaviorRef = useRef<UnavailableEffectOutputBehavior>(DEFAULT_UNAVAILABLE_EFFECT_OUTPUT_BEHAVIOR)
  const allowDirectOutputSwitchWhilePlayingRef = useRef(DEFAULT_ALLOW_DIRECT_OUTPUT_SWITCH_WHILE_PLAYING)
  const trackOutputDeviceIdsRef = useRef<Record<TrackId, string>>({
    A: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
    B: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
  })
  const reportedUnavailableOutputKeysRef = useRef(new Set<string>())
  const soundEffectPlaybackRefs = useRef<Record<string, SoundEffectPlaybackInstance>>({})
  const soundEffectStartTokensRef = useRef<Record<string, number>>({})
  const lastMasterAudibleVolumeRef = useRef(100)
  const soundEffectsLastAudibleVolumeRef = useRef(DEFAULT_EFFECTS_VOLUME)
  const soundEffectButtonLastAudibleVolumesRef = useRef<Record<string, number>>({})
  const privatePreviewLastAudibleVolumeRef = useRef(1)
  const lockPasswordInputRef = useRef<HTMLInputElement | null>(null)
  const isSystemLockedRef = useRef(false)
  const hasLoadedPersistedStateRef = useRef(false)
  const initialPlaylistTabRef = useRef<PlaylistTabState | null>(null)
  const trackBDisplayModeRef = useRef<TrackBDisplayMode>('audio')

  if (!initialPlaylistTabRef.current) {
    initialPlaylistTabRef.current = createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)
  }

  const [playlistTabs, setPlaylistTabs] = useState<PlaylistTabState[]>(() => [initialPlaylistTabRef.current as PlaylistTabState])
  const [activePlaylistId, setActivePlaylistId] = useState(() => initialPlaylistTabRef.current?.id ?? '')
  const [isEffectsModeEnabled, setIsEffectsModeEnabled] = useState(false)
  const [trackBDisplayMode, setTrackBDisplayMode] = useState<TrackBDisplayMode>('audio')
  const [isRecordingPanelVisible, setIsRecordingPanelVisible] = useState(false)
  const [videoAutoProjectionRequest, setVideoAutoProjectionRequest] = useState<VideoAutoProjectionRequest>({ token: 0 })
  const [imageAutoProjectionRequest, setImageAutoProjectionRequest] = useState<VideoAutoProjectionRequest>({ token: 0 })
  const [soundEffectsVolume, setSoundEffectsVolume] = useState(DEFAULT_EFFECTS_VOLUME)
  const [defaultSoundEffectOutputDeviceId, setDefaultSoundEffectOutputDeviceId] = useState(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
  const [alternativeDefaultOutputDeviceId, setAlternativeDefaultOutputDeviceId] = useState(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
  const [unavailableEffectOutputBehavior, setUnavailableEffectOutputBehavior] = useState<UnavailableEffectOutputBehavior>(
    DEFAULT_UNAVAILABLE_EFFECT_OUTPUT_BEHAVIOR,
  )
  const [allowDirectOutputSwitchWhilePlaying, setAllowDirectOutputSwitchWhilePlaying] = useState(
    DEFAULT_ALLOW_DIRECT_OUTPUT_SWITCH_WHILE_PLAYING,
  )
  const [trackAOutputDeviceId, setTrackAOutputDeviceId] = useState(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
  const [trackBOutputDeviceId, setTrackBOutputDeviceId] = useState(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
  const [privatePreviewOutputDeviceId, setPrivatePreviewOutputDeviceId] = useState(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
  const [privatePreviewPosition, setPrivatePreviewPosition] = useState<PrivatePreviewPosition>({ x: 0, y: 0 })
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [infoDialog, setInfoDialog] = useState<{ title: string; message: string; kind?: 'credits' } | null>(null)
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabId>('audio')
  const [activeAudioSettingsSubTab, setActiveAudioSettingsSubTab] = useState<AudioSettingsSubTabId>('audio-output')
  const [activeShortcutSettingsSubTab, setActiveShortcutSettingsSubTab] = useState<ShortcutSettingsSubTabId>('shortcut-bindings')
  const [activeIntegrationSettingsSubTab, setActiveIntegrationSettingsSubTab] = useState<IntegrationSettingsSubTabId>('lumikit-show')
  const [startupProjectorBlackoutEnabled, setStartupProjectorBlackoutEnabled] = useState(true)
  const [isCurrentProjectorBlackoutRemoved, setIsCurrentProjectorBlackoutRemoved] = useState(false)
  const [videoPlayerContextMenu, setVideoPlayerContextMenu] = useState<{ x: number; y: number } | null>(null)
  const [audioOutputDevices, setAudioOutputDevices] = useState<AudioOutputDevice[]>([
    {
      deviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
      label: 'Saída padrão do sistema',
      isDefault: true,
    },
  ])
  const [soundEffectOutputNotice, setSoundEffectOutputNotice] = useState('')
  const [customShortcuts, setCustomShortcuts] = useState<ShortcutBinding[]>(getDefaultShortcutBindings)
  const [midiSettings, setMidiSettings] = useState<MidiSettings>(() => normalizeMidiSettings(DEFAULT_MIDI_SETTINGS))
  const [midiManagerState, setMidiManagerState] = useState<MidiManagerState>(DEFAULT_MIDI_MANAGER_STATE)
  const [nativeMidiState, setNativeMidiState] = useState<NativeMidiStateSnapshot | null>(null)
  const [midiLearnDraft, setMidiLearnDraft] = useState<MidiLearnDraft | null>(null)
  const [isMouseWheelFadersEnabled, setIsMouseWheelFadersEnabled] = useState(DEFAULT_MOUSE_WHEEL_FADERS_ENABLED)
  const [mouseWheelFaderSensitivity, setMouseWheelFaderSensitivity] = useState<FaderWheelSensitivity>(
    DEFAULT_FADER_WHEEL_SENSITIVITY,
  )
  const [faderMiddleClickAction, setFaderMiddleClickAction] = useState<FaderMiddleClickAction>(
    DEFAULT_FADER_MIDDLE_CLICK_ACTION,
  )
  const [faderMiddleClickFadeSeconds, setFaderMiddleClickFadeSeconds] = useState(DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS)
  const [learningShortcutActionId, setLearningShortcutActionId] = useState<string | null>(null)
  const [shortcutConflictState, setShortcutConflictState] = useState<ShortcutConflictState | null>(null)
  const [soundEffectButtons, setSoundEffectButtons] = useState<SoundEffectButton[]>(createDefaultSoundEffectButtons)
  const [lumikitSettings, setLumikitSettings] = useState<LumikitIntegrationSettings>(() => normalizeLumikitSettings())
  const [lumikitHostDraft, setLumikitHostDraft] = useState(() => normalizeLumikitSettings().host)
  const [localAccessAddresses, setLocalAccessAddresses] = useState<LocalAccessAddressView[]>([])
  const [localAccessMessage, setLocalAccessMessage] = useState('')
  const [lumikitButtons, setLumikitButtons] = useState<LumikitCueButton[]>(createDefaultLumikitCueButtons)
  const [isLumikitBlackoutActive, setIsLumikitBlackoutActive] = useState(false)
  const [lumikitPendingButtonIds, setLumikitPendingButtonIds] = useState<Set<string>>(() => new Set())
  const [lumikitNotice, setLumikitNotice] = useState<{ message: string; kind: 'success' | 'error' } | null>(null)
  const [settingsMessageDialog, setSettingsMessageDialog] = useState<SettingsMessageDialogState | null>(null)
  const [soundEffectPlaybackStates, setSoundEffectPlaybackStates] = useState<Record<string, SoundEffectPlaybackState>>({})
  const [soundEffectPlaybackProgress, setSoundEffectPlaybackProgress] = useState<Record<string, number>>({})
  const [soundEffectPlaybackDurations, setSoundEffectPlaybackDurations] = useState<Record<string, number>>({})
  const [lockPassword, setLockPassword] = useState('')
  const [isSystemLocked, setIsSystemLocked] = useState(false)
  const [lockScreenPassword, setLockScreenPassword] = useState('')
  const [lockScreenError, setLockScreenError] = useState('')
  const [interfaceZoomPercent, setInterfaceZoomPercent] = useState<InterfaceZoomPercent>(
    persistedStateRef.current?.interfaceZoomPercent ?? DEFAULT_INTERFACE_ZOOM_PERCENT,
  )
  const [tracks, setTracks] = useState<Record<TrackId, TrackState>>({
    A: emptyTrack('A'),
    B: emptyTrack('B'),
  })
  const [videoTrack, setVideoTrack] = useState<TrackState>(() => emptyTrack('B'))
  const [imageTrack, setImageTrack] = useState<TrackState>(() => emptyTrack('B'))
  const [playRequests, setPlayRequests] = useState<TrackPlayRequests>({ A: 0, B: 0 })
  const [videoPlayRequestToken, setVideoPlayRequestToken] = useState(0)
  const [imagePlayRequestToken, setImagePlayRequestToken] = useState(0)
  const [crossfadePosition, setCrossfadePosition] = useState(0)
  const [crossfadeSeconds, setCrossfadeSeconds] = useState(
    persistedStateRef.current?.crossfadeSeconds ?? DEFAULT_CROSSFADE_SECONDS,
  )
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [waveforms, setWaveforms] = useState<WaveformCache>({})
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false)
  const [masterVolume, setMasterVolume] = useState(100)
  const [isMicrophoneModeActive, setIsMicrophoneModeActive] = useState(false)
  const [microphoneModeTargetVolumePercent, setMicrophoneModeTargetVolumePercent] = useState(
    persistedStateRef.current?.microphoneModeTargetVolumePercent ?? DEFAULT_MICROPHONE_MODE_TARGET_VOLUME_PERCENT,
  )
  const [microphoneModeFadeSeconds, setMicrophoneModeFadeSeconds] = useState(
    persistedStateRef.current?.microphoneModeFadeSeconds ?? DEFAULT_MICROPHONE_MODE_FADE_SECONDS,
  )
  const [isStartupReady, setIsStartupReady] = useState(false)
  const [trackBAudioRedirectPrompt, setTrackBAudioRedirectPrompt] = useState<TrackBAudioRedirectPromptState | null>(null)
  const [visualMediaRedirectPrompt, setVisualMediaRedirectPrompt] = useState<VisualMediaRedirectPromptState | null>(null)
  const [projectionReplacePrompt, setProjectionReplacePrompt] = useState<ProjectionReplacePromptState | null>(null)
  const projectionReplaceResolveRef = useRef<((value: boolean) => void) | null>(null)
  const sendVideoPreviewToVideoPlayerRef = useRef(sendVideoPreviewToVideoPlayer)
  const [folderImportSelection, setFolderImportSelection] = useState<FolderImportSelectionState | null>(null)
  const [privatePreviewPlayer, setPrivatePreviewPlayer] = useState<PrivatePreviewPlayerState | null>(null)
  const [privatePreviewScrubProgress, setPrivatePreviewScrubProgress] = useState<number | null>(null)
  const masterGainFactor = getMasterFaderGain(masterVolume)
  const pendingFolderImportSelectionsRef = useRef<FolderImportSelectionState[]>([])
  const activePlaylist = playlistTabs.find((tab) => tab.id === activePlaylistId) ?? playlistTabs[0] ?? createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)

  useEffect(() => {
    let isMounted = true

    void window.playerDesktop.getLocalAccessInfo().then((result) => {
      if (!isMounted) {
        return
      }

      if (result.status === 'success') {
        setLocalAccessAddresses(result.addresses)
        setLocalAccessMessage('')
        return
      }

      setLocalAccessAddresses([])
      setLocalAccessMessage(result.message)
    })

    return () => {
      isMounted = false
    }
  }, [])
  const playlistItems = activePlaylist.items
  const saveTarget = activePlaylist.saveTarget

  useEffect(() => {
    if (!videoPlayerContextMenu) {
      return
    }

    function closeContextMenu(event: PointerEvent) {
      const target = event.target as HTMLElement | null

      if (!target?.closest('.video-player-context-menu')) {
        setVideoPlayerContextMenu(null)
      }
    }

    window.addEventListener('pointerdown', closeContextMenu)
    return () => window.removeEventListener('pointerdown', closeContextMenu)
  }, [videoPlayerContextMenu])

  activePlaylistIdRef.current = activePlaylistId
  trackBDisplayModeRef.current = trackBDisplayMode
  isSystemLockedRef.current = isSystemLocked
  lumikitSettingsRef.current = lumikitSettings
  midiSettingsRef.current = midiSettings

  const setPlaylistItems = useCallback(
    (nextItemsOrUpdater: PlaylistItem[] | ((current: PlaylistItem[]) => PlaylistItem[])) => {
      setPlaylistTabs((currentTabs) =>
        currentTabs.map((tab) => {
          if (tab.id !== activePlaylistIdRef.current) {
            return tab
          }

          const nextItems =
            typeof nextItemsOrUpdater === 'function' ? nextItemsOrUpdater(tab.items) : nextItemsOrUpdater

          return {
            ...tab,
            items: nextItems,
          }
        }),
      )
    },
    [],
  )

  const setSaveTarget = useCallback(
    (nextSaveTarget: SavePlaylistTarget | null) => {
      setPlaylistTabs((currentTabs) =>
        currentTabs.map((tab) =>
          tab.id === activePlaylistIdRef.current
            ? {
                ...tab,
                name: nextSaveTarget?.playlistName || tab.name,
                saveTarget: nextSaveTarget,
              }
            : tab,
        ),
      )
    },
    [],
  )

  function handleCreatePlaylistTab(name: string) {
    const nextTab = createPlaylistTab(name.trim() || getNextPlaylistTabName(playlistTabs))
    setPlaylistTabs((currentTabs) => [...currentTabs, nextTab])
    setActivePlaylistId(nextTab.id)
  }

  function handleRenamePlaylistTab(tabId: string, name: string) {
    const trimmedName = name.trim()

    if (!trimmedName) {
      return
    }

    setPlaylistTabs((currentTabs) =>
      currentTabs.map((tab) =>
        tab.id === tabId
          ? {
              ...tab,
              name: trimmedName,
              saveTarget: tab.saveTarget
                ? {
                    ...tab.saveTarget,
                    playlistName: trimmedName,
                  }
                : tab.saveTarget,
            }
          : tab,
      ),
    )
  }

  function handlePlaylistTabColorChange(tabId: string, color: string) {
    setPlaylistTabs((currentTabs) =>
      currentTabs.map((tab) =>
        tab.id === tabId
          ? {
              ...tab,
              color,
            }
          : tab,
      ),
    )
  }

  function handleMovePlaylistTab(fromTabId: string, toTabId: string, placement: 'before' | 'after' = 'before') {
    if (fromTabId === toTabId) {
      return
    }

    setPlaylistTabs((currentTabs) => {
      const fromIndex = currentTabs.findIndex((tab) => tab.id === fromTabId)
      const toIndex = currentTabs.findIndex((tab) => tab.id === toTabId)

      if (fromIndex < 0 || toIndex < 0) {
        return currentTabs
      }

      const nextTabs = [...currentTabs]
      const [movedTab] = nextTabs.splice(fromIndex, 1)
      let insertIndex = toIndex + (placement === 'after' ? 1 : 0)

      if (fromIndex < insertIndex) {
        insertIndex -= 1
      }

      if (insertIndex === fromIndex) {
        return currentTabs
      }

      nextTabs.splice(insertIndex, 0, movedTab)
      return nextTabs
    })
  }

  function handleSelectPlaylistTab(tabId: string) {
    if (tabId === activePlaylistId) {
      return
    }

    setActivePlaylistId(tabId)
  }

  function getLoadedTrackObjectUrls() {
    return new Set(
      [
        tracksRef.current.A.loadedItem?.objectUrl,
        tracksRef.current.B.loadedItem?.objectUrl,
        videoTrackRef.current.loadedItem?.objectUrl,
        imageTrackRef.current.loadedItem?.objectUrl,
      ].filter((objectUrl): objectUrl is string => Boolean(objectUrl)),
    )
  }

  function handleClosePlaylistTab(tabId: string) {
    setPlaylistTabs((currentTabs) => {
      const protectedObjectUrls = getLoadedTrackObjectUrls()

      if (currentTabs.length <= 1) {
        const onlyTab = currentTabs[0]

        if (onlyTab) {
          revokePlaylistObjectUrls(onlyTab.items, protectedObjectUrls)
        }

        const replacementTab = createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)
        setActivePlaylistId(replacementTab.id)
        setWaveforms({})
        resetTracks()
        return [replacementTab]
      }

      const closingIndex = currentTabs.findIndex((tab) => tab.id === tabId)

      if (closingIndex < 0) {
        return currentTabs
      }

      const closingTab = currentTabs[closingIndex]
      revokePlaylistObjectUrls(closingTab.items, protectedObjectUrls)
      const nextTabs = currentTabs.filter((tab) => tab.id !== tabId)

      if (tabId === activePlaylistId) {
        const nextActiveTab = nextTabs[Math.max(0, closingIndex - 1)] ?? nextTabs[0]
        setActivePlaylistId(nextActiveTab.id)
      }

      return nextTabs
    })
  }

  useEffect(() => {
    function hasFileDataTransfer(dataTransfer: DataTransfer | null | undefined) {
      if (!dataTransfer) {
        return false
      }

      if (Array.from(dataTransfer.items ?? []).some((item) => item.kind === 'file')) {
        return true
      }

      if (dataTransfer.files.length > 0) {
        return true
      }

      return Array.from(dataTransfer.types ?? []).includes('Files')
    }

    function preventDefaultFileDrop(event: globalThis.DragEvent) {
      if (!hasFileDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy'
      }
    }

    window.addEventListener('dragover', preventDefaultFileDrop, true)
    window.addEventListener('drop', preventDefaultFileDrop, true)

    return () => {
      window.removeEventListener('dragover', preventDefaultFileDrop, true)
      window.removeEventListener('drop', preventDefaultFileDrop, true)
    }
  }, [])

  useEffect(() => {
    let isActive = true

    const reportStartupProgress = (progress: number, message: string) => {
      if (isActive) {
        window.playerDesktop.notifyStartupProgress(progress, message)
      }
    }

    async function restoreLastOpenedState() {
      reportStartupProgress(80, 'Lendo o estado salvo da última sessão...')
      const persistedState = await readPersistedPlayerState()
      reportStartupProgress(
        82,
        persistedState
          ? 'Estado salvo encontrado. Lendo a escala da interface...'
          : 'Nenhuma sessão anterior encontrada. Preparando uma sessão vazia...',
      )
      const restoredInterfaceZoomPercent = normalizeInterfaceZoomPercent(
        await window.playerDesktop.getInterfaceZoom().catch(() => persistedState?.interfaceZoomPercent ?? DEFAULT_INTERFACE_ZOOM_PERCENT),
      )

      if (!isActive) {
        return
      }

      persistedStateRef.current = persistedState
      reportStartupProgress(84, 'Aplicando volumes, tempos e preferências gerais...')
      setInterfaceZoomPercent(restoredInterfaceZoomPercent)
      setCrossfadeSeconds(persistedState?.crossfadeSeconds ?? DEFAULT_CROSSFADE_SECONDS)
      setMicrophoneModeTargetVolumePercent(
        persistedState?.microphoneModeTargetVolumePercent ?? DEFAULT_MICROPHONE_MODE_TARGET_VOLUME_PERCENT,
      )
      setMicrophoneModeFadeSeconds(persistedState?.microphoneModeFadeSeconds ?? DEFAULT_MICROPHONE_MODE_FADE_SECONDS)
      setIsEffectsModeEnabled(persistedState?.effects.enabled ?? false)
      setSoundEffectsVolume(persistedState?.effects.volume ?? DEFAULT_EFFECTS_VOLUME)
      setDefaultSoundEffectOutputDeviceId(persistedState?.effects.defaultOutputDeviceId ?? DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
      setAlternativeDefaultOutputDeviceId(persistedState?.effects.alternativeDefaultOutputDeviceId ?? DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
      setUnavailableEffectOutputBehavior(
        normalizeUnavailableEffectOutputBehavior(persistedState?.effects.unavailableEffectOutputBehavior),
      )
      setAllowDirectOutputSwitchWhilePlaying(Boolean(persistedState?.effects.allowDirectOutputSwitchWhilePlaying))
      const persistedTrackAOutputDeviceId = normalizeAudioOutputDeviceId(persistedState?.trackAOutputDeviceId)
      const persistedTrackBOutputDeviceId = normalizeAudioOutputDeviceId(persistedState?.trackBOutputDeviceId)
      const persistedPrivatePreviewOutputDeviceId = normalizeAudioOutputDeviceId(persistedState?.privatePreviewOutputDeviceId)

      reportStartupProgress(86, 'Restaurando as saídas de áudio das Pistas e da pré-escuta...')
      setTrackAOutputDeviceId(
        persistedTrackAOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
          isAudioOutputDeviceDisconnected(persistedTrackAOutputDeviceId)
          ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
          : persistedTrackAOutputDeviceId,
      )
      setTrackBOutputDeviceId(
        persistedTrackBOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
          isAudioOutputDeviceDisconnected(persistedTrackBOutputDeviceId)
          ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
          : persistedTrackBOutputDeviceId,
      )
      setPrivatePreviewOutputDeviceId(
        persistedPrivatePreviewOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
          isAudioOutputDeviceDisconnected(persistedPrivatePreviewOutputDeviceId)
          ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
          : persistedPrivatePreviewOutputDeviceId,
      )
      setPrivatePreviewPosition(normalizePrivatePreviewPosition(persistedState?.privatePreviewPosition))
      reportStartupProgress(88, 'Restaurando atalhos de teclado, mouse, MIDI e bloqueio...')
      setCustomShortcuts(normalizeShortcutBindings(persistedState?.customShortcuts))
      setMidiSettings(normalizeMidiSettings(persistedState?.midiSettings))
      setIsMouseWheelFadersEnabled(persistedState?.mouseWheelFadersEnabled ?? DEFAULT_MOUSE_WHEEL_FADERS_ENABLED)
      setMouseWheelFaderSensitivity(normalizeFaderWheelSensitivity(persistedState?.mouseWheelFaderSensitivity))
      setFaderMiddleClickAction(normalizeFaderMiddleClickAction(persistedState?.faderMiddleClickAction))
      setFaderMiddleClickFadeSeconds(normalizeFaderMiddleClickFadeSeconds(persistedState?.faderMiddleClickFadeSeconds))
      setTrackBDisplayMode(persistedState?.trackBDisplayMode ?? 'audio')
      setIsRecordingPanelVisible(Boolean(persistedState?.isRecordingPanelVisible))
      setLockPassword(persistedState?.lockPassword ?? '')
      setStartupProjectorBlackoutEnabled(persistedState?.startupProjectorBlackoutEnabled ?? true)
      const restoredLumikitState = normalizePersistedLumikitState(persistedState?.lumikit)
      setLumikitSettings(restoredLumikitState.settings)
      setLumikitHostDraft(restoredLumikitState.settings.host)
      setLumikitButtons(restoredLumikitState.buttons)

      try {
        const configuredEffectCount = persistedState?.effects.buttons.filter((button) => Boolean(button.filePath)).length ?? 0
        reportStartupProgress(90, `Restaurando 10 Cards de efeitos sonoros (${configuredEffectCount} com mídia)...`)
        const restoredEffectButtons = persistedState
          ? await restoreSoundEffectButtonsFromPersistedState(persistedState)
          : createDefaultSoundEffectButtons()

        if (!isActive) {
          return
        }

        setSoundEffectButtons(restoredEffectButtons)
      } catch {
        if (isActive) {
          reportStartupProgress(91, 'Não foi possível restaurar alguns efeitos. Usando Cards vazios...')
          setSoundEffectButtons(createDefaultSoundEffectButtons())
        }
      }

      if (!persistedState) {
        reportStartupProgress(99, 'Sessão vazia preparada. Finalizando a interface...')
        hasLoadedPersistedStateRef.current = true
        setIsStartupReady(true)
        return
      }

      setIsLoadingLibrary(true)

      try {
        const playlistCount = persistedState.playlistTabs.length
        const mediaCount = persistedState.playlistTabs.reduce((total, tab) => total + tab.sessionItems.length, 0)
        reportStartupProgress(
          92,
          `Localizando ${mediaCount} mídia${mediaCount === 1 ? '' : 's'} em ${playlistCount} aba${playlistCount === 1 ? '' : 's'}...`,
        )
        const { tabs: restoredTabs, activePlaylistId: restoredActivePlaylistId } =
          await restorePlaylistTabsFromPersistedState(
            persistedState,
            (completedCount, totalCount, restoredTabName, pendingTabNames) => {
              const pendingSummary = pendingTabNames.length > 0
                ? ` Aguardando: ${pendingTabNames.join(', ')}.`
                : ''
              reportStartupProgress(
                92 + (completedCount / Math.max(1, totalCount)) * 3,
                `Aba “${restoredTabName}” restaurada (${completedCount}/${totalCount}).${pendingSummary}`,
              )
            },
          )

        if (!isActive) {
          for (const restoredTab of restoredTabs) {
            revokePlaylistObjectUrls(restoredTab.items)
          }

          return
        }

        const restoredActivePlaylist =
          restoredTabs.find((tab) => tab.id === restoredActivePlaylistId) ?? restoredTabs[0] ?? createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)
        const restoredItems = restoredActivePlaylist.items
        reportStartupProgress(95, 'Mídias localizadas. Reconstruindo as Pistas A e B e os players visuais...')
        const restoredTracks = createTracksFromPersistedState(restoredItems, persistedState)
        const restoredVideoTrack =
          persistedState.trackBDisplayMode === 'video' && restoredTracks.B.loadedItem && isVideoPlaylistItem(restoredTracks.B.loadedItem)
            ? restoredTracks.B
            : emptyTrack('B')
        const restoredImageTrack =
          persistedState.trackBDisplayMode === 'image' && restoredTracks.B.loadedItem && isImagePlaylistItem(restoredTracks.B.loadedItem)
            ? restoredTracks.B
            : emptyTrack('B')
        const restoredAudioTracks =
          restoredVideoTrack.loadedItem || restoredImageTrack.loadedItem
            ? {
                ...restoredTracks,
                B: emptyTrack('B'),
              }
            : restoredTracks
        const nextTrackBDisplayMode =
          persistedState.trackBDisplayMode === 'video' && restoredTracks.B.loadedItem && !isVideoPlaylistItem(restoredTracks.B.loadedItem)
            ? 'audio'
            : persistedState.trackBDisplayMode === 'image' && restoredTracks.B.loadedItem && !isImagePlaylistItem(restoredTracks.B.loadedItem)
            ? 'audio'
            : persistedState.trackBDisplayMode

        setPlaylistTabs((currentTabs) => {
          const protectedObjectUrls = getLoadedTrackObjectUrls()

          for (const currentTab of currentTabs) {
            revokePlaylistObjectUrls(currentTab.items, protectedObjectUrls)
          }

          return restoredTabs
        })
        setActivePlaylistId(restoredActivePlaylistId)
        setTracks(restoredAudioTracks)
        setVideoTrack(restoredVideoTrack)
        setImageTrack(restoredImageTrack)
        setWaveforms({})
        setCrossfadePosition(0)
        setCrossfadeSeconds(persistedState.crossfadeSeconds)
        setTrackBDisplayMode(nextTrackBDisplayMode)
        setPlayRequests({ A: 0, B: 0 })
        setVideoPlayRequestToken(0)
        setImagePlayRequestToken(0)
      } catch {
        if (isActive) {
          reportStartupProgress(96, 'Falha ao restaurar a playlist anterior. Criando uma aba vazia...')
          const fallbackTab = createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)

          setPlaylistTabs((currentTabs) => {
            const protectedObjectUrls = getLoadedTrackObjectUrls()

            for (const currentTab of currentTabs) {
              revokePlaylistObjectUrls(currentTab.items, protectedObjectUrls)
            }

            return [fallbackTab]
          })
          setActivePlaylistId(fallbackTab.id)
          setTracks({
            A: emptyTrack('A'),
            B: emptyTrack('B'),
          })
          setVideoTrack(emptyTrack('B'))
          setImageTrack(emptyTrack('B'))
          setWaveforms({})
          setCrossfadePosition(0)
          setPlayRequests({ A: 0, B: 0 })
          setVideoPlayRequestToken(0)
          setImagePlayRequestToken(0)
        }
      } finally {
        if (isActive) {
          reportStartupProgress(99, 'Estado restaurado. Finalizando a renderização da interface...')
          setIsLoadingLibrary(false)
          hasLoadedPersistedStateRef.current = true
          setIsStartupReady(true)
        }
      }
    }

    void restoreLastOpenedState()

    return () => {
      isActive = false
    }
  }, [setPlaylistItems])

  useEffect(() => {
    if (!isStartupReady) {
      return
    }

    window.playerDesktop.notifyStartupReady()
  }, [isStartupReady])

  const handleExternalFolderDrop = useEffectEvent(async (path: string) => {
    const droppedPath = path.trim()

    if (!droppedPath) {
      return
    }

    const files = await window.playerDesktop.collectAudioFilesFromPath(droppedPath)

    if (files.length === 0) {
      return
    }

    const playlistName =
      droppedPath
        .split(/[/\\]/)
        .filter(Boolean)
        .at(-1) ?? getNextPlaylistTabName(playlistTabsRef.current)

    await handleDropDesktopFolderAsPlaylist(playlistName, files)
  })

  useEffect(() => {
    if (!isStartupReady) {
      return
    }

    return window.playerDesktop.onExternalFolderDrop(({ path }) => {
      void handleExternalFolderDrop(path)
    })
  }, [isStartupReady])

  useEffect(() => {
    sendVideoPreviewToVideoPlayerRef.current = sendVideoPreviewToVideoPlayer
  })

  useEffect(() => {
    return window.playerDesktop.onVideoPreviewSendToPlayer((request) => {
      void sendVideoPreviewToVideoPlayerRef.current(
        request.itemId,
        request.playlistId,
        request.currentTime,
        request.projectionDisplayId,
        request.brightness,
        request.contrast,
        request.cropEnabled,
        request.cropX,
        request.cropY,
        request.cropTop,
        request.cropRight,
        request.cropBottom,
        request.cropLeft,
        request.rotation,
        request.textEnabled,
        request.text,
        request.textX,
        request.textY,
        request.textWidth,
        request.textHeight,
        request.textFont,
        request.textFontSize,
        request.textAlign,
        request.textBold,
        request.textItalic,
        request.textUnderline,
        request.textColor,
        request.textBackgroundColor,
        request.textOpacity,
      )
    })
  }, [])

  useEffect(() => {
    playlistItemsRef.current = playlistItems
  }, [playlistItems])

  useEffect(() => {
    activePlaylistIdRef.current = activePlaylistId
  }, [activePlaylistId])

  useEffect(() => {
    playlistTabsRef.current = playlistTabs
  }, [playlistTabs])

  useEffect(() => {
    tracksRef.current = tracks
  }, [tracks])

  useEffect(() => {
    videoTrackRef.current = videoTrack
  }, [videoTrack])

  useEffect(() => {
    imageTrackRef.current = imageTrack
  }, [imageTrack])

  useEffect(() => {
    return () => {
      for (const tab of playlistTabsRef.current) {
        revokePlaylistObjectUrls(tab.items)
      }
    }
  }, [setPlaylistItems])

  useEffect(() => {
    return () => {
      cancelCrossfadeAnimation()
      cancelMicrophoneFadeAnimation()
    }
  }, [])

  useEffect(() => {
    return () => {
      bellAudioRef.current?.pause()
      bellAudioRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!soundEffectOutputNotice) {
      return
    }

    const noticeTimer = window.setTimeout(() => {
      setSoundEffectOutputNotice('')
    }, 5200)

    return () => {
      window.clearTimeout(noticeTimer)
    }
  }, [soundEffectOutputNotice])

  useEffect(() => {
    audioOutputDevicesRef.current = audioOutputDevices

    for (const device of audioOutputDevices) {
      if (device.label.trim().length > 0) {
        knownAudioOutputDeviceLabelsRef.current[device.deviceId] = device.label
      }
    }
  }, [audioOutputDevices])

  useEffect(() => {
    soundEffectButtonsRef.current = soundEffectButtons
  }, [soundEffectButtons])

  useEffect(() => {
    customShortcutsRef.current = customShortcuts
  }, [customShortcuts])

  useEffect(() => {
    unavailableEffectOutputBehaviorRef.current = unavailableEffectOutputBehavior
  }, [unavailableEffectOutputBehavior])

  useEffect(() => {
    allowDirectOutputSwitchWhilePlayingRef.current = allowDirectOutputSwitchWhilePlaying
  }, [allowDirectOutputSwitchWhilePlaying])

  useEffect(() => {
    if (trackAOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(trackAOutputDeviceId)) {
      setTrackAOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    }
  }, [trackAOutputDeviceId, audioOutputDevices])

  useEffect(() => {
    if (trackBOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(trackBOutputDeviceId)) {
      setTrackBOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    }
  }, [trackBOutputDeviceId, audioOutputDevices])

  useEffect(() => {
    if (defaultSoundEffectOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(defaultSoundEffectOutputDeviceId)) {
      setDefaultSoundEffectOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    }
  }, [defaultSoundEffectOutputDeviceId, audioOutputDevices])

  useEffect(() => {
    if (alternativeDefaultOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(alternativeDefaultOutputDeviceId)) {
      setAlternativeDefaultOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    }
  }, [alternativeDefaultOutputDeviceId, audioOutputDevices])

  useEffect(() => {
    if (privatePreviewOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(privatePreviewOutputDeviceId)) {
      setPrivatePreviewOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    }
  }, [privatePreviewOutputDeviceId, audioOutputDevices])

  useEffect(() => {
    return () => {
      const previewAudio = privatePreviewAudioRef.current

      if (!previewAudio) {
        return
      }

      previewAudio.pause()
      previewAudio.removeAttribute('src')
      previewAudio.load()
    }
  }, [])

  useEffect(() => {
    trackOutputDeviceIdsRef.current = {
      A: normalizeAudioOutputDeviceId(trackAOutputDeviceId),
      B: normalizeAudioOutputDeviceId(trackBOutputDeviceId),
    }
  }, [trackAOutputDeviceId, trackBOutputDeviceId])

  useEffect(() => {
    if (
      masterVolume > 0 &&
      (volumeFadeFramesRef.current.master === null || volumeFadeFramesRef.current.master === undefined)
    ) {
      lastMasterAudibleVolumeRef.current = masterVolume
    }
  }, [masterVolume])

  useEffect(() => {
    const effectiveMasterGain = clampVolume(masterGainFactor)

    trackPlayerRefs.current.A?.setVolumeNow(tracksRef.current.A.volume)
    if (trackBDisplayModeRef.current === 'video') {
      videoTrackPlayerRef.current?.setVolumeNow(videoTrackRef.current.volume)
    } else if (trackBDisplayModeRef.current === 'image') {
      imageTrackPlayerRef.current?.setVolumeNow(imageTrackRef.current.volume * effectiveMasterGain)
    } else {
      trackPlayerRefs.current.B?.setVolumeNow(tracksRef.current.B.volume)
    }

    privatePreviewAudioRef.current && (privatePreviewAudioRef.current.volume = getFaderOutputVolume(privatePreviewLastAudibleVolumeRef.current, effectiveMasterGain))
    bellAudioRef.current && (bellAudioRef.current.volume = effectiveMasterGain)

    for (const button of soundEffectButtonsRef.current) {
      const playback = soundEffectPlaybackRefs.current[button.id]

      if (!playback) {
        continue
      }

      playback.audio.volume = getCombinedOutputVolume(getFaderGain(soundEffectsVolume * 100), getFaderGain(button.volume * 100), effectiveMasterGain)
    }
  }, [masterGainFactor, soundEffectsVolume])

  useEffect(() => {
    if (tracks.A.volume > 0.0001) {
      lastTrackAudibleVolumeRef.current.A = clampVolume(tracks.A.volume)
    }
  }, [tracks.A.volume])

  useEffect(() => {
    const activeTrackBVolume =
      trackBDisplayMode === 'video' ? videoTrack.volume : trackBDisplayMode === 'image' ? imageTrack.volume : tracks.B.volume

    if (activeTrackBVolume > 0.0001) {
      lastTrackAudibleVolumeRef.current.B = clampVolume(activeTrackBVolume)
    }
  }, [imageTrack.volume, trackBDisplayMode, tracks.B.volume, videoTrack.volume])

  useEffect(() => {
    const shortcutManager = new ShortcutManager()
    shortcutManagerRef.current = shortcutManager
    shortcutManager.attach(window)

    return () => {
      shortcutManager.dispose()
      shortcutManagerRef.current = null
    }
  }, [])

  useEffect(() => {
    const shortcutManager = shortcutManagerRef.current
    if (!shortcutManager) {
      return
    }

    shortcutManager.setBindings(customShortcuts)
    shortcutManager.setEnabled(!isSettingsOpen && !learningShortcutActionId && !shortcutConflictState)
  }, [customShortcuts, isSettingsOpen, learningShortcutActionId, shortcutConflictState])

  useEffect(() => {
    const shortcutManager = shortcutManagerRef.current
    if (!shortcutManager) {
      return
    }

    for (const action of shortcutActionRegistry) {
      shortcutManager.registerAction(action.actionId, action.controlType, () => handleShortcutManagerAction(action.actionId))
    }

    return () => {
      for (const action of shortcutActionRegistry) {
        shortcutManager.unregisterAction(action.actionId)
      }
    }
  }, [])

  useEffect(() => {
    if (!isSettingsOpen) {
      setLearningShortcutActionId(null)
      setShortcutConflictState(null)
      setSettingsMessageDialog(null)
      return
    }

    function handleSettingsEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return
      }

      if (settingsMessageDialog) {
        setSettingsMessageDialog(null)
        return
      }

      if (shortcutConflictState) {
        setShortcutConflictState(null)
        return
      }

      setIsSettingsOpen(false)
    }

    window.addEventListener('keydown', handleSettingsEscape)

    return () => {
      window.removeEventListener('keydown', handleSettingsEscape)
    }
  }, [isSettingsOpen, settingsMessageDialog, shortcutConflictState])

  useEffect(() => {
    if (!learningShortcutActionId) {
      return
    }

    const actionId = learningShortcutActionId

    function handleShortcutLearning(event: KeyboardEvent) {
      event.preventDefault()
      event.stopPropagation()

      if (event.key === 'Escape') {
        setLearningShortcutActionId(null)
        setShortcutConflictState(null)
        return
      }

      const input = normalizeKeyboardEvent(event)
      if (!input) {
        return
      }

      const nextBinding = createShortcutBindingFromInput(actionId, input)
      const conflictingBinding = customShortcutsRef.current.find(
        (binding) => binding.actionId !== actionId && isShortcutBindingAssigned(binding) && getShortcutGestureKey(binding) === getShortcutGestureKey(nextBinding),
      )

      if (conflictingBinding) {
        setShortcutConflictState({
          actionId,
          incomingBinding: nextBinding,
          conflictingBinding,
        })
        setLearningShortcutActionId(null)
        return
      }

      replaceShortcutBinding(nextBinding)
      setLearningShortcutActionId(null)
      setShortcutConflictState(null)
    }

    window.addEventListener('keydown', handleShortcutLearning, true)

    return () => {
      window.removeEventListener('keydown', handleShortcutLearning, true)
    }
  }, [learningShortcutActionId])

  useEffect(() => {
    const deviceManager = new AudioDeviceManager()
    const outputBusManager = new OutputBusManager((message) => setSoundEffectOutputNotice(message))
    audioDeviceManagerRef.current = deviceManager
    outputBusManagerRef.current = outputBusManager
    const unsubscribe = deviceManager.subscribe((nextDevices) => {
      const previousDevices = audioOutputDevicesRef.current
      const previousDeviceIds = new Set(previousDevices.map((device) => device.deviceId))
      const nextDeviceIds = new Set(nextDevices.map((device) => device.deviceId))
      const disconnectedDeviceIds = [...previousDeviceIds].filter(
        (deviceId) => deviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && !nextDeviceIds.has(deviceId),
      )

      audioOutputDevicesRef.current = nextDevices
      for (const device of nextDevices) {
        if (device.label.trim().length > 0) {
          knownAudioOutputDeviceLabelsRef.current[device.deviceId] = device.label
        }
      }
      setAudioOutputDevices(nextDevices)

      for (const disconnectedDeviceId of disconnectedDeviceIds) {
        const disconnectedLabel =
          knownAudioOutputDeviceLabelsRef.current[disconnectedDeviceId] ??
          previousDevices.find((device) => device.deviceId === disconnectedDeviceId)?.label ??
          'Saída de áudio'

        for (const button of soundEffectButtonsRef.current) {
          if (normalizeAudioOutputDeviceId(button.outputDeviceId) !== disconnectedDeviceId) {
            continue
          }

          const messageKey = `${button.id}:${disconnectedDeviceId}:disconnected`
          const playback = soundEffectPlaybackRefs.current[button.id]

          if (playback) {
            stopSoundEffectInstance(button.id, 'idle')
            setSoundEffectOutputNotice(`${button.name} foi interrompido porque a saída "${disconnectedLabel}" foi desconectada.`)
            reportedUnavailableOutputKeysRef.current.add(messageKey)
            continue
          }

          if (!reportedUnavailableOutputKeysRef.current.has(messageKey)) {
            setSoundEffectOutputNotice(`${button.name} perdeu conexão com a saída de áudio "${disconnectedLabel}".`)
            reportedUnavailableOutputKeysRef.current.add(messageKey)
          }
        }

        for (const trackId of ['A', 'B'] as const) {
          if (normalizeAudioOutputDeviceId(trackOutputDeviceIdsRef.current[trackId]) !== disconnectedDeviceId) {
            continue
          }

          if (trackId === 'B' && trackBDisplayModeRef.current === 'image') {
            continue
          }

          const trackLabel = trackId === 'A' ? 'Pista A' : 'Pista B'
          const messageKey = `main-track:${trackId}:${disconnectedDeviceId}:disconnected`
          const isPlaying =
            trackId === 'A'
              ? tracksRef.current.A.isPlaying
              : trackBDisplayModeRef.current === 'video'
                ? videoTrackRef.current.isPlaying
                : trackBDisplayModeRef.current === 'audio'
                  ? tracksRef.current.B.isPlaying
                  : false

          if (isPlaying) {
            if (trackId === 'A') {
              trackPlayerRefs.current.A?.stopNow()
              setTracks((current) => ({
                ...current,
                A: {
                  ...current.A,
                  error: `A ${trackLabel} foi interrompida porque a saída "${disconnectedLabel}" foi desconectada.`,
                },
              }))
            } else if (trackBDisplayModeRef.current === 'video') {
              videoTrackPlayerRef.current?.stopNow()
              setVideoTrack((current) => ({
                ...current,
                error: `A ${trackLabel} foi interrompida porque a saída "${disconnectedLabel}" foi desconectada.`,
              }))
            } else {
              trackPlayerRefs.current.B?.stopNow()
              setTracks((current) => ({
                ...current,
                B: {
                  ...current.B,
                  error: `A ${trackLabel} foi interrompida porque a saída "${disconnectedLabel}" foi desconectada.`,
                },
              }))
            }

            setSoundEffectOutputNotice(`A ${trackLabel} foi interrompida porque a saída "${disconnectedLabel}" foi desconectada.`)
            reportedUnavailableOutputKeysRef.current.add(messageKey)
            continue
          }

          if (!reportedUnavailableOutputKeysRef.current.has(messageKey)) {
            setSoundEffectOutputNotice(`A ${trackLabel} perdeu conexão com a saída de áudio "${disconnectedLabel}".`)
            reportedUnavailableOutputKeysRef.current.add(messageKey)
          }
        }
      }

      void outputBusManager.invalidateUnavailableDevices(nextDeviceIds)

      for (const device of nextDevices) {
        for (const key of [...reportedUnavailableOutputKeysRef.current]) {
          if (key.includes(`:${device.deviceId}:`)) {
            reportedUnavailableOutputKeysRef.current.delete(key)
          }
        }
      }
    })
    void deviceManager.refreshDevices()

    return () => {
      unsubscribe()
      deviceManager.dispose()
      audioDeviceManagerRef.current = null
      void outputBusManager.closeAll()
      outputBusManagerRef.current = null
    }
  }, [])

  useEffect(() => {
    for (const button of soundEffectButtons) {
      const playback = soundEffectPlaybackRefs.current[button.id]

      if (!playback) {
        continue
      }

      playback.audio.volume = getCombinedOutputVolume(getFaderGain(soundEffectsVolume * 100), getFaderGain(button.volume * 100), masterGainFactor)
      playback.audio.loop = button.repeatAlways
    }
  }, [masterGainFactor, soundEffectButtons, soundEffectsVolume])

  useEffect(() => {
    return () => {
      Object.keys(soundEffectPlaybackRefs.current).forEach((buttonId) => {
        stopSoundEffectInstance(buttonId, 'idle')
      })
    }
  }, [])

  useEffect(() => {
    if (!isSystemLocked) {
      return
    }

    const frameId = window.requestAnimationFrame(() => {
      lockPasswordInputRef.current?.focus()
      lockPasswordInputRef.current?.select()
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [isSystemLocked])

  useEffect(() => {
    if (!hasLoadedPersistedStateRef.current) {
      return
    }

    const persistedTrackBSource = trackBDisplayMode === 'video' ? videoTrack : trackBDisplayMode === 'image' ? imageTrack : tracks.B
    const nextState = createPersistedPlayerStateSnapshot(
      playlistTabs,
      activePlaylistId,
      {
        A: createPersistedTrackStateFromTrack(tracks.A),
        B: createPersistedTrackStateFromTrack(persistedTrackBSource),
      },
      crossfadeSeconds,
      {
        enabled: isEffectsModeEnabled,
        volume: soundEffectsVolume,
        defaultOutputDeviceId: defaultSoundEffectOutputDeviceId,
        alternativeDefaultOutputDeviceId,
        unavailableEffectOutputBehavior,
        allowDirectOutputSwitchWhilePlaying,
        buttons: soundEffectButtons.map((button) => ({
          id: button.id,
          name: button.name,
          volume: button.volume,
          repeatAlways: button.repeatAlways,
          outputDeviceId: button.outputDeviceId,
          filePath: button.audioFile?.path ?? null,
          fileName: button.audioFile?.name ?? null,
          size: button.audioFile?.size ?? null,
          lastModified: button.audioFile?.lastModified ?? null,
        })),
      },
      trackBDisplayMode,
      isRecordingPanelVisible,
      {
        trackAOutputDeviceId,
        trackBOutputDeviceId,
        privatePreviewOutputDeviceId,
        privatePreviewPosition,
      },
      customShortcuts,
      midiSettings,
      {
        enabled: isMouseWheelFadersEnabled,
        sensitivity: mouseWheelFaderSensitivity,
        middleClickAction: faderMiddleClickAction,
        middleClickFadeSeconds: faderMiddleClickFadeSeconds,
      },
      {
        settings: lumikitSettings,
        buttons: lumikitButtons,
        faders: [],
      },
      lockPassword,
      startupProjectorBlackoutEnabled,
      interfaceZoomPercent,
      microphoneModeTargetVolumePercent,
      microphoneModeFadeSeconds,
    )

    persistedStateRef.current = nextState
    writePersistedPlayerState(nextState)
  }, [
    playlistTabs,
    activePlaylistId,
    isEffectsModeEnabled,
    soundEffectsVolume,
    defaultSoundEffectOutputDeviceId,
    alternativeDefaultOutputDeviceId,
    unavailableEffectOutputBehavior,
    allowDirectOutputSwitchWhilePlaying,
    customShortcuts,
    midiSettings,
    isMouseWheelFadersEnabled,
    mouseWheelFaderSensitivity,
    faderMiddleClickAction,
    faderMiddleClickFadeSeconds,
    lumikitSettings,
    lumikitButtons,
    lockPassword,
    startupProjectorBlackoutEnabled,
    interfaceZoomPercent,
    microphoneModeTargetVolumePercent,
    microphoneModeFadeSeconds,
    trackAOutputDeviceId,
    trackBOutputDeviceId,
    privatePreviewOutputDeviceId,
    privatePreviewPosition,
    isRecordingPanelVisible,
    trackBDisplayMode,
    soundEffectButtons,
    tracks.A.loadedItem,
    tracks.A.volume,
    tracks.A.playbackRate,
    tracks.A.repeatEnabled,
    tracks.A.endAction,
    tracks.B.loadedItem,
    tracks.B.volume,
    tracks.B.playbackRate,
    tracks.B.repeatEnabled,
    tracks.B.endAction,
    videoTrack.loadedItem,
    videoTrack.volume,
    videoTrack.playbackRate,
    videoTrack.repeatEnabled,
    videoTrack.endAction,
    imageTrack.loadedItem,
    imageTrack.volume,
    imageTrack.playbackRate,
    imageTrack.repeatEnabled,
    imageTrack.endAction,
    crossfadeSeconds,
  ])

  function resetTracks() {
    setIsMicrophoneModeActive(false)
    microphoneModePreviousVolumesRef.current = null
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setTracks({
      A: emptyTrack('A'),
      B: emptyTrack('B'),
    })
    setVideoTrack(emptyTrack('B'))
    setImageTrack(emptyTrack('B'))
    setWaveforms({})
    setCrossfadePosition(0)
    setCrossfadeSeconds(DEFAULT_CROSSFADE_SECONDS)
    setPlayRequests({ A: 0, B: 0 })
    setVideoPlayRequestToken(0)
    setImagePlayRequestToken(0)
  }

  function getOutputBusManager() {
    if (!outputBusManagerRef.current) {
      outputBusManagerRef.current = new OutputBusManager((message) => setSoundEffectOutputNotice(message))
    }

    return outputBusManagerRef.current
  }

  function getAudioDeviceManager() {
    if (!audioDeviceManagerRef.current) {
      audioDeviceManagerRef.current = new AudioDeviceManager()
    }

    return audioDeviceManagerRef.current
  }

  function getAudioOutputDeviceLabel(deviceId: string) {
    const normalizedDeviceId = normalizeAudioOutputDeviceId(deviceId)
    return (
      audioOutputDevices.find((device) => device.deviceId === normalizedDeviceId)?.label ??
      knownAudioOutputDeviceLabelsRef.current[normalizedDeviceId] ??
      (normalizedDeviceId === DEFAULT_AUDIO_OUTPUT_DEVICE_ID ? 'Saída padrão do sistema' : 'Saída não conectada')
    )
  }

  function isAudioOutputDeviceDisconnected(deviceId: string) {
    const normalizedDeviceId = normalizeAudioOutputDeviceId(deviceId)
    return normalizedDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && !audioOutputDevices.some((device) => device.deviceId === normalizedDeviceId)
  }

  function resolveSoundEffectPlaybackDeviceId(button: SoundEffectButton) {
    const targetDeviceId = normalizeAudioOutputDeviceId(button.outputDeviceId)
    const targetLabel = getAudioOutputDeviceLabel(targetDeviceId)

    if (getAudioDeviceManager().isDeviceConnected(targetDeviceId)) {
      return targetDeviceId
    }

    if (unavailableEffectOutputBehaviorRef.current === 'fallbackToDefault') {
      const fallbackLabel =
        alternativeDefaultOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID
          ? `A saída alternativa configurada "${getAudioOutputDeviceLabel(alternativeDefaultOutputDeviceId)}" será usada se a saída escolhida falhar.`
          : ''
      setSoundEffectOutputNotice(
        `${button.name} está configurado para "${targetLabel}", mas essa saída está indisponível. O áudio será reproduzido temporariamente na saída alternativa configurada.${fallbackLabel ? ` ${fallbackLabel}` : ''}`,
      )
      return alternativeDefaultOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID
        ? alternativeDefaultOutputDeviceId
        : DEFAULT_AUDIO_OUTPUT_DEVICE_ID
    }

    setSoundEffectOutputNotice(
      `${button.name} não foi reproduzido porque a saída "${targetLabel}" está indisponível. Selecione outra saída ou altere essa opção nas configurações.`,
    )
    return null
  }

  function stopSoundEffectInstance(
    buttonId: string,
    nextState: 'idle' | 'paused' = 'idle',
  ) {
    const playback = soundEffectPlaybackRefs.current[buttonId]
    soundEffectStartTokensRef.current[buttonId] = (soundEffectStartTokensRef.current[buttonId] ?? 0) + 1

    if (!playback) {
      setSoundEffectPlaybackState(buttonId, nextState)
      return
    }

    playback.audio.pause()

    if (nextState === 'paused') {
      setSoundEffectPlaybackState(buttonId, 'paused')
      return
    }

    playback.manualStop = true
    playback.audio.onended = null
    playback.audio.onerror = null
    playback.audio.removeAttribute('src')
    playback.audio.load()
    delete soundEffectPlaybackRefs.current[buttonId]
    setSoundEffectPlaybackProgress((current) => ({ ...current, [buttonId]: 0 }))
    setSoundEffectPlaybackState(buttonId, 'idle')
  }

  function stopSoundEffectPlayback() {
    Object.keys(soundEffectPlaybackRefs.current).forEach((buttonId) => {
      stopSoundEffectInstance(buttonId, 'idle')
    })
  }

  async function applySoundEffectOutputDevice(
    audio: HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> },
    button: SoundEffectButton,
    targetDeviceId: string,
  ) {
    if (typeof audio.setSinkId !== 'function') {
      if (targetDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
        if (unavailableEffectOutputBehaviorRef.current === 'blockAndWarn') {
          throw new OutputBusUnavailableError(
            'Este Chromium/Electron não permite escolher a saída de áudio.',
            targetDeviceId,
            getAudioOutputDeviceLabel(button.outputDeviceId),
          )
        }

        setSoundEffectOutputNotice(`${button.name} será reproduzido na saída padrão porque a seleção de saída não está disponível.`)
      }

      return
    }

    try {
      await audio.setSinkId(targetDeviceId)
      return
    } catch {
      if (unavailableEffectOutputBehaviorRef.current === 'blockAndWarn') {
        throw new OutputBusUnavailableError(
          'Não foi possível usar a saída de áudio escolhida.',
          targetDeviceId,
          getAudioOutputDeviceLabel(button.outputDeviceId),
        )
      }
    }

    const alternativeDeviceId = normalizeAudioOutputDeviceId(alternativeDefaultOutputDeviceId)
    const fallbackDeviceIds = [alternativeDeviceId, DEFAULT_AUDIO_OUTPUT_DEVICE_ID].filter(
      (deviceId, index, candidates) => deviceId !== targetDeviceId && candidates.indexOf(deviceId) === index,
    )

    for (const fallbackDeviceId of fallbackDeviceIds) {
      if (fallbackDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(fallbackDeviceId)) {
        continue
      }

      try {
        await audio.setSinkId(fallbackDeviceId)
        setSoundEffectOutputNotice(
          `${button.name} será reproduzido temporariamente em "${getAudioOutputDeviceLabel(fallbackDeviceId)}" porque a saída configurada não pôde ser usada.`,
        )
        return
      } catch {
        // Try the next configured fallback.
      }
    }

    throw new OutputBusUnavailableError(
      'Não foi possível usar nenhuma saída de áudio disponível.',
      targetDeviceId,
      getAudioOutputDeviceLabel(button.outputDeviceId),
    )
  }

  async function startSoundEffectPlayback(button: SoundEffectButton, resumePaused = false) {
    if (!button.audioFile) {
      return
    }

    const existingPlayback = soundEffectPlaybackRefs.current[button.id]

    if (resumePaused && existingPlayback?.objectUrl === button.audioFile.objectUrl) {
      const resumeToken = (soundEffectStartTokensRef.current[button.id] ?? 0) + 1
      soundEffectStartTokensRef.current[button.id] = resumeToken
      setSoundEffectPlaybackState(button.id, 'loading')

      try {
        existingPlayback.audio.volume = getCombinedOutputVolume(getFaderGain(soundEffectsVolume * 100), getFaderGain(button.volume * 100), masterGainFactor)
        existingPlayback.audio.loop = button.repeatAlways
        await existingPlayback.audio.play()

        if (soundEffectStartTokensRef.current[button.id] === resumeToken) {
          setSoundEffectPlaybackState(button.id, 'playing')
        }
      } catch {
        stopSoundEffectInstance(button.id, 'idle')
        setSoundEffectOutputNotice(`Não foi possível retomar ${button.name}.`)
      }

      return
    }

    stopSoundEffectInstance(button.id, 'idle')
    const startToken = (soundEffectStartTokensRef.current[button.id] ?? 0) + 1
    soundEffectStartTokensRef.current[button.id] = startToken
    setSoundEffectPlaybackState(button.id, 'loading')

    const effectiveDeviceId = resolveSoundEffectPlaybackDeviceId(button)

    if (!effectiveDeviceId) {
      setSoundEffectPlaybackState(button.id, 'idle')
      return
    }

    try {
      const audio = new Audio(button.audioFile.objectUrl) as HTMLAudioElement & {
        setSinkId?: (sinkId: string) => Promise<void>
      }
      audio.preload = 'auto'
      audio.volume = getCombinedOutputVolume(getFaderGain(soundEffectsVolume * 100), getFaderGain(button.volume * 100), masterGainFactor)
      audio.loop = button.repeatAlways

      await applySoundEffectOutputDevice(audio, button, effectiveDeviceId)

      if (soundEffectStartTokensRef.current[button.id] !== startToken) {
        audio.removeAttribute('src')
        audio.load()
        return
      }

      const playback: SoundEffectPlaybackInstance = {
        audio,
        objectUrl: button.audioFile.objectUrl,
        manualStop: false,
      }

      soundEffectPlaybackRefs.current[button.id] = playback
      const updateProgress = () => {
        const duration = audio.duration

        if (!Number.isFinite(duration) || duration <= 0) {
          return
        }

        setSoundEffectPlaybackProgress((current) => ({
          ...current,
          [button.id]: Math.min(1, Math.max(0, audio.currentTime / duration)),
        }))
        setSoundEffectPlaybackDurations((current) => ({ ...current, [button.id]: duration }))
      }
      audio.onloadedmetadata = updateProgress
      audio.ontimeupdate = updateProgress
      audio.onended = () => {
        if (playback.manualStop || soundEffectPlaybackRefs.current[button.id] !== playback) {
          return
        }

        delete soundEffectPlaybackRefs.current[button.id]
        setSoundEffectPlaybackProgress((current) => ({ ...current, [button.id]: 0 }))
        setSoundEffectPlaybackState(button.id, 'idle')
      }
      audio.onerror = () => {
        if (playback.manualStop || soundEffectPlaybackRefs.current[button.id] !== playback) {
          return
        }

        delete soundEffectPlaybackRefs.current[button.id]
        setSoundEffectPlaybackProgress((current) => ({ ...current, [button.id]: 0 }))
        setSoundEffectPlaybackState(button.id, 'idle')
        setSoundEffectOutputNotice(`Não foi possível reproduzir ${button.name}.`)
      }

      await audio.play()

      if (soundEffectStartTokensRef.current[button.id] !== startToken) {
        playback.manualStop = true
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
        delete soundEffectPlaybackRefs.current[button.id]
        return
      }

      setSoundEffectPlaybackState(button.id, 'playing')
    } catch (error) {
      stopSoundEffectInstance(button.id, 'idle')

      if (error instanceof OutputBusUnavailableError) {
        setSoundEffectOutputNotice(
          `${button.name} não foi reproduzido porque a saída "${error.deviceLabel}" está indisponível. Selecione outra saída ou altere essa opção nas configurações.`,
        )
        return
      }

      setSoundEffectOutputNotice(`Não foi possível reproduzir ${button.name} na saída "${getAudioOutputDeviceLabel(button.outputDeviceId)}".`)
    }
  }

  function cancelCrossfadeAnimation() {
    if (crossfadeFrameRef.current !== null) {
      window.cancelAnimationFrame(crossfadeFrameRef.current)
      crossfadeFrameRef.current = null
    }

    setIsTransitioning(false)
  }

  function cancelMicrophoneFadeAnimation() {
    if (microphoneFadeFrameRef.current !== null) {
      window.cancelAnimationFrame(microphoneFadeFrameRef.current)
      microphoneFadeFrameRef.current = null
    }
  }

  function applyTrackVolumes(nextVolumes: Record<TrackId, number>) {
    const volumes = {
      A: clampVolume(nextVolumes.A),
      B: clampVolume(nextVolumes.B),
    }

    trackPlayerRefs.current.A?.setVolumeNow(volumes.A)
    trackPlayerRefs.current.B?.setVolumeNow(volumes.B)
    setTracks((current) => ({
      ...current,
      A: {
        ...current.A,
        volume: volumes.A,
      },
      B: {
        ...current.B,
        volume: volumes.B,
      },
    }))
  }

  function getCrossfadePositionForProgress(targetTrack: TrackId, progress: number) {
    return targetTrack === 'B' ? -1 + progress * 2 : 1 - progress * 2
  }

  function getCrossfadeVolumesForProgress(targetTrack: TrackId, progress: number, sourceStartVolume: number) {
    const sourceVolume = sourceStartVolume * (1 - progress)
    const targetVolume = progress

    return targetTrack === 'B'
      ? {
          A: sourceVolume,
          B: targetVolume,
        }
      : {
          A: targetVolume,
          B: sourceVolume,
        }
  }

  function animateCrossfade(targetTrack: TrackId, sourceStartVolume: number) {
    const startedAt = performance.now()
    setIsTransitioning(true)

    function tick(now: number) {
      const elapsed = now - startedAt
      const progress = Math.min(1, elapsed / (crossfadeSeconds * 1000))
      const nextPosition = getCrossfadePositionForProgress(targetTrack, progress)
      const nextVolumes = getCrossfadeVolumesForProgress(targetTrack, progress, sourceStartVolume)

      setCrossfadePosition(nextPosition)
      applyTrackVolumes(nextVolumes)

      if (progress < 1) {
        crossfadeFrameRef.current = window.requestAnimationFrame(tick)
        return
      }

      crossfadeFrameRef.current = null
      setCrossfadePosition(getCrossfadePositionForProgress(targetTrack, 1))
      applyTrackVolumes(getCrossfadeVolumesForProgress(targetTrack, 1, sourceStartVolume))
      setIsTransitioning(false)
    }

    crossfadeFrameRef.current = window.requestAnimationFrame(tick)
  }

  async function handleAutoCrossfade() {
    cancelCrossfadeAnimation()

    const targetTrack: TrackId =
      tracks.A.isPlaying && !tracks.B.isPlaying
        ? 'B'
        : tracks.B.isPlaying && !tracks.A.isPlaying
          ? 'A'
          : crossfadePosition <= 0
            ? 'B'
            : 'A'

    if (!tracks[targetTrack].loadedItem) {
      return
    }

    const sourceTrack: TrackId = targetTrack === 'B' ? 'A' : 'B'
    const sourceStartVolume = clampVolume(tracks[sourceTrack].volume)
    const startVolumes = getCrossfadeVolumesForProgress(targetTrack, 0, sourceStartVolume)

    setCrossfadePosition(getCrossfadePositionForProgress(targetTrack, 0))
    applyTrackVolumes(startVolumes)

    const didStartTarget = await trackPlayerRefs.current[targetTrack]?.playNow()

    if (!didStartTarget) {
      setIsTransitioning(false)
      return
    }

    animateCrossfade(targetTrack, sourceStartVolume)
  }

  function handleCrossfadeSecondsChange(nextSeconds: number) {
    setCrossfadeSeconds(clampCrossfadeSeconds(nextSeconds))
  }

  const updateTrack = useCallback((trackId: TrackId, patch: Partial<TrackState>) => {
    setTracks((current) => ({
      ...current,
      [trackId]: {
        ...current[trackId],
        ...patch,
      },
    }))
  }, [])

  const updateVideoTrack = useCallback((_trackId: TrackId, patch: Partial<TrackState>) => {
    setVideoTrack((current) => ({
      ...current,
      ...patch,
    }))
  }, [])

  const updateImageTrack = useCallback((_trackId: TrackId, patch: Partial<TrackState>) => {
    setImageTrack((current) => ({
      ...current,
      ...patch,
    }))
  }, [])

  const handleResolvePlaylistItemDuration = useCallback((itemId: string, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) {
      return
    }

    setPlaylistTabs((currentTabs) =>
      currentTabs.map((tab) => ({
        ...tab,
        items: tab.items.map((item) => (item.id === itemId && item.duration !== duration ? { ...item, duration } : item)),
      })),
    )

    setTracks((currentTracks) => ({
      A:
        currentTracks.A.loadedItem?.id === itemId && currentTracks.A.loadedItem.duration !== duration
          ? {
              ...currentTracks.A,
              loadedItem: {
                ...currentTracks.A.loadedItem,
                duration,
              },
            }
          : currentTracks.A,
      B:
        currentTracks.B.loadedItem?.id === itemId && currentTracks.B.loadedItem.duration !== duration
          ? {
              ...currentTracks.B,
              loadedItem: {
                ...currentTracks.B.loadedItem,
                duration,
              },
            }
          : currentTracks.B,
    }))
  }, [])

  function requestTrackPlayback(trackId: TrackId) {
    setPlayRequests((current) => ({
      ...current,
      [trackId]: current[trackId] + 1,
    }))
  }

  function requestVideoTrackPlayback() {
    setVideoPlayRequestToken((current) => current + 1)
  }

  function requestImageTrackPlayback() {
    setImagePlayRequestToken((current) => current + 1)
  }

  function triggerTrackPlayback(trackId: TrackId) {
    requestTrackPlayback(trackId)
    window.setTimeout(() => {
      void trackPlayerRefs.current[trackId]?.playNow()
    }, 80)
  }

  function triggerVideoTrackPlayback() {
    requestVideoTrackPlayback()
    window.setTimeout(() => {
      void videoTrackPlayerRef.current?.playNow()
    }, 80)
  }

  function triggerImageTrackPlayback() {
    requestImageTrackPlayback()
    window.setTimeout(() => {
      void imageTrackPlayerRef.current?.playNow()
    }, 80)
  }

  function resolvePlaylistItem(itemId: string, playlistId?: string) {
    return playlistId
      ? playlistTabsRef.current.find((tab) => tab.id === playlistId)?.items.find((entry) => entry.id === itemId) ?? null
      : playlistTabsRef.current.flatMap((tab) => tab.items).find((entry) => entry.id === itemId) ?? null
  }

  function loadItemIntoTrack(trackId: TrackId, item: PlaylistItem, shouldPlay = false, initialCurrentTime = 0) {
    setTracks((current) => ({
      ...current,
      [trackId]: {
        ...emptyTrack(trackId),
        volume: current[trackId].volume,
        loadVersion: current[trackId].loadVersion + 1,
        playbackRate: 1,
        repeatEnabled: current[trackId].repeatEnabled,
        endAction: current[trackId].endAction,
        loadedItem: item,
        duration: item.duration ?? 0,
        currentTime: Math.max(0, initialCurrentTime),
      },
    }))

    if (shouldPlay) {
      triggerTrackPlayback(trackId)
    }
  }

  function loadItemIntoVideoTrack(item: PlaylistItem, shouldPlay = false, initialCurrentTime = 0) {
    if (!isVideoPlaylistItem(item)) {
      return
    }

    setVideoTrack((current) => ({
      ...emptyTrack('B'),
      volume: current.volume,
      loadVersion: current.loadVersion + 1,
      playbackRate: 1,
      repeatEnabled: current.repeatEnabled,
      endAction: current.endAction,
      loadedItem: item,
      duration: item.duration ?? 0,
      currentTime: Math.max(0, initialCurrentTime),
    }))

    if (shouldPlay) {
      triggerVideoTrackPlayback()
    }
  }

  function loadItemIntoImageTrack(item: PlaylistItem, shouldPlay = false, initialCurrentTime = 0) {
    if (!isImagePlaylistItem(item)) {
      return
    }

    const currentTrack = imageTrackRef.current
    const shouldAutoPlay = shouldPlay || currentTrack.endAction === 'playlist'

    setImageTrack((current) => ({
      ...emptyTrack('B'),
      volume: current.volume,
      loadVersion: current.loadVersion + 1,
      playbackRate: 1,
      repeatEnabled: current.repeatEnabled,
      endAction: current.endAction,
      imageDisplayDuration: current.imageDisplayDuration,
      imageTransition: current.imageTransition,
      loadedItem: item,
      duration: item.duration ?? current.imageDisplayDuration,
      currentTime: Math.max(0, initialCurrentTime),
      isPlaying: shouldAutoPlay,
      isPaused: false,
    }))

    if (shouldAutoPlay) {
      triggerImageTrackPlayback()
    }
  }

  function assignItemToTrack(trackId: TrackId, itemId: string, shouldPlay = false, playlistId?: string) {
    const item = resolvePlaylistItem(itemId, playlistId)

    if (!item) {
      return
    }

    if (isVisualPlaylistItem(item)) {
      setVisualMediaRedirectPrompt({
        itemId: item.id,
        itemName: item.name,
        target: isImagePlaylistItem(item) ? 'image' : 'video',
        source: 'audio-track',
        playlistId,
      })
      return
    }

    loadItemIntoTrack(trackId, item, shouldPlay)
  }

  async function sendVideoPreviewToVideoPlayer(
    itemId: string,
    playlistId: string | undefined,
    currentTime: number,
    projectionDisplayId?: number,
    previewBrightness?: number,
    previewContrast?: number,
    previewCropEnabled?: boolean,
    previewCropX?: number,
    previewCropY?: number,
    previewCropTop?: number,
    previewCropRight?: number,
    previewCropBottom?: number,
    previewCropLeft?: number,
    previewRotation?: number,
    previewTextEnabled?: boolean,
    previewText?: string,
    previewTextX?: number,
    previewTextY?: number,
    previewTextWidth?: number,
    previewTextHeight?: number,
    previewTextFont?: string,
    previewTextFontSize?: number,
    previewTextAlign?: string,
    previewTextBold?: boolean,
    previewTextItalic?: boolean,
    previewTextUnderline?: boolean,
    previewTextColor?: string,
    previewTextBackgroundColor?: string,
    previewTextOpacity?: number,
  ) {
    const item = resolvePlaylistItem(itemId, playlistId)

    if (!item || !isVisualPlaylistItem(item)) {
      return
    }

    const nextDisplayMode: TrackBDisplayMode = isImagePlaylistItem(item) ? 'image' : 'video'
    const conflictingPlayer = nextDisplayMode === 'image' ? videoTrackPlayerRef.current : imageTrackPlayerRef.current

    if (conflictingPlayer?.isProjectionActiveNow()) {
      const confirmed = await confirmProjectionReplace(nextDisplayMode === 'image' ? 'image' : 'video')

      if (!confirmed) {
        void window.playerDesktop.closeProjection()
        return
      }

      conflictingPlayer.clearProjectionStateNow()
    }

    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    trackBDisplayModeRef.current = nextDisplayMode
    setTrackBDisplayMode(nextDisplayMode)
    setIsEffectsModeEnabled(false)

    const normalizedPreviewText = typeof previewText === 'string' ? previewText.trim().slice(0, 500) : ''
    const previewTextPatch = {
      previewTextEnabled: Boolean(previewTextEnabled) && normalizedPreviewText.length > 0,
      previewText: normalizedPreviewText,
      previewTextX: typeof previewTextX === 'number' && Number.isFinite(previewTextX) ? clampPreviewCropAxis(previewTextX) : null,
      previewTextY: typeof previewTextY === 'number' && Number.isFinite(previewTextY) ? clampPreviewCropAxis(previewTextY) : null,
      previewTextWidth:
        typeof previewTextWidth === 'number' && Number.isFinite(previewTextWidth) ? clampPreviewCropAxis(previewTextWidth) : null,
      previewTextHeight:
        typeof previewTextHeight === 'number' && Number.isFinite(previewTextHeight) ? clampPreviewCropAxis(previewTextHeight) : null,
      previewTextFont: normalizePreviewTextFont(previewTextFont),
      previewTextFontSize:
        typeof previewTextFontSize === 'number' && Number.isFinite(previewTextFontSize)
          ? clampPreviewTextSize(previewTextFontSize)
          : null,
      previewTextAlign: normalizePreviewTextAlign(previewTextAlign),
      previewTextBold: Boolean(previewTextBold),
      previewTextItalic: Boolean(previewTextItalic),
      previewTextUnderline: Boolean(previewTextUnderline),
      previewTextColor: normalizePreviewTextColor(previewTextColor),
      previewTextBackgroundColor: normalizePreviewTextColor(previewTextBackgroundColor),
      previewTextOpacity:
        typeof previewTextOpacity === 'number' && Number.isFinite(previewTextOpacity)
          ? clampPreviewTextOpacity(previewTextOpacity)
          : null,
    }

    if (nextDisplayMode === 'image') {
      loadItemIntoImageTrack(item, true, currentTime)
      updateImageTrack('B', {
        previewBrightness:
          typeof previewBrightness === 'number' && Number.isFinite(previewBrightness)
            ? clampPreviewVisualAdjustment(previewBrightness)
            : null,
        previewContrast:
          typeof previewContrast === 'number' && Number.isFinite(previewContrast)
            ? clampPreviewVisualAdjustment(previewContrast)
            : null,
        previewCropEnabled: Boolean(previewCropEnabled),
        previewCropX:
          typeof previewCropX === 'number' && Number.isFinite(previewCropX) ? clampPreviewCropAxis(previewCropX) : null,
        previewCropY:
          typeof previewCropY === 'number' && Number.isFinite(previewCropY) ? clampPreviewCropAxis(previewCropY) : null,
        previewCropTop:
          typeof previewCropTop === 'number' && Number.isFinite(previewCropTop) ? clampPreviewCropAxis(previewCropTop) : null,
        previewCropRight:
          typeof previewCropRight === 'number' && Number.isFinite(previewCropRight) ? clampPreviewCropAxis(previewCropRight) : null,
        previewCropBottom:
          typeof previewCropBottom === 'number' && Number.isFinite(previewCropBottom) ? clampPreviewCropAxis(previewCropBottom) : null,
        previewCropLeft:
          typeof previewCropLeft === 'number' && Number.isFinite(previewCropLeft) ? clampPreviewCropAxis(previewCropLeft) : null,
        previewRotation:
          typeof previewRotation === 'number' && Number.isFinite(previewRotation) ? normalizePreviewRotation(previewRotation) : null,
        ...previewTextPatch,
      })
      setImageAutoProjectionRequest((current) => ({
        token: current.token + 1,
        displayId: projectionDisplayId,
      }))
      return
    }

    loadItemIntoVideoTrack(item, true, currentTime)
    updateVideoTrack('B', {
      previewBrightness:
        typeof previewBrightness === 'number' && Number.isFinite(previewBrightness)
          ? clampPreviewVisualAdjustment(previewBrightness)
          : null,
      previewContrast:
        typeof previewContrast === 'number' && Number.isFinite(previewContrast)
          ? clampPreviewVisualAdjustment(previewContrast)
          : null,
      previewCropEnabled: Boolean(previewCropEnabled),
      previewCropX: typeof previewCropX === 'number' && Number.isFinite(previewCropX) ? clampPreviewCropAxis(previewCropX) : null,
      previewCropY: typeof previewCropY === 'number' && Number.isFinite(previewCropY) ? clampPreviewCropAxis(previewCropY) : null,
      previewCropTop:
        typeof previewCropTop === 'number' && Number.isFinite(previewCropTop) ? clampPreviewCropAxis(previewCropTop) : null,
      previewCropRight:
        typeof previewCropRight === 'number' && Number.isFinite(previewCropRight) ? clampPreviewCropAxis(previewCropRight) : null,
      previewCropBottom:
        typeof previewCropBottom === 'number' && Number.isFinite(previewCropBottom) ? clampPreviewCropAxis(previewCropBottom) : null,
      previewCropLeft:
        typeof previewCropLeft === 'number' && Number.isFinite(previewCropLeft) ? clampPreviewCropAxis(previewCropLeft) : null,
      previewRotation:
        typeof previewRotation === 'number' && Number.isFinite(previewRotation) ? normalizePreviewRotation(previewRotation) : null,
      ...previewTextPatch,
    })
    setVideoAutoProjectionRequest((current) => ({
      token: current.token + 1,
      displayId: projectionDisplayId,
    }))
  }

  function handleSendItemToVideoPlayer(itemId: string, playlistId?: string) {
    const item = resolvePlaylistItem(itemId, playlistId)

    if (!item || !isVideoPlaylistItem(item)) {
      return
    }

    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    trackBDisplayModeRef.current = 'video'
    setTrackBDisplayMode('video')
    setIsEffectsModeEnabled(false)
    loadItemIntoVideoTrack(item, false, 0)
  }

  function handleSendItemToImagePlayer(itemId: string, playlistId?: string) {
    const item = resolvePlaylistItem(itemId, playlistId)

    if (!item || !isImagePlaylistItem(item)) {
      return
    }

    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    trackBDisplayModeRef.current = 'image'
    setTrackBDisplayMode('image')
    setIsEffectsModeEnabled(false)
    loadItemIntoImageTrack(item, false, 0)
  }

  function handleDropItemOnVideoPlayer(itemId: string) {
    const item = resolvePlaylistItem(itemId)

    if (!item) {
      return
    }

    if (!isVisualPlaylistItem(item)) {
      setTrackBAudioRedirectPrompt({
        itemId: item.id,
        itemName: item.name,
      })
      return
    }

    if (isImagePlaylistItem(item)) {
      setVisualMediaRedirectPrompt({
        itemId: item.id,
        itemName: item.name,
        target: 'image',
        source: 'video-player',
      })
      return
    }

    handleSendItemToVideoPlayer(item.id)
  }

  function handleDropItemOnImagePlayer(itemId: string) {
    const item = resolvePlaylistItem(itemId)

    if (!item) {
      return
    }

    if (!isVisualPlaylistItem(item)) {
      setTrackBAudioRedirectPrompt({
        itemId: item.id,
        itemName: item.name,
      })
      return
    }

    if (isVideoPlaylistItem(item)) {
      setVisualMediaRedirectPrompt({
        itemId: item.id,
        itemName: item.name,
        target: 'video',
        source: 'image-player',
      })
      return
    }

    handleSendItemToImagePlayer(item.id)
  }

  function executePlaylistItemOnTrack(trackId: TrackId, itemId: string, nextVolume?: number, stopOppositeTrack = false, playlistId?: string) {
    const item = resolvePlaylistItem(itemId, playlistId)

    if (!item) {
      return
    }

    if (stopOppositeTrack) {
      const oppositeTrackId: TrackId = trackId === 'A' ? 'B' : 'A'
      trackPlayerRefs.current[oppositeTrackId]?.stopNow()
    }

    if (typeof nextVolume === 'number') {
      setTracks((current) => ({
        ...current,
        [trackId]: {
          ...current[trackId],
          volume: clampVolume(nextVolume),
        },
      }))
    }

    loadItemIntoTrack(trackId, item, true)
  }

  function setTrackPlaybackMode(trackId: TrackId, mode: TrackPlaybackMode) {
    setTracks((current) => ({
      ...current,
      [trackId]: {
        ...current[trackId],
        repeatEnabled: mode === 'repeat',
        endAction: mode === 'next-on-b' || mode === 'playlist' ? mode : 'none',
      },
    }))
  }

  function handleTrackEnded(trackId: TrackId) {
    const currentTracks = tracksRef.current
    const sourceTrack = currentTracks[trackId]

    if (!sourceTrack.loadedItem || sourceTrack.repeatEnabled || sourceTrack.endAction === 'none') {
      return
    }

    if (sourceTrack.endAction === 'next-on-b') {
      const targetTrack: TrackId = trackId === 'A' ? 'B' : 'A'

      if (!currentTracks[targetTrack].loadedItem || currentTracks[targetTrack].isPlaying) {
        return
      }

      triggerTrackPlayback(targetTrack)
      return
    }

    const currentIndex = getPlaylistItemIndex(playlistItemsRef.current, sourceTrack.loadedItem)

    if (currentIndex < 0) {
      return
    }

    const nextItem = playlistItemsRef.current[currentIndex + 1]

    if (!nextItem) {
      return
    }

    loadItemIntoTrack(trackId, nextItem, true)
  }

  function handleVideoTrackEnded() {
    const sourceTrack = videoTrackRef.current

    if (!sourceTrack.loadedItem || sourceTrack.repeatEnabled || sourceTrack.endAction === 'none') {
      return
    }

    const nextVideoIndex = getAdjacentVideoPlaylistIndex(playlistItemsRef.current, sourceTrack.loadedItem, 1)
    const nextVideoItem = nextVideoIndex >= 0 ? playlistItemsRef.current[nextVideoIndex] : null

    if (nextVideoItem) {
      loadItemIntoVideoTrack(nextVideoItem, true)
    }
  }

  function handleImageTrackEnded() {
    const sourceTrack = imageTrackRef.current

    if (!sourceTrack.loadedItem || sourceTrack.endAction === 'none') {
      return
    }

    const nextImageIndex = getAdjacentImagePlaylistIndex(playlistItemsRef.current, sourceTrack.loadedItem, 1)

    if (nextImageIndex >= 0) {
      loadItemIntoImageTrack(playlistItemsRef.current[nextImageIndex], true)
      return
    }

    if (sourceTrack.repeatEnabled) {
      const firstImageIndex = playlistItemsRef.current.findIndex(isImagePlaylistItem)
      if (firstImageIndex >= 0) {
        loadItemIntoImageTrack(playlistItemsRef.current[firstImageIndex], true)
      }
    }
  }

  function handleLoadAdjacent(trackId: TrackId, direction: -1 | 1) {
    const currentIndex = getPlaylistItemIndex(playlistItems, tracks[trackId].loadedItem)

    if (currentIndex < 0) {
      return
    }

    const nextItem = playlistItems[currentIndex + direction]

    if (!nextItem) {
      return
    }

    assignItemToTrack(trackId, nextItem.id, true)
  }

  function getAdjacentVideoPlaylistIndex(items: PlaylistItem[], currentItem: PlaylistItem | null, direction: -1 | 1) {
    return getAdjacentMediaPlaylistIndex(items, currentItem, direction, isVideoPlaylistItem)
  }

  function getAdjacentImagePlaylistIndex(items: PlaylistItem[], currentItem: PlaylistItem | null, direction: -1 | 1) {
    return getAdjacentMediaPlaylistIndex(items, currentItem, direction, isImagePlaylistItem)
  }

  function getAdjacentMediaPlaylistIndex(
    items: PlaylistItem[],
    currentItem: PlaylistItem | null,
    direction: -1 | 1,
    predicate: (item: PlaylistItem) => boolean,
  ) {
    const currentIndex = getPlaylistItemIndex(items, currentItem)

    if (currentIndex < 0) {
      return -1
    }

    for (let index = currentIndex + direction; index >= 0 && index < items.length; index += direction) {
      if (predicate(items[index])) {
        return index
      }
    }

    return -1
  }

  function handleLoadAdjacentVideo(_trackId: TrackId, direction: -1 | 1) {
    const nextVideoIndex = getAdjacentVideoPlaylistIndex(playlistItems, videoTrack.loadedItem, direction)

    if (nextVideoIndex < 0) {
      return
    }

    loadItemIntoVideoTrack(playlistItems[nextVideoIndex], true)
  }

  function handleLoadAdjacentImage(_trackId: TrackId, direction: -1 | 1) {
    const nextImageIndex = getAdjacentImagePlaylistIndex(playlistItems, imageTrack.loadedItem, direction)

    if (nextImageIndex >= 0) {
      loadItemIntoImageTrack(playlistItems[nextImageIndex], true)
      return
    }

    if (direction === 1 && imageTrack.repeatEnabled) {
      const firstImageIndex = playlistItems.findIndex(isImagePlaylistItem)
      if (firstImageIndex >= 0) {
        loadItemIntoImageTrack(playlistItems[firstImageIndex], true)
      }
    }
  }

  function setVideoTrackPlaybackMode(_trackId: TrackId, mode: TrackPlaybackMode) {
    setVideoTrack((current) => ({
      ...current,
      repeatEnabled: mode === 'repeat',
      endAction: mode === 'next-on-b' || mode === 'playlist' ? mode : 'none',
    }))
  }

  function setImageTrackPlaybackMode(_trackId: TrackId, mode: TrackPlaybackMode) {
    setImageTrack((current) => ({
      ...current,
      repeatEnabled: mode === 'repeat',
      endAction: mode === 'next-on-b' || mode === 'playlist' ? mode : 'none',
    }))
  }

  function handleShowTrackBPanel() {
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setIsRecordingPanelVisible(false)
    setIsEffectsModeEnabled(false)
    trackBDisplayModeRef.current = 'audio'
    setTrackBDisplayMode('audio')
  }

  function handleConfirmTrackBAudioRedirect() {
    if (!trackBAudioRedirectPrompt) {
      return
    }

    const item = resolvePlaylistItem(trackBAudioRedirectPrompt.itemId, trackBAudioRedirectPrompt.playlistId)
    setTrackBAudioRedirectPrompt(null)

    if (!item) {
      return
    }

    setIsRecordingPanelVisible(false)
    setIsEffectsModeEnabled(false)
    trackBDisplayModeRef.current = 'audio'
    setTrackBDisplayMode('audio')
    loadItemIntoTrack('B', item, false)
  }

  function handleConfirmVisualMediaRedirect() {
    if (!visualMediaRedirectPrompt) {
      return
    }

    const { itemId, playlistId } = visualMediaRedirectPrompt
    const target = visualMediaRedirectPrompt.target
    setVisualMediaRedirectPrompt(null)

    if (target === 'image') {
      handleSendItemToImagePlayer(itemId, playlistId)
      return
    }

    handleSendItemToVideoPlayer(itemId, playlistId)
  }

  function confirmProjectionReplace(source: 'video' | 'image'): Promise<boolean> {
    setProjectionReplacePrompt({ source })
    return new Promise((resolve) => {
      projectionReplaceResolveRef.current = resolve
    })
  }

  async function requestProjectionSwitch(source: 'video' | 'image'): Promise<boolean> {
    const otherPlayer = source === 'video' ? imageTrackPlayerRef.current : videoTrackPlayerRef.current

    if (!otherPlayer?.isProjectionActiveNow()) {
      return true
    }

    const confirmed = await confirmProjectionReplace(source)

    if (!confirmed) {
      return false
    }

    await otherPlayer.closeProjectionNow()
    return true
  }

  function handleCancelProjectionReplace() {
    projectionReplaceResolveRef.current?.(false)
    projectionReplaceResolveRef.current = null
    setProjectionReplacePrompt(null)
  }

  function handleConfirmProjectionReplace() {
    projectionReplaceResolveRef.current?.(true)
    projectionReplaceResolveRef.current = null
    setProjectionReplacePrompt(null)
  }

  function handlePlayAnnouncement(announcementId: 'campainha' | 'boasvindas' | 'inicio' | 'intervalo' | 'despedida' | 'sino') {
    const announcementSource =
      announcementId === 'boasvindas'
        ? anuncioBoasVindasSound
        : announcementId === 'sino'
          ? anuncioSinoSound
        : announcementId === 'inicio'
        ? anuncioInicioSound
        : announcementId === 'intervalo'
          ? anuncioIntervaloSound
          : announcementId === 'despedida'
            ? anuncioDespedidaSound
            : campainhaSound

    if (!bellAudioRef.current) {
      const announcementAudio = new Audio(announcementSource)
      announcementAudio.preload = 'auto'
      bellAudioRef.current = announcementAudio
    }

    const bellAudio = bellAudioRef.current

    if (!bellAudio) {
      return
    }

    if (bellAudio.src !== announcementSource) {
      bellAudio.src = announcementSource
      bellAudio.load()
    }

    bellAudio.pause()
    bellAudio.currentTime = 0
    bellAudio.volume = clampVolume(masterGainFactor)
    void bellAudio.play().catch(() => {
      // Ignore transient playback failures if the media element is still resolving.
    })
  }

  function handleShowEffectsModePanel() {
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setIsRecordingPanelVisible(false)
    trackBDisplayModeRef.current = 'audio'
    setTrackBDisplayMode('audio')
    setIsEffectsModeEnabled(true)
  }

  function handleShowVideoPlayerPanel() {
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setIsRecordingPanelVisible(false)
    trackBDisplayModeRef.current = 'video'
    setTrackBDisplayMode('video')
    setIsEffectsModeEnabled(false)
  }

  function handleCurrentProjectorBlackoutRemovalChange(nextValue: boolean) {
    setIsCurrentProjectorBlackoutRemoved(nextValue)
    void window.playerDesktop.setIdleProjectionSuppressed(nextValue)
  }

  function handleVideoPlayerContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    setVideoPlayerContextMenu({
      x: Math.min(event.clientX, window.innerWidth - 312),
      y: Math.min(event.clientY, window.innerHeight - 86),
    })
  }

  function handleShowImagePlayerPanel() {
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setIsRecordingPanelVisible(false)
    trackBDisplayModeRef.current = 'image'
    setTrackBDisplayMode('image')
    setIsEffectsModeEnabled(false)
  }

  function handleShowRecordingPanel() {
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setIsRecordingPanelVisible(true)
    trackBDisplayModeRef.current = 'audio'
    setTrackBDisplayMode('audio')
    setIsEffectsModeEnabled(false)
  }

  function handleShowDmxPanel() {
    setTrackBAudioRedirectPrompt(null)
    setVisualMediaRedirectPrompt(null)
    setIsRecordingPanelVisible(false)
    trackBDisplayModeRef.current = 'dmx'
    setTrackBDisplayMode('dmx')
    setIsEffectsModeEnabled(false)
  }

  function showLumikitNotice(message: string, kind: 'success' | 'error' = 'success', force = false) {
    const shouldShow =
      force ||
      (kind === 'success' && lumikitSettingsRef.current.showSuccessNotifications) ||
      (kind === 'error' && lumikitSettingsRef.current.showErrorNotifications)

    if (!shouldShow) {
      return
    }

    setLumikitNotice({ message, kind })
  }

  function showSettingsMessage(message: string, tone: SettingsMessageTone = 'info', source = 'Configurações') {
    setSettingsMessageDialog({
      source,
      title: tone === 'success' ? 'Concluído' : tone === 'error' ? 'Aviso' : 'Informação',
      message,
      tone,
    })
  }

  function closeSettingsDialog() {
    setIsSettingsOpen(false)
    setLearningShortcutActionId(null)
    setShortcutConflictState(null)
    setSettingsMessageDialog(null)
  }

  function handleLockPasswordChange(nextValue: string) {
    setLockPassword(nextValue)
  }

  async function handleInterfaceZoomChange(nextZoomPercent: InterfaceZoomPercent) {
    try {
      const appliedZoomPercent = normalizeInterfaceZoomPercent(await window.playerDesktop.setInterfaceZoom(nextZoomPercent))
      setInterfaceZoomPercent(appliedZoomPercent)
    } catch {
      showSettingsMessage('Não foi possível aplicar o zoom da interface.', 'error', 'Projetores')
    }
  }

  async function handleResetInterfaceZoom() {
    try {
      const appliedZoomPercent = normalizeInterfaceZoomPercent(await window.playerDesktop.resetInterfaceZoom())
      setInterfaceZoomPercent(appliedZoomPercent)
    } catch {
      showSettingsMessage('Não foi possível restaurar o zoom da interface.', 'error', 'Projetores')
    }
  }

  function handleLockSystem() {
    setSettingsMessageDialog(null)
    setInfoDialog(null)
    setLockScreenPassword('')
    setLockScreenError('')
    setIsSystemLocked(true)
    void window.playerDesktop.setAlwaysOnTop(true)
  }

  function unlockSystem() {
    setIsSystemLocked(false)
    setLockScreenPassword('')
    setLockScreenError('')
    void window.playerDesktop.setAlwaysOnTop(false)
  }

  function handleUnlockSystem() {
    const effectivePassword = lockPassword.trim() || SYSTEM_ACCESS_PASSWORD

    if (lockScreenPassword !== effectivePassword) {
      setLockScreenError('Senha incorreta. Tente novamente.')
      return
    }

    unlockSystem()
  }

  function handleLumikitHostDraftChange(nextValue: string) {
    setLumikitHostDraft(nextValue)

    try {
      const normalizedInput = normalizeLumikitHostInput(nextValue, lumikitSettings.protocol)
      setLumikitSettings((current) => ({
        ...current,
        host: normalizedInput.host,
        protocol: normalizedInput.protocol,
      }))
    } catch {
      // Mantemos o rascunho enquanto a pessoa digita e validamos com mensagem apenas ao sair do campo ou testar.
    }
  }

  function normalizeLumikitHostDraft() {
    try {
      const normalizedInput = normalizeLumikitHostInput(lumikitHostDraft, lumikitSettings.protocol)
      setLumikitHostDraft(normalizedInput.host)
      setLumikitSettings((current) => ({
        ...current,
        host: normalizedInput.host,
        protocol: normalizedInput.protocol,
      }))
    } catch (error) {
      showSettingsMessage(error instanceof Error ? error.message : 'IP ou endereço inválido para o Web Remote do Lumikit Show.', 'error', 'Lumikit Show')
    }
  }

  async function handleTestLumikitConnection() {
    try {
      const normalizedInput = normalizeLumikitHostInput(lumikitHostDraft, lumikitSettings.protocol)
      const nextSettings = {
        ...lumikitSettings,
        host: normalizedInput.host,
        protocol: normalizedInput.protocol,
      }
      const baseUrl = getLumikitBaseUrl(nextSettings)
      setLumikitSettings(nextSettings)
      setLumikitHostDraft(normalizedInput.host)
      const result = await requestLumikitUrl(baseUrl, nextSettings.requestTimeoutMs)

      if (result.status === 'success') {
        showSettingsMessage('Conexão com o Lumikit realizada com sucesso.', 'success', 'Lumikit Show')
        return
      }

      showSettingsMessage(
        `Não foi possível conectar ao Lumikit em ${baseUrl}. Verifique se o WebRemote está ativo no Lumikit Show e se o IP está correto.`,
        'error',
        'Lumikit Show',
      )
    } catch (error) {
      showSettingsMessage(error instanceof Error ? error.message : 'Não foi possível conectar ao Lumikit.', 'error', 'Lumikit Show')
    }
  }

  async function sendLumikitCommand(button: LumikitCueButton, command: 'press' | 'release', pathOrUrl: string, activeAfter?: boolean) {
    if (!lumikitSettingsRef.current.enabled) {
      const message = 'A integração com o Lumikit está desativada nas Configurações.'
      showLumikitNotice(message, 'error', true)
      return { ok: false, message }
    }

    try {
      buildLumikitUrl(pathOrUrl, lumikitSettingsRef.current)
    } catch (error) {
      const message = error instanceof Error ? error.message : `URL inválida no botão "${button.label}".`
      showLumikitNotice(message, 'error', true)
      return { ok: false, message }
    }

    const throttleKey = `${button.id}:${command}`
    const now = Date.now()

    if (now - (lumikitCommandThrottleRef.current[throttleKey] ?? 0) < 160) {
      return { ok: false, message: '' }
    }

    lumikitCommandThrottleRef.current[throttleKey] = now
    setLumikitPendingButtonIds((current) => new Set(current).add(button.id))

    try {
      const url = buildLumikitUrl(pathOrUrl, lumikitSettingsRef.current)
      const result = await requestLumikitUrl(url, lumikitSettingsRef.current.requestTimeoutMs)

      if (result.status !== 'success') {
        const message = result.timedOut ? 'Tempo limite ao enviar comando para o Lumikit.' : result.message || 'Não foi possível comunicar com o Lumikit.'
        showLumikitNotice(message, 'error', true)
        return { ok: false, message }
      }

      showLumikitNotice(`Comando enviado: ${button.label}.`, 'success')
      return { ok: true, message: '' }
    } finally {
      setLumikitPendingButtonIds((current) => {
        const nextIds = new Set(current)
        nextIds.delete(button.id)
        return nextIds
      })

      if (activeAfter === false) {
        setLumikitButtons((current) =>
          current.map((candidate) => (candidate.id === button.id ? { ...candidate, isActive: false } : candidate)),
        )
      }
    }
  }

  async function handleLumikitButtonCommand(buttonId: string, command: 'press' | 'release', activeAfter?: boolean) {
    const button = lumikitButtons.find((candidate) => candidate.id === buttonId)

    if (!button) {
      return
    }

    if (!button.enabled) {
      showLumikitNotice(`O botão "${button.label}" está desativado.`, 'error', true)
      return
    }

    const pathOrUrl = command === 'press' ? button.pressPathOrUrl : button.releasePathOrUrl
    const result = await sendLumikitCommand(button, command, pathOrUrl, activeAfter)

    setLumikitButtons((current) =>
      current.map((candidate) => {
        if (candidate.id !== button.id) {
          return candidate
        }

        if (result.ok) {
          return {
            ...candidate,
            isActive: activeAfter ?? candidate.isActive,
            lastError: undefined,
          }
        }

        return {
          ...candidate,
          isActive: activeAfter === false ? false : candidate.isActive,
          lastError: result.message || candidate.lastError,
        }
      }),
    )
  }

  async function handleLumikitBlackoutToggle() {
    const blackoutButton: LumikitCueButton = {
      id: 'lumikit-blackout',
      label: 'Blackout',
      pressPathOrUrl: '/services/main_set_blackout_on',
      releasePathOrUrl: '/services/main_set_blackout_off',
      mode: 'toggle',
      isActive: isLumikitBlackoutActive,
      enabled: true,
      actionId: 'lumikit.blackout.toggle',
    }
    const nextActiveState = !isLumikitBlackoutActive
    const command = nextActiveState ? 'press' : 'release'
    const pathOrUrl = nextActiveState ? blackoutButton.pressPathOrUrl : blackoutButton.releasePathOrUrl
    const result = await sendLumikitCommand(blackoutButton, command, pathOrUrl, nextActiveState)

    if (result.ok) {
      setIsLumikitBlackoutActive(nextActiveState)
    }
  }

  function handleUpdateLumikitButton(buttonId: string, patch: Partial<LumikitCueButton>) {
    setLumikitButtons((current) =>
      current.map((button, index) =>
        button.id === buttonId
          ? normalizeLumikitCueButton(
              {
                ...button,
                ...patch,
              },
              index,
            )
          : button,
      ),
    )
  }

  function handleSoundEffectsVolumeChange(nextVolume: number) {
    const clampedVolume = clampVolume(nextVolume)
    volumeFadeValuesRef.current['sound-effects'] = clampedVolume

    soundEffectsLastAudibleVolumeRef.current = getLastAudibleVolume(
      soundEffectsLastAudibleVolumeRef.current,
      clampedVolume,
      volumeFadeFramesRef.current['sound-effects'] !== null && volumeFadeFramesRef.current['sound-effects'] !== undefined,
    )

    setSoundEffectsVolume(clampedVolume)
  }

  function handleToggleSoundEffectsMute() {
    const currentVolume = clampVolume(soundEffectsVolume)

    if (currentVolume > 0.0001) {
      soundEffectsLastAudibleVolumeRef.current = currentVolume
      setSoundEffectsVolume(0)
      return
    }

    setSoundEffectsVolume(Math.min(1, Math.max(0.05, soundEffectsLastAudibleVolumeRef.current || DEFAULT_EFFECTS_VOLUME)))
  }

  function handleRenameSoundEffectButton(buttonId: string, nextName: string) {
    setSoundEffectButtons((current) =>
      current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              name: nextName,
            }
          : button,
      ),
    )
  }

  function handleSoundEffectButtonVolumeChange(buttonId: string, nextVolume: number) {
    const clampedVolume = clampVolume(nextVolume)
    const fadeKey = `sound-effect-button:${buttonId}`
    volumeFadeValuesRef.current[fadeKey] = clampedVolume
    soundEffectButtonLastAudibleVolumesRef.current[buttonId] = getLastAudibleVolume(
      soundEffectButtonLastAudibleVolumesRef.current[buttonId] ?? clampedVolume,
      clampedVolume,
      volumeFadeFramesRef.current[fadeKey] !== null && volumeFadeFramesRef.current[fadeKey] !== undefined,
    )

    setSoundEffectButtons((current) =>
      current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              volume: clampedVolume,
            }
          : button,
      ),
    )
  }

  function animateMiddleClickVolumeFade(
    key: string,
    currentVolume: number,
    lastAudibleVolume: number,
    applyVolume: (nextVolume: number) => void,
  ) {
    const activeFrame = volumeFadeFramesRef.current[key]
    const activeTargetVolume = volumeFadeTargetsRef.current[key]
    const shouldReverseCurrentFade = activeFrame !== null && activeFrame !== undefined && activeTargetVolume !== null && activeTargetVolume !== undefined

    if (activeFrame !== null && activeFrame !== undefined) {
      window.cancelAnimationFrame(activeFrame)
    }

    const startVolume = clampVolume(volumeFadeValuesRef.current[key] ?? currentVolume)
    const targetVolume = shouldReverseCurrentFade
      ? getInterruptedFadeTarget(activeTargetVolume, lastAudibleVolume)
      : getMiddleClickFadeTarget(startVolume, lastAudibleVolume)
    const durationMs = faderMiddleClickFadeSeconds * 1000
    const startedAt = performance.now()
    volumeFadeTargetsRef.current[key] = targetVolume

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs)
      const easedProgress = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2
      const nextVolume = startVolume + (targetVolume - startVolume) * easedProgress

      volumeFadeValuesRef.current[key] = nextVolume
      applyVolume(nextVolume)

      if (progress < 1) {
        volumeFadeFramesRef.current[key] = window.requestAnimationFrame(tick)
        return
      }

      volumeFadeFramesRef.current[key] = null
      volumeFadeTargetsRef.current[key] = null
    }

    volumeFadeFramesRef.current[key] = window.requestAnimationFrame(tick)
  }

  function toggleSoundEffectsFade() {
    animateMiddleClickVolumeFade(
      'sound-effects',
      soundEffectsVolume,
      soundEffectsLastAudibleVolumeRef.current,
      handleSoundEffectsVolumeChange,
    )
  }

  function toggleSoundEffectButtonFade(buttonId: string) {
    const button = soundEffectButtons.find((current) => current.id === buttonId)

    if (!button) {
      return
    }

    animateMiddleClickVolumeFade(
      `sound-effect-button:${buttonId}`,
      button.volume,
      soundEffectButtonLastAudibleVolumesRef.current[buttonId] ?? button.volume,
      (nextVolume) => handleSoundEffectButtonVolumeChange(buttonId, nextVolume),
    )
  }

  function handleSoundEffectButtonRepeatAlwaysChange(buttonId: string, repeatAlways: boolean) {
    setSoundEffectButtons((current) =>
      current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              repeatAlways,
            }
          : button,
      ),
    )
  }

  function handleDefaultSoundEffectOutputDeviceChange(deviceId: string) {
    setDefaultSoundEffectOutputDeviceId(normalizeAudioOutputDeviceId(deviceId))
  }

  function handleAlternativeDefaultOutputDeviceChange(deviceId: string) {
    setAlternativeDefaultOutputDeviceId(normalizeAudioOutputDeviceId(deviceId))
  }

  function handlePrivatePreviewOutputDeviceChange(deviceId: string) {
    setPrivatePreviewOutputDeviceId(normalizeAudioOutputDeviceId(deviceId))
  }

  function handleUnavailableEffectOutputBehaviorChange(nextBehavior: UnavailableEffectOutputBehavior) {
    setUnavailableEffectOutputBehavior(nextBehavior)
  }

  function handleCloseInfoDialog() {
    setInfoDialog(null)
  }

  function handleOpenHelp() {
    setInfoDialog({
      title: 'Ajuda',
      message: 'Créditos do Media Player Show.',
      kind: 'credits',
    })
  }

  function handleOpenCreditsWhatsapp() {
    void window.playerDesktop.openExternalLink('https://wa.me/5519993656687')
  }

  function handleMainTrackOutputWarning(trackId: TrackId, message: string) {
    setInfoDialog({
      title: trackId === 'A' ? 'Pista A' : 'Pista B',
      message,
    })

    if (trackId === 'A') {
      updateTrack('A', { error: message })
      return
    }

    if (trackBDisplayModeRef.current === 'video') {
      updateVideoTrack('B', { error: message })
      return
    }

    if (trackBDisplayModeRef.current === 'audio') {
      updateTrack('B', { error: message })
    }
  }

  function handleMainTrackOutputDeviceChange(trackId: TrackId, deviceId: string) {
    const normalizedDeviceId = normalizeAudioOutputDeviceId(deviceId)

    if (trackId === 'A') {
      setTrackAOutputDeviceId(normalizedDeviceId)
      return
    }

    setTrackBOutputDeviceId(normalizedDeviceId)
  }

  async function handlePreviewPrivateAudio(itemId: string, playlistId?: string) {
    const item = resolvePlaylistItem(itemId, playlistId)

    if (!item || isVisualPlaylistItem(item)) {
      setSoundEffectOutputNotice('A Saída Privada para preview aceita apenas áudios da playlist.')
      return
    }

    const targetDeviceId = normalizeAudioOutputDeviceId(privatePreviewOutputDeviceId)
    const targetDeviceLabel = getAudioOutputDeviceLabel(targetDeviceId)

    if (targetDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(targetDeviceId)) {
      setSoundEffectOutputNotice(`A Saída Privada "${targetDeviceLabel}" está indisponível para o preview de áudio.`)
      return
    }

    const previewAudio = privatePreviewAudioRef.current ?? new Audio()
    privatePreviewAudioRef.current = previewAudio

    previewAudio.onloadedmetadata = () => {
      setPrivatePreviewPlayer((current) =>
        current
          ? {
              ...current,
              duration: Number.isFinite(previewAudio.duration) ? previewAudio.duration : 0,
            }
          : current,
      )
    }
    previewAudio.ontimeupdate = () => {
      setPrivatePreviewPlayer((current) =>
        current
          ? {
              ...current,
              currentTime: Number.isFinite(previewAudio.currentTime) ? previewAudio.currentTime : 0,
            }
          : current,
      )
    }
    previewAudio.onplay = () => {
      setPrivatePreviewPlayer((current) => (current ? { ...current, isPlaying: true } : current))
    }
    previewAudio.onpause = () => {
      setPrivatePreviewPlayer((current) => (current ? { ...current, isPlaying: false } : current))
    }
    previewAudio.onended = () => {
      setPrivatePreviewPlayer((current) =>
        current
          ? {
              ...current,
              isPlaying: false,
              currentTime: 0,
            }
          : current,
      )
    }
    previewAudio.pause()
    previewAudio.currentTime = 0
    previewAudio.src = item.objectUrl
    previewAudio.volume = getFaderOutputVolume(1, masterGainFactor)
    previewAudio.preload = 'auto'
    setPrivatePreviewPlayer({
      itemName: item.name,
      isPlaying: false,
      currentTime: 0,
      duration: item.duration ?? 0,
      volume: 1,
    })

    try {
      const sinkablePreviewAudio = previewAudio as HTMLAudioElement & {
        setSinkId?: (sinkId: string) => Promise<void>
      }

      if (typeof sinkablePreviewAudio.setSinkId === 'function') {
        await sinkablePreviewAudio.setSinkId(targetDeviceId)
      }
    } catch (error) {
      const errorName = error instanceof Error ? error.name : ''

      if (errorName === 'NotFoundError') {
        setSoundEffectOutputNotice(`Não foi possível enviar o preview para a Saída Privada "${targetDeviceLabel}" porque ela está indisponível.`)
        return
      }

      setSoundEffectOutputNotice(`Não foi possível configurar a Saída Privada "${targetDeviceLabel}" para este preview.`)
      return
    }

    try {
      await previewAudio.play()
    } catch {
      setSoundEffectOutputNotice('Não foi possível reproduzir o preview privado deste áudio.')
    }
  }

  async function handleTogglePrivatePreviewPlayback() {
    const previewAudio = privatePreviewAudioRef.current

    if (!previewAudio || !privatePreviewPlayer) {
      return
    }

    if (previewAudio.paused) {
      try {
        await previewAudio.play()
      } catch {
        setSoundEffectOutputNotice('Não foi possível retomar o preview privado deste áudio.')
      }
      return
    }

    previewAudio.pause()
  }

  function handleStopPrivatePreviewPlayback() {
    const previewAudio = privatePreviewAudioRef.current

    if (!previewAudio) {
      return
    }

    previewAudio.pause()
    previewAudio.currentTime = 0
    setPrivatePreviewScrubProgress(null)
    setPrivatePreviewPlayer((current) => (current ? { ...current, isPlaying: false, currentTime: 0 } : current))
  }

  function handleClosePrivatePreviewPlayer() {
    const previewAudio = privatePreviewAudioRef.current

    if (previewAudio) {
      previewAudio.pause()
    }

    setPrivatePreviewScrubProgress(null)
    setPrivatePreviewPlayer(null)
  }

  function handlePrivatePreviewProgressChange(nextProgress: number) {
    const previewAudio = privatePreviewAudioRef.current

    if (!previewAudio || !privatePreviewPlayer || privatePreviewPlayer.duration <= 0) {
      return
    }

    const clampedProgress = Math.min(1, Math.max(0, nextProgress))
    const nextTime = privatePreviewPlayer.duration * clampedProgress
    setPrivatePreviewScrubProgress(clampedProgress)
    previewAudio.currentTime = nextTime
    setPrivatePreviewPlayer((current) => (current ? { ...current, currentTime: nextTime } : current))
  }

  function handlePrivatePreviewProgressScrubStart() {
    setPrivatePreviewScrubProgress((current) => {
      if (current !== null) {
        return current
      }

      if (!privatePreviewPlayer || privatePreviewPlayer.duration <= 0) {
        return null
      }

      return Math.min(1, Math.max(0, privatePreviewPlayer.currentTime / privatePreviewPlayer.duration))
    })
  }

  function handlePrivatePreviewProgressScrubEnd() {
    setPrivatePreviewScrubProgress(null)
  }

  function handlePrivatePreviewVolumeChange(nextVolume: number) {
    const previewAudio = privatePreviewAudioRef.current
    const clampedVolume = Math.min(1, Math.max(0, nextVolume))
    volumeFadeValuesRef.current['private-preview'] = clampedVolume

    privatePreviewLastAudibleVolumeRef.current = getLastAudibleVolume(
      privatePreviewLastAudibleVolumeRef.current,
      clampedVolume,
      volumeFadeFramesRef.current['private-preview'] !== null && volumeFadeFramesRef.current['private-preview'] !== undefined,
    )

    if (previewAudio) {
      previewAudio.volume = getFaderOutputVolume(clampedVolume, masterGainFactor)
    }

    setPrivatePreviewPlayer((current) => (current ? { ...current, volume: clampedVolume } : current))
  }

  function handlePrivatePreviewVolumeWheel(event: ReactWheelEvent<HTMLInputElement>) {
    if (!isMouseWheelFadersEnabled || !privatePreviewPlayer) {
      return
    }

    event.preventDefault()

    handlePrivatePreviewVolumeChange(
      getNextFaderWheelValue({
        currentValue: privatePreviewPlayer.volume,
        step: getFaderWheelStep(mouseWheelFaderSensitivity, { isFineAdjustment: event.shiftKey }),
        deltaY: event.deltaY,
        deltaX: event.deltaX,
      }),
    )
  }

  function handleTogglePrivatePreviewMute() {
    const currentVolume = Math.min(1, Math.max(0, privatePreviewPlayer?.volume ?? 0))

    if (currentVolume > 0.0001) {
      privatePreviewLastAudibleVolumeRef.current = currentVolume
      handlePrivatePreviewVolumeChange(0)
      return
    }

    handlePrivatePreviewVolumeChange(Math.min(1, Math.max(0.05, privatePreviewLastAudibleVolumeRef.current || 1)))
  }

  function togglePrivatePreviewFade() {
    if (!privatePreviewPlayer) {
      return
    }

    animateMiddleClickVolumeFade(
      'private-preview',
      privatePreviewPlayer.volume,
      privatePreviewLastAudibleVolumeRef.current,
      handlePrivatePreviewVolumeChange,
    )
  }

  function handlePrivatePreviewDragStart(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return
    }

    if (!(event.target instanceof HTMLElement) || event.target.closest('button, input, label')) {
      return
    }

    const previewElement = privatePreviewPlayerRef.current

    if (!previewElement) {
      return
    }

    const pointerId = event.pointerId
    const startRect = previewElement.getBoundingClientRect()
    const startOffset = privatePreviewPosition

    event.preventDefault()

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - event.clientX
      const deltaY = moveEvent.clientY - event.clientY
      const unclampedLeft = startRect.left + deltaX
      const unclampedTop = startRect.top + deltaY
      const maxLeft = Math.max(12, window.innerWidth - startRect.width - 12)
      const maxTop = Math.max(12, window.innerHeight - startRect.height - 12)
      const clampedLeft = Math.min(Math.max(12, unclampedLeft), maxLeft)
      const clampedTop = Math.min(Math.max(12, unclampedTop), maxTop)
      const appliedDeltaX = clampedLeft - startRect.left
      const appliedDeltaY = clampedTop - startRect.top

      setPrivatePreviewPosition({
        x: startOffset.x + appliedDeltaX,
        y: startOffset.y + appliedDeltaY,
      })
    }

    const handlePointerEnd = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerEnd)
      window.removeEventListener('pointercancel', handlePointerEnd)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerEnd)
    window.addEventListener('pointercancel', handlePointerEnd)

    try {
      event.currentTarget.setPointerCapture(pointerId)
    } catch {
      // Some environments may reject capture on synthetic drags; window listeners still keep the drag active.
    }
  }

  function replaceShortcutBinding(nextBinding: ShortcutBinding) {
    setCustomShortcuts((current) =>
      normalizeShortcutBindings(
        current.some((binding) => binding.actionId === nextBinding.actionId)
          ? current.map((binding) => (binding.actionId === nextBinding.actionId ? nextBinding : binding))
          : [...current, nextBinding],
      ),
    )
  }

  function getActiveTrackBVolume() {
    return trackBDisplayModeRef.current === 'video'
      ? videoTrackRef.current.volume
      : trackBDisplayModeRef.current === 'image'
        ? imageTrackRef.current.volume
        : tracksRef.current.B.volume
  }

  function setTrackAVolumeFromShortcut(nextVolume: number) {
    const clampedVolume = clampVolume(nextVolume)
    trackPlayerRefs.current.A?.setVolumeNow(clampedVolume)
    updateTrack('A', { volume: clampedVolume })
  }

  function setTrackBVolumeFromShortcut(nextVolume: number) {
    const clampedVolume = clampVolume(nextVolume)

    if (isEffectsModeEnabled) {
      setSoundEffectOutputNotice('A Pista B está exibindo Efeitos Sonoros. Use os atalhos dos efeitos ou volte para a Pista B.')
      return
    }

    if (trackBDisplayModeRef.current === 'video') {
      videoTrackPlayerRef.current?.setVolumeNow(clampedVolume)
      updateVideoTrack('B', { volume: clampedVolume })
      return
    }

    if (trackBDisplayModeRef.current === 'image') {
      imageTrackPlayerRef.current?.setVolumeNow(clampedVolume * clampVolume(masterGainFactor))
      updateImageTrack('B', { volume: clampedVolume })
      return
    }

    trackPlayerRefs.current.B?.setVolumeNow(clampedVolume)
    updateTrack('B', { volume: clampedVolume })
  }

  function toggleTrackVolumeMuteFromShortcut(trackId: TrackId) {
    const currentVolume = trackId === 'A' ? tracksRef.current.A.volume : getActiveTrackBVolume()

    if (currentVolume > 0.0001) {
      if (trackId === 'A') {
        lastTrackAudibleVolumeRef.current.A = clampVolume(currentVolume)
        setTrackAVolumeFromShortcut(0)
      } else {
        lastTrackAudibleVolumeRef.current.B = clampVolume(currentVolume)
        setTrackBVolumeFromShortcut(0)
      }
      return
    }

    const restoredVolume = Math.min(1, Math.max(0.05, lastTrackAudibleVolumeRef.current[trackId] || 0.8))
    if (trackId === 'A') {
      setTrackAVolumeFromShortcut(restoredVolume)
    } else {
      setTrackBVolumeFromShortcut(restoredVolume)
    }
  }

  function toggleTrackPlayPauseFromShortcut(trackId: TrackId) {
    if (trackId === 'A') {
      void trackPlayerRefs.current.A?.togglePlayPauseNow()
      return
    }

    if (isEffectsModeEnabled) {
      setSoundEffectOutputNotice('A Pista B está exibindo Efeitos Sonoros. Use os atalhos dos efeitos ou volte para a Pista B.')
      return
    }

    if (trackBDisplayModeRef.current === 'video') {
      void videoTrackPlayerRef.current?.togglePlayPauseNow()
      return
    }

    if (trackBDisplayModeRef.current === 'image') {
      void imageTrackPlayerRef.current?.togglePlayPauseNow()
      return
    }

    void trackPlayerRefs.current.B?.togglePlayPauseNow()
  }

  function stopTrackFromShortcut(trackId: TrackId) {
    if (trackId === 'A') {
      trackPlayerRefs.current.A?.stopNow()
      return
    }

    if (isEffectsModeEnabled) {
      setSoundEffectOutputNotice('A Pista B está exibindo Efeitos Sonoros. Use os atalhos dos efeitos ou volte para a Pista B.')
      return
    }

    if (trackBDisplayModeRef.current === 'video') {
      videoTrackPlayerRef.current?.stopNow()
      return
    }

    if (trackBDisplayModeRef.current === 'image') {
      imageTrackPlayerRef.current?.stopNow()
      return
    }

    trackPlayerRefs.current.B?.stopNow()
  }

  function restartTrackFromShortcut(trackId: TrackId) {
    if (trackId === 'A') {
      void trackPlayerRefs.current.A?.restartNow()
      return
    }

    if (isEffectsModeEnabled) {
      setSoundEffectOutputNotice('A Pista B está exibindo Efeitos Sonoros. Use os atalhos dos efeitos ou volte para a Pista B.')
      return
    }

    if (trackBDisplayModeRef.current === 'video') {
      void videoTrackPlayerRef.current?.restartNow()
      return
    }

    if (trackBDisplayModeRef.current === 'image') {
      void imageTrackPlayerRef.current?.restartNow()
      return
    }

    void trackPlayerRefs.current.B?.restartNow()
  }

  function setCrossfaderPositionFromShortcut(nextPosition: number) {
    const clampedPosition = Math.min(1, Math.max(-1, nextPosition))
    const progress = (clampedPosition + 1) / 2
    setCrossfadePosition(clampedPosition)
    applyTrackVolumes({
      A: 1 - progress,
      B: progress,
    })
  }

  function adjustCrossfaderPositionFromShortcut(delta: number) {
    setCrossfaderPositionFromShortcut(crossfadePosition + delta)
  }

  function toggleMasterMuteFromShortcut() {
    const nextVolume = masterVolume > 0 ? 0 : Math.max(5, lastMasterAudibleVolumeRef.current || 100)
    void handleMasterVolumeChange(nextVolume)
  }

  function toggleMasterFade() {
    animateMiddleClickVolumeFade(
      'master',
      masterVolume / 100,
      lastMasterAudibleVolumeRef.current / 100,
      (nextVolume) => void handleMasterVolumeChange(nextVolume * 100),
    )
  }

  function adjustMasterVolumeFromShortcut(delta: number) {
    const nextVolume = Math.min(100, Math.max(0, masterVolume + delta))
    void handleMasterVolumeChange(nextVolume)
  }

  function toggleTrackFadeFromAction(trackId: TrackId) {
    if (trackId === 'A') {
      trackPlayerRefs.current.A?.toggleFadeNow()
      return
    }

    if (isEffectsModeEnabled) {
      setSoundEffectOutputNotice('A Pista B está exibindo Efeitos Sonoros. Use os atalhos dos efeitos ou volte para a Pista B.')
      return
    }

    if (trackBDisplayModeRef.current === 'video') {
      videoTrackPlayerRef.current?.toggleFadeNow()
      return
    }

    if (trackBDisplayModeRef.current === 'image') {
      imageTrackPlayerRef.current?.toggleFadeNow()
      return
    }

    trackPlayerRefs.current.B?.toggleFadeNow()
  }

  function stopSoundEffectById(buttonId: string) {
    stopSoundEffectInstance(buttonId, 'idle')
  }

  async function runLumikitAction(actionId: string) {
    if (actionId === 'lumikit.blackout.toggle') {
      await handleLumikitBlackoutToggle()
      return true
    }

    const match = actionId.match(/^lumikit\.button\.(\d+)\.(press|release|toggle)$/)

    if (!match) {
      return false
    }

    const buttonNumber = Number(match[1])
    const command = match[2]
    const button = lumikitButtons.find((_unusedButton, index) => index + 1 === buttonNumber)

    if (!button) {
      return true
    }

    if (command === 'press') {
      await handleLumikitButtonCommand(button.id, 'press', button.mode === 'toggle' ? true : button.mode === 'momentary' ? true : undefined)
      return true
    }

    if (command === 'release') {
      await handleLumikitButtonCommand(button.id, 'release', false)
      return true
    }

    if (button.mode === 'momentary') {
      await handleLumikitButtonCommand(button.id, 'press', true)
      return true
    }

    if (button.isActive) {
      await handleLumikitButtonCommand(button.id, 'release', false)
      return true
    }

    await handleLumikitButtonCommand(button.id, 'press', true)
    return true
  }

  const runAppAction = useEffectEvent(
    async (actionId: string, options?: { absoluteValue?: number; relativeDelta?: number }) => {
      if (isSystemLockedRef.current) {
        return
      }

      const effectTriggerMatch = actionId.match(/^effects\.effect(\d+)\.trigger$/)
      if (effectTriggerMatch) {
        handlePlaySoundEffect(`effect-${effectTriggerMatch[1]}`)
        return
      }

      const effectStopMatch = actionId.match(/^effects\.effect(\d+)\.stop$/)
      if (effectStopMatch) {
        stopSoundEffectById(`effect-${effectStopMatch[1]}`)
        return
      }

      if (actionId.startsWith('lumikit.')) {
        await runLumikitAction(actionId)
        return
      }

      switch (actionId) {
        case 'trackA.playPause':
          toggleTrackPlayPauseFromShortcut('A')
          return
        case 'trackA.stop':
          stopTrackFromShortcut('A')
          return
        case 'trackA.restart':
          restartTrackFromShortcut('A')
          return
        case 'trackA.volumeAbsolute':
          if (typeof options?.absoluteValue === 'number') {
            setTrackAVolumeFromShortcut(options.absoluteValue)
          }
          return
        case 'trackA.volumeUp':
          setTrackAVolumeFromShortcut(tracksRef.current.A.volume + SHORTCUT_FADER_STEP)
          return
        case 'trackA.volumeDown':
          setTrackAVolumeFromShortcut(tracksRef.current.A.volume - SHORTCUT_FADER_STEP)
          return
        case 'trackA.volumeMute':
          toggleTrackVolumeMuteFromShortcut('A')
          return
        case 'trackA.fadeToggle':
          toggleTrackFadeFromAction('A')
          return
        case 'trackB.playPause':
          toggleTrackPlayPauseFromShortcut('B')
          return
        case 'trackB.stop':
          stopTrackFromShortcut('B')
          return
        case 'trackB.restart':
          restartTrackFromShortcut('B')
          return
        case 'trackB.volumeAbsolute':
          if (typeof options?.absoluteValue === 'number') {
            setTrackBVolumeFromShortcut(options.absoluteValue)
          }
          return
        case 'trackB.volumeUp':
          setTrackBVolumeFromShortcut(getActiveTrackBVolume() + SHORTCUT_FADER_STEP)
          return
        case 'trackB.volumeDown':
          setTrackBVolumeFromShortcut(getActiveTrackBVolume() - SHORTCUT_FADER_STEP)
          return
        case 'trackB.volumeMute':
          toggleTrackVolumeMuteFromShortcut('B')
          return
        case 'trackB.fadeToggle':
          toggleTrackFadeFromAction('B')
          return
        case 'crossfader.absolute':
          if (typeof options?.absoluteValue === 'number') {
            setCrossfaderPositionFromShortcut(options.absoluteValue * 2 - 1)
          }
          return
        case 'crossfader.stepTowardA':
          adjustCrossfaderPositionFromShortcut(-SHORTCUT_FADER_STEP * 2)
          return
        case 'crossfader.stepTowardB':
          adjustCrossfaderPositionFromShortcut(SHORTCUT_FADER_STEP * 2)
          return
        case 'crossfader.center':
          setCrossfaderPositionFromShortcut(0)
          return
        case 'crossfader.fullA':
          setCrossfaderPositionFromShortcut(-1)
          return
        case 'crossfader.fullB':
          setCrossfaderPositionFromShortcut(1)
          return
        case 'effects.volumeAbsolute':
          if (typeof options?.absoluteValue === 'number') {
            handleSoundEffectsVolumeChange(options.absoluteValue)
          }
          return
        case 'effects.volumeUp':
          handleSoundEffectsVolumeChange(soundEffectsVolume + SHORTCUT_FADER_STEP)
          return
        case 'effects.volumeDown':
          handleSoundEffectsVolumeChange(soundEffectsVolume - SHORTCUT_FADER_STEP)
          return
        case 'effects.stopAll':
          stopSoundEffectPlayback()
          setSoundEffectOutputNotice('Todos os efeitos foram interrompidos.')
          return
        case 'master.volumeUp':
          adjustMasterVolumeFromShortcut(5)
          return
        case 'master.volumeDown':
          adjustMasterVolumeFromShortcut(-5)
          return
        case 'master.toggleMute':
          toggleMasterMuteFromShortcut()
          return
        case 'panel.showTrackBAudio':
          handleShowTrackBPanel()
          return
        case 'panel.showEffects':
          handleShowEffectsModePanel()
          return
        case 'panel.showVideo':
          handleShowVideoPlayerPanel()
          return
        case 'panel.showImage':
          handleShowImagePlayerPanel()
          return
        case 'system.openSettings':
          setIsSettingsOpen(true)
          setActiveSettingsTab('shortcuts')
          return
        default:
          if (typeof options?.relativeDelta === 'number') {
            if (actionId === 'crossfader.absolute') {
              setCrossfaderPositionFromShortcut(crossfadePosition + options.relativeDelta * MIDI_RELATIVE_STEP * 2)
              return
            }

            if (actionId === 'trackA.volumeAbsolute') {
              setTrackAVolumeFromShortcut(tracksRef.current.A.volume + options.relativeDelta * MIDI_RELATIVE_STEP)
              return
            }

            if (actionId === 'trackB.volumeAbsolute') {
              setTrackBVolumeFromShortcut(getActiveTrackBVolume() + options.relativeDelta * MIDI_RELATIVE_STEP)
              return
            }

            if (actionId === 'effects.volumeAbsolute') {
              handleSoundEffectsVolumeChange(soundEffectsVolume + options.relativeDelta * MIDI_RELATIVE_STEP)
            }
          }
          return
      }
    },
  )

  const runShortcutAction = useEffectEvent(async (actionId: string) => {
    await runAppAction(actionId)
  })

  function handleShortcutManagerAction(actionId: string) {
    void runShortcutAction(actionId)
  }

  const handleMidiDispatch = useEffectEvent(
    async (payload: { kind: 'trigger' | 'absolute' | 'relative'; actionId: string; value?: number; delta?: number }) => {
      if (payload.kind === 'absolute' && typeof payload.value === 'number') {
        await runAppAction(payload.actionId, { absoluteValue: payload.value })
        return
      }

      if (payload.kind === 'relative' && typeof payload.delta === 'number') {
        await runAppAction(payload.actionId, { relativeDelta: payload.delta })
        return
      }

      await runAppAction(payload.actionId)
    },
  )

  const handleMidiMessage = useEffectEvent((message: NormalizedMidiMessage) => {
    if (isSystemLockedRef.current) {
      return
    }

    if (!midiSettingsRef.current.enabled) {
      return
    }

    const learnDraft = midiLearnManagerRef.current.consumeMessage(message)

    if (learnDraft) {
      setMidiLearnDraft(learnDraft)
      return
    }

    midiActionBridgeRef.current?.processMessage(midiSettingsRef.current.bindings, message)
  })

  function upsertMidiBinding(nextBinding: MidiBinding) {
    setMidiSettings((current) =>
      normalizeMidiSettings({
        ...current,
        bindings: current.bindings.some((binding) => binding.actionId === nextBinding.actionId)
          ? current.bindings.map((binding) => (binding.actionId === nextBinding.actionId ? nextBinding : binding))
          : [...current.bindings, nextBinding],
      }),
    )
  }

  async function handleEnableMidi(enabled: boolean) {
    setMidiSettings((current) => ({
      ...current,
      enabled,
    }))

    const nextState = normalizeNativeMidiStateSnapshot(
      await window.playerDesktop.setNativeMidiEnabled(enabled, midiSettingsRef.current.preferredInputId ?? ''),
    )

    if (nextState) {
      setNativeMidiState(nextState)
    }
  }

  async function handleRefreshMidiDevices() {
    const nativeState = normalizeNativeMidiStateSnapshot(
      await window.playerDesktop.refreshNativeMidi(midiSettingsRef.current.preferredInputId ?? ''),
    )

    if (nativeState) {
      setNativeMidiState(nativeState)
    }

    const state = midiManagerRef.current?.refresh(midiSettingsRef.current.preferredInputId ?? null)

    if (!state) {
      return
    }

    setMidiManagerState(state)
  }

  function handleSelectMidiInput(inputId: string) {
    const normalizedInputId = inputId.trim()
    const selectedInput = (nativeMidiState?.inputs ?? midiManagerState.inputs).find((input) => input.id === normalizedInputId)

    midiManagerRef.current?.selectInput(normalizedInputId || null)
    void window.playerDesktop.selectNativeMidiInput(normalizedInputId || '')
    setMidiSettings((current) => ({
      ...current,
      preferredInputId: normalizedInputId || undefined,
      preferredInputName: selectedInput?.name ?? current.preferredInputName,
    }))
  }

  function handleStartMidiLearn(action: AppActionDefinition) {
    setActiveSettingsTab('shortcuts')
    setActiveShortcutSettingsSubTab('midi')
    midiLearnManagerRef.current.start(action)
    setMidiLearnDraft(null)
    setMidiSettings((current) => ({
      ...current,
      enabled: true,
      learnModeEnabled: true,
    }))
  }

  function handleCancelMidiLearn() {
    midiLearnManagerRef.current.stop()
    setMidiLearnDraft(null)
    setMidiSettings((current) => ({
      ...current,
      learnModeEnabled: false,
    }))
  }

  function handleConfirmMidiLearn() {
    if (!midiLearnDraft) {
      return
    }

    upsertMidiBinding(midiLearnDraft.binding)
    midiLearnManagerRef.current.clearDraft()
    setMidiLearnDraft(null)
    setMidiSettings((current) => ({
      ...current,
      learnModeEnabled: false,
    }))
    setSoundEffectOutputNotice(`Mapeamento MIDI salvo para ${midiLearnDraft.action.name}.`)
  }

  function handleRemoveMidiBinding(actionId: string) {
    setMidiSettings((current) => ({
      ...current,
      bindings: current.bindings.filter((binding) => binding.actionId !== actionId),
    }))
  }

  function handleMidiBindingModeChange(actionId: string, modeValue: string) {
    setMidiSettings((current) => ({
      ...current,
      bindings: current.bindings.map((binding) =>
        binding.actionId === actionId
          ? {
              ...binding,
              mode: normalizeMidiBindingModeByAction(actionId, modeValue),
            }
          : binding,
      ),
    }))
  }

  function handleRestoreMidiBindings() {
    handleCancelMidiLearn()
    setMidiSettings((current) => ({
      ...current,
      bindings: [],
    }))
  }

  useEffect(() => {
    midiActionBridgeRef.current = new MidiActionBridge((payload) => {
      if (payload.kind === 'absolute') {
        void handleMidiDispatch({
          kind: 'absolute',
          actionId: payload.actionId,
          value: payload.value,
        })
        return
      }

      if (payload.kind === 'relative') {
        void handleMidiDispatch({
          kind: 'relative',
          actionId: payload.actionId,
          delta: payload.delta,
        })
        return
      }

      void handleMidiDispatch({
        kind: 'trigger',
        actionId: payload.actionId,
      })
    })
  }, [handleMidiDispatch])

  useEffect(() => {
    const manager = new MidiManager({
      onStateChange: (state) => {
        setMidiManagerState(state)
      },
    })

    midiManagerRef.current = manager

    return () => {
      manager.disable()
      midiManagerRef.current = null
    }
  }, [handleMidiMessage])

  useEffect(() => {
    let isCancelled = false

    async function syncNativeMidiState() {
      const nextState = normalizeNativeMidiStateSnapshot(await window.playerDesktop.getNativeMidiState())

      if (!isCancelled) {
        setNativeMidiState(nextState)
      }
    }

    const stopStateListener = window.playerDesktop.onNativeMidiState((state) => {
      setNativeMidiState(normalizeNativeMidiStateSnapshot(state))
    })

    void syncNativeMidiState()

    return () => {
      isCancelled = true
      stopStateListener()
    }
  }, [])

  useEffect(() => {
    const stopMessageListener = window.playerDesktop.onNativeMidiMessage((message) => {
      const normalizedMessage = normalizeNativeMidiMessage(message)

      if (!normalizedMessage) {
        return
      }

      setNativeMidiState((current) =>
        current
          ? {
              ...current,
              lastMessage: normalizedMessage,
            }
          : current,
      )
      setMidiManagerState((current) => ({
        ...current,
        lastMessage: normalizedMessage,
      }))
      handleMidiMessage(normalizedMessage)
    })

    return () => {
      stopMessageListener()
    }
  }, [handleMidiMessage])

  useEffect(() => {
    let isCancelled = false

    async function syncMidiState() {
      if (!midiManagerRef.current) {
        return
      }

      if (!midiSettings.enabled) {
        midiManagerRef.current.disable()
        setMidiManagerState((current) => ({
          ...current,
          isEnabled: false,
          selectedInputId: null,
          lastNotice: current.lastNotice,
        }))
        return
      }

      try {
        const state = await midiManagerRef.current.enable(midiSettings.preferredInputId ?? null)

        if (isCancelled) {
          return
        }

        setMidiManagerState(state)

        if (state.selectedInputId && state.selectedInputId !== midiSettingsRef.current.preferredInputId) {
          const selectedInput = state.inputs.find((input) => input.id === state.selectedInputId)
          setMidiSettings((current) => ({
            ...current,
            preferredInputId: state.selectedInputId ?? undefined,
            preferredInputName: selectedInput?.name ?? current.preferredInputName,
          }))
        }
      } catch (error) {
        if (isCancelled) {
          return
        }

        const denied = error instanceof Error && error.message === 'Permissão MIDI negada.'
        setMidiManagerState({
          ...DEFAULT_MIDI_MANAGER_STATE,
          availability: denied ? 'permission-denied' : 'error',
          permission: denied ? 'denied' : 'error',
          isSupported: true,
          lastNotice: error instanceof Error ? error.message : 'Não foi possível inicializar o MIDI.',
        })
      }
    }

    void syncMidiState()

    return () => {
      isCancelled = true
    }
  }, [midiSettings.enabled])

  useEffect(() => {
    if (!midiSettings.enabled || !midiManagerRef.current) {
      return
    }

    const nextPreferredInputId = midiSettings.preferredInputId ?? null
    midiManagerRef.current.selectInput(nextPreferredInputId)
    setMidiManagerState((current) => ({
      ...current,
      selectedInputId: nextPreferredInputId,
    }))
  }, [midiSettings.enabled, midiSettings.preferredInputId])

  function handleStartLearningShortcut(actionId: string) {
    setActiveSettingsTab('shortcuts')
    setShortcutConflictState(null)
    setLearningShortcutActionId(actionId)
  }

  function handleRemoveShortcut(actionId: string) {
    replaceShortcutBinding(clearShortcutBinding(actionId))
    if (learningShortcutActionId === actionId) {
      setLearningShortcutActionId(null)
    }
  }

  function handleToggleShortcutEnabled(actionId: string) {
    const currentBinding = customShortcuts.find((binding) => binding.actionId === actionId)
    if (!currentBinding || !isShortcutBindingAssigned(currentBinding)) {
      return
    }

    replaceShortcutBinding({
      ...currentBinding,
      enabled: !currentBinding.enabled,
    })
  }

  function handleRestoreDefaultShortcuts() {
    setCustomShortcuts(getDefaultShortcutBindings())
    setLearningShortcutActionId(null)
    setShortcutConflictState(null)
    setSoundEffectOutputNotice('Atalhos padrão restaurados.')
  }

  function handleConfirmShortcutConflictReplacement() {
    if (!shortcutConflictState) {
      return
    }

    setCustomShortcuts((current) =>
      normalizeShortcutBindings(
        current.map((binding) => {
          if (binding.actionId === shortcutConflictState.conflictingBinding.actionId) {
            return clearShortcutBinding(binding.actionId)
          }

          if (binding.actionId === shortcutConflictState.actionId) {
            return shortcutConflictState.incomingBinding
          }

          return binding
        }),
      ),
    )
    setShortcutConflictState(null)
  }

  function handleCancelShortcutConflict() {
    setShortcutConflictState(null)
  }

  function handleTestShortcutAction(actionId: string) {
    void runShortcutAction(actionId)
  }

  async function switchPlayingSoundEffectOutput(buttonId: string, nextOutputDeviceId: string) {
    const playback = soundEffectPlaybackRefs.current[buttonId]
    const button = soundEffectButtonsRef.current.find((candidate) => candidate.id === buttonId)

    if (!playback || !button) {
      return false
    }

    try {
      await applySoundEffectOutputDevice(playback.audio, { ...button, outputDeviceId: nextOutputDeviceId }, nextOutputDeviceId)
      return true
    } catch {
      return false
    }
  }

  function handleSoundEffectButtonOutputDeviceChange(buttonId: string, deviceId: string) {
    const normalizedDeviceId = normalizeAudioOutputDeviceId(deviceId)
    const wasPlaying = soundEffectPlaybackStates[buttonId] === 'playing'

    setSoundEffectButtons((current) =>
      current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              outputDeviceId: normalizedDeviceId,
            }
          : button,
        ),
    )

    if (!wasPlaying) {
      return
    }

    if (!allowDirectOutputSwitchWhilePlayingRef.current) {
      setSoundEffectOutputNotice('A saída de áudio foi alterada. O efeito atual continua na saída em uso, e a nova saída valerá no próximo play.')
      return
    }

    void switchPlayingSoundEffectOutput(buttonId, normalizedDeviceId).then((wasSwitched) => {
      if (!wasSwitched) {
        setSoundEffectOutputNotice('Não foi possível trocar a saída em tempo real. A nova saída valerá no próximo play.')
      }
    })
  }

  async function handleChooseSoundEffectOutputDevice(buttonId: string) {
    try {
      const selectedDevice = await getAudioDeviceManager().selectAudioOutput()

      if (!selectedDevice) {
        setSoundEffectOutputNotice('Este sistema não abriu o seletor de saída. Use uma das saídas listadas no menu.')
        return
      }

      handleSoundEffectButtonOutputDeviceChange(buttonId, selectedDevice.deviceId)
    } catch {
      setSoundEffectOutputNotice('Não foi possível abrir o seletor de saída de áudio.')
    }
  }

  async function handleTestSoundEffectOutput(deviceId: string) {
    try {
      await getAudioDeviceManager().testOutput(normalizeAudioOutputDeviceId(deviceId), getOutputBusManager())
    } catch (error) {
      if (error instanceof OutputBusUnavailableError) {
        setSoundEffectOutputNotice('Não foi possível testar esta saída porque o dispositivo está indisponível.')
        return
      }

      setSoundEffectOutputNotice('Não foi possível testar esta saída de áudio.')
    }
  }

  async function handleAssignSoundEffectAudio(buttonId: string) {
    const selectedFile = await window.playerDesktop.selectSingleAudioFile()

    if (!selectedFile) {
      return
    }

    stopSoundEffectInstance(buttonId, 'idle')
    const displayName = stripSortableExtension(selectedFile.name)

    setSoundEffectButtons((current) =>
      current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              name: displayName || button.name,
              outputDeviceId: button.audioFile ? button.outputDeviceId : defaultSoundEffectOutputDeviceId,
              audioFile: selectedFile,
            }
          : button,
      ),
    )
  }

  function handleRemoveSoundEffectAudio(buttonId: string) {
    stopSoundEffectInstance(buttonId, 'idle')
    setSoundEffectPlaybackProgress((current) => ({ ...current, [buttonId]: 0 }))
    setSoundEffectPlaybackDurations((current) => ({ ...current, [buttonId]: 0 }))

    setSoundEffectButtons((current) =>
      current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              name: getDefaultSoundEffectButtonName(button.id),
              audioFile: null,
            }
          : button,
      ),
    )
  }

  function handleMoveSoundEffectCard(sourceButtonId: string, targetButtonId: string) {
    if (sourceButtonId === targetButtonId) {
      return
    }

    stopSoundEffectInstance(sourceButtonId, 'idle')
    stopSoundEffectInstance(targetButtonId, 'idle')

    setSoundEffectButtons((current) => {
      const sourceButton = current.find((button) => button.id === sourceButtonId)
      const targetButton = current.find((button) => button.id === targetButtonId)

      if (!sourceButton || !targetButton) {
        return current
      }

      return current.map((button) => {
        if (button.id === sourceButtonId) {
          return {
            ...button,
            name: targetButton.name,
            volume: targetButton.volume,
            repeatAlways: targetButton.repeatAlways,
            outputDeviceId: targetButton.outputDeviceId,
            audioFile: targetButton.audioFile,
          }
        }

        if (button.id === targetButtonId) {
          return {
            ...button,
            name: sourceButton.name,
            volume: sourceButton.volume,
            repeatAlways: sourceButton.repeatAlways,
            outputDeviceId: sourceButton.outputDeviceId,
            audioFile: sourceButton.audioFile,
          }
        }

        return button
      })
    })
  }

  function handleAssignPlaylistItemToSoundEffect(
    buttonId: string,
    itemId: string,
    previousButtonId: string | null = null,
    moveCurrentToButtonId: string | null = null,
  ) {
    const playlistItem = playlistItemsRef.current.find((item) => item.id === itemId)

    if (!playlistItem?.filePath) {
      return
    }

    if (!isSoundEffectAudioPlaylistItem(playlistItem)) {
      setSoundEffectOutputNotice('Efeitos Sonoros aceitam apenas arquivos de áudio MP3 ou WAV.')
      return
    }

    const audioFile: DesktopAudioFile = {
      path: playlistItem.filePath,
      name: playlistItem.name,
      size: playlistItem.size,
      lastModified: playlistItem.lastModified,
      objectUrl: playlistItem.objectUrl,
    }

    const displayName = stripSortableExtension(playlistItem.name)

    // A mídia enviada pela playlist ocupa somente um Card de efeitos por vez.
    // Interrompe qualquer instância anterior antes de liberar o Card de origem.
    const sourceButtonIds = soundEffectButtons
      .filter(
        (button) =>
          button.id !== buttonId &&
          (button.id === previousButtonId || button.audioFile?.path === playlistItem.filePath),
      )
      .map((button) => button.id)
    sourceButtonIds.forEach((sourceButtonId) => stopSoundEffectInstance(sourceButtonId, 'idle'))
    if (sourceButtonIds.length > 0) {
      setSoundEffectPlaybackProgress((current) => ({
        ...current,
        ...Object.fromEntries(sourceButtonIds.map((sourceButtonId) => [sourceButtonId, 0])),
      }))
      setSoundEffectPlaybackDurations((current) => ({
        ...current,
        ...Object.fromEntries(sourceButtonIds.map((sourceButtonId) => [sourceButtonId, 0])),
      }))
    }
    stopSoundEffectInstance(buttonId, 'idle')
    if (moveCurrentToButtonId) {
      stopSoundEffectInstance(moveCurrentToButtonId, 'idle')
    }

    setSoundEffectButtons((current) => {
      const targetButton = current.find((button) => button.id === buttonId)
      const shouldMoveCurrent = Boolean(
        moveCurrentToButtonId &&
          moveCurrentToButtonId !== buttonId &&
          targetButton?.audioFile &&
          !current.find((button) => button.id === moveCurrentToButtonId)?.audioFile,
      )

      return current.map((button) =>
        button.id === buttonId
          ? {
              ...button,
              name: displayName || button.name,
              outputDeviceId: button.audioFile ? button.outputDeviceId : defaultSoundEffectOutputDeviceId,
              audioFile,
            }
          : shouldMoveCurrent && button.id === moveCurrentToButtonId && targetButton
            ? {
                ...button,
                name: targetButton.name,
                volume: targetButton.volume,
                repeatAlways: targetButton.repeatAlways,
                outputDeviceId: targetButton.outputDeviceId,
                audioFile: targetButton.audioFile,
              }
          : button.id === previousButtonId || button.audioFile?.path === playlistItem.filePath
            ? {
                ...button,
                name: getDefaultSoundEffectButtonName(button.id),
                audioFile: null,
            }
            : button,
      )
    })
  }

  function setSoundEffectPlaybackState(buttonId: string, nextState: SoundEffectPlaybackState) {
    setSoundEffectPlaybackStates((current) => {
      if ((current[buttonId] ?? 'idle') === nextState) {
        return current
      }

      return {
        ...current,
        [buttonId]: nextState,
      }
    })
  }

  function handleSoundEffectProgressChange(buttonId: string, progress: number) {
    const playback = soundEffectPlaybackRefs.current[buttonId]

    if (!playback || !Number.isFinite(playback.audio.duration) || playback.audio.duration <= 0) {
      return
    }

    const clampedProgress = Math.min(1, Math.max(0, progress))
    playback.audio.currentTime = playback.audio.duration * clampedProgress
    setSoundEffectPlaybackProgress((current) => ({ ...current, [buttonId]: clampedProgress }))
  }

  function handlePlaySoundEffect(buttonId: string) {
    const targetButton = soundEffectButtons.find((button) => button.id === buttonId)

    if (!targetButton?.audioFile) {
      return
    }

    const currentPlaybackState = soundEffectPlaybackStates[buttonId] ?? 'idle'

    if (currentPlaybackState === 'playing' || currentPlaybackState === 'loading') {
      return
    }

    void startSoundEffectPlayback(targetButton, currentPlaybackState === 'paused').catch(() => {
      setSoundEffectPlaybackState(buttonId, 'idle')
      setSoundEffectOutputNotice('Não foi possível tocar este efeito na saída selecionada.')
    })
  }

  function handlePauseSoundEffect(buttonId: string) {
    if (!soundEffectPlaybackRefs.current[buttonId]) {
      return
    }

    stopSoundEffectInstance(buttonId, 'paused')
  }

  function handleRestartSoundEffect(buttonId: string, shouldPlay: boolean) {
    const targetButton = soundEffectButtons.find((button) => button.id === buttonId)

    if (!targetButton?.audioFile) {
      return
    }

    if (!shouldPlay) {
      const playback = soundEffectPlaybackRefs.current[buttonId]

      if (playback) {
        playback.audio.pause()
        playback.audio.currentTime = 0
      }

      setSoundEffectPlaybackProgress((current) => ({ ...current, [buttonId]: 0 }))
      setSoundEffectPlaybackState(buttonId, 'paused')
      return
    }

    void startSoundEffectPlayback(targetButton).catch(() => {
      setSoundEffectPlaybackState(buttonId, 'idle')
      setSoundEffectOutputNotice('Não foi possível reiniciar este efeito na saída selecionada.')
    })
  }

  function handleReorderItems(fromItemId: string, toItemId: string, placement: 'before' | 'after') {
    setPlaylistItems((current) => {
      const fromIndex = current.findIndex((item) => item.id === fromItemId)
      const toIndex = current.findIndex((item) => item.id === toItemId)

      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
        return current
      }

      const nextItems = [...current]
      const [movedItem] = nextItems.splice(fromIndex, 1)
      const adjustedTargetIndex = fromIndex < toIndex ? toIndex - 1 : toIndex
      const insertIndex = placement === 'before' ? adjustedTargetIndex : adjustedTargetIndex + 1
      nextItems.splice(insertIndex, 0, movedItem)
      return nextItems
    })
  }

  function handleRenamePlaylistItem(itemId: string, name: string) {
    const trimmedName = name.trim()

    if (!trimmedName) {
      return
    }

    setPlaylistItems((current) => current.map((item) => (item.id === itemId ? { ...item, name: trimmedName } : item)))
  }

  function handleRemovePlaylistItems(itemIds: string[]) {
    const selectedIds = new Set(itemIds)

    if (selectedIds.size === 0) {
      return
    }

    setPlaylistItems((current) => current.filter((item) => !selectedIds.has(item.id)))
  }

  const handleSortPlaylistAlphabetically = useCallback(() => {
    setPlaylistItems((current) => [...current].sort(comparePlaylistItemsAlphabetically))
  }, [setPlaylistItems])

  const handleSortPlaylistByInclusion = useCallback(() => {
    setPlaylistItems((current) => [...current].sort((left, right) => left.insertionOrder - right.insertionOrder))
  }, [setPlaylistItems])

  const handleSortPlaylistVideosFirst = useCallback(() => {
    setPlaylistItems((current) =>
      [...current].sort((left, right) => {
        const leftIsVideo = isVideoPlaylistItem(left)
        const rightIsVideo = isVideoPlaylistItem(right)

        if (leftIsVideo !== rightIsVideo) {
          return leftIsVideo ? -1 : 1
        }

        return comparePlaylistItemsAlphabetically(left, right)
      }),
    )
  }, [setPlaylistItems])

  const handlePlaylistItemNotesChange = useCallback((itemId: string, notes: string, playlistId?: string) => {
    setPlaylistTabs((currentTabs) =>
      currentTabs.map((tab) =>
        playlistId && tab.id !== playlistId
          ? tab
          : {
              ...tab,
              items: tab.items.map((item) =>
                item.id === itemId
                  ? {
                      ...item,
                      notes,
                    }
                  : item,
              ),
            },
      ),
    )
  }, [])

  const buildExportPlaylistRequest = useCallback(
    (playlistName: string, includeAudioFiles: boolean) => {
      const currentTracks = tracksRef.current
      const currentVisualTrackB =
        trackBDisplayModeRef.current === 'video'
          ? videoTrackRef.current
          : trackBDisplayModeRef.current === 'image'
            ? imageTrackRef.current
            : currentTracks.B
      const buildExportAsset = (
        filePath: string,
        name: string,
        size: number,
        lastModified: number,
        id: string,
        notes = '',
      ) => ({
        id,
        storageKey: `${name}::${size}::${lastModified}`,
        name,
        notes,
        filePath,
        size,
        lastModified,
      })
      const assetsByPath = new Map<string, ReturnType<typeof buildExportAsset>>()

      for (const tab of playlistTabsRef.current) {
        for (const item of tab.items) {
          if (!item.filePath) {
            continue
          }

          const existingAsset = assetsByPath.get(item.filePath)

          if (!existingAsset) {
            assetsByPath.set(
              item.filePath,
              buildExportAsset(item.filePath, item.name, item.size, item.lastModified, item.id, item.notes),
            )
          }
        }
      }

      for (const button of soundEffectButtonsRef.current) {
        const audioFile = button.audioFile

        if (!audioFile) {
          continue
        }

        if (!assetsByPath.has(audioFile.path)) {
          assetsByPath.set(
            audioFile.path,
            buildExportAsset(audioFile.path, audioFile.name, audioFile.size, audioFile.lastModified, `effect-${button.id}`),
          )
        }
      }

      const persistedTrackBSource =
        trackBDisplayModeRef.current === 'video'
          ? videoTrackRef.current
          : trackBDisplayModeRef.current === 'image'
            ? imageTrackRef.current
            : currentTracks.B
      const stateSnapshot = createPersistedPlayerStateSnapshot(
        playlistTabsRef.current,
        activePlaylistIdRef.current,
        {
          A: createPersistedTrackStateFromTrack(currentTracks.A),
          B: createPersistedTrackStateFromTrack(persistedTrackBSource),
        },
        crossfadeSeconds,
        {
          enabled: isEffectsModeEnabled,
          volume: soundEffectsVolume,
          defaultOutputDeviceId: defaultSoundEffectOutputDeviceId,
          alternativeDefaultOutputDeviceId,
          unavailableEffectOutputBehavior,
          allowDirectOutputSwitchWhilePlaying,
          buttons: soundEffectButtonsRef.current.map((button) => ({
            id: button.id,
            name: button.name,
            volume: button.volume,
            repeatAlways: button.repeatAlways,
            outputDeviceId: button.outputDeviceId,
            filePath: button.audioFile?.path ?? null,
            fileName: button.audioFile?.name ?? null,
            size: button.audioFile?.size ?? null,
            lastModified: button.audioFile?.lastModified ?? null,
          })),
        },
        trackBDisplayModeRef.current,
        isRecordingPanelVisible,
        {
          trackAOutputDeviceId,
          trackBOutputDeviceId,
          privatePreviewOutputDeviceId,
          privatePreviewPosition,
        },
        customShortcuts,
        midiSettingsRef.current,
        {
          enabled: isMouseWheelFadersEnabled,
          sensitivity: mouseWheelFaderSensitivity,
          middleClickAction: faderMiddleClickAction,
          middleClickFadeSeconds: faderMiddleClickFadeSeconds,
        },
        {
          settings: lumikitSettings,
          buttons: lumikitButtons,
          faders: [],
        },
        lockPassword,
        startupProjectorBlackoutEnabled,
        interfaceZoomPercent,
      )

      return {
        playlistName,
        includeAudioFiles,
        items: playlistItemsRef.current.map((item) => ({
          id: item.id,
          storageKey: item.storageKey,
          name: item.name,
          notes: item.notes,
          filePath: item.filePath ?? '',
          size: item.filePath ? Number(item.storageKey.split('::')[1] ?? 0) : 0,
          lastModified: item.filePath ? Number(item.storageKey.split('::')[2] ?? 0) : 0,
        })),
        tracks: {
          A: {
            loadedItemId: currentTracks.A.loadedItem?.id ?? null,
            volume: currentTracks.A.volume,
            playbackRate: currentTracks.A.playbackRate,
            repeatEnabled: currentTracks.A.repeatEnabled,
            endAction: currentTracks.A.endAction,
          },
          B: {
            loadedItemId: currentVisualTrackB.loadedItem?.id ?? null,
            volume: currentVisualTrackB.volume,
            playbackRate: currentVisualTrackB.playbackRate,
            repeatEnabled: currentVisualTrackB.repeatEnabled,
            endAction: currentVisualTrackB.endAction,
          },
        },
        crossfadeSeconds,
        assets: [...assetsByPath.values()],
        stateSnapshot,
      }
    },
    [
      allowDirectOutputSwitchWhilePlaying,
      alternativeDefaultOutputDeviceId,
      crossfadeSeconds,
      customShortcuts,
      defaultSoundEffectOutputDeviceId,
      faderMiddleClickAction,
      isEffectsModeEnabled,
      isMouseWheelFadersEnabled,
      isRecordingPanelVisible,
      lumikitButtons,
      lumikitSettings,
      lockPassword,
      mouseWheelFaderSensitivity,
      privatePreviewOutputDeviceId,
      privatePreviewPosition,
      soundEffectsVolume,
      trackAOutputDeviceId,
      trackBOutputDeviceId,
      unavailableEffectOutputBehavior,
    ],
  )

  const handleSavePlaylist = useCallback(
    async (playlistName: string, includeAudioFiles: boolean): Promise<ExportPlaylistResult> => {
      const trimmedPlaylistName = playlistName.trim()

      if (!trimmedPlaylistName) {
        return {
          status: 'error',
          message: 'Digite um nome para a playlist.',
        }
      }

      const exportRequest = buildExportPlaylistRequest(trimmedPlaylistName, includeAudioFiles)

      if (exportRequest.items.length === 0 && (exportRequest.assets?.length ?? 0) === 0) {
        return {
          status: 'error',
          message: 'Nenhuma mídia carregada para salvar.',
        }
      }

      const invalidItem = [...exportRequest.items, ...(exportRequest.assets ?? [])].find((item) => !item.filePath)

      if (invalidItem) {
        return {
          status: 'error',
          message: `A música "${invalidItem.name}" não possui um arquivo válido para exportação.`,
        }
      }

      const result = await window.playerDesktop.exportPlaylistPackage(exportRequest)

      if (result.status === 'success') {
        setSaveTarget({
          playlistName: result.playlistName,
          packagePath: result.exportPath,
          includeAudioFiles: result.audioMode === 'bundled',
        })
      }

      return result
    },
    [buildExportPlaylistRequest, setSaveTarget],
  )

  const handleSaveCurrentPlaylist = useCallback(async (): Promise<ExportPlaylistResult> => {
    if (!saveTarget) {
      return {
        status: 'error',
        message: 'Esta playlist ainda não tem um destino salvo. Use "Salvar Playlist Como" primeiro.',
      }
    }

    const exportRequest = buildExportPlaylistRequest(saveTarget.playlistName, saveTarget.includeAudioFiles)

    if (exportRequest.items.length === 0 && (exportRequest.assets?.length ?? 0) === 0) {
      return {
        status: 'error',
        message: 'Nenhuma mídia carregada para salvar.',
      }
    }

    const invalidItem = [...exportRequest.items, ...(exportRequest.assets ?? [])].find((item) => !item.filePath)

    if (invalidItem) {
      return {
        status: 'error',
        message: `A música "${invalidItem.name}" não possui um arquivo válido para exportação.`,
      }
    }

    const result = await window.playerDesktop.savePlaylistPackageToPath(
      saveTarget.packagePath,
      exportRequest,
    )

    if (result.status === 'success') {
      setSaveTarget({
        playlistName: result.playlistName,
        packagePath: result.exportPath,
        includeAudioFiles: result.audioMode === 'bundled',
      })
    }

    return result
  }, [buildExportPlaylistRequest, saveTarget, setSaveTarget])

  const handleOpenSavedPlaylist = useCallback(async (): Promise<ImportPlaylistResult> => {
    setIsLoadingLibrary(true)

    try {
      const result = await window.playerDesktop.importPlaylistPackage()

      if (result.status !== 'success') {
        return result
      }

      const importedPersistedState = normalizePersistedPlayerState(getPersistedPlayerStateCandidate(result.stateSnapshot))
      const nextSaveTarget = {
        playlistName: result.playlistName,
        packagePath: result.packagePath,
        includeAudioFiles: result.audioMode === 'bundled',
      }

      if (importedPersistedState) {
        const importedStateWithSaveTarget: PersistedPlayerState = {
          ...importedPersistedState,
          playlistTabs: importedPersistedState.playlistTabs.map((tab) =>
            tab.id === importedPersistedState.activePlaylistId ? { ...tab, saveTarget: nextSaveTarget } : tab,
          ),
        }
        const restoredTrackAOutputDeviceId = normalizeAudioOutputDeviceId(importedStateWithSaveTarget.trackAOutputDeviceId)
        const restoredTrackBOutputDeviceId = normalizeAudioOutputDeviceId(importedStateWithSaveTarget.trackBOutputDeviceId)
        const restoredPrivatePreviewOutputDeviceId = normalizeAudioOutputDeviceId(importedStateWithSaveTarget.privatePreviewOutputDeviceId)

        setCrossfadeSeconds(importedStateWithSaveTarget.crossfadeSeconds)
        setIsEffectsModeEnabled(importedStateWithSaveTarget.effects.enabled)
        setSoundEffectsVolume(importedStateWithSaveTarget.effects.volume)
        setDefaultSoundEffectOutputDeviceId(importedStateWithSaveTarget.effects.defaultOutputDeviceId)
        setAlternativeDefaultOutputDeviceId(importedStateWithSaveTarget.effects.alternativeDefaultOutputDeviceId)
        setUnavailableEffectOutputBehavior(
          normalizeUnavailableEffectOutputBehavior(importedStateWithSaveTarget.effects.unavailableEffectOutputBehavior),
        )
        setAllowDirectOutputSwitchWhilePlaying(Boolean(importedStateWithSaveTarget.effects.allowDirectOutputSwitchWhilePlaying))
        setTrackAOutputDeviceId(
          restoredTrackAOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(restoredTrackAOutputDeviceId)
            ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
            : restoredTrackAOutputDeviceId,
        )
        setTrackBOutputDeviceId(
          restoredTrackBOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && isAudioOutputDeviceDisconnected(restoredTrackBOutputDeviceId)
            ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
            : restoredTrackBOutputDeviceId,
        )
        setPrivatePreviewOutputDeviceId(
          restoredPrivatePreviewOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
            isAudioOutputDeviceDisconnected(restoredPrivatePreviewOutputDeviceId)
            ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
            : restoredPrivatePreviewOutputDeviceId,
        )
        setPrivatePreviewPosition(normalizePrivatePreviewPosition(importedStateWithSaveTarget.privatePreviewPosition))
        setCustomShortcuts(normalizeShortcutBindings(importedStateWithSaveTarget.customShortcuts))
        setMidiSettings(normalizeMidiSettings(importedStateWithSaveTarget.midiSettings))
        setIsMouseWheelFadersEnabled(importedStateWithSaveTarget.mouseWheelFadersEnabled)
        setMouseWheelFaderSensitivity(normalizeFaderWheelSensitivity(importedStateWithSaveTarget.mouseWheelFaderSensitivity))
        setFaderMiddleClickAction(normalizeFaderMiddleClickAction(importedStateWithSaveTarget.faderMiddleClickAction))
        setFaderMiddleClickFadeSeconds(normalizeFaderMiddleClickFadeSeconds(importedStateWithSaveTarget.faderMiddleClickFadeSeconds))
        setTrackBDisplayMode(importedStateWithSaveTarget.trackBDisplayMode)
        setIsRecordingPanelVisible(Boolean(importedStateWithSaveTarget.isRecordingPanelVisible))
        setLockPassword(importedStateWithSaveTarget.lockPassword ?? '')
        setStartupProjectorBlackoutEnabled(importedStateWithSaveTarget.startupProjectorBlackoutEnabled ?? true)
        const importedInterfaceZoomPercent = normalizeInterfaceZoomPercent(importedStateWithSaveTarget.interfaceZoomPercent)
        setInterfaceZoomPercent(importedInterfaceZoomPercent)
        void window.playerDesktop.setInterfaceZoom(importedInterfaceZoomPercent)
        const restoredLumikitState = normalizePersistedLumikitState(importedStateWithSaveTarget.lumikit)
        setLumikitSettings(restoredLumikitState.settings)
        setLumikitHostDraft(restoredLumikitState.settings.host)
        setLumikitButtons(restoredLumikitState.buttons)

        const restoredEffectButtons = await restoreSoundEffectButtonsFromPersistedState(importedStateWithSaveTarget)
        const { tabs: restoredTabs, activePlaylistId: restoredActivePlaylistId } =
          await restorePlaylistTabsFromPersistedState(importedStateWithSaveTarget)
        const restoredActivePlaylist =
          restoredTabs.find((tab) => tab.id === restoredActivePlaylistId) ?? restoredTabs[0] ?? createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)
        const restoredItems = restoredActivePlaylist.items
        const restoredTracks = createTracksFromPersistedState(restoredItems, importedStateWithSaveTarget)
        const restoredVideoTrack =
          importedStateWithSaveTarget.trackBDisplayMode === 'video' &&
          restoredTracks.B.loadedItem &&
          isVideoPlaylistItem(restoredTracks.B.loadedItem)
            ? restoredTracks.B
            : emptyTrack('B')
        const restoredImageTrack =
          importedStateWithSaveTarget.trackBDisplayMode === 'image' &&
          restoredTracks.B.loadedItem &&
          isImagePlaylistItem(restoredTracks.B.loadedItem)
            ? restoredTracks.B
            : emptyTrack('B')
        const restoredAudioTracks =
          restoredVideoTrack.loadedItem || restoredImageTrack.loadedItem
            ? {
                ...restoredTracks,
                B: emptyTrack('B'),
              }
            : restoredTracks
        const nextTrackBDisplayMode =
          importedStateWithSaveTarget.trackBDisplayMode === 'video' &&
          restoredTracks.B.loadedItem &&
          !isVideoPlaylistItem(restoredTracks.B.loadedItem)
            ? 'audio'
            : importedStateWithSaveTarget.trackBDisplayMode === 'image' &&
                restoredTracks.B.loadedItem &&
                !isImagePlaylistItem(restoredTracks.B.loadedItem)
              ? 'audio'
              : importedStateWithSaveTarget.trackBDisplayMode

        setIsMicrophoneModeActive(false)
        microphoneModePreviousVolumesRef.current = null
        cancelCrossfadeAnimation()
        cancelMicrophoneFadeAnimation()
        setPlaylistTabs((currentTabs) => {
          const protectedObjectUrls = getLoadedTrackObjectUrls()

          for (const currentTab of currentTabs) {
            revokePlaylistObjectUrls(currentTab.items, protectedObjectUrls)
          }

          return restoredTabs
        })
        setActivePlaylistId(restoredActivePlaylistId)
        setTracks(restoredAudioTracks)
        setVideoTrack(restoredVideoTrack)
        setImageTrack(restoredImageTrack)
        setSoundEffectButtons(restoredEffectButtons)
        setWaveforms({})
        setCrossfadePosition(0)
        setCrossfadeSeconds(importedStateWithSaveTarget.crossfadeSeconds)
        setTrackBDisplayMode(nextTrackBDisplayMode)
        setPlayRequests({ A: 0, B: 0 })
        setVideoPlayRequestToken(0)
        setImagePlayRequestToken(0)
        persistedStateRef.current = importedStateWithSaveTarget
        return result
      }

      const importedItems = assignInsertionOrderFromSequence(await createPlaylistItemsFromImportedFiles(result.items))
      const importedTracks = createTracksFromImportedPlaylist(importedItems, result.tracks)
      const importedVideoTrack =
        trackBDisplayModeRef.current === 'video' && importedTracks.B.loadedItem && isVideoPlaylistItem(importedTracks.B.loadedItem)
          ? importedTracks.B
          : emptyTrack('B')
      const importedImageTrack =
        trackBDisplayModeRef.current === 'image' && importedTracks.B.loadedItem && isImagePlaylistItem(importedTracks.B.loadedItem)
          ? importedTracks.B
          : emptyTrack('B')
      const importedAudioTracks =
        importedVideoTrack.loadedItem || importedImageTrack.loadedItem
          ? {
              ...importedTracks,
              B: emptyTrack('B'),
            }
          : importedTracks
      const nextCrossfadeSeconds = clampCrossfadeSeconds(result.crossfadeSeconds)
      const nextTrackBDisplayMode =
        trackBDisplayModeRef.current === 'video' && importedTracks.B.loadedItem && !isVideoPlaylistItem(importedTracks.B.loadedItem)
          ? 'audio'
          : trackBDisplayModeRef.current === 'image' && importedTracks.B.loadedItem && !isImagePlaylistItem(importedTracks.B.loadedItem)
          ? 'audio'
          : trackBDisplayModeRef.current
      const nextPlaylistTabs = playlistTabsRef.current.map((tab) => {
        if (tab.id !== activePlaylistIdRef.current) {
          return tab
        }

        return {
          ...tab,
          name: nextSaveTarget.playlistName,
          items: importedItems,
          saveTarget: nextSaveTarget,
        }
      })

      setIsMicrophoneModeActive(false)
      microphoneModePreviousVolumesRef.current = null
      cancelCrossfadeAnimation()
      cancelMicrophoneFadeAnimation()

      setPlaylistTabs((currentTabs) =>
        currentTabs.map((tab) => {
          if (tab.id !== activePlaylistIdRef.current) {
            return tab
          }

          revokePlaylistObjectUrls(tab.items)

          return {
            ...tab,
            name: nextSaveTarget.playlistName,
            items: importedItems,
            saveTarget: nextSaveTarget,
          }
        }),
      )
      setTracks(importedAudioTracks)
      setVideoTrack(importedVideoTrack)
      setImageTrack(importedImageTrack)
      setWaveforms({})
      setCrossfadePosition(0)
      setCrossfadeSeconds(nextCrossfadeSeconds)
      setTrackBDisplayMode(nextTrackBDisplayMode)
      setPlayRequests({ A: 0, B: 0 })
      setVideoPlayRequestToken(0)
      setImagePlayRequestToken(0)
      persistedStateRef.current = createPersistedPlayerStateSnapshot(
        nextPlaylistTabs,
        activePlaylistIdRef.current,
        {
          A: createPersistedTrackStateFromTrack(importedAudioTracks.A),
          B: createPersistedTrackStateFromTrack(
            nextTrackBDisplayMode === 'video'
              ? importedVideoTrack
              : nextTrackBDisplayMode === 'image'
                ? importedImageTrack
                : importedAudioTracks.B,
          ),
        },
        nextCrossfadeSeconds,
        {
          enabled: isEffectsModeEnabled,
          volume: soundEffectsVolume,
          defaultOutputDeviceId: defaultSoundEffectOutputDeviceId,
          alternativeDefaultOutputDeviceId,
          unavailableEffectOutputBehavior,
          allowDirectOutputSwitchWhilePlaying,
          buttons: soundEffectButtons.map((button) => ({
            id: button.id,
            name: button.name,
            volume: button.volume,
            repeatAlways: button.repeatAlways,
            outputDeviceId: button.outputDeviceId,
            filePath: button.audioFile?.path ?? null,
            fileName: button.audioFile?.name ?? null,
            size: button.audioFile?.size ?? null,
            lastModified: button.audioFile?.lastModified ?? null,
          })),
        },
        nextTrackBDisplayMode,
        false,
        {
          trackAOutputDeviceId,
          trackBOutputDeviceId,
          privatePreviewOutputDeviceId,
          privatePreviewPosition,
        },
        customShortcuts,
        midiSettingsRef.current,
        {
          enabled: isMouseWheelFadersEnabled,
          sensitivity: mouseWheelFaderSensitivity,
          middleClickAction: faderMiddleClickAction,
          middleClickFadeSeconds: faderMiddleClickFadeSeconds,
        },
        {
          settings: lumikitSettings,
          buttons: lumikitButtons,
          faders: [],
        },
        lockPassword,
        startupProjectorBlackoutEnabled,
        interfaceZoomPercent,
      )
      return result
    } catch (error) {
      return {
        status: 'error',
        message: error instanceof Error ? error.message : 'Não foi possível carregar a playlist salva.',
      }
    } finally {
      setIsLoadingLibrary(false)
    }
  }, [
    defaultSoundEffectOutputDeviceId,
    alternativeDefaultOutputDeviceId,
    isEffectsModeEnabled,
    soundEffectsVolume,
    soundEffectButtons,
    customShortcuts,
    isMouseWheelFadersEnabled,
    mouseWheelFaderSensitivity,
    faderMiddleClickAction,
    lumikitSettings,
    lumikitButtons,
    lockPassword,
    trackAOutputDeviceId,
    trackBOutputDeviceId,
    privatePreviewOutputDeviceId,
    privatePreviewPosition,
    unavailableEffectOutputBehavior,
  ])

  const updateWaveformState = useCallback((itemId: string, status: WaveformCache[string]['status'], peaks?: number[]) => {
    setWaveforms((current) => ({
      ...current,
      [itemId]: {
        peaks: peaks ?? current[itemId]?.peaks ?? [],
        status,
      },
    }))
  }, [])

  const handleTrackWaveformNeeded = useCallback(
    (item: PlaylistItem) => {
      setWaveforms((current) => {
        const cached = current[item.id]

        if (cached?.status === 'ready' || cached?.status === 'loading') {
          return current
        }

        return {
          ...current,
          [item.id]: {
            peaks: cached?.peaks ?? [],
            status: 'loading',
          },
        }
      })

      item
        .getWaveform()
        .then((peaks) => {
          updateWaveformState(item.id, 'ready', peaks)
        })
        .catch(() => {
          updateWaveformState(item.id, 'error', [])
        })
    },
    [updateWaveformState],
  )

  async function loadPlaylistItems(itemsLoader: () => Promise<PlaylistItem[]>) {
    setIsLoadingLibrary(true)
    try {
      const persistedState = (await readPersistedPlayerState()) ?? persistedStateRef.current
      const nextItems = assignInsertionOrderFromSequence(
        orderPlaylistItemsWithState(applyPersistedNotesToItems(await itemsLoader(), persistedState), persistedState),
      )

      setPlaylistItems((current) => {
        revokePlaylistObjectUrls(current)

        return nextItems
      })

      if (nextItems.length === 0) {
        resetTracks()
        return
      }

      if (persistedState) {
        const restoredTracks = createTracksFromPersistedState(nextItems, persistedState)
        const restoredVideoTrack =
          persistedState.trackBDisplayMode === 'video' && restoredTracks.B.loadedItem && isVideoPlaylistItem(restoredTracks.B.loadedItem)
            ? restoredTracks.B
            : emptyTrack('B')
        const restoredImageTrack =
          persistedState.trackBDisplayMode === 'image' && restoredTracks.B.loadedItem && isImagePlaylistItem(restoredTracks.B.loadedItem)
            ? restoredTracks.B
            : emptyTrack('B')
        const restoredAudioTracks =
          restoredVideoTrack.loadedItem || restoredImageTrack.loadedItem
            ? {
                ...restoredTracks,
                B: emptyTrack('B'),
              }
            : restoredTracks

        persistedStateRef.current = persistedState
        setTracks(restoredAudioTracks)
        setVideoTrack(restoredVideoTrack)
        setImageTrack(restoredImageTrack)
        setWaveforms({})
        setCrossfadePosition(0)
        setCrossfadeSeconds(persistedState.crossfadeSeconds)
        setPlayRequests({ A: 0, B: 0 })
        setVideoPlayRequestToken(0)
        setImagePlayRequestToken(0)
        return
      }

      resetTracks()
    } catch {
      setPlaylistItems((current) => {
        revokePlaylistObjectUrls(current)

        return []
      })
      resetTracks()
    } finally {
      setIsLoadingLibrary(false)
    }
  }

  async function loadDesktopPlaylist(files: DesktopAudioFile[]) {
    setSaveTarget(null)
    await loadPlaylistItems(() => createPlaylistItemsFromDesktopFiles(files))
  }

  async function createPlaylistFromDroppedFolder(playlistName: string, files: File[]) {
    setIsLoadingLibrary(true)

    try {
      const nextItems = await createPlaylistItemsFromDroppedFiles(files)

      if (nextItems.length === 0) {
        return
      }

      const fallbackName = getNextPlaylistTabName(playlistTabsRef.current)
      const nextTab = createPlaylistTab(playlistName.trim() || fallbackName, nextItems)
      setPlaylistTabs((currentTabs) => [...currentTabs, nextTab])
      setActivePlaylistId(nextTab.id)
    } finally {
      setIsLoadingLibrary(false)
    }
  }

  async function createPlaylistFromDesktopFolder(playlistName: string, files: DesktopAudioFile[]) {
    setIsLoadingLibrary(true)

    try {
      const nextItems = await createPlaylistItemsFromDesktopFiles(files)

      if (nextItems.length === 0) {
        return
      }

      const fallbackName = getNextPlaylistTabName(playlistTabsRef.current)
      const nextTab = createPlaylistTab(playlistName.trim() || fallbackName, nextItems)
      setPlaylistTabs((currentTabs) => [...currentTabs, nextTab])
      setActivePlaylistId(nextTab.id)
    } finally {
      setIsLoadingLibrary(false)
    }
  }

  async function prependDesktopFolderFilesToPlaylist(files: DesktopAudioFile[]) {
    await prependDesktopFilesToPlaylist(files)
  }

  async function prependDesktopFilesToPlaylist(files: DesktopAudioFile[]) {
    setIsLoadingLibrary(true)

    try {
      const persistedState = (await readPersistedPlayerState()) ?? persistedStateRef.current
      const nextInsertionOrderStart =
        playlistItemsRef.current.length > 0
          ? Math.min(...playlistItemsRef.current.map((item) => item.insertionOrder)) - files.length
          : 0
      const nextItems = applyPersistedNotesToItems(
        await createPlaylistItemsFromDesktopFiles(files, nextInsertionOrderStart),
        persistedState,
      )

      if (nextItems.length === 0) {
        return
      }

      setPlaylistItems((current) => [...nextItems, ...current])
    } finally {
      setIsLoadingLibrary(false)
    }
  }

  async function prependDroppedFilesToPlaylist(fileList: FileList | File[]) {
    const droppedFiles = Array.isArray(fileList) ? fileList : Array.from(fileList)

    if (droppedFiles.length === 0) {
      return
    }

    setIsLoadingLibrary(true)

    try {
      const persistedState = (await readPersistedPlayerState()) ?? persistedStateRef.current
      const nextInsertionOrderStart =
        playlistItemsRef.current.length > 0
          ? Math.min(...playlistItemsRef.current.map((item) => item.insertionOrder)) - droppedFiles.length
          : 0
      const nextItems = applyPersistedNotesToItems(
        await createPlaylistItemsFromDroppedFiles(droppedFiles, nextInsertionOrderStart),
        persistedState,
      )

      if (nextItems.length === 0) {
        return
      }

      setPlaylistItems((current) => [...nextItems, ...current])
    } finally {
      setIsLoadingLibrary(false)
    }
  }

  const handleRefreshPlaylist = useCallback(async (): Promise<RefreshPlaylistResult | null> => {
    const tabsToRefresh = playlistTabsRef.current

    if (tabsToRefresh.every((tab) => tab.items.length === 0)) {
      return null
    }

    const currentTracks = tracksRef.current
    const currentVideoTrack = videoTrackRef.current
    const currentImageTrack = imageTrackRef.current
    const activeTabId = activePlaylistIdRef.current
    const aggregateSummary: RefreshPlaylistResult = {
      scannedCount: 0,
      unchangedCount: 0,
      updatedCount: 0,
      renamedCount: 0,
      missingCount: 0,
    }
    const refreshedItemsByTabId = new Map<string, PlaylistItem[]>()

    setIsLoadingLibrary(true)

    try {
      for (const tab of tabsToRefresh) {
        const result = await refreshPlaylistItems(tab.items)

        if (!result) {
          continue
        }

        refreshedItemsByTabId.set(tab.id, result.items)
        aggregateSummary.scannedCount += result.summary.scannedCount
        aggregateSummary.unchangedCount += result.summary.unchangedCount
        aggregateSummary.updatedCount += result.summary.updatedCount
        aggregateSummary.renamedCount += result.summary.renamedCount
        aggregateSummary.missingCount += result.summary.missingCount
      }

      if (aggregateSummary.scannedCount === 0) {
        return null
      }

      const activeRefreshedItems = refreshedItemsByTabId.get(activeTabId)
      const refreshedItemsById = new Map((activeRefreshedItems ?? playlistItemsRef.current).map((item) => [item.id, item] as const))
      const nextTracks = {
        A: {
          ...emptyTrack('A'),
          volume: currentTracks.A.volume,
          playbackRate: currentTracks.A.playbackRate,
          repeatEnabled: currentTracks.A.repeatEnabled,
          endAction: currentTracks.A.endAction,
          loadedItem: currentTracks.A.loadedItem ? refreshedItemsById.get(currentTracks.A.loadedItem.id) ?? null : null,
        },
        B: {
          ...emptyTrack('B'),
          volume: currentTracks.B.volume,
          playbackRate: currentTracks.B.playbackRate,
          repeatEnabled: currentTracks.B.repeatEnabled,
          endAction: currentTracks.B.endAction,
          loadedItem: currentTracks.B.loadedItem ? refreshedItemsById.get(currentTracks.B.loadedItem.id) ?? null : null,
        },
      }
      const nextVideoTrack = {
        ...emptyTrack('B'),
        volume: currentVideoTrack.volume,
        playbackRate: currentVideoTrack.playbackRate,
        repeatEnabled: currentVideoTrack.repeatEnabled,
        endAction: currentVideoTrack.endAction,
        loadedItem: currentVideoTrack.loadedItem ? refreshedItemsById.get(currentVideoTrack.loadedItem.id) ?? null : null,
      }
      const nextImageTrack = {
        ...emptyTrack('B'),
        volume: currentImageTrack.volume,
        playbackRate: currentImageTrack.playbackRate,
        repeatEnabled: currentImageTrack.repeatEnabled,
        endAction: currentImageTrack.endAction,
        loadedItem: currentImageTrack.loadedItem ? refreshedItemsById.get(currentImageTrack.loadedItem.id) ?? null : null,
      }

      nextTracks.A.duration = nextTracks.A.loadedItem?.duration ?? 0
      nextTracks.B.duration = nextTracks.B.loadedItem?.duration ?? 0
      nextVideoTrack.duration = nextVideoTrack.loadedItem?.duration ?? 0
      nextImageTrack.duration = nextImageTrack.loadedItem?.duration ?? 0

      setPlaylistTabs((currentTabs) =>
        currentTabs.map((tab) => {
          const refreshedItems = refreshedItemsByTabId.get(tab.id)

          if (!refreshedItems) {
            return tab
          }

          revokePlaylistObjectUrls(tab.items)

          return {
            ...tab,
            items: refreshedItems,
          }
        }),
      )

      if (activeRefreshedItems && activeRefreshedItems.length === 0) {
        resetTracks()
        return aggregateSummary
      }

      if (activeRefreshedItems) {
        setTracks(nextTracks)
        setVideoTrack(nextVideoTrack)
        setImageTrack(nextImageTrack)
        setWaveforms({})
        setCrossfadePosition(0)
        setPlayRequests({ A: 0, B: 0 })
        setVideoPlayRequestToken(0)
        setImagePlayRequestToken(0)
      }

      return aggregateSummary
    } catch {
      // Keep the current list untouched if refresh fails unexpectedly.
      return null
    } finally {
      setIsLoadingLibrary(false)
    }
  }, [])

  async function handleFolderSearch() {
    const files = await window.playerDesktop.selectAudioFolder()

    if (files.length === 0) {
      return
    }

    const counts = countFolderImportMediaKinds(files)
    const presentMediaKinds = FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => counts[kind] > 0)

    if (presentMediaKinds.length > 1) {
      enqueueFolderImportSelection({
        source: {
          kind: 'desktop',
          files,
        },
        target: {
          mode: 'replace-active',
          folderName: getDesktopFolderName(files, 'Pasta selecionada'),
        },
        counts,
        enabled: {
          audio: counts.audio > 0,
          video: counts.video > 0,
          image: counts.image > 0,
        },
      })
      return
    }

    await loadDesktopPlaylist(files)
  }

  async function handleDropFolderAsPlaylist(playlistName: string, files: File[]) {
    if (files.length === 0) {
      return
    }

    const counts = countFolderImportMediaKinds(files)
    const presentMediaKinds = FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => counts[kind] > 0)

    if (presentMediaKinds.length > 1) {
      enqueueFolderImportSelection({
        source: {
          kind: 'dropped-folder',
          files,
        },
        target: {
          mode: 'new-playlist',
          playlistName,
        },
        counts,
        enabled: {
          audio: counts.audio > 0,
          video: counts.video > 0,
          image: counts.image > 0,
        },
      })
      return
    }

    await createPlaylistFromDroppedFolder(playlistName, files)
  }

  async function handleDropDesktopFolderAsPlaylist(playlistName: string, files: DesktopAudioFile[]) {
    if (files.length === 0) {
      return
    }

    const counts = countFolderImportMediaKinds(files)
    const presentMediaKinds = FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => counts[kind] > 0)

    if (presentMediaKinds.length > 1) {
      enqueueFolderImportSelection({
        source: {
          kind: 'desktop',
          files,
        },
        target: {
          mode: 'new-playlist',
          playlistName,
        },
        counts,
        enabled: {
          audio: counts.audio > 0,
          video: counts.video > 0,
          image: counts.image > 0,
        },
      })
      return
    }

    await createPlaylistFromDesktopFolder(playlistName, files)
  }

  async function handleDropFolderToActivePlaylist(folderName: string, files: File[]) {
    if (files.length === 0) {
      return
    }

    const counts = countFolderImportMediaKinds(files)
    const presentMediaKinds = FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => counts[kind] > 0)

    if (presentMediaKinds.length > 1) {
      enqueueFolderImportSelection({
        source: {
          kind: 'dropped-folder',
          files,
        },
        target: {
          mode: 'prepend-active',
          folderName,
        },
        counts,
        enabled: {
          audio: counts.audio > 0,
          video: counts.video > 0,
          image: counts.image > 0,
        },
      })
      return
    }

    await prependDroppedFilesToPlaylist(files)
  }

  async function handleDropDesktopFolderToActivePlaylist(folderName: string, files: DesktopAudioFile[]) {
    if (files.length === 0) {
      return
    }

    const counts = countFolderImportMediaKinds(files)
    const presentMediaKinds = FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => counts[kind] > 0)

    if (presentMediaKinds.length > 1) {
      enqueueFolderImportSelection({
        source: {
          kind: 'desktop',
          files,
        },
        target: {
          mode: 'prepend-active',
          folderName,
        },
        counts,
        enabled: {
          audio: counts.audio > 0,
          video: counts.video > 0,
          image: counts.image > 0,
        },
      })
      return
    }

    await prependDesktopFolderFilesToPlaylist(files)
  }

  async function handleSelectFolderForNewPlaylist() {
    const files = await window.playerDesktop.selectAudioFolder()

    if (files.length === 0) {
      return false
    }

    const folderName = getDesktopFolderName(files, getNextPlaylistTabName(playlistTabsRef.current))
    const counts = countFolderImportMediaKinds(files)
    const presentMediaKinds = FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => counts[kind] > 0)

    if (presentMediaKinds.length > 1) {
      enqueueFolderImportSelection({
        source: {
          kind: 'desktop',
          files,
        },
        target: {
          mode: 'new-playlist',
          playlistName: folderName,
        },
        counts,
        enabled: {
          audio: counts.audio > 0,
          video: counts.video > 0,
          image: counts.image > 0,
        },
      })
      return true
    }

    await createPlaylistFromDesktopFolder(folderName, files)
    return true
  }

  function handleToggleFolderImportKind(kind: FolderImportMediaKind) {
    setFolderImportSelection((current) => {
      if (!current || current.counts[kind] === 0) {
        return current
      }

      return {
        ...current,
        enabled: {
          ...current.enabled,
          [kind]: !current.enabled[kind],
        },
      }
    })
  }

  function enqueueFolderImportSelection(selection: FolderImportSelectionState) {
    setFolderImportSelection((current) => {
      if (current) {
        pendingFolderImportSelectionsRef.current.push(selection)
        return current
      }

      return selection
    })
  }

  function showNextFolderImportSelection() {
    setFolderImportSelection(pendingFolderImportSelectionsRef.current.shift() ?? null)
  }

  function handleCancelFolderImportSelection() {
    showNextFolderImportSelection()
  }

  async function handleConfirmFolderImportSelection() {
    if (!folderImportSelection) {
      return
    }

    const selectionSource = folderImportSelection.source
    const selectionTarget = folderImportSelection.target
    const enabledKinds = new Set(
      FOLDER_IMPORT_MEDIA_KINDS.filter((kind) => folderImportSelection.enabled[kind] && folderImportSelection.counts[kind] > 0),
    )

    setFolderImportSelection(null)

    try {
      if (selectionTarget.mode === 'replace-active' && selectionSource.kind === 'desktop') {
        const selectedFiles = selectionSource.files.filter((file) => enabledKinds.has(getFolderImportMediaKind(file)))

        if (selectedFiles.length === 0) {
          return
        }

        await loadDesktopPlaylist(selectedFiles)
        return
      }

      if (selectionTarget.mode === 'prepend-active' && selectionSource.kind === 'dropped-folder') {
        const selectedFiles = selectionSource.files.filter((file) => enabledKinds.has(getFolderImportMediaKind(file)))

        if (selectedFiles.length === 0) {
          return
        }

        await prependDroppedFilesToPlaylist(selectedFiles)
        return
      }

      if (selectionTarget.mode === 'prepend-active' && selectionSource.kind === 'desktop') {
        const selectedFiles = selectionSource.files.filter((file) => enabledKinds.has(getFolderImportMediaKind(file)))

        if (selectedFiles.length === 0) {
          return
        }

        await prependDesktopFolderFilesToPlaylist(selectedFiles)
        return
      }

      if (selectionTarget.mode === 'new-playlist' && selectionSource.kind === 'dropped-folder') {
        const selectedFiles = selectionSource.files.filter((file) => enabledKinds.has(getFolderImportMediaKind(file)))

        if (selectedFiles.length === 0) {
          return
        }

        await createPlaylistFromDroppedFolder(selectionTarget.playlistName, selectedFiles)
        return
      }

      if (selectionTarget.mode === 'new-playlist' && selectionSource.kind === 'desktop') {
        const selectedFiles = selectionSource.files.filter((file) => enabledKinds.has(getFolderImportMediaKind(file)))

        if (selectedFiles.length === 0) {
          return
        }

        await createPlaylistFromDesktopFolder(selectionTarget.playlistName, selectedFiles)
      }
    } finally {
      showNextFolderImportSelection()
    }
  }

  async function handleFilesSearch() {
    const files = await window.playerDesktop.selectAudioFiles()

    if (files.length > 0) {
      await prependDesktopFilesToPlaylist(files)
    }
  }

  async function handleClearCache() {
    const replacementTab = createPlaylistTab(DEFAULT_PLAYLIST_TAB_NAME)
    const factoryState = createPersistedPlayerStateSnapshot(
      [replacementTab],
      replacementTab.id,
      {
        A: createEmptyPersistedTrackState(),
        B: createEmptyPersistedTrackState(),
      },
      DEFAULT_CROSSFADE_SECONDS,
      normalizePersistedEffectsState(),
      'audio',
      false,
      {
        trackAOutputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
        trackBOutputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
        privatePreviewOutputDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
        privatePreviewPosition: { x: 0, y: 0 },
      },
      getDefaultShortcutBindings(),
      normalizeMidiSettings(DEFAULT_MIDI_SETTINGS),
      {
        enabled: DEFAULT_MOUSE_WHEEL_FADERS_ENABLED,
        sensitivity: DEFAULT_FADER_WHEEL_SENSITIVITY,
        middleClickAction: DEFAULT_FADER_MIDDLE_CLICK_ACTION,
        middleClickFadeSeconds: DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS,
      },
      normalizePersistedLumikitState(),
      '',
      true,
      DEFAULT_INTERFACE_ZOOM_PERCENT,
    )

    cancelCrossfadeAnimation()
    cancelMicrophoneFadeAnimation()
    bellAudioRef.current?.pause()
    stopSoundEffectPlayback()

    setIsMicrophoneModeActive(false)
    microphoneModePreviousVolumesRef.current = null
    setIsRecordingPanelVisible(false)
    setIsEffectsModeEnabled(false)
    setTrackBDisplayMode('audio')
    setTrackBAudioRedirectPrompt(null)
    setSoundEffectsVolume(DEFAULT_EFFECTS_VOLUME)
    setDefaultSoundEffectOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    setAlternativeDefaultOutputDeviceId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
    setMidiSettings(normalizeMidiSettings(DEFAULT_MIDI_SETTINGS))
    setMidiLearnDraft(null)
    setIsMouseWheelFadersEnabled(DEFAULT_MOUSE_WHEEL_FADERS_ENABLED)
    setMouseWheelFaderSensitivity(DEFAULT_FADER_WHEEL_SENSITIVITY)
    setFaderMiddleClickAction(DEFAULT_FADER_MIDDLE_CLICK_ACTION)
    setFaderMiddleClickFadeSeconds(DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS)
    setStartupProjectorBlackoutEnabled(true)
    setInterfaceZoomPercent(DEFAULT_INTERFACE_ZOOM_PERCENT)
    void window.playerDesktop.resetInterfaceZoom()
    setSoundEffectButtons(createDefaultSoundEffectButtons())
    setLockPassword('')
    unlockSystem()
    const defaultLumikitState = normalizePersistedLumikitState()
    setLumikitSettings(defaultLumikitState.settings)
    setLumikitHostDraft(defaultLumikitState.settings.host)
    setLumikitButtons(defaultLumikitState.buttons)
    setLumikitNotice(null)
    setSettingsMessageDialog(null)
    setPlaylistTabs((currentTabs) => {
      const protectedObjectUrls = getLoadedTrackObjectUrls()

      for (const currentTab of currentTabs) {
        revokePlaylistObjectUrls(currentTab.items, protectedObjectUrls)
      }

      return [replacementTab]
    })
    setActivePlaylistId(replacementTab.id)
    setTracks({
      A: emptyTrack('A'),
      B: emptyTrack('B'),
    })
    setVideoTrack(emptyTrack('B'))
    setImageTrack(emptyTrack('B'))
    setWaveforms({})
    setCrossfadePosition(0)
    setCrossfadeSeconds(DEFAULT_CROSSFADE_SECONDS)
    setPlayRequests({ A: 0, B: 0 })
    setVideoPlayRequestToken(0)
    setImagePlayRequestToken(0)
    persistedStateRef.current = factoryState
    writePersistedPlayerState(factoryState)
  }

  const handleToggleFullscreen = useCallback(async () => {
    return window.playerDesktop.toggleFullscreen()
  }, [])

  async function handleMasterVolumeChange(nextVolume: number) {
    const clampedVolume = Math.max(0, Math.min(100, nextVolume))
    volumeFadeValuesRef.current.master = clampedVolume / 100

    setMasterVolume(clampedVolume)
  }

  function animateMasterVolume(targetVolume: number, onComplete?: () => void) {
    cancelMicrophoneFadeAnimation()

    const startVolume = masterVolume
    const clampedTargetVolume = Math.max(0, Math.min(100, targetVolume))
    const startedAt = performance.now()

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / (microphoneModeFadeSeconds * 1000))
      const nextVolume = startVolume + (clampedTargetVolume - startVolume) * progress

      void handleMasterVolumeChange(nextVolume)

      if (progress < 1) {
        microphoneFadeFrameRef.current = window.requestAnimationFrame(tick)
        return
      }

      microphoneFadeFrameRef.current = null
      void handleMasterVolumeChange(clampedTargetVolume)
      onComplete?.()
    }

    microphoneFadeFrameRef.current = window.requestAnimationFrame(tick)
  }

  function handleMicrophoneMode() {
    if (isMicrophoneModeActive) {
      const previousVolume = microphoneModePreviousVolumesRef.current

      if (previousVolume === null) {
        setIsMicrophoneModeActive(false)
        return
      }

      animateMasterVolume(previousVolume, () => {
        setIsMicrophoneModeActive(false)
        microphoneModePreviousVolumesRef.current = null
      })
      return
    }

    microphoneModePreviousVolumesRef.current = masterVolume
    setIsMicrophoneModeActive(true)
    animateMasterVolume(microphoneModeTargetVolumePercent)
  }

  const trackAIndex = getPlaylistItemIndex(playlistItems, tracks.A.loadedItem)
  const trackBIndex = getPlaylistItemIndex(playlistItems, tracks.B.loadedItem)
  const videoTrackIndex = getPlaylistItemIndex(playlistItems, videoTrack.loadedItem)
  const imageTrackIndex = getPlaylistItemIndex(playlistItems, imageTrack.loadedItem)
  const videoTrackPreviousIndex = getAdjacentVideoPlaylistIndex(playlistItems, videoTrack.loadedItem, -1)
  const videoTrackNextIndex = getAdjacentVideoPlaylistIndex(playlistItems, videoTrack.loadedItem, 1)
  const imageTrackPreviousIndex = getAdjacentImagePlaylistIndex(playlistItems, imageTrack.loadedItem, -1)
  const imageTrackNextIndex = getAdjacentImagePlaylistIndex(playlistItems, imageTrack.loadedItem, 1)
  const visibleTrackPanel = isEffectsModeEnabled
    ? 'effects'
    : isRecordingPanelVisible
      ? 'recording'
      : trackBDisplayMode === 'video'
      ? 'video'
      : trackBDisplayMode === 'image'
        ? 'image'
        : trackBDisplayMode === 'dmx'
          ? 'dmx'
          : 'audio'
  const visualRedirectItem = visualMediaRedirectPrompt
    ? resolvePlaylistItem(visualMediaRedirectPrompt.itemId, visualMediaRedirectPrompt.playlistId)
    : null
  const visualRedirectMediaLabel = isImagePlaylistItem(visualRedirectItem) ? 'uma imagem' : 'um vídeo'
  const visualRedirectTargetLabel = visualMediaRedirectPrompt?.target === 'image' ? 'Image Player' : 'Video Player'
  const visualRedirectSourceLabel =
    visualMediaRedirectPrompt?.source === 'video-player'
      ? 'Video Player'
      : visualMediaRedirectPrompt?.source === 'image-player'
        ? 'Image Player'
        : 'Pista de Áudio'
  const shouldExplainVisualRedirectDestination = visualMediaRedirectPrompt?.source === 'video-player' || visualMediaRedirectPrompt?.source === 'image-player'
  const folderImportSelectedCount = folderImportSelection
    ? FOLDER_IMPORT_MEDIA_KINDS.reduce(
        (total, kind) => total + (folderImportSelection.enabled[kind] ? folderImportSelection.counts[kind] : 0),
        0,
      )
    : 0
  const folderImportName = folderImportSelection
    ? folderImportSelection.target.mode === 'new-playlist'
      ? folderImportSelection.target.playlistName
      : 'folderName' in folderImportSelection.target && folderImportSelection.target.folderName
        ? folderImportSelection.target.folderName
      : folderImportSelection.source.kind === 'desktop'
        ? getDesktopFolderName(folderImportSelection.source.files, 'Pasta selecionada')
        : 'Pasta selecionada'
    : ''
  const activeTrackPanelMessage = tracks.A.error
    ? {
        source: 'Pista A',
        message: tracks.A.error,
        onClose: () => updateTrack('A', { error: null }),
      }
    : visibleTrackPanel === 'video'
      ? videoTrack.error
        ? {
            source: 'Video Player',
            message: videoTrack.error,
            onClose: () => updateVideoTrack('B', { error: null }),
          }
        : tracks.B.error
          ? {
              source: 'Pista B',
              message: tracks.B.error,
              onClose: () => updateTrack('B', { error: null }),
            }
          : imageTrack.error
            ? {
                source: 'Image Player',
                message: imageTrack.error,
                onClose: () => updateImageTrack('B', { error: null }),
              }
            : null
      : visibleTrackPanel === 'image'
        ? imageTrack.error
          ? {
              source: 'Image Player',
              message: imageTrack.error,
              onClose: () => updateImageTrack('B', { error: null }),
            }
          : tracks.B.error
            ? {
                source: 'Pista B',
                message: tracks.B.error,
                onClose: () => updateTrack('B', { error: null }),
              }
            : videoTrack.error
              ? {
                  source: 'Video Player',
                  message: videoTrack.error,
                  onClose: () => updateVideoTrack('B', { error: null }),
                }
              : null
        : tracks.B.error
          ? {
              source: 'Pista B',
              message: tracks.B.error,
              onClose: () => updateTrack('B', { error: null }),
            }
          : videoTrack.error
            ? {
                source: 'Video Player',
                message: videoTrack.error,
                onClose: () => updateVideoTrack('B', { error: null }),
              }
            : imageTrack.error
              ? {
                  source: 'Image Player',
                  message: imageTrack.error,
                  onClose: () => updateImageTrack('B', { error: null }),
                }
              : null
  const settingsAudioOutputDevices = audioOutputDevices
  const settingsAlternativeAudioOutputDevices = audioOutputDevices
  const settingsPrivatePreviewAudioOutputDevices = audioOutputDevices
  const trackAOutputDeviceLabel = getAudioOutputDeviceLabel(trackAOutputDeviceId)
  const trackBOutputDeviceLabel = getAudioOutputDeviceLabel(trackBOutputDeviceId)
  const isTrackAOutputUnavailable = isAudioOutputDeviceDisconnected(trackAOutputDeviceId)
  const isTrackBOutputUnavailable = isAudioOutputDeviceDisconnected(trackBOutputDeviceId)
  const alternativeDefaultOutputDeviceLabel = getAudioOutputDeviceLabel(alternativeDefaultOutputDeviceId)
  const privatePreviewOutputDeviceLabel = getAudioOutputDeviceLabel(privatePreviewOutputDeviceId)
  const privatePreviewProgress =
    privatePreviewScrubProgress ??
    (privatePreviewPlayer
      ? privatePreviewPlayer.duration > 0
        ? Math.min(1, Math.max(0, privatePreviewPlayer.currentTime / privatePreviewPlayer.duration))
        : 0
      : 0)
  const privatePreviewDisplayedCurrentTime = privatePreviewPlayer
    ? privatePreviewPlayer.duration > 0
      ? privatePreviewProgress * privatePreviewPlayer.duration
      : 0
    : 0
  const privatePreviewPlayerStyle = {
    transform: `translate(calc(-50% + ${privatePreviewPosition.x}px), calc(-50% + ${privatePreviewPosition.y}px))`,
  }
  const groupedShortcutActions = groupShortcutActionsByCategory()
  const groupedMidiActions = groupActionsByCategory('midi')
  const shortcutBindingsByActionId = new Map(customShortcuts.map((binding) => [binding.actionId, binding]))
  const midiBindingsByActionId = new Map(midiSettings.bindings.map((binding) => [binding.actionId, binding]))
  const learningShortcutAction = learningShortcutActionId ? getShortcutActionDefinition(learningShortcutActionId) : null
  const shortcutConflictAction = shortcutConflictState ? getShortcutActionDefinition(shortcutConflictState.conflictingBinding.actionId) : null
  const effectiveMidiInputs = nativeMidiState?.inputs ?? midiManagerState.inputs

  return (
    <div className="app-shell">
      <main className="workspace-grid">
        <section className="tracks-stage" aria-label="Pistas principais">
          <div className="tracks-grid">
            <div className="primary-track-slot">
              <div className="primary-track-spacer" aria-hidden="true" />
              <TrackPlayer
                ref={(instance) => {
                  trackPlayerRefs.current.A = instance
                }}
                title="Pista A"
                accent="sun"
                track={tracks.A}
                outputGain={masterGainFactor}
                playRequestToken={playRequests.A}
                waveform={tracks.A.loadedItem ? waveforms[tracks.A.loadedItem.id] : undefined}
                onAssignItem={assignItemToTrack}
                onTrackChange={updateTrack}
                onResolveDuration={handleResolvePlaylistItemDuration}
                onTrackEnded={handleTrackEnded}
                onWaveformNeeded={handleTrackWaveformNeeded}
                onLoadPrevious={(trackId) => handleLoadAdjacent(trackId, -1)}
                onSetPlaybackMode={setTrackPlaybackMode}
                onLoadNext={(trackId) => handleLoadAdjacent(trackId, 1)}
                hasPrevious={trackAIndex > 0}
                hasNext={trackAIndex >= 0 && trackAIndex < playlistItems.length - 1}
                playlistPosition={trackAIndex >= 0 ? trackAIndex + 1 : null}
                showTrackNavigation
                adjacentTrackLabel="Próxima na Pista B"
                allowPlaylistMode
                audioOutputDevices={audioOutputDevices}
                outputDeviceId={trackAOutputDeviceId}
                outputDeviceLabel={trackAOutputDeviceLabel}
                isOutputUnavailable={isTrackAOutputUnavailable}
                unavailableOutputBehavior={unavailableEffectOutputBehavior}
                fallbackOutputDeviceId={alternativeDefaultOutputDeviceId}
                fallbackOutputDeviceLabel={alternativeDefaultOutputDeviceLabel}
                allowDirectOutputSwitchWhilePlaying={allowDirectOutputSwitchWhilePlaying}
                onOutputDeviceChange={handleMainTrackOutputDeviceChange}
                onOutputWarning={handleMainTrackOutputWarning}
                isFaderWheelEnabled={isMouseWheelFadersEnabled}
                faderWheelSensitivity={mouseWheelFaderSensitivity}
                faderMiddleClickAction={faderMiddleClickAction}
                middleClickFadeSeconds={faderMiddleClickFadeSeconds}
              />
            </div>
            <CrossfaderControl
              seconds={crossfadeSeconds}
              isTransitioning={isTransitioning}
              onAutoTransition={handleAutoCrossfade}
              onSecondsChange={handleCrossfadeSecondsChange}
              minSeconds={MIN_CROSSFADE_SECONDS}
              maxSeconds={MAX_CROSSFADE_SECONDS}
              masterVolume={masterVolume}
              onMasterVolumeChange={handleMasterVolumeChange}
              onMicrophoneMode={handleMicrophoneMode}
              isMicrophoneModeActive={isMicrophoneModeActive}
              microphoneModeTargetVolumePercent={microphoneModeTargetVolumePercent}
              onMicrophoneModeTargetVolumePercentChange={setMicrophoneModeTargetVolumePercent}
              microphoneModeFadeSeconds={microphoneModeFadeSeconds}
              onMicrophoneModeFadeSecondsChange={setMicrophoneModeFadeSeconds}
              minMicrophoneModeFadeSeconds={MIN_MICROPHONE_MODE_FADE_SECONDS}
              maxMicrophoneModeFadeSeconds={MAX_MICROPHONE_MODE_FADE_SECONDS}
              isFaderWheelEnabled={isMouseWheelFadersEnabled}
              faderWheelSensitivity={mouseWheelFaderSensitivity}
              faderMiddleClickAction={faderMiddleClickAction}
              onToggleMasterMute={toggleMasterMuteFromShortcut}
              onToggleMasterFade={toggleMasterFade}
            />
            <div className="track-view-slot">
              <div className={`track-view-panel ${visibleTrackPanel === 'effects' ? 'is-visible' : 'is-hidden'}`} aria-hidden={visibleTrackPanel !== 'effects'}>
                <SoundEffectsPanel
                  buttons={soundEffectButtons}
                  volume={soundEffectsVolume}
                  buttonPlaybackStates={soundEffectPlaybackStates}
                  buttonPlaybackProgress={soundEffectPlaybackProgress}
                  buttonPlaybackDurations={soundEffectPlaybackDurations}
                  audioOutputDevices={audioOutputDevices}
                  getOutputDeviceLabel={getAudioOutputDeviceLabel}
                  onToggleMute={handleToggleSoundEffectsMute}
                  onToggleFade={toggleSoundEffectsFade}
                  onToggleButtonFade={toggleSoundEffectButtonFade}
                  onPlayButton={handlePlaySoundEffect}
                  onPauseButton={handlePauseSoundEffect}
                  onRestartButton={handleRestartSoundEffect}
                  onButtonProgressChange={handleSoundEffectProgressChange}
                  onVolumeChange={handleSoundEffectsVolumeChange}
                  onButtonVolumeChange={handleSoundEffectButtonVolumeChange}
                  onButtonRepeatAlwaysChange={handleSoundEffectButtonRepeatAlwaysChange}
                  onButtonOutputDeviceChange={handleSoundEffectButtonOutputDeviceChange}
                  onChooseOutputDevice={handleChooseSoundEffectOutputDevice}
                  onTestOutput={handleTestSoundEffectOutput}
                  onRenameButton={handleRenameSoundEffectButton}
                  onAssignAudio={handleAssignSoundEffectAudio}
                  onRemoveAudio={handleRemoveSoundEffectAudio}
                  onMoveCard={handleMoveSoundEffectCard}
                  onAssignPlaylistItem={handleAssignPlaylistItemToSoundEffect}
                  isFaderWheelEnabled={isMouseWheelFadersEnabled}
                  faderWheelSensitivity={mouseWheelFaderSensitivity}
                  faderMiddleClickAction={faderMiddleClickAction}
                />
              </div>
              <div className={`track-view-panel ${visibleTrackPanel === 'video' ? 'is-visible' : 'is-hidden'}`} aria-hidden={visibleTrackPanel !== 'video'}>
                <VideoTrackPlayer
                  ref={(instance) => {
                    videoTrackPlayerRef.current = instance
                  }}
                  title="Video Player"
                  track={videoTrack}
                  outputGain={masterGainFactor}
                  playRequestToken={videoPlayRequestToken}
                  autoProjectionRequest={videoAutoProjectionRequest}
                  onAssignItem={(_trackId, itemId) => handleDropItemOnVideoPlayer(itemId)}
                  onTrackChange={updateVideoTrack}
                  onTrackEnded={handleVideoTrackEnded}
                  onLoadPrevious={(trackId) => handleLoadAdjacentVideo(trackId, -1)}
                  onSetPlaybackMode={setVideoTrackPlaybackMode}
                  onLoadNext={(trackId) => handleLoadAdjacentVideo(trackId, 1)}
                  hasPrevious={videoTrackPreviousIndex >= 0}
                  hasNext={videoTrackNextIndex >= 0}
                  playlistPosition={videoTrackIndex >= 0 ? videoTrackIndex + 1 : null}
                  adjacentTrackLabel="Habilitar Playlist"
                  allowPlaylistMode={false}
                  onRequestProjection={() => requestProjectionSwitch('video')}
                  audioOutputDevices={audioOutputDevices}
                  outputDeviceId={trackBOutputDeviceId}
                  outputDeviceLabel={trackBOutputDeviceLabel}
                  isOutputUnavailable={isTrackBOutputUnavailable}
                  unavailableOutputBehavior={unavailableEffectOutputBehavior}
                  fallbackOutputDeviceId={alternativeDefaultOutputDeviceId}
                  fallbackOutputDeviceLabel={alternativeDefaultOutputDeviceLabel}
                  allowDirectOutputSwitchWhilePlaying={allowDirectOutputSwitchWhilePlaying}
                  onOutputDeviceChange={handleMainTrackOutputDeviceChange}
                  onOutputWarning={handleMainTrackOutputWarning}
                  outputWarningLabel="A Pista B"
                  isFaderWheelEnabled={isMouseWheelFadersEnabled}
                  faderWheelSensitivity={mouseWheelFaderSensitivity}
                  faderMiddleClickAction={faderMiddleClickAction}
                  middleClickFadeSeconds={faderMiddleClickFadeSeconds}
                />
              </div>
              <div className={`track-view-panel ${visibleTrackPanel === 'image' ? 'is-visible' : 'is-hidden'}`} aria-hidden={visibleTrackPanel !== 'image'}>
                <VideoTrackPlayer
                  ref={(instance) => {
                    imageTrackPlayerRef.current = instance
                  }}
                  title="Image Player"
                  track={imageTrack}
                  playRequestToken={imagePlayRequestToken}
                  autoProjectionRequest={imageAutoProjectionRequest}
                  onAssignItem={(_trackId, itemId) => handleDropItemOnImagePlayer(itemId)}
                  onTrackChange={updateImageTrack}
                  onTrackEnded={handleImageTrackEnded}
                  onLoadPrevious={(trackId) => handleLoadAdjacentImage(trackId, -1)}
                  onSetPlaybackMode={setImageTrackPlaybackMode}
                  onLoadNext={(trackId) => handleLoadAdjacentImage(trackId, 1)}
                  hasPrevious={imageTrackPreviousIndex >= 0}
                  hasNext={imageTrackNextIndex >= 0 || imageTrack.repeatEnabled}
                  playlistPosition={imageTrackIndex >= 0 ? imageTrackIndex + 1 : null}
                  adjacentTrackLabel="Próxima Imagem Playlist"
                  allowPlaylistMode={true}
                  onRequestProjection={() => requestProjectionSwitch('image')}
                  isFaderWheelEnabled={isMouseWheelFadersEnabled}
                  faderWheelSensitivity={mouseWheelFaderSensitivity}
                  faderMiddleClickAction={faderMiddleClickAction}
                  middleClickFadeSeconds={faderMiddleClickFadeSeconds}
                />
              </div>
              <div className={`track-view-panel ${visibleTrackPanel === 'dmx' ? 'is-visible' : 'is-hidden'}`} aria-hidden={visibleTrackPanel !== 'dmx'}>
                <LumikitPanel
                  settings={lumikitSettings}
                  buttons={lumikitButtons}
                  pendingButtonIds={lumikitPendingButtonIds}
                  isBlackoutActive={isLumikitBlackoutActive}
                  onButtonCommand={handleLumikitButtonCommand}
                  onBlackoutToggle={handleLumikitBlackoutToggle}
                  onUpdateButton={handleUpdateLumikitButton}
                />
              </div>
              <div className={`track-view-panel ${visibleTrackPanel === 'recording' ? 'is-visible' : 'is-hidden'}`} aria-hidden={visibleTrackPanel !== 'recording'}>
                <MicrophoneManagerPanel isVisible={visibleTrackPanel === 'recording'} />
              </div>
              <div className={`track-view-panel ${visibleTrackPanel === 'audio' ? 'is-visible' : 'is-hidden'}`} aria-hidden={visibleTrackPanel !== 'audio'}>
                <TrackPlayer
                  ref={(instance) => {
                    trackPlayerRefs.current.B = instance
                  }}
                  title="Pista B"
                  accent="ocean"
                  track={tracks.B}
                  outputGain={masterGainFactor}
                  playRequestToken={playRequests.B}
                  waveform={tracks.B.loadedItem ? waveforms[tracks.B.loadedItem.id] : undefined}
                  onAssignItem={assignItemToTrack}
                  onTrackChange={updateTrack}
                  onResolveDuration={handleResolvePlaylistItemDuration}
                  onTrackEnded={handleTrackEnded}
                  onWaveformNeeded={handleTrackWaveformNeeded}
                  onLoadPrevious={(trackId) => handleLoadAdjacent(trackId, -1)}
                  onSetPlaybackMode={setTrackPlaybackMode}
                  onLoadNext={(trackId) => handleLoadAdjacent(trackId, 1)}
                  hasPrevious={trackBIndex > 0}
                  hasNext={trackBIndex >= 0 && trackBIndex < playlistItems.length - 1}
                  playlistPosition={trackBIndex >= 0 ? trackBIndex + 1 : null}
                  showTrackNavigation={false}
                  adjacentTrackLabel="Próxima na Pista A"
                  allowPlaylistMode={false}
                  audioOutputDevices={audioOutputDevices}
                  outputDeviceId={trackBOutputDeviceId}
                  outputDeviceLabel={trackBOutputDeviceLabel}
                  isOutputUnavailable={isTrackBOutputUnavailable}
                  unavailableOutputBehavior={unavailableEffectOutputBehavior}
                  fallbackOutputDeviceId={alternativeDefaultOutputDeviceId}
                  fallbackOutputDeviceLabel={alternativeDefaultOutputDeviceLabel}
                  allowDirectOutputSwitchWhilePlaying={allowDirectOutputSwitchWhilePlaying}
                  onOutputDeviceChange={handleMainTrackOutputDeviceChange}
                  onOutputWarning={handleMainTrackOutputWarning}
                  isFaderWheelEnabled={isMouseWheelFadersEnabled}
                  faderWheelSensitivity={mouseWheelFaderSensitivity}
                  faderMiddleClickAction={faderMiddleClickAction}
                  middleClickFadeSeconds={faderMiddleClickFadeSeconds}
                />
              </div>
              <div className="track-view-switcher" role="group" aria-label="Selecionar pista exibida">
                <button
                  className={`track-view-switcher-button ${visibleTrackPanel === 'audio' ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleShowTrackBPanel}
                  aria-pressed={visibleTrackPanel === 'audio'}
                  title="Exibir Pista B"
                >
                  <img className="track-view-switcher-icon" src={noteIcon} alt="" aria-hidden="true" />
                </button>
                <button
                  className={`track-view-switcher-button ${visibleTrackPanel === 'effects' ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleShowEffectsModePanel}
                  aria-pressed={visibleTrackPanel === 'effects'}
                  title="Exibir Efeitos Sonoros"
                >
                  <img className="track-view-switcher-icon" src={fxIcon} alt="" aria-hidden="true" />
                </button>
                <button
                  className={`track-view-switcher-button ${visibleTrackPanel === 'video' ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleShowVideoPlayerPanel}
                  onContextMenu={handleVideoPlayerContextMenu}
                  aria-pressed={visibleTrackPanel === 'video'}
                  title="Exibir Video Player"
                >
                  <img className="track-view-switcher-icon" src={videoPlayerIcon} alt="" aria-hidden="true" />
                </button>
                <button
                  className={`track-view-switcher-button ${visibleTrackPanel === 'image' ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleShowImagePlayerPanel}
                  aria-pressed={visibleTrackPanel === 'image'}
                  title="Exibir Image Player"
                >
                  <img className="track-view-switcher-icon" src={imagePlayerIcon} alt="" aria-hidden="true" />
                </button>
                <button
                  className={`track-view-switcher-button ${visibleTrackPanel === 'recording' ? 'is-active' : ''}`}
                  type="button"
                  aria-pressed={visibleTrackPanel === 'recording'}
                  title="Gravação"
                  onClick={handleShowRecordingPanel}
                >
                  <img className="track-view-switcher-icon" src={gravacaoIcon} alt="" aria-hidden="true" />
                </button>
                <button
                  className={`track-view-switcher-button ${visibleTrackPanel === 'dmx' ? 'is-active' : ''}`}
                  type="button"
                  aria-pressed={visibleTrackPanel === 'dmx'}
                  title="Iluminação DMX"
                  onClick={handleShowDmxPanel}
                >
                  <img className="track-view-switcher-icon" src={iluminacaoDmxIcon} alt="" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <Playlist
          playlists={playlistTabs.map((tab) => ({
            id: tab.id,
            name: tab.name,
            itemCount: tab.items.length,
            color: tab.color,
            items: tab.items,
          }))}
          activePlaylistId={activePlaylistId}
          items={playlistItems}
          isLoading={isLoadingLibrary}
          onSelectPlaylist={handleSelectPlaylistTab}
          onCreatePlaylist={handleCreatePlaylistTab}
          onRenamePlaylist={handleRenamePlaylistTab}
          onSetPlaylistColor={handlePlaylistTabColorChange}
          onClosePlaylist={handleClosePlaylistTab}
          onMovePlaylist={handleMovePlaylistTab}
          onAssignToTrack={assignItemToTrack}
          soundEffectCards={soundEffectButtons.map((button) => ({ id: button.id, filePath: button.audioFile?.path ?? null }))}
          onAssignPlaylistItemToSoundEffect={handleAssignPlaylistItemToSoundEffect}
          onRemoveSoundEffectAudio={handleRemoveSoundEffectAudio}
          onSendToVideoPlayer={handleSendItemToVideoPlayer}
          onSendToImagePlayer={handleSendItemToImagePlayer}
          onExecuteOnTrack={executePlaylistItemOnTrack}
          onPreviewPrivateAudio={handlePreviewPrivateAudio}
          trackStates={{
            A: { isPlaying: tracks.A.isPlaying, volume: tracks.A.volume },
            B: { isPlaying: tracks.B.isPlaying, volume: tracks.B.volume },
          }}
          assignedTrackItemIds={{
            A: tracks.A.loadedItem?.id ?? null,
            B: tracks.B.loadedItem?.id ?? null,
            video: videoTrack.loadedItem?.id ?? null,
            image: imageTrack.loadedItem?.id ?? null,
          }}
          trackVolumes={{ A: tracks.A.volume, B: tracks.B.volume }}
          onDropDesktopFiles={prependDroppedFilesToPlaylist}
          onDropFolderAsPlaylist={handleDropFolderAsPlaylist}
          onDropDesktopFolderAsPlaylist={handleDropDesktopFolderAsPlaylist}
          onDropFolderToActivePlaylist={handleDropFolderToActivePlaylist}
          onDropDesktopFolderToActivePlaylist={handleDropDesktopFolderToActivePlaylist}
          onSelectFolderForNewPlaylist={handleSelectFolderForNewPlaylist}
          onSearchFolder={handleFolderSearch}
          onSearchFiles={handleFilesSearch}
          onOpenSavedPlaylist={handleOpenSavedPlaylist}
          onClearCache={handleClearCache}
          onToggleFullscreen={handleToggleFullscreen}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenHelp={handleOpenHelp}
          onLockSystem={handleLockSystem}
          canSaveCurrentPlaylist={Boolean(saveTarget)}
          onSaveCurrentPlaylist={handleSaveCurrentPlaylist}
          onSavePlaylist={handleSavePlaylist}
          preferredSavePlaylistName={saveTarget?.playlistName ?? null}
          onPlayAnnouncement={handlePlayAnnouncement}
          onNotesChange={handlePlaylistItemNotesChange}
          onRenamePlaylistItem={handleRenamePlaylistItem}
          onRemovePlaylistItems={handleRemovePlaylistItems}
          onReorderItems={handleReorderItems}
          onSortAlphabetically={handleSortPlaylistAlphabetically}
          onSortByInclusion={handleSortPlaylistByInclusion}
          onSortVideosFirst={handleSortPlaylistVideosFirst}
          onRefreshList={handleRefreshPlaylist}
          isEffectsModeEnabled={isEffectsModeEnabled}
          onShowTrackB={handleShowTrackBPanel}
          onShowEffectsMode={handleShowEffectsModePanel}
          trackBDisplayMode={trackBDisplayMode}
          onShowVideoPlayer={handleShowVideoPlayerPanel}
          onShowImagePlayer={handleShowImagePlayerPanel}
          onShowRecordingPanel={handleShowRecordingPanel}
          onShowDmxPanel={handleShowDmxPanel}
        />

        {privatePreviewPlayer ? (
          <div
            ref={privatePreviewPlayerRef}
            className="private-preview-player"
            style={privatePreviewPlayerStyle}
            aria-label="Preview na saída privada"
          >
            <div className="private-preview-player-header" onPointerDown={handlePrivatePreviewDragStart}>
              <div className="private-preview-player-title">Preview na Saída Privada</div>
              <button
                className="private-preview-player-close"
                type="button"
                aria-label="Fechar preview privado"
                onClick={handleClosePrivatePreviewPlayer}
              >
                ×
              </button>
            </div>
            <div className="private-preview-player-name" title={privatePreviewPlayer.itemName}>
              {privatePreviewPlayer.itemName}
            </div>
            <div className="private-preview-player-progress">
              <span>{formatTime(privatePreviewDisplayedCurrentTime)}</span>
              <input
                type="range"
                min="0"
                max="1000"
                value={Math.round(privatePreviewProgress * 1000)}
                onChange={(event) => handlePrivatePreviewProgressChange(Number(event.target.value) / 1000)}
                onPointerDown={handlePrivatePreviewProgressScrubStart}
                onPointerUp={handlePrivatePreviewProgressScrubEnd}
                onPointerCancel={handlePrivatePreviewProgressScrubEnd}
                onBlur={handlePrivatePreviewProgressScrubEnd}
                onKeyUp={handlePrivatePreviewProgressScrubEnd}
                aria-label="Progresso do preview privado"
              />
              <span>{formatTime(privatePreviewPlayer.duration)}</span>
            </div>
            <div className="private-preview-player-controls">
              <button
                type="button"
                aria-label={privatePreviewPlayer.isPlaying ? 'Pausar preview privado' : 'Reproduzir preview privado'}
                title={privatePreviewPlayer.isPlaying ? 'Pausar' : 'Reproduzir'}
                onClick={() => void handleTogglePrivatePreviewPlayback()}
              >
                {privatePreviewPlayer.isPlaying ? '⏸' : '▶'}
              </button>
              <button type="button" aria-label="Parar preview privado" title="Parar" onClick={handleStopPrivatePreviewPlayback}>
                ⏹
              </button>
              <label className="private-preview-player-volume">
                <span>Vol</span>
                <input
                  type="range"
                  min="0"
                  max="1000"
                  step="1"
                  value={Math.round(privatePreviewPlayer.volume * 1000)}
                  onChange={(event) => handlePrivatePreviewVolumeChange(Number(event.target.value) / 1000)}
                  onWheel={handlePrivatePreviewVolumeWheel}
                  onMouseDown={(event) => {
                    if (event.button !== 1) {
                      return
                    }

                    event.preventDefault()
                    event.stopPropagation()

                    if (faderMiddleClickAction === 'mute') {
                      handleTogglePrivatePreviewMute()
                      return
                    }

                    if (faderMiddleClickAction === 'fade') {
                      togglePrivatePreviewFade()
                    }
                  }}
                  aria-label="Volume do preview privado"
                />
              </label>
            </div>
          </div>
        ) : null}

        {soundEffectOutputNotice || lumikitNotice ? (
          <div className="app-floating-notice-stack">
            {soundEffectOutputNotice ? (
              <div className="app-floating-notice is-error" role="alert" aria-live="polite">
                <div className="app-floating-notice-copy">
                  <span className="app-floating-notice-label">Efeitos Sonoros</span>
                  <p className="app-floating-notice-message">{soundEffectOutputNotice}</p>
                </div>
                <button
                  className="app-floating-notice-close"
                  type="button"
                  onClick={() => setSoundEffectOutputNotice('')}
                  aria-label="Fechar aviso dos efeitos sonoros"
                >
                  Fechar
                </button>
              </div>
            ) : null}

            {lumikitNotice ? (
              <div className={`app-floating-notice is-${lumikitNotice.kind}`} role={lumikitNotice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">
                <div className="app-floating-notice-copy">
                  <span className="app-floating-notice-label">Lumikit Show</span>
                  <p className="app-floating-notice-message">{lumikitNotice.message}</p>
                </div>
                <button className="app-floating-notice-close" type="button" onClick={() => setLumikitNotice(null)} aria-label="Fechar aviso do Lumikit">
                  Fechar
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {activeTrackPanelMessage ? (
          <div className="track-dialog-backdrop is-message-box" role="presentation" onClick={activeTrackPanelMessage.onClose}>
            <div
              className="track-dialog track-message-dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="app-track-message-title"
              aria-describedby="app-track-message-text"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">{activeTrackPanelMessage.source}</span>
                <h2 id="app-track-message-title" className="track-dialog-title">
                  Aviso
                </h2>
              </div>
              <p id="app-track-message-text" className="track-dialog-text track-message-text">
                {activeTrackPanelMessage.message}
              </p>
              <div className="track-dialog-actions">
                <button className="track-dialog-button is-primary" type="button" onClick={activeTrackPanelMessage.onClose}>
                  Fechar
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {infoDialog ? (
          <div className="app-info-backdrop" role="presentation" onMouseDown={handleCloseInfoDialog}>
            <section
              className="app-info-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="app-info-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header className="app-info-header">
                <span className="app-info-kicker">{infoDialog.title.toUpperCase()}</span>
              </header>
              {infoDialog.kind === 'credits' ? (
                <div className="app-info-message app-credits-message">
                  <p>Desenvolvido por Guto Oliveira</p>
                  <button className="app-credits-whatsapp" type="button" onClick={handleOpenCreditsWhatsapp}>
                    WhatsApp 19993656687
                  </button>
                  <p>guto.teatro@gmail.com</p>
                </div>
              ) : (
                <p className="app-info-message">{infoDialog.message}</p>
              )}
              <div className="app-info-actions">
                <button className="app-info-close" type="button" onClick={handleCloseInfoDialog}>
                  Fechar
                </button>
              </div>
            </section>
          </div>
        ) : null}

        {isSettingsOpen ? (
          <div className="app-settings-backdrop" role="presentation" onMouseDown={closeSettingsDialog}>
            <section
              className="app-settings-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="app-settings-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header className="app-settings-header">
                <div>
                  <h2 id="app-settings-title">Configurações</h2>
                </div>
                {activeSettingsTab === 'audio' ? (
                  <div className="app-settings-subtabs" role="tablist" aria-label="Assuntos de áudio">
                    <button
                      className={`app-settings-subtab ${activeAudioSettingsSubTab === 'audio-output' ? 'is-active' : ''}`}
                      type="button"
                      role="tab"
                      aria-selected={activeAudioSettingsSubTab === 'audio-output'}
                      onClick={() => setActiveAudioSettingsSubTab('audio-output')}
                    >
                      Saídas de Áudios
                    </button>
                  </div>
                ) : activeSettingsTab === 'interface' ? (
                  <div className="app-settings-subtabs" role="tablist" aria-label="Assuntos de interface">
                    <button className="app-settings-subtab is-active" type="button" role="tab" aria-selected="true">
                      Interface
                    </button>
                  </div>
                ) : activeSettingsTab === 'shortcuts' ? (
                  <div className="app-settings-subtabs" role="tablist" aria-label="Assuntos de atalhos">
                    <button
                      className={`app-settings-subtab ${activeShortcutSettingsSubTab === 'shortcut-bindings' ? 'is-active' : ''}`}
                      type="button"
                      role="tab"
                      aria-selected={activeShortcutSettingsSubTab === 'shortcut-bindings'}
                      onClick={() => setActiveShortcutSettingsSubTab('shortcut-bindings')}
                    >
                      Teclado
                    </button>
                    <button
                      className={`app-settings-subtab ${activeShortcutSettingsSubTab === 'mouse' ? 'is-active' : ''}`}
                      type="button"
                      role="tab"
                      aria-selected={activeShortcutSettingsSubTab === 'mouse'}
                      onClick={() => setActiveShortcutSettingsSubTab('mouse')}
                    >
                      Mouse
                    </button>
                    <button
                      className={`app-settings-subtab ${activeShortcutSettingsSubTab === 'midi' ? 'is-active' : ''}`}
                      type="button"
                      role="tab"
                      aria-selected={activeShortcutSettingsSubTab === 'midi'}
                      onClick={() => setActiveShortcutSettingsSubTab('midi')}
                    >
                      MIDI
                    </button>
                  </div>
                ) : activeSettingsTab === 'video-image' ? (
                  <div className="app-settings-subtabs" role="tablist" aria-label="Assuntos de projetores">
                    <button className="app-settings-subtab is-active" type="button" role="tab" aria-selected="true">
                      Projetores
                    </button>
                  </div>
                ) : activeSettingsTab === 'integrations' ? (
                  <div className="app-settings-subtabs" role="tablist" aria-label="Assuntos de integrações">
                    <button
                      className={`app-settings-subtab ${activeIntegrationSettingsSubTab === 'lumikit-show' ? 'is-active' : ''}`}
                      type="button"
                      role="tab"
                      aria-selected={activeIntegrationSettingsSubTab === 'lumikit-show'}
                      onClick={() => setActiveIntegrationSettingsSubTab('lumikit-show')}
                    >
                      Lumikit Show Remoto
                    </button>
                  </div>
                ) : null}
                <button className="app-settings-close" type="button" aria-label="Fechar configurações" onClick={closeSettingsDialog}>
                  ×
                </button>
              </header>

              <div className="app-settings-body">
                <nav className="app-settings-tabs" aria-label="Abas de configurações">
                  <button
                    className={`app-settings-tab ${activeSettingsTab === 'audio' ? 'is-active' : ''}`}
                    type="button"
                    aria-current={activeSettingsTab === 'audio' ? 'page' : undefined}
                    onClick={() => {
                      setActiveSettingsTab('audio')
                      setActiveAudioSettingsSubTab('audio-output')
                    }}
                  >
                    Áudio
                  </button>
                  <button
                    className={`app-settings-tab ${activeSettingsTab === 'interface' ? 'is-active' : ''}`}
                    type="button"
                    aria-current={activeSettingsTab === 'interface' ? 'page' : undefined}
                    onClick={() => {
                      setActiveSettingsTab('interface')
                    }}
                  >
                    Interface
                  </button>
                  <button
                    className={`app-settings-tab ${activeSettingsTab === 'video-image' ? 'is-active' : ''}`}
                    type="button"
                    aria-current={activeSettingsTab === 'video-image' ? 'page' : undefined}
                    onClick={() => {
                      setActiveSettingsTab('video-image')
                    }}
                  >
                    Projetores
                  </button>
                  <button
                    className={`app-settings-tab ${activeSettingsTab === 'shortcuts' ? 'is-active' : ''}`}
                    type="button"
                    aria-current={activeSettingsTab === 'shortcuts' ? 'page' : undefined}
                    onClick={() => {
                      setActiveSettingsTab('shortcuts')
                      setActiveShortcutSettingsSubTab('shortcut-bindings')
                    }}
                  >
                    Teclado, Mouse e MIDI
                  </button>
                  <button
                    className={`app-settings-tab ${activeSettingsTab === 'integrations' ? 'is-active' : ''}`}
                    type="button"
                    aria-current={activeSettingsTab === 'integrations' ? 'page' : undefined}
                    onClick={() => {
                      setActiveSettingsTab('integrations')
                      setActiveIntegrationSettingsSubTab('lumikit-show')
                    }}
                  >
                    Integrações
                  </button>
                </nav>

                {activeSettingsTab === 'audio' ? (
                  <div className="app-settings-panel" role="region" aria-label="Configurações de áudio">
                    {activeAudioSettingsSubTab === 'audio-output' ? (
                      <>
                        <p>
                          Saída Padrão para Pistas/Players que não possuem saídas personalizadas.
                        </p>

                        <label className="app-settings-field">
                          <span>Saída de áudio principal/padrão</span>
                          <select
                            value={defaultSoundEffectOutputDeviceId}
                            onChange={(event) => handleDefaultSoundEffectOutputDeviceChange(event.target.value)}
                          >
                            {settingsAudioOutputDevices.map((device) => (
                              <option key={device.deviceId} value={device.deviceId}>
                                {device.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="app-settings-field">
                          <span>Caso a Saída Padrão apresentar falhas, qual será a Saída Padrão Alternativa?</span>
                          <select
                            value={alternativeDefaultOutputDeviceId}
                            onChange={(event) => handleAlternativeDefaultOutputDeviceChange(event.target.value)}
                          >
                            {settingsAlternativeAudioOutputDevices.map((device) => (
                              <option key={device.deviceId} value={device.deviceId}>
                                {device.deviceId === DEFAULT_AUDIO_OUTPUT_DEVICE_ID ? 'Nenhuma alternativa configurada' : device.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="app-settings-field">
                          <span>Qual será a Saída Privada para Previews de áudios?</span>
                          <select
                            value={privatePreviewOutputDeviceId}
                            onChange={(event) => handlePrivatePreviewOutputDeviceChange(event.target.value)}
                          >
                            {settingsPrivatePreviewAudioOutputDevices.map((device) => (
                              <option key={device.deviceId} value={device.deviceId}>
                                {device.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="app-settings-field app-settings-field-compact app-toggle-field app-mouse-toggle">
                          <span>Permitir troca direta de saída durante reprodução?</span>
                          <label className="app-settings-switch app-midi-switch">
                            <input
                              type="checkbox"
                              checked={allowDirectOutputSwitchWhilePlaying}
                              onChange={(event) => setAllowDirectOutputSwitchWhilePlaying(event.target.checked)}
                            />
                            <span className="app-midi-switch-track" aria-hidden="true">
                              <span className="app-midi-switch-thumb" />
                            </span>
                            <span className="app-midi-switch-label">{allowDirectOutputSwitchWhilePlaying ? 'Ligado' : 'Desligado'}</span>
                          </label>
                        </div>

                        <p>
                          Quando ativado, os Efeitos Sonoros tentam mudar a saída imediatamente, sem esperar o próximo play.
                        </p>

                        {isAudioOutputDeviceDisconnected(defaultSoundEffectOutputDeviceId) ? (
                          <p className="app-settings-warning">
                            A saída padrão salva para novos efeitos não está conectada agora. Ela será mantida salva, mas pode exigir fallback ou aviso no próximo play.
                          </p>
                        ) : null}

                        {alternativeDefaultOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
                        isAudioOutputDeviceDisconnected(alternativeDefaultOutputDeviceId) ? (
                          <p className="app-settings-warning">
                            A saída padrão alternativa salva não está conectada agora. Se a saída padrão do sistema falhar, o app não conseguirá usar essa alternativa até o dispositivo voltar.
                          </p>
                        ) : null}

                        {privatePreviewOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
                        isAudioOutputDeviceDisconnected(privatePreviewOutputDeviceId) ? (
                          <p className="app-settings-warning">
                            A Saída Privada salva para previews de áudio "{privatePreviewOutputDeviceLabel}" não está conectada agora.
                          </p>
                        ) : null}

                        <fieldset className="app-settings-radio-group">
                          <legend>O que fazer quando uma saída de áudio estiver indisponível?</legend>
                          <label className="app-settings-radio-option">
                            <input
                              type="radio"
                              name="unavailable-effect-output-behavior"
                              value="fallbackToDefault"
                              checked={unavailableEffectOutputBehavior === 'fallbackToDefault'}
                              onChange={() => handleUnavailableEffectOutputBehaviorChange('fallbackToDefault')}
                            />
                            <span>
                              <strong>Tocar automaticamente na saída alternativa configurada</strong>
                              <small>O próximo play usa temporariamente a saída alternativa salva nas Configurações, mantendo a saída original salva no efeito ou na pista.</small>
                            </span>
                          </label>
                          <label className="app-settings-radio-option">
                            <input
                              type="radio"
                              name="unavailable-effect-output-behavior"
                              value="blockAndWarn"
                              checked={unavailableEffectOutputBehavior === 'blockAndWarn'}
                              onChange={() => handleUnavailableEffectOutputBehaviorChange('blockAndWarn')}
                            />
                            <span>
                              <strong>Não tocar e mostrar aviso</strong>
                              <small>A mídia não toca até você selecionar uma saída disponível.</small>
                            </span>
                          </label>
                        </fieldset>

                        <label className="app-settings-field">
                          <span>Senha de bloqueio do sistema</span>
                          <input
                            type="password"
                            value={lockPassword}
                            onChange={(event) => handleLockPasswordChange(event.target.value)}
                            placeholder="Defina uma senha de acesso"
                            autoComplete="off"
                          />
                        </label>

                        <p>
                          Essa senha será usada pelo botão <strong>Menu &gt; Bloquear</strong> para travar a interface e liberar novamente o sistema.
                        </p>
                      </>
                    ) : null}
                  </div>
                ) : activeSettingsTab === 'interface' ? (
                  <div className="app-settings-panel" role="region" aria-label="Configurações de interface">
                    <h3>Interface</h3>
                    <p>Controle o zoom geral da janela principal do software sem alterar o desenho fixo dos elementos.</p>

                    <label className="app-settings-field app-settings-field-compact">
                      <span>Zoom da Interface</span>
                      <select
                        value={String(interfaceZoomPercent)}
                        onChange={(event) => void handleInterfaceZoomChange(normalizeInterfaceZoomPercent(Number.parseInt(event.target.value, 10)))}
                      >
                        {INTERFACE_ZOOM_PRESETS.map((zoomOption) => (
                          <option key={zoomOption} value={zoomOption}>
                            {zoomOption}%
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="app-settings-inline-actions">
                      <button
                        className="track-dialog-button is-secondary"
                        type="button"
                        onClick={() => void handleResetInterfaceZoom()}
                        disabled={interfaceZoomPercent === DEFAULT_INTERFACE_ZOOM_PERCENT}
                      >
                        Voltar para 100%
                      </button>
                    </div>

                    <p>
                      Esse zoom amplia somente a janela principal do software, preservando o desenho atual da interface sem escalonamento responsivo.
                    </p>
                  </div>
                ) : activeSettingsTab === 'video-image' ? (
                  <div className="app-settings-panel" role="region" aria-label="Configurações de modo projetores">
                    <h3>Modo Projetores</h3>
                    <p>Controle o comportamento visual padrão das saídas secundárias e projetores ao iniciar o sistema.</p>

                    <div className="app-settings-field app-settings-field-compact app-toggle-field app-mouse-toggle app-video-image-toggle-single-line">
                      <span>Função Pano Preto para Projetores ao Iniciar o Sistema</span>
                      <label className="app-settings-switch app-midi-switch">
                        <input
                          type="checkbox"
                          checked={startupProjectorBlackoutEnabled}
                          onChange={(event) => setStartupProjectorBlackoutEnabled(event.target.checked)}
                        />
                        <span className="app-midi-switch-track" aria-hidden="true">
                          <span className="app-midi-switch-thumb" />
                        </span>
                        <span className="app-midi-switch-label">{startupProjectorBlackoutEnabled ? 'Habilitado' : 'Desabilitado'}</span>
                      </label>
                    </div>

                    <div className="app-settings-field app-settings-field-compact app-toggle-field app-mouse-toggle app-video-image-toggle-single-line">
                      <span>Remover Pano Preto Atual nesta Sessão</span>
                      <label className="app-settings-switch app-midi-switch">
                        <input
                          type="checkbox"
                          checked={isCurrentProjectorBlackoutRemoved}
                          onChange={(event) => handleCurrentProjectorBlackoutRemovalChange(event.target.checked)}
                        />
                        <span className="app-midi-switch-track" aria-hidden="true">
                          <span className="app-midi-switch-thumb" />
                        </span>
                        <span className="app-midi-switch-label">{isCurrentProjectorBlackoutRemoved ? 'Habilitado' : 'Desabilitado'}</span>
                      </label>
                    </div>

                    <p>
                      Quando habilitado, o app abre a saída secundária já em pano preto ao iniciar. Quando desabilitado, o sistema não força essa abertura automática.
                    </p>
                    <p>
                      A chave provisória remove o pano preto ocioso apenas enquanto este programa permanecer aberto, sem alterar a preferência padrão de inicialização.
                    </p>
                  </div>
                ) : activeSettingsTab === 'shortcuts' ? (
                  <div className="app-settings-panel app-shortcuts-panel" role="region" aria-label="Configurações de atalhos, mouse e MIDI">
                    {activeShortcutSettingsSubTab === 'shortcut-bindings' ? (
                      <>
                    <div className="app-shortcuts-toolbar">
                      <p>Configure teclado comum, teclas multimídia e controladoras que enviem atalhos de teclado.</p>
                      <button className="track-dialog-button is-secondary" type="button" onClick={handleRestoreDefaultShortcuts}>
                        Restaurar atalhos padrão
                      </button>
                    </div>

                    {learningShortcutAction ? (
                      <div className="app-settings-warning">
                        Pressione uma tecla ou comando para associar a <strong>{learningShortcutAction.name}</strong>. Use <strong>Esc</strong> para cancelar.
                      </div>
                    ) : null}

                    <div className="app-shortcut-groups">
                      {groupedShortcutActions.map((group) => (
                        <section key={group.category} className="app-shortcut-group">
                          <header className="app-shortcut-group-header">
                            <h4>{group.category}</h4>
                          </header>

                          <div className="app-shortcut-list">
                            {group.actions.map((action) => {
                              const binding = shortcutBindingsByActionId.get(action.actionId) ?? clearShortcutBinding(action.actionId)
                              const isAssigned = isShortcutBindingAssigned(binding)

                              return (
                                <article key={action.actionId} className={`app-shortcut-row ${binding.enabled ? '' : 'is-disabled'}`}>
                                  <div className="app-shortcut-meta">
                                    <strong>{action.name}</strong>
                                    <span>{action.description}</span>
                                  </div>

                                  <div className="app-shortcut-binding">
                                    <span className={`app-shortcut-pill ${isAssigned ? '' : 'is-empty'}`}>
                                      {learningShortcutActionId === action.actionId ? 'Aguardando comando...' : formatShortcutBindingLabel(binding)}
                                    </span>
                                    <button className="app-shortcut-action-button" type="button" onClick={() => handleStartLearningShortcut(action.actionId)}>
                                      {isAssigned ? 'Editar' : 'Definir'}
                                    </button>
                                    <button
                                      className="app-shortcut-action-button"
                                      type="button"
                                      onClick={() => handleToggleShortcutEnabled(action.actionId)}
                                      disabled={!isAssigned}
                                    >
                                      {binding.enabled ? 'Desativar' : 'Ativar'}
                                    </button>
                                    <button
                                      className="app-shortcut-action-button"
                                      type="button"
                                      onClick={() => handleRemoveShortcut(action.actionId)}
                                      disabled={!isAssigned}
                                    >
                                      Remover
                                    </button>
                                    <button className="app-shortcut-action-button is-primary" type="button" onClick={() => handleTestShortcutAction(action.actionId)}>
                                      Testar
                                    </button>
                                  </div>
                                </article>
                              )
                            })}
                          </div>
                        </section>
                      ))}
                    </div>
                      </>
                    ) : activeShortcutSettingsSubTab === 'mouse' ? (
                      <div className="app-mouse-panel">
                        <p>
                          Configure o comportamento do scroll do mouse sobre os faders de volume. As acoes abaixo valem quando o cursor estiver sobre o respectivo fader.
                        </p>

                        <div className="app-settings-field app-settings-field-compact app-toggle-field app-mouse-toggle">
                          <span>Habilitar Scroll do Mouse para Controlar Faders de Volumes?</span>
                          <label className="app-settings-switch app-midi-switch">
                            <input
                              type="checkbox"
                              checked={isMouseWheelFadersEnabled}
                              onChange={(event) => setIsMouseWheelFadersEnabled(event.target.checked)}
                            />
                            <span className="app-midi-switch-track" aria-hidden="true">
                              <span className="app-midi-switch-thumb" />
                            </span>
                            <span className="app-midi-switch-label">
                              {isMouseWheelFadersEnabled ? 'Ligado' : 'Desligado'}
                            </span>
                          </label>
                        </div>

                        {isMouseWheelFadersEnabled ? (
                          <label className="app-settings-field app-settings-field-compact app-mouse-field">
                            <span>Qual Sera a Sensibilidade do Scroll do Mouse?</span>
                            <select
                              value={mouseWheelFaderSensitivity}
                              onChange={(event) =>
                                setMouseWheelFaderSensitivity(normalizeFaderWheelSensitivity(event.target.value))
                              }
                            >
                              {FADER_WHEEL_SENSITIVITY_OPTIONS.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.label} ({option.description})
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}

                        <label className="app-settings-field app-settings-field-compact app-mouse-field">
                          <span>Habilitar Clique do Scrool para Qual Funcao?</span>
                          <select
                            value={faderMiddleClickAction}
                            onChange={(event) => setFaderMiddleClickAction(normalizeFaderMiddleClickAction(event.target.value))}
                          >
                            <option value="none">Nenhuma</option>
                            <option value="mute">Mutar Audio</option>
                            <option value="fade">Fade In/Out</option>
                          </select>
                        </label>
                        <label className="app-settings-field app-settings-field-compact app-mouse-field">
                          <span>Duração do Fade In/Out em segundos</span>
                          <input
                            type="number"
                            min={1}
                            max={15}
                            step={1}
                            value={faderMiddleClickFadeSeconds}
                            onChange={(event) => setFaderMiddleClickFadeSeconds(normalizeFaderMiddleClickFadeSeconds(Number(event.target.value)))}
                          />
                        </label>
                      </div>
                    ) : activeShortcutSettingsSubTab === 'midi' ? (
                      <>
                    <p className="app-midi-intro">
                      Use o modo Aprender MIDI para mapear faders, knobs e botoes da sua controladora USB sem depender de CCs fixos.
                    </p>

                    <section className="app-integration-card app-midi-card" aria-label="Configurações MIDI">
                      <div className="app-midi-toolbar">
                        <label className="app-settings-field app-settings-field-compact app-midi-input-field">
                          <span>Entrada MIDI principal</span>
                          <select
                            value={midiSettings.preferredInputId ?? ''}
                            onChange={(event) => handleSelectMidiInput(event.target.value)}
                            disabled={!midiSettings.enabled}
                          >
                            <option value="">Selecionar automaticamente</option>
                            {effectiveMidiInputs.map((input) => (
                              <option key={input.id} value={input.id}>
                                {input.name} {input.state === 'disconnected' ? '(desconectado)' : ''}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="app-settings-switch app-midi-switch">
                          <input type="checkbox" checked={midiSettings.enabled} onChange={(event) => void handleEnableMidi(event.target.checked)} />
                          <span className="app-midi-switch-track" aria-hidden="true">
                            <span className="app-midi-switch-thumb" />
                          </span>
                          <span className="app-midi-switch-label">{midiSettings.enabled ? 'Ativo' : 'Desativado'}</span>
                        </label>

                        <div className="app-midi-actions">
                          <button className="track-dialog-button is-secondary" type="button" onClick={() => void handleRefreshMidiDevices()}>
                            Atualizar dispositivos
                          </button>
                          <button className="track-dialog-button is-secondary" type="button" onClick={handleRestoreMidiBindings}>
                            Restaurar mapeamentos padrão
                          </button>
                        </div>
                      </div>

                      {midiManagerState.lastMessage ? (
                        <div className="app-settings-warning">
                          Última mensagem recebida: <strong>{formatMidiMessageSummary(midiManagerState.lastMessage)}</strong>
                        </div>
                      ) : null}

                      {midiSettings.learnModeEnabled && !midiLearnDraft ? (
                        <div className="app-settings-warning">
                          Mova um fader, knob ou pressione um botão no controlador MIDI para capturar o próximo comando.
                          <button className="app-shortcut-action-button" type="button" onClick={handleCancelMidiLearn}>
                            Cancelar
                          </button>
                        </div>
                      ) : null}

                      {midiLearnDraft ? (
                        <div className="app-shortcut-conflict-card">
                          <strong>{midiLearnDraft.action.name}</strong>
                          <p>{formatMidiMessageSummary(midiLearnDraft.message)}</p>
                          <div className="app-shortcut-conflict-actions">
                            <button className="app-shortcut-action-button is-primary" type="button" onClick={handleConfirmMidiLearn}>
                              Confirmar
                            </button>
                            <button className="app-shortcut-action-button" type="button" onClick={handleCancelMidiLearn}>
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </section>

                    <div className="app-shortcut-groups app-midi-groups">
                      {groupedMidiActions.map((group) => (
                        <section key={group.category} className="app-shortcut-group">
                          <header className="app-shortcut-group-header">
                            <h4>{group.category}</h4>
                          </header>

                          <div className="app-shortcut-list">
                            {group.actions.map((action) => {
                              const binding = midiBindingsByActionId.get(action.actionId) ?? null
                              const modeOptions = getMidiBindingModeOptions(action)

                              return (
                                <article key={action.actionId} className={`app-shortcut-row ${binding?.enabled === false ? 'is-disabled' : ''}`}>
                                  <div className="app-shortcut-meta">
                                    <strong>{action.name}</strong>
                                    <span>{action.description}</span>
                                  </div>

                                  <div className="app-shortcut-binding">
                                    <span className={`app-shortcut-pill ${binding ? '' : 'is-empty'}`}>
                                      {binding ? formatMidiBindingSummary(binding) : 'Sem mapeamento'}
                                    </span>
                                    <select
                                      className="app-shortcut-action-button app-midi-mode-select"
                                      value={binding?.mode ?? getDefaultMidiBindingMode(action.actionId)}
                                      onChange={(event) => handleMidiBindingModeChange(action.actionId, event.target.value)}
                                      disabled={!binding}
                                    >
                                      {modeOptions.map((option) => (
                                        <option key={option.value} value={option.value}>
                                          {option.label}
                                        </option>
                                      ))}
                                    </select>
                                    <button className="app-shortcut-action-button" type="button" onClick={() => handleStartMidiLearn(action)}>
                                      {binding ? 'Editar' : 'Aprender MIDI'}
                                    </button>
                                    <button
                                      className="app-shortcut-action-button"
                                      type="button"
                                      onClick={() => handleRemoveMidiBinding(action.actionId)}
                                      disabled={!binding}
                                    >
                                      Remover
                                    </button>
                                    <button
                                      className="app-shortcut-action-button is-primary"
                                      type="button"
                                      onClick={() =>
                                        void runAppAction(
                                          action.actionId,
                                          action.controlType === 'absolute' || action.controlType === 'fader'
                                            ? { absoluteValue: 0.5 }
                                            : undefined,
                                        )
                                      }
                                    >
                                      Testar
                                    </button>
                                  </div>
                                </article>
                              )
                            })}
                          </div>
                        </section>
                      ))}
                    </div>
                      </>
                    ) : null}
                  </div>
                ) : (
                  <div className="app-settings-panel app-integrations-panel" role="region" aria-label="Configurações de integrações">
                    {activeIntegrationSettingsSubTab === 'lumikit-show' ? (
                      <section className="app-integration-card app-integration-card--bare" aria-label="Lumikit Show">
                        <div className="app-integration-card-header">
                          <div>
                            <h4>Lumikit Show Remoto</h4>
                            <p>Qual é o IP do Web Remote do Lumikit Show?</p>
                          </div>
                          <label className="app-settings-switch app-midi-switch">
                            <input
                              type="checkbox"
                              checked={lumikitSettings.enabled}
                              onChange={(event) =>
                                setLumikitSettings((current) => ({
                                  ...current,
                                  enabled: event.target.checked,
                                }))
                              }
                            />
                            <span className="app-midi-switch-track" aria-hidden="true">
                              <span className="app-midi-switch-thumb" />
                            </span>
                            <span className="app-midi-switch-label">{lumikitSettings.enabled ? 'Ligado' : 'Desligado'}</span>
                          </label>
                        </div>

                        <div className="app-settings-field app-settings-field-compact">
                          <input
                            type="text"
                            value={lumikitHostDraft}
                            onChange={(event) => handleLumikitHostDraftChange(event.target.value)}
                            onBlur={normalizeLumikitHostDraft}
                            placeholder="192.168.1.18"
                            aria-label="IP do Web Remote do Lumikit Show"
                            spellCheck={false}
                          />
                        </div>

                        {localAccessAddresses.length > 0 ? (
                          <div className="app-generated-url app-local-access-box">
                            <span>Acesso local ao painel</span>
                            <div className="app-local-access-list">
                              {localAccessAddresses.map((address) => (
                                <strong key={address.url}>
                                  {address.label}: {address.url}
                                </strong>
                              ))}
                            </div>
                          </div>
                        ) : localAccessMessage ? (
                          <div className="app-generated-url app-local-access-box">
                            <span>Acesso local ao painel</span>
                            <strong>{localAccessMessage}</strong>
                          </div>
                        ) : null}

                        <div className="app-integration-options">
                          <label className="app-settings-switch">
                            <input
                              type="checkbox"
                              checked={lumikitSettings.showSuccessNotifications}
                              onChange={(event) =>
                                setLumikitSettings((current) => ({
                                  ...current,
                                  showSuccessNotifications: event.target.checked,
                                }))
                              }
                            />
                            <span>Mostrar sucessos</span>
                          </label>
                          <label className="app-settings-switch">
                            <input
                              type="checkbox"
                              checked={lumikitSettings.showErrorNotifications}
                              onChange={(event) =>
                                setLumikitSettings((current) => ({
                                  ...current,
                                  showErrorNotifications: event.target.checked,
                                }))
                              }
                            />
                            <span>Mostrar erros</span>
                          </label>
                        </div>

                        <div className="app-integration-actions">
                          <button className="track-dialog-button is-primary" type="button" onClick={() => void handleTestLumikitConnection()}>
                            Testar conexão
                          </button>
                        </div>
                      </section>
                    ) : null}
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : null}

        {isSettingsOpen && settingsMessageDialog ? (
          <div className="track-dialog-backdrop is-message-box app-settings-message-backdrop" role="presentation" onClick={() => setSettingsMessageDialog(null)}>
            <div
              className={`track-dialog track-message-dialog app-settings-message-dialog is-${settingsMessageDialog.tone}`}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="settings-message-dialog-title"
              aria-describedby="settings-message-dialog-text"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">{settingsMessageDialog.source}</span>
                <h2 id="settings-message-dialog-title" className="track-dialog-title">
                  {settingsMessageDialog.title}
                </h2>
              </div>
              <p id="settings-message-dialog-text" className="track-dialog-text track-message-text">
                {settingsMessageDialog.message}
              </p>
              <div className="track-dialog-actions">
                <button className="track-dialog-button is-primary" type="button" onClick={() => setSettingsMessageDialog(null)}>
                  Fechar
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {isSettingsOpen && shortcutConflictState && shortcutConflictAction ? (
          <div className="track-dialog-backdrop is-message-box app-settings-message-backdrop" role="presentation" onClick={handleCancelShortcutConflict}>
            <div
              className="track-dialog track-message-dialog app-settings-message-dialog is-error"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="shortcut-conflict-dialog-title"
              aria-describedby="shortcut-conflict-dialog-text"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">Teclado, Mouse e MIDI</span>
                <h2 id="shortcut-conflict-dialog-title" className="track-dialog-title">
                  Conflito de atalho
                </h2>
              </div>
              <p id="shortcut-conflict-dialog-text" className="track-dialog-text track-message-text">
                Este atalho já está associado a <strong>{shortcutConflictAction.name}</strong>. Deseja substituir?
              </p>
              <div className="track-dialog-actions app-confirm-actions">
                <button className="track-dialog-button is-secondary" type="button" onClick={handleCancelShortcutConflict}>
                  Cancelar
                </button>
                <button className="track-dialog-button is-primary" type="button" onClick={handleConfirmShortcutConflictReplacement}>
                  Substituir
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {folderImportSelection ? (
          <div className="track-dialog-backdrop" role="presentation">
            <div
              className="track-dialog app-confirm-dialog app-folder-import-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="folder-import-dialog-title"
            >
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">Importar Pasta</span>
                <h2 id="folder-import-dialog-title" className="track-dialog-title">
                  Escolha o que importar
                </h2>
                <p className="track-dialog-text app-folder-import-path">
                  <span className="app-folder-import-path-label">Pasta</span>
                  <strong className="app-folder-import-path-name">{folderImportName}</strong>
                </p>
                <p className="track-dialog-text">
                  Foram encontrados diferentes tipos de mídia nesta pasta.
                </p>
              </div>

              <div className="app-folder-import-options" role="group" aria-label="Tipos de mídia para importar">
                {FOLDER_IMPORT_MEDIA_KINDS.map((kind) => {
                  const count = folderImportSelection.counts[kind]
                  const isEnabled = folderImportSelection.enabled[kind]
                  const isDisabled = count === 0

                  return (
                    <button
                      key={kind}
                      className={`app-folder-import-option ${isEnabled ? 'is-on' : 'is-off'}`}
                      type="button"
                      onClick={() => handleToggleFolderImportKind(kind)}
                      disabled={isDisabled}
                      role="switch"
                      aria-checked={isEnabled}
                    >
                      <span className="app-folder-import-label">
                        {FOLDER_IMPORT_MEDIA_LABELS[kind]} <span>({formatFoundCount(count)})</span>
                      </span>
                      <span className="app-folder-import-switch-track" aria-hidden="true">
                        <span className="app-folder-import-switch-thumb" />
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="track-dialog-actions app-confirm-actions">
                <button className="track-dialog-button is-secondary" type="button" onClick={handleCancelFolderImportSelection}>
                  Cancelar
                </button>
                <button
                  className="track-dialog-button is-primary"
                  type="button"
                  onClick={() => void handleConfirmFolderImportSelection()}
                  disabled={folderImportSelectedCount === 0}
                >
                  Importar
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {visualMediaRedirectPrompt ? (
          <div className="track-dialog-backdrop" role="presentation">
            <div className="track-dialog app-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="visual-media-redirect-title">
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">{visualRedirectSourceLabel}</span>
                <h2 id="visual-media-redirect-title" className="track-dialog-title">
                  Inserir no {visualRedirectTargetLabel}?
                </h2>
                <p className="track-dialog-text">
                  <strong>{stripSortableExtension(visualMediaRedirectPrompt.itemName)}</strong> é {visualRedirectMediaLabel}.{' '}
                  {shouldExplainVisualRedirectDestination
                    ? `Esta mídia será inserida no ${visualRedirectTargetLabel}.`
                    : `Deseja inserir esta mídia no ${visualRedirectTargetLabel}?`}
                </p>
              </div>

              <div className="track-dialog-actions app-confirm-actions">
                <button className="track-dialog-button is-secondary" type="button" onClick={() => setVisualMediaRedirectPrompt(null)}>
                  Cancelar
                </button>
                <button className="track-dialog-button is-primary" type="button" onClick={handleConfirmVisualMediaRedirect}>
                  Inserir no {visualRedirectTargetLabel}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {projectionReplacePrompt ? (
          <div className="track-dialog-backdrop" role="presentation">
            <div
              className="track-dialog app-confirm-dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="projection-replace-title"
            >
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">Projeção ativa</span>
                <h2 id="projection-replace-title" className="track-dialog-title">
                  Substituir projeção?
                </h2>
                <p className="track-dialog-text">Já há uma mídia sendo exibida. Deseja substituir por esta?</p>
              </div>

              <div className="track-dialog-actions app-confirm-actions">
                <button className="track-dialog-button is-secondary" type="button" onClick={handleCancelProjectionReplace}>
                  Não
                </button>
                <button className="track-dialog-button is-primary" type="button" onClick={handleConfirmProjectionReplace}>
                  Sim
                </button>
              </div>
            </div>
          </div>
        ) : null}

         {trackBAudioRedirectPrompt ? (
          <div className="track-dialog-backdrop" role="presentation">
            <div className="track-dialog app-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="track-b-audio-redirect-title">
              <div className="track-dialog-header">
                <span className="track-dialog-eyebrow">Video Player</span>
                <h2 id="track-b-audio-redirect-title" className="track-dialog-title">
                  Inserir áudio na Pista B?
                </h2>
                <p className="track-dialog-text">
                  <strong>{stripSortableExtension(trackBAudioRedirectPrompt.itemName)}</strong> é um arquivo de áudio. Deseja inserir esta mídia na Pista B de
                  áudio?
                </p>
              </div>

              <div className="track-dialog-actions app-confirm-actions">
                <button className="track-dialog-button is-secondary" type="button" onClick={() => setTrackBAudioRedirectPrompt(null)}>
                  Cancelar
                </button>
                <button className="track-dialog-button is-primary" type="button" onClick={handleConfirmTrackBAudioRedirect}>
                  Inserir na Pista B
                </button>
              </div>
            </div>
          </div>
         ) : null}

         {typeof document !== 'undefined' && videoPlayerContextMenu
           ? createPortal(
               <div
                 className="video-player-context-menu"
                 style={{ left: videoPlayerContextMenu.x, top: videoPlayerContextMenu.y }}
                 role="menu"
                 aria-label="Opções do Video Player"
               >
                <label className="app-settings-switch app-midi-switch video-player-context-switch">
                  <span>Pano Preto</span>
                  <input
                    type="checkbox"
                    checked={isCurrentProjectorBlackoutRemoved}
                    onChange={(event) => handleCurrentProjectorBlackoutRemovalChange(event.target.checked)}
                  />
                  <span className="app-midi-switch-track" aria-hidden="true">
                    <span className="app-midi-switch-thumb" />
                  </span>
                </label>
               </div>,
               document.body,
             )
           : null}

         {isSystemLocked ? (
          <div className="app-lock-screen" role="dialog" aria-modal="true" aria-labelledby="app-lock-screen-title">
            <div className="app-lock-screen-shell" onMouseDown={(event) => event.stopPropagation()}>
              <button
                className="app-lock-screen-dismiss"
                type="button"
                aria-label="Limpar senha digitada"
                onClick={() => {
                  setLockScreenPassword('')
                  setLockScreenError('')
                  lockPasswordInputRef.current?.focus()
                }}
              >
                ×
              </button>
              <div className="app-lock-screen-brand">
                <img className="app-lock-screen-logo" src={levitarSoftwareLogo} alt="Levitar Softwares" />
              </div>
              <div className="app-lock-screen-form">
                <h2 id="app-lock-screen-title" className="app-lock-screen-title">
                  Sistema bloqueado
                </h2>
                <input
                  ref={lockPasswordInputRef}
                  className={`app-lock-screen-input ${lockScreenError ? 'is-error' : ''}`}
                  type="password"
                  value={lockScreenPassword}
                  onChange={(event) => {
                    setLockScreenPassword(event.target.value)
                    if (lockScreenError) {
                      setLockScreenError('')
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      handleUnlockSystem()
                    }
                  }}
                  placeholder="Senha de acesso"
                  autoComplete="off"
                  aria-label="Senha de acesso"
                />
                {lockScreenError ? <p className="app-lock-screen-error">{lockScreenError}</p> : <div className="app-lock-screen-error-spacer" />}
                <button className="app-lock-screen-submit" type="button" onClick={handleUnlockSystem}>
                  Entrar
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  )
}

export default App
