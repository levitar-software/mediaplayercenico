import {
  type CSSProperties,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import type {
  DesktopAudioFile,
  ExportPlaylistResult,
  ImportPlaylistResult,
  PlaylistItem,
  RefreshPlaylistResult,
  TrackBDisplayMode,
  TrackId,
  TrackState,
} from '../types'
import { formatTime } from '../utils/format'
import './Playlist.css'
import atualizarPlaylistIcon from '../../assets/atualizar-playlist.png'
import folderIcon from '../../assets/pasta.png'
import imageIcon from '../../assets/imagemIcone.png'
import multimediaIcon from '../../assets/multimidias.png'
import noteIcon from '../../assets/notaMusical.png'
import videoIcon from '../../assets/videoIcone.png'

interface PlaylistProps {
  playlists: Array<{
    id: string
    name: string
    itemCount: number
    color: string
    items: PlaylistItem[]
  }>
  activePlaylistId: string
  items: PlaylistItem[]
  isLoading: boolean
  onSelectPlaylist: (playlistId: string) => void
  onCreatePlaylist: (name: string) => void
  onRenamePlaylist: (playlistId: string, name: string) => void
  onSetPlaylistColor: (playlistId: string, color: string) => void
  onClosePlaylist: (playlistId: string) => void
  onMovePlaylist: (fromPlaylistId: string, toPlaylistId: string, placement: 'before' | 'after') => void
  onAssignToTrack: (trackId: TrackId, itemId: string, shouldPlay?: boolean, playlistId?: string) => void
  soundEffectCards: Array<{ id: string; filePath: string | null }>
  onAssignPlaylistItemToSoundEffect: (
    buttonId: string,
    itemId: string,
    previousButtonId: string | null,
    moveCurrentToButtonId?: string | null,
  ) => void
  onRemoveSoundEffectAudio: (buttonId: string) => void
  onSendToVideoPlayer: (itemId: string, playlistId?: string) => void
  onSendToImagePlayer: (itemId: string, playlistId?: string) => void
  onExecuteOnTrack: (trackId: TrackId, itemId: string, nextVolume?: number, stopOppositeTrack?: boolean, playlistId?: string) => void
  onPreviewPrivateAudio: (itemId: string, playlistId?: string) => Promise<void>
  trackStates: Record<TrackId, Pick<TrackState, 'isPlaying' | 'volume'>>
  assignedTrackItemIds: {
    A: string | null
    B: string | null
    video: string | null
    image: string | null
  }
  trackVolumes: Record<TrackId, number>
  onDropDesktopFiles: (files: FileList | File[]) => Promise<void>
  onDropFolderAsPlaylist: (playlistName: string, files: File[]) => Promise<void>
  onDropDesktopFolderAsPlaylist: (playlistName: string, files: DesktopAudioFile[]) => Promise<void>
  onDropFolderToActivePlaylist: (folderName: string, files: File[]) => Promise<void>
  onDropDesktopFolderToActivePlaylist: (folderName: string, files: DesktopAudioFile[]) => Promise<void>
  onSelectFolderForNewPlaylist: () => Promise<boolean>
  onSearchFolder: () => void
  onSearchFiles: () => void
  onOpenSavedPlaylist: () => Promise<ImportPlaylistResult>
  onClearCache: () => Promise<void>
  onToggleFullscreen: () => Promise<boolean>
  onOpenSettings: () => void
  onOpenHelp: () => void
  onLockSystem: () => void
  canSaveCurrentPlaylist: boolean
  onSaveCurrentPlaylist: () => Promise<ExportPlaylistResult>
  onSavePlaylist: (playlistName: string, includeAudioFiles: boolean) => Promise<ExportPlaylistResult>
  preferredSavePlaylistName?: string | null
  onPlayAnnouncement: (announcementId: 'campainha' | 'boasvindas' | 'inicio' | 'intervalo' | 'despedida' | 'sino') => void
  onNotesChange: (itemId: string, notes: string, playlistId?: string) => void
  onRenamePlaylistItem: (itemId: string, name: string) => void
  onRemovePlaylistItems: (itemIds: string[]) => void
  onReorderItems: (fromItemId: string, toItemId: string, placement: 'before' | 'after') => void
  onSortAlphabetically: () => void
  onSortByInclusion: () => void
  onSortVideosFirst: () => void
  onRefreshList: () => Promise<RefreshPlaylistResult | null>
  isEffectsModeEnabled: boolean
  onShowTrackB: () => void
  onShowEffectsMode: () => void
  trackBDisplayMode: TrackBDisplayMode
  onShowVideoPlayer: () => void
  onShowImagePlayer: () => void
  onShowRecordingPanel: () => void
  onShowDmxPanel: () => void
}

const PLAYLIST_ITEM_MIME = 'application/x-player-audio-playlist-item'
const LOW_VOLUME_THRESHOLD_PERCENT = 30
const PLAYLIST_ROW_SEQUENCE_WIDTH = 44
const PLAYLIST_ROW_QUICK_ACTIONS_WIDTH = 236
const PLAYLIST_ROW_GRID_GAP = 6
const PLAYLIST_TABLE_HORIZONTAL_PADDING = 4
const PLAYLIST_ROW_HORIZONTAL_PADDING = 12
const PLAYLIST_ROW_HORIZONTAL_BORDER = 2
const PLAYLIST_TITLE_COLUMN_MIN_WIDTH = 220
const PLAYLIST_NOTES_COLUMN_MIN_WIDTH = 220
const PLAYLIST_TITLE_COLUMN_DEFAULT_SHARE = 1 / 2.8
const VIDEO_EXTENSIONS = new Set(['MP4', 'M4V', 'MOV', 'WEBM', 'AVI', 'MKV', 'MPEG'])
const IMAGE_EXTENSIONS = new Set(['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'BMP', 'SVG'])
const PLAYLIST_TAB_COLOR_OPTIONS = [
  { id: 'black', label: 'Preto', preview: '#14171b' },
  { id: 'yellow', label: 'Amarelo', preview: '#d4b144' },
  { id: 'ice-white', label: 'Branco Gelo', preview: '#d9dde4' },
  { id: 'ocean', label: 'Azul', preview: '#4d7aa5' },
  { id: 'emerald', label: 'Verde', preview: '#4f8a67' },
  { id: 'wine', label: 'Vinho', preview: '#82515a' },
  { id: 'violet', label: 'Violeta', preview: '#6f628f' },
  { id: 'copper', label: 'Cobre', preview: '#9a6646' },
] as const

function getPlaylistTabColorStyle(colorId: string): CSSProperties {
  const themes: Record<string, CSSProperties> = {
    black: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(255, 255, 255, 0.05), rgba(255, 255, 255, 0.02)), rgba(20, 23, 27, 0.92)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(255, 255, 255, 0.08), rgba(255, 255, 255, 0.03)), rgba(35, 38, 43, 0.96)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(244, 240, 232, 0.92)',
      '--playlist-tab-text-active': '#fff7ed',
      '--playlist-tab-badge-bg': 'rgba(255, 255, 255, 0.12)',
      '--playlist-tab-badge-text': 'rgba(244, 240, 232, 0.84)',
      '--playlist-tab-close-color': 'rgba(244, 240, 232, 0.62)',
      '--playlist-tab-close-hover-bg': 'rgba(255, 255, 255, 0.12)',
      '--playlist-tab-close-hover-color': '#fff7ed',
    } as CSSProperties,
    yellow: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(248, 228, 146, 0.2), rgba(218, 180, 62, 0.08)), rgba(178, 144, 48, 0.5)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(255, 240, 180, 0.24), rgba(232, 196, 78, 0.12)), rgba(204, 167, 58, 0.62)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(255, 247, 214, 0.24), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(49, 36, 4, 0.94)',
      '--playlist-tab-text-active': 'rgba(56, 40, 4, 0.98)',
      '--playlist-tab-badge-bg': 'rgba(255, 247, 214, 0.36)',
      '--playlist-tab-badge-text': 'rgba(86, 63, 8, 0.84)',
      '--playlist-tab-close-color': 'rgba(92, 68, 12, 0.66)',
      '--playlist-tab-close-hover-bg': 'rgba(255, 247, 214, 0.24)',
      '--playlist-tab-close-hover-color': 'rgba(67, 48, 6, 0.92)',
    } as CSSProperties,
    'ice-white': {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(247, 249, 252, 0.2), rgba(220, 226, 235, 0.08)), rgba(188, 197, 209, 0.44)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(255, 255, 255, 0.24), rgba(232, 238, 246, 0.12)), rgba(214, 222, 233, 0.58)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(255, 255, 255, 0.26), 0 8px 18px rgba(0, 0, 0, 0.1)',
      '--playlist-tab-text': 'rgba(34, 41, 50, 0.94)',
      '--playlist-tab-text-active': 'rgba(24, 29, 36, 0.98)',
      '--playlist-tab-badge-bg': 'rgba(255, 255, 255, 0.38)',
      '--playlist-tab-badge-text': 'rgba(68, 76, 88, 0.84)',
      '--playlist-tab-close-color': 'rgba(78, 86, 98, 0.66)',
      '--playlist-tab-close-hover-bg': 'rgba(255, 255, 255, 0.26)',
      '--playlist-tab-close-hover-color': 'rgba(35, 41, 48, 0.92)',
    } as CSSProperties,
    ocean: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(154, 202, 244, 0.18), rgba(92, 153, 212, 0.08)), rgba(60, 97, 135, 0.46)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(183, 220, 251, 0.22), rgba(113, 174, 234, 0.12)), rgba(74, 119, 164, 0.58)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(226, 241, 255, 0.18), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(239, 247, 255, 0.94)',
      '--playlist-tab-text-active': '#ffffff',
      '--playlist-tab-badge-bg': 'rgba(226, 241, 255, 0.24)',
      '--playlist-tab-badge-text': 'rgba(239, 247, 255, 0.86)',
      '--playlist-tab-close-color': 'rgba(232, 244, 255, 0.68)',
      '--playlist-tab-close-hover-bg': 'rgba(226, 241, 255, 0.18)',
      '--playlist-tab-close-hover-color': '#ffffff',
    } as CSSProperties,
    emerald: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(162, 219, 188, 0.18), rgba(86, 153, 118, 0.08)), rgba(60, 105, 80, 0.5)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(189, 232, 209, 0.2), rgba(104, 176, 136, 0.12)), rgba(76, 129, 99, 0.62)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(226, 247, 234, 0.18), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(241, 250, 245, 0.94)',
      '--playlist-tab-text-active': '#ffffff',
      '--playlist-tab-badge-bg': 'rgba(226, 247, 234, 0.22)',
      '--playlist-tab-badge-text': 'rgba(241, 250, 245, 0.86)',
      '--playlist-tab-close-color': 'rgba(232, 246, 237, 0.68)',
      '--playlist-tab-close-hover-bg': 'rgba(226, 247, 234, 0.16)',
      '--playlist-tab-close-hover-color': '#ffffff',
    } as CSSProperties,
    wine: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(229, 188, 197, 0.18), rgba(154, 89, 109, 0.08)), rgba(104, 62, 73, 0.54)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(240, 209, 217, 0.2), rgba(177, 108, 128, 0.1)), rgba(128, 77, 90, 0.66)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(251, 234, 238, 0.18), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(253, 245, 247, 0.94)',
      '--playlist-tab-text-active': '#ffffff',
      '--playlist-tab-badge-bg': 'rgba(251, 234, 238, 0.2)',
      '--playlist-tab-badge-text': 'rgba(253, 245, 247, 0.86)',
      '--playlist-tab-close-color': 'rgba(248, 229, 234, 0.68)',
      '--playlist-tab-close-hover-bg': 'rgba(251, 234, 238, 0.16)',
      '--playlist-tab-close-hover-color': '#ffffff',
    } as CSSProperties,
    violet: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(208, 197, 240, 0.18), rgba(122, 107, 172, 0.08)), rgba(90, 81, 122, 0.56)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(226, 219, 247, 0.2), rgba(142, 126, 194, 0.1)), rgba(108, 98, 145, 0.68)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(240, 235, 252, 0.18), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(249, 246, 255, 0.94)',
      '--playlist-tab-text-active': '#ffffff',
      '--playlist-tab-badge-bg': 'rgba(240, 235, 252, 0.22)',
      '--playlist-tab-badge-text': 'rgba(249, 246, 255, 0.86)',
      '--playlist-tab-close-color': 'rgba(240, 235, 252, 0.68)',
      '--playlist-tab-close-hover-bg': 'rgba(240, 235, 252, 0.16)',
      '--playlist-tab-close-hover-color': '#ffffff',
    } as CSSProperties,
    copper: {
      '--playlist-tab-shell-bg': 'linear-gradient(180deg, rgba(234, 197, 170, 0.18), rgba(171, 104, 62, 0.08)), rgba(125, 81, 53, 0.58)',
      '--playlist-tab-shell-bg-active': 'linear-gradient(180deg, rgba(244, 218, 199, 0.2), rgba(194, 126, 85, 0.1)), rgba(149, 98, 66, 0.7)',
      '--playlist-tab-shell-shadow': 'inset 0 1px 0 rgba(250, 235, 224, 0.18), 0 8px 18px rgba(0, 0, 0, 0.12)',
      '--playlist-tab-text': 'rgba(254, 247, 242, 0.94)',
      '--playlist-tab-text-active': '#ffffff',
      '--playlist-tab-badge-bg': 'rgba(250, 235, 224, 0.22)',
      '--playlist-tab-badge-text': 'rgba(254, 247, 242, 0.86)',
      '--playlist-tab-close-color': 'rgba(250, 235, 224, 0.68)',
      '--playlist-tab-close-hover-bg': 'rgba(250, 235, 224, 0.16)',
      '--playlist-tab-close-hover-color': '#ffffff',
    } as CSSProperties,
  }

  return themes[colorId] ?? themes.black
}

function getPlaylistResizableColumnsWidth(containerWidth: number) {
  return Math.max(
    containerWidth -
      PLAYLIST_TABLE_HORIZONTAL_PADDING -
      PLAYLIST_ROW_HORIZONTAL_PADDING -
      PLAYLIST_ROW_HORIZONTAL_BORDER -
      PLAYLIST_ROW_SEQUENCE_WIDTH -
      PLAYLIST_ROW_QUICK_ACTIONS_WIDTH -
      PLAYLIST_ROW_GRID_GAP * 3,
    0,
  )
}

function clampPlaylistTitleColumnWidth(nextWidth: number, containerWidth: number) {
  const resizableWidth = getPlaylistResizableColumnsWidth(containerWidth)
  const minTitleWidth = Math.min(PLAYLIST_TITLE_COLUMN_MIN_WIDTH, resizableWidth)
  const minNotesWidth = Math.min(PLAYLIST_NOTES_COLUMN_MIN_WIDTH, Math.max(0, resizableWidth - minTitleWidth))
  const maxTitleWidth = Math.max(minTitleWidth, resizableWidth - minNotesWidth)

  return Math.min(
    Math.max(nextWidth, minTitleWidth),
    maxTitleWidth,
  )
}

function getDefaultPlaylistTitleColumnWidth(containerWidth: number) {
  return clampPlaylistTitleColumnWidth(
    getPlaylistResizableColumnsWidth(containerWidth) * PLAYLIST_TITLE_COLUMN_DEFAULT_SHARE,
    containerWidth,
  )
}

type VolumePromptState = {
  trackId: TrackId
  itemId: string
  playlistId?: string
  currentVolumePercent: number
  oppositeTrackId: TrackId
  shouldPromptForOppositeTrack: boolean
}

type OppositeTrackPromptState = {
  trackId: TrackId
  itemId: string
  playlistId?: string
  oppositeTrackId: TrackId
  shouldStopOppositeTrack: boolean
  pendingVolumeOverride?: number
}

type PlaylistMenuIconName =
  | 'open'
  | 'save'
  | 'save-as'
  | 'clear-cache'
  | 'fullscreen'
  | 'announcements'
  | 'players'
  | 'settings'
  | 'lock'
  | 'help'

function PlaylistMenuIcon({ icon }: { icon: PlaylistMenuIconName }) {
  const iconMap: Record<PlaylistMenuIconName, ReactNode> = {
    open: (
      <path
        d="M3.75 6.75a1.5 1.5 0 0 1 1.5-1.5h3.12l1.08 1.5h5.3a1.5 1.5 0 0 1 1.5 1.5v4.5a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5zm0 1.5h12.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    ),
    save: (
      <>
        <path
          d="M5.25 3.75h7.1l2.4 2.4v7.6a1.5 1.5 0 0 1-1.5 1.5h-8a1.5 1.5 0 0 1-1.5-1.5v-8.5a1.5 1.5 0 0 1 1.5-1.5Z"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
        <path d="M6.75 3.75v3h4.5v-3m-4.5 8.5h5.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
      </>
    ),
    'save-as': (
      <>
        <path
          d="M4.75 4.25h6.8l2.2 2.2v6.3a1.25 1.25 0 0 1-1.25 1.25h-7.75A1.25 1.25 0 0 1 3.5 12.75V5.5a1.25 1.25 0 0 1 1.25-1.25Z"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
        <path d="M6.25 4.25v2.75h3.75V4.25m5 6.25v4m-2-2h4" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
      </>
    ),
    'clear-cache': (
      <>
        <path d="m11.2 4.3 2.5 2.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
        <path d="m7.2 10.8 5.8-5.8a.9.9 0 0 1 1.27 0l.73.73a.9.9 0 0 1 0 1.27l-5.8 5.8" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5" />
        <path d="m5 12.2 2.9-1 2.1 2.1-1 2.7-1.1-.75-.9.95-.65-1.2-1.3.1.6-1.35-1.1-.7Z" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5" />
      </>
    ),
    fullscreen: (
      <path
        d="M6.25 3.75h-2.5v2.5m0 5.5v2.5h2.5m5.5 0h2.5v-2.5m0-5.5v-2.5h-2.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    ),
    announcements: (
      <>
        <path
          d="M8 4.5a2.75 2.75 0 0 1 5.5 0c0 3 1.25 3.75 1.25 5.5H6.75C6.75 8.25 8 7.5 8 4.5Z"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
        <path d="M9.5 12.25a1.25 1.25 0 0 0 2.5 0" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
      </>
    ),
    players: (
      <>
        <rect x="3.75" y="4.5" width="8.25" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="m9 8-2 1.25V6.75Zm5.25-1.5v3" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
      </>
    ),
    settings: (
      <>
        <path
          d="m8.7 3.9.32 1.15a4.7 4.7 0 0 1 1.96 0l.32-1.15 1.6.66-.55 1.1c.56.44 1.03.97 1.39 1.57l1.16-.22.38 1.68-1.12.42a4.5 4.5 0 0 1-.32 1.91l.83.81-1.17 1.26-1-.59a4.65 4.65 0 0 1-1.73.7l-.3 1.2H9.55l-.3-1.2a4.65 4.65 0 0 1-1.73-.7l-1 .59-1.17-1.26.83-.81a4.5 4.5 0 0 1-.32-1.91l-1.12-.42.38-1.68 1.16.22c.36-.6.83-1.13 1.39-1.57l-.55-1.1Z"
          fill="none"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.2"
        />
        <circle cx="10" cy="10" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </>
    ),
    lock: (
      <>
        <path d="M6.5 8V6.75a3.5 3.5 0 1 1 7 0V8" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
        <rect x="4.5" y="8" width="11" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </>
    ),
    help: (
      <>
        <circle cx="10" cy="10" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8.4 8.1a1.9 1.9 0 1 1 3.08 1.48c-.83.7-1.23 1.07-1.23 1.92m.01 1.85h.02" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
      </>
    ),
  }

  return (
    <span className="playlist-save-menu-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20" focusable="false">
        {iconMap[icon]}
      </svg>
    </span>
  )
}

function PlaylistMenuLabel({ icon, label }: { icon: PlaylistMenuIconName; label: string }) {
  return (
    <span className="playlist-save-menu-item-main">
      <PlaylistMenuIcon icon={icon} />
      <span>{label}</span>
    </span>
  )
}

interface WebkitFileSystemEntry {
  isFile: boolean
  isDirectory: boolean
  name: string
  fullPath: string
}

interface WebkitFileSystemFileEntry extends WebkitFileSystemEntry {
  isFile: true
  isDirectory: false
  file: (successCallback: (file: File) => void, errorCallback?: (error: DOMException) => void) => void
}

interface WebkitFileSystemDirectoryReader {
  readEntries: (
    successCallback: (entries: WebkitFileSystemEntry[]) => void,
    errorCallback?: (error: DOMException) => void,
  ) => void
}

interface WebkitFileSystemDirectoryEntry extends WebkitFileSystemEntry {
  isFile: false
  isDirectory: true
  createReader: () => WebkitFileSystemDirectoryReader
}

function PlaylistSelectionActionIcon({ action }: { action: 'rename' | 'delete' }) {
  return action === 'rename' ? (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="m4 13.75 1.1-3.35L12.9 2.6a1.7 1.7 0 0 1 2.4 2.4l-7.8 7.8L4 13.75Z" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
      <path d="m11.7 3.8 2.5 2.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5.5 6.25h9m-7.75 0 .55 8.25h5.4l.55-8.25M8.25 6.25V4.5h3.5v1.75" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
    </svg>
  )
}

function normalizeSearchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function stripDisplayedExtension(fileName: string) {
  return fileName.replace(/\.(mp3|wav|mp4|m4v|mov|webm|avi|mkv|mpeg|jpg|jpeg|png|gif|webp|bmp|svg)$/i, '')
}

function isVideoPlaylistItem(item: Pick<PlaylistItem, 'extension'>) {
  return VIDEO_EXTENSIONS.has(item.extension.toUpperCase())
}

function isImagePlaylistItem(item: Pick<PlaylistItem, 'extension'>) {
  return IMAGE_EXTENSIONS.has(item.extension.toUpperCase())
}

function isVisualPlaylistItem(item: Pick<PlaylistItem, 'extension'>) {
  return isVideoPlaylistItem(item) || isImagePlaylistItem(item)
}

function isValidPlaylistName(value: string) {
  return value.trim().length > 0 && !/[<>:"/\\|?*]/.test(value) && [...value].every((character) => character >= ' ')
}

function getDirectoryEntries(dataTransfer: DataTransfer) {
  return Array.from(dataTransfer.items)
    .map((item) => {
      const entryGetter = item.webkitGetAsEntry as (() => WebkitFileSystemEntry | null) | undefined
      return entryGetter?.() ?? null
    })
    .filter((entry): entry is WebkitFileSystemDirectoryEntry => Boolean(entry?.isDirectory))
}

function readFileEntry(entry: WebkitFileSystemFileEntry) {
  return new Promise<File>((resolve, reject) => {
    entry.file(resolve, reject)
  })
}

function readDirectoryBatch(reader: WebkitFileSystemDirectoryReader) {
  return new Promise<WebkitFileSystemEntry[]>((resolve, reject) => {
    reader.readEntries(resolve, reject)
  })
}

function getDroppedFiles(dataTransfer: DataTransfer) {
  const droppedFiles = Array.from(dataTransfer.files)

  for (const item of Array.from(dataTransfer.items)) {
    const file = item.kind === 'file' ? item.getAsFile() : null

    if (file && !droppedFiles.includes(file)) {
      droppedFiles.push(file)
    }
  }

  return droppedFiles
}

function getPathForDroppedFile(file: File) {
  try {
    const filePath = window.playerDesktop.getPathForFile(file).trim()

    if (filePath) {
      return filePath
    }
  } catch {
    // Some synthetic File objects do not map back to a desktop path.
  }

  return ((file as File & { path?: string }).path ?? '').trim()
}

function getDroppedFilePaths(dataTransfer: DataTransfer) {
  const seenPaths = new Set<string>()

  return getDroppedFiles(dataTransfer)
    .map((file) => getPathForDroppedFile(file))
    .filter((filePath) => {
      if (filePath.length === 0) {
        return false
      }

      const normalizedPath = filePath.toLowerCase()

      if (seenPaths.has(normalizedPath)) {
        return false
      }

      seenPaths.add(normalizedPath)
      return true
    })
}

async function readDirectoryFiles(entry: WebkitFileSystemDirectoryEntry): Promise<File[]> {
  const reader = entry.createReader()
  const files: File[] = []

  while (true) {
    const entries = await readDirectoryBatch(reader)

    if (entries.length === 0) {
      break
    }

    for (const childEntry of entries) {
      if (childEntry.isDirectory) {
        files.push(...(await readDirectoryFiles(childEntry as WebkitFileSystemDirectoryEntry)))
        continue
      }

      if (childEntry.isFile) {
        files.push(await readFileEntry(childEntry as WebkitFileSystemFileEntry))
      }
    }
  }

  return files
}

export function Playlist({
  playlists,
  activePlaylistId,
  items,
  isLoading,
  onSelectPlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onSetPlaylistColor,
  onClosePlaylist,
  onMovePlaylist,
  onAssignToTrack,
  soundEffectCards,
  onAssignPlaylistItemToSoundEffect,
  onRemoveSoundEffectAudio,
  onSendToVideoPlayer,
  onSendToImagePlayer,
  onExecuteOnTrack,
  onPreviewPrivateAudio,
  trackStates,
  assignedTrackItemIds,
  trackVolumes,
  onDropDesktopFiles,
  onDropFolderAsPlaylist,
  onDropDesktopFolderAsPlaylist,
  onDropFolderToActivePlaylist,
  onDropDesktopFolderToActivePlaylist,
  onSelectFolderForNewPlaylist,
  onSearchFolder,
  onSearchFiles,
  onOpenSavedPlaylist,
  onClearCache,
  onToggleFullscreen,
  onOpenSettings,
  onOpenHelp,
  onLockSystem,
  canSaveCurrentPlaylist,
  onSaveCurrentPlaylist,
  onSavePlaylist,
  preferredSavePlaylistName,
  onPlayAnnouncement,
  onNotesChange,
  onRenamePlaylistItem,
  onRemovePlaylistItems,
  onReorderItems,
  onSortAlphabetically,
  onSortByInclusion,
  onSortVideosFirst,
  onRefreshList,
  isEffectsModeEnabled,
  onShowTrackB,
  onShowEffectsMode,
  trackBDisplayMode,
  onShowVideoPlayer,
  onShowImagePlayer,
  onShowRecordingPanel,
  onShowDmxPanel,
}: PlaylistProps) {
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null)
  const [dragIndicator, setDragIndicator] = useState<{ itemId: string; placement: 'before' | 'after' } | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [isSaveDialogOpen, setIsSaveDialogOpen] = useState(false)
  const [isClearCacheDialogOpen, setIsClearCacheDialogOpen] = useState(false)
  const [playlistName, setPlaylistName] = useState('')
  const [includeAudioFiles, setIncludeAudioFiles] = useState(true)
  const [saveValidationMessage, setSaveValidationMessage] = useState('')
  const [messageDialog, setMessageDialog] = useState<{ tone: 'success' | 'error' | 'info'; message: string; detail?: string } | null>(null)
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false)
  const [isClearingCache, setIsClearingCache] = useState(false)
  const [isOpeningPlaylist, setIsOpeningPlaylist] = useState(false)
  const [isImportingNewPlaylistFolder, setIsImportingNewPlaylistFolder] = useState(false)
  const [isSaveMenuOpen, setIsSaveMenuOpen] = useState(false)
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false)
  const [isAnnouncementsMenuOpen, setIsAnnouncementsMenuOpen] = useState(false)
  const [isPlayersMenuOpen, setIsPlayersMenuOpen] = useState(false)
  const [effectAssignmentItem, setEffectAssignmentItem] = useState<{ itemId: string; playlistId: string; filePath: string | null; x: number; y: number } | null>(null)
  const [effectAssignmentConfirmation, setEffectAssignmentConfirmation] = useState<
    | { mode: 'remove'; buttonId: string }
    | { mode: 'replace'; buttonId: string; emptyButtonId: string | null }
    | null
  >(null)
  const [truncatedNotesItemIds, setTruncatedNotesItemIds] = useState<Set<string>>(() => new Set())
  const [floatingTooltip, setFloatingTooltip] = useState<{ text: string; x: number; y: number } | null>(null)
  const [refreshSummary, setRefreshSummary] = useState<RefreshPlaylistResult | null>(null)
  const [isRefreshSummaryOpen, setIsRefreshSummaryOpen] = useState(false)
  const [isDesktopDropTarget, setIsDesktopDropTarget] = useState(false)
  const [isPlaylistFolderDropTarget, setIsPlaylistFolderDropTarget] = useState(false)
  const [rowContextMenu, setRowContextMenu] = useState<{ itemId: string; playlistId: string; x: number; y: number } | null>(null)
  const [playlistContextMenu, setPlaylistContextMenu] = useState<{ playlistId: string; x: number; y: number } | null>(null)
  const [isPlaylistContextSortOpen, setIsPlaylistContextSortOpen] = useState(false)
  const [playlistNameDialog, setPlaylistNameDialog] = useState<{ mode: 'create' | 'rename' | 'rename-media'; playlistId?: string; itemId?: string } | null>(null)
  const [playlistDeleteConfirmation, setPlaylistDeleteConfirmation] = useState<{ playlistId: string } | null>(null)
  const [playlistNameDraft, setPlaylistNameDraft] = useState('')
  const [playlistNameValidationMessage, setPlaylistNameValidationMessage] = useState('')
  const [draggedPlaylistId, setDraggedPlaylistId] = useState<string | null>(null)
  const [playlistTabDropTarget, setPlaylistTabDropTarget] = useState<{
    playlistId: string
    placement: 'before' | 'after'
  } | null>(null)
  const [volumePrompt, setVolumePrompt] = useState<VolumePromptState | null>(null)
  const [oppositeTrackPrompt, setOppositeTrackPrompt] = useState<OppositeTrackPromptState | null>(null)
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(() => new Set())
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null)
  const previousItemsRef = useRef<{ count: number; firstItemId: string | null }>({ count: 0, firstItemId: null })
  const saveDialogInputRef = useRef<HTMLInputElement | null>(null)
  const saveMenuRef = useRef<HTMLDivElement | null>(null)
  const sortMenuRef = useRef<HTMLDivElement | null>(null)
  const rowContextMenuRef = useRef<HTMLDivElement | null>(null)
  const effectAssignmentMenuRef = useRef<HTMLDivElement | null>(null)
  const notesInputRefs = useRef(new Map<string, HTMLInputElement>())
  const playlistContextMenuRef = useRef<HTMLDivElement | null>(null)
  const playlistNameDialogInputRef = useRef<HTMLInputElement | null>(null)
  const dragGhostRef = useRef<HTMLElement | null>(null)
  const dragPointerYRef = useRef<number | null>(null)
  const externalDropDepthRef = useRef(0)
  const playlistFolderDropDepthRef = useRef(0)
  const autoScrollFrameRef = useRef<number | null>(null)
  const playlistTabsRowRef = useRef<HTMLDivElement | null>(null)
  const playlistScrollRef = useRef<HTMLDivElement | null>(null)
  const playlistColumnResizeRef = useRef<{
    startX: number
    startWidth: number
  } | null>(null)
  const playlistTabPointerDragRef = useRef<{
    playlistId: string
    startX: number
    startY: number
    didDrag: boolean
    dropTarget: {
      playlistId: string
      placement: 'before' | 'after'
    } | null
  } | null>(null)
  const onMovePlaylistRef = useRef(onMovePlaylist)
  onMovePlaylistRef.current = onMovePlaylist
  const suppressPlaylistTabClickRef = useRef<string | null>(null)
  const [playlistTableWidth, setPlaylistTableWidth] = useState(0)
  const [playlistTitleColumnWidth, setPlaylistTitleColumnWidth] = useState<number | null>(null)
  const deferredSearchTerm = useDeferredValue(searchTerm)
  const normalizedSearchTerm = normalizeSearchText(deferredSearchTerm.trim())
  const hasAnyPlaylistItem = playlists.some((playlist) => playlist.itemCount > 0)
  const visibleItems = normalizedSearchTerm
    ? playlists.flatMap((playlist) =>
        playlist.items.flatMap((item, index) =>
          normalizeSearchText(item.name).includes(normalizedSearchTerm)
            ? [
                {
                  item,
                  index,
                  playlistId: playlist.id,
                  playlistName: playlist.name,
                  isFromAnotherPlaylist: playlist.id !== activePlaylistId,
                },
              ]
            : [],
        ),
      )
    : items.map((item, index) => ({
        item,
        index,
        playlistId: activePlaylistId,
        playlistName: playlists.find((playlist) => playlist.id === activePlaylistId)?.name ?? '',
        isFromAnotherPlaylist: false,
      }))
  const resolvedPlaylistTitleColumnWidth =
    playlistTableWidth > 0
      ? clampPlaylistTitleColumnWidth(
          playlistTitleColumnWidth ?? getDefaultPlaylistTitleColumnWidth(playlistTableWidth),
          playlistTableWidth,
        )
      : null
  const resolvedPlaylistNotesColumnWidth =
    playlistTableWidth > 0 && resolvedPlaylistTitleColumnWidth !== null
      ? getPlaylistResizableColumnsWidth(playlistTableWidth) - resolvedPlaylistTitleColumnWidth
      : null
  const playlistTableStyle =
    resolvedPlaylistTitleColumnWidth !== null && resolvedPlaylistNotesColumnWidth !== null
      ? ({
          '--playlist-title-column-width': `${resolvedPlaylistTitleColumnWidth}px`,
          '--playlist-notes-column-width': `${resolvedPlaylistNotesColumnWidth}px`,
        } as CSSProperties)
      : undefined

  useEffect(() => {
    const previousItems = previousItemsRef.current
    const firstItemId = items[0]?.id ?? null

    if (items.length > previousItems.count && firstItemId !== previousItems.firstItemId) {
      playlistScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' })
    }

    previousItemsRef.current = {
      count: items.length,
      firstItemId,
    }
  }, [items])

  useEffect(() => {
    setSelectedItemIds(new Set())
    setSelectionAnchorId(null)
  }, [activePlaylistId])

  useEffect(() => {
    const itemIds = new Set(items.map((item) => item.id))
    setSelectedItemIds((current) => {
      const next = new Set([...current].filter((itemId) => itemIds.has(itemId)))
      return next.size === current.size ? current : next
    })
    setSelectionAnchorId((current) => (current && !itemIds.has(current) ? null : current))
  }, [items])

  useEffect(() => {
    function handleSelectAll(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null

      if (!event.ctrlKey || event.key.toLowerCase() !== 'a' || target?.closest('input, textarea, select, [contenteditable="true"]')) {
        return
      }

      event.preventDefault()
      setSelectedItemIds(new Set(items.map((item) => item.id)))
      setSelectionAnchorId(items[0]?.id ?? null)
    }

    window.addEventListener('keydown', handleSelectAll)
    return () => window.removeEventListener('keydown', handleSelectAll)
  }, [items])

  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => {
      const nextTruncatedIds = new Set<string>()

      notesInputRefs.current.forEach((input, itemId) => {
        if (input.value.trim().length > 0 && input.scrollWidth > input.clientWidth + 1) {
          nextTruncatedIds.add(itemId)
        }
      })

      setTruncatedNotesItemIds((current) => {
        if (
          current.size === nextTruncatedIds.size &&
          [...current].every((itemId) => nextTruncatedIds.has(itemId))
        ) {
          return current
        }

        return nextTruncatedIds
      })
    })

    return () => window.cancelAnimationFrame(animationFrame)
  }, [items, normalizedSearchTerm, resolvedPlaylistNotesColumnWidth])

  useEffect(() => {
    const table = playlistScrollRef.current

    if (!table || typeof ResizeObserver === 'undefined') {
      return
    }

    const syncTableWidth = () => {
      setPlaylistTableWidth(table.clientWidth)
    }

    syncTableWidth()

    const observer = new ResizeObserver(() => {
      syncTableWidth()
    })

    observer.observe(table)

    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    if (!isSaveDialogOpen) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      saveDialogInputRef.current?.focus()
      saveDialogInputRef.current?.select()
    }, 10)

    return () => {
      window.clearTimeout(focusTimer)
    }
  }, [isSaveDialogOpen])

  useEffect(() => {
    if (!isClearCacheDialogOpen) {
      return
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isClearingCache) {
        setIsClearCacheDialogOpen(false)
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isClearCacheDialogOpen, isClearingCache])

  useEffect(() => {
    if (!playlistNameDialog) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      playlistNameDialogInputRef.current?.focus()
      playlistNameDialogInputRef.current?.select()
    }, 10)

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closePlaylistNameDialog()
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [playlistNameDialog])

  useEffect(() => {
    if (!playlistDeleteConfirmation) {
      return
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPlaylistDeleteConfirmation(null)
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [playlistDeleteConfirmation])

  useEffect(() => {
    if (!isSaveMenuOpen && !isSortMenuOpen && !rowContextMenu && !playlistContextMenu) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      const targetNode = event.target as Node

      if (!saveMenuRef.current?.contains(targetNode)) {
        setIsSaveMenuOpen(false)
        setIsAnnouncementsMenuOpen(false)
        setIsPlayersMenuOpen(false)
      }

      if (!sortMenuRef.current?.contains(targetNode)) {
        setIsSortMenuOpen(false)
      }

      if (!rowContextMenuRef.current?.contains(targetNode)) {
        setRowContextMenu(null)
      }

      if (!playlistContextMenuRef.current?.contains(targetNode)) {
        setPlaylistContextMenu(null)
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsSaveMenuOpen(false)
        setIsSortMenuOpen(false)
        setIsAnnouncementsMenuOpen(false)
        setIsPlayersMenuOpen(false)
        setRowContextMenu(null)
        setPlaylistContextMenu(null)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isSaveMenuOpen, isSortMenuOpen, playlistContextMenu, rowContextMenu])

  useEffect(() => {
    if (!effectAssignmentItem) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (!effectAssignmentMenuRef.current?.contains(event.target as Node)) {
        setEffectAssignmentItem(null)
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setEffectAssignmentItem(null)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [effectAssignmentItem])

  useEffect(() => {
    if (!volumePrompt && !oppositeTrackPrompt) {
      return
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setVolumePrompt(null)
        setOppositeTrackPrompt(null)
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [volumePrompt, oppositeTrackPrompt])

  useEffect(() => {
    if (!draggedItemId) {
      return
    }

    function tickAutoScroll() {
      const pointerY = dragPointerYRef.current
      const scrollContainer = playlistScrollRef.current

      if (pointerY !== null && scrollContainer) {
        const rect = scrollContainer.getBoundingClientRect()
        const edgeThreshold = 110
        const maxStep = 18
        let delta = 0

        if (pointerY < rect.top + edgeThreshold) {
          delta = -Math.ceil(((rect.top + edgeThreshold - pointerY) / edgeThreshold) * maxStep)
        } else if (pointerY > rect.bottom - edgeThreshold) {
          delta = Math.ceil(((pointerY - (rect.bottom - edgeThreshold)) / edgeThreshold) * maxStep)
        }

        if (delta !== 0) {
          scrollContainer.scrollBy({ top: delta, behavior: 'auto' })
        }
      }

      autoScrollFrameRef.current = window.requestAnimationFrame(tickAutoScroll)
    }

    function handleWindowDragOver(event: globalThis.DragEvent) {
      dragPointerYRef.current = event.clientY
    }

    function handleWindowDrop() {
      dragPointerYRef.current = null
    }

    autoScrollFrameRef.current = window.requestAnimationFrame(tickAutoScroll)
    window.addEventListener('dragover', handleWindowDragOver)
    window.addEventListener('drop', handleWindowDrop)
    window.addEventListener('dragend', handleWindowDrop)

    return () => {
      if (autoScrollFrameRef.current !== null) {
        window.cancelAnimationFrame(autoScrollFrameRef.current)
        autoScrollFrameRef.current = null
      }

      window.removeEventListener('dragover', handleWindowDragOver)
      window.removeEventListener('drop', handleWindowDrop)
      window.removeEventListener('dragend', handleWindowDrop)
      dragPointerYRef.current = null
    }
  }, [draggedItemId])

  useEffect(() => {
    if (!isPlaylistFolderDropTarget) {
      return
    }

    function isPointerInsidePlaylistTabs(event: globalThis.DragEvent) {
      const tabsRow = playlistTabsRowRef.current

      if (!tabsRow) {
        return false
      }

      const rect = tabsRow.getBoundingClientRect()
      return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
    }

    function handleWindowFolderDrop(event: globalThis.DragEvent) {
      if (!hasFileDataTransfer(event.dataTransfer) || !isPointerInsidePlaylistTabs(event)) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      void importDroppedFolderAsPlaylist(event.dataTransfer)
    }

    window.addEventListener('drop', handleWindowFolderDrop)

    return () => {
      window.removeEventListener('drop', handleWindowFolderDrop)
    }
  }, [isPlaylistFolderDropTarget])

  function handleDragStart(event: DragEvent<HTMLLIElement>, itemId: string) {
    event.dataTransfer.effectAllowed = 'copyMove'
    event.dataTransfer.setData('text/plain', itemId)
    event.dataTransfer.setData(PLAYLIST_ITEM_MIME, itemId)
    dragPointerYRef.current = event.clientY

    const dragGhost = event.currentTarget.cloneNode(true)

    if (dragGhost instanceof HTMLElement) {
      dragGhost.classList.add('playlist-drag-ghost')
      dragGhost.style.width = `${event.currentTarget.offsetWidth}px`
      dragGhost.style.height = `${event.currentTarget.offsetHeight}px`
      dragGhost.style.top = '-9999px'
      dragGhost.style.left = '-9999px'
      document.body.appendChild(dragGhost)
      event.dataTransfer.setDragImage(dragGhost, 40, Math.round(event.currentTarget.offsetHeight / 2))
      dragGhostRef.current = dragGhost
    }

    setDraggedItemId(itemId)
  }

  function handleDragEnd() {
    if (dragGhostRef.current) {
      dragGhostRef.current.remove()
      dragGhostRef.current = null
    }

    dragPointerYRef.current = null
    setDraggedItemId(null)
    setDragIndicator(null)
  }

  function handleRowDragOver(event: DragEvent<HTMLLIElement>, itemId: string) {
    if (isDesktopFileDrag(event)) {
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      return
    }

    if (!event.dataTransfer.types.includes(PLAYLIST_ITEM_MIME)) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'

    if (draggedItemId && draggedItemId !== itemId) {
      const rect = event.currentTarget.getBoundingClientRect()
      const placement = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      setDragIndicator({ itemId, placement })
    }
  }

  async function handleRowDrop(event: DragEvent<HTMLLIElement>, itemId: string) {
    if (isDesktopFileDrag(event)) {
      event.preventDefault()
      await handleExternalPlaylistDataDrop(event.dataTransfer)
      return
    }

    const fromItemId = event.dataTransfer.getData(PLAYLIST_ITEM_MIME)
    const rect = event.currentTarget.getBoundingClientRect()
    const placement = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'

    if (!fromItemId || fromItemId === itemId) {
      handleDragEnd()
      return
    }

    event.preventDefault()
    onReorderItems(fromItemId, itemId, placement)
    handleDragEnd()
  }

  function getClampedContextMenuPosition(x: number, y: number) {
    const menuWidth = 220
    const menuHeight = 180
    const viewportPadding = 12
    const maxX = Math.max(viewportPadding, window.innerWidth - menuWidth - viewportPadding)
    const maxY = Math.max(viewportPadding, window.innerHeight - menuHeight - viewportPadding)

    return {
      x: Math.min(Math.max(viewportPadding, Math.round(x)), maxX),
      y: Math.min(Math.max(viewportPadding, Math.round(y)), maxY),
    }
  }

  function handleRowContextMenu(event: ReactMouseEvent<HTMLLIElement>, itemId: string, playlistId: string) {
    event.preventDefault()
    setIsSaveMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    setRowContextMenu({
      itemId,
      playlistId,
      ...getClampedContextMenuPosition(event.clientX, event.clientY),
    })
  }

  function handlePlayItemOnTrack(trackId: TrackId, itemId: string, playlistId?: string) {
    setRowContextMenu(null)
    const currentVolumePercent = Math.round(trackVolumes[trackId] * 100)
    const oppositeTrackId: TrackId = trackId === 'A' ? 'B' : 'A'
    const oppositeTrack = trackStates[oppositeTrackId]
    const hasOppositeTrackPlaying = oppositeTrack.isPlaying && Math.round(oppositeTrack.volume * 100) > 0
    const hasLowVolume = currentVolumePercent < LOW_VOLUME_THRESHOLD_PERCENT

    if (hasLowVolume) {
      setVolumePrompt({
        trackId,
        itemId,
        playlistId,
        currentVolumePercent,
        oppositeTrackId,
        shouldPromptForOppositeTrack: hasOppositeTrackPlaying,
      })
      return
    }

    if (hasOppositeTrackPlaying) {
      setOppositeTrackPrompt({
        trackId,
        itemId,
        oppositeTrackId,
        shouldStopOppositeTrack: true,
      })
      return
    }

    onExecuteOnTrack(trackId, itemId, undefined, false, playlistId)
  }

  function resolveVisiblePlaylistItem(itemId: string, playlistId?: string) {
    const targetPlaylist = playlists.find((playlist) => playlist.id === playlistId)
    return targetPlaylist?.items.find((item) => item.id === itemId) ?? visibleItems.find((entry) => entry.item.id === itemId)?.item ?? null
  }

  async function handlePreviewVideo(itemId: string, playlistId?: string) {
    setRowContextMenu(null)
    const item = resolveVisiblePlaylistItem(itemId, playlistId)

    if (!item || !isVisualPlaylistItem(item)) {
      return
    }

    await window.playerDesktop.openVideoPreview({
      itemId: item.id,
      playlistId,
      filePath: item.filePath ?? null,
      objectUrl: item.objectUrl,
      name: item.name,
      mediaKind: isImagePlaylistItem(item) ? 'image' : 'video',
    })
  }

  function closeVolumePrompt() {
    setVolumePrompt(null)
    setOppositeTrackPrompt(null)
  }

  function handleConfirmVolumePrompt(nextVolumePercent: number) {
    if (!volumePrompt) {
      return
    }

    if (volumePrompt.shouldPromptForOppositeTrack) {
      setOppositeTrackPrompt({
        trackId: volumePrompt.trackId,
        itemId: volumePrompt.itemId,
        playlistId: volumePrompt.playlistId,
        oppositeTrackId: volumePrompt.oppositeTrackId,
        shouldStopOppositeTrack: true,
        pendingVolumeOverride: nextVolumePercent / 100,
      })
      setVolumePrompt(null)
      return
    }

    onExecuteOnTrack(volumePrompt.trackId, volumePrompt.itemId, nextVolumePercent / 100, false, volumePrompt.playlistId)
    setVolumePrompt(null)
  }

  function handleKeepCurrentVolume() {
    if (!volumePrompt) {
      return
    }

    if (volumePrompt.shouldPromptForOppositeTrack) {
      setOppositeTrackPrompt({
        trackId: volumePrompt.trackId,
        itemId: volumePrompt.itemId,
        playlistId: volumePrompt.playlistId,
        oppositeTrackId: volumePrompt.oppositeTrackId,
        shouldStopOppositeTrack: true,
      })
      setVolumePrompt(null)
      return
    }

    onExecuteOnTrack(volumePrompt.trackId, volumePrompt.itemId, undefined, false, volumePrompt.playlistId)
    setVolumePrompt(null)
  }

  function closeOppositeTrackPrompt() {
    setOppositeTrackPrompt(null)
    setVolumePrompt(null)
  }

  function handleToggleStopOppositeTrack() {
    setOppositeTrackPrompt((current) =>
      current
        ? {
            ...current,
            shouldStopOppositeTrack: !current.shouldStopOppositeTrack,
          }
        : null,
    )
  }

  function handleConfirmOppositeTrackPrompt() {
    if (!oppositeTrackPrompt) {
      return
    }

    onExecuteOnTrack(
      oppositeTrackPrompt.trackId,
      oppositeTrackPrompt.itemId,
      oppositeTrackPrompt.pendingVolumeOverride,
      oppositeTrackPrompt.shouldStopOppositeTrack,
      oppositeTrackPrompt.playlistId,
    )
    setOppositeTrackPrompt(null)
  }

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

  function isDesktopFileDrag(event: DragEvent<HTMLElement>) {
    return hasFileDataTransfer(event.dataTransfer)
  }

  function isPlaylistFolderDrag(event: DragEvent<HTMLElement>) {
    return isDesktopFileDrag(event)
  }

  function handlePlaylistDragEnter(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    externalDropDepthRef.current += 1
    setIsDesktopDropTarget(true)
  }

  function handlePlaylistDragEnterCapture(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    externalDropDepthRef.current += 1
    setIsDesktopDropTarget(true)
  }

  function handlePlaylistDragOver(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  function handlePlaylistDragOverCapture(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
    if (!isDesktopDropTarget) {
      setIsDesktopDropTarget(true)
    }
  }

  function handlePlaylistDragLeave(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    externalDropDepthRef.current = Math.max(0, externalDropDepthRef.current - 1)

    if (externalDropDepthRef.current === 0) {
      setIsDesktopDropTarget(false)
    }
  }

  function handlePlaylistDragLeaveCapture(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    externalDropDepthRef.current = Math.max(0, externalDropDepthRef.current - 1)

    if (externalDropDepthRef.current === 0) {
      setIsDesktopDropTarget(false)
    }
  }

  async function handleExternalPlaylistDataDrop(dataTransfer: DataTransfer | null) {
    externalDropDepthRef.current = 0
    setIsDesktopDropTarget(false)

    if (!dataTransfer) {
      return
    }

    const droppedPaths = getDroppedFilePaths(dataTransfer)
    const directoryPaths = await window.playerDesktop.filterDirectoryPaths(droppedPaths)
    const normalizedDirectoryPaths = new Set(directoryPaths.map((path) => path.toLowerCase()))
    let handledDesktopPathDrop = false

    if (directoryPaths.length > 0) {
      for (const directoryPath of directoryPaths) {
        const files = await window.playerDesktop.collectAudioFilesFromPath(directoryPath)

        if (files.length === 0) {
          continue
        }

        const pathParts = directoryPath.split(/[/\\]/).filter(Boolean)
        const folderName = pathParts.at(-1) ?? `Pasta ${playlists.length + 1}`
        await onDropDesktopFolderToActivePlaylist(folderName, files)
        handledDesktopPathDrop = true
      }
    }

    const filePaths = droppedPaths.filter((path) => !normalizedDirectoryPaths.has(path.toLowerCase()))

    if (filePaths.length > 0) {
      const collectedDesktopFiles = (
        await Promise.all(filePaths.map((filePath) => window.playerDesktop.collectAudioFilesFromPath(filePath)))
      ).flat()

      if (collectedDesktopFiles.length > 0) {
        const dropLabel =
          filePaths.length === 1
            ? filePaths[0].split(/[/\\]/).filter(Boolean).at(-1) ?? 'Arquivo arrastado'
            : 'Arquivos arrastados'

        await onDropDesktopFolderToActivePlaylist(dropLabel, collectedDesktopFiles)
        handledDesktopPathDrop = true
      }
    }

    if (handledDesktopPathDrop) {
      return
    }

    const directoryEntries = getDirectoryEntries(dataTransfer)

    if (directoryEntries.length > 0) {
      for (const directoryEntry of directoryEntries) {
        const files = await readDirectoryFiles(directoryEntry)

        if (files.length === 0) {
          continue
        }

        await onDropFolderToActivePlaylist(directoryEntry.name, files)
      }

      return
    }

    const droppedFiles = getDroppedFiles(dataTransfer)

    if (droppedFiles.length === 0) {
      return
    }

    await onDropDesktopFiles(droppedFiles)
  }

  async function handlePlaylistDrop(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    await handleExternalPlaylistDataDrop(event.dataTransfer)
  }

  async function handlePlaylistDropCapture(event: DragEvent<HTMLElement>) {
    if (!isDesktopFileDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    await handleExternalPlaylistDataDrop(event.dataTransfer)
  }

  useEffect(() => {
    function isPointerInsidePlaylistTable(event: globalThis.DragEvent) {
      const table = playlistScrollRef.current

      if (!table) {
        return false
      }

      const rect = table.getBoundingClientRect()
      return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
    }

    function handleWindowPlaylistFileDragOver(event: globalThis.DragEvent) {
      if (!hasFileDataTransfer(event.dataTransfer) || !isPointerInsidePlaylistTable(event)) {
        return
      }

      event.preventDefault()
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy'
      }
      setIsDesktopDropTarget(true)
    }

    function handleWindowPlaylistFileDrop(event: globalThis.DragEvent) {
      if (!hasFileDataTransfer(event.dataTransfer) || !isPointerInsidePlaylistTable(event)) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      void handleExternalPlaylistDataDrop(event.dataTransfer)
    }

    window.addEventListener('dragover', handleWindowPlaylistFileDragOver, true)
    window.addEventListener('drop', handleWindowPlaylistFileDrop, true)

    return () => {
      window.removeEventListener('dragover', handleWindowPlaylistFileDragOver, true)
      window.removeEventListener('drop', handleWindowPlaylistFileDrop, true)
    }
  }, [playlists, onDropDesktopFiles, onDropDesktopFolderToActivePlaylist, onDropFolderToActivePlaylist])

  function handlePlaylistTabsDragEnter(event: DragEvent<HTMLElement>) {
    if (!isPlaylistFolderDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    playlistFolderDropDepthRef.current += 1
    setIsPlaylistFolderDropTarget(true)
  }

  function handlePlaylistTabsDragOver(event: DragEvent<HTMLElement>) {
    if (!isPlaylistFolderDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }

  function handlePlaylistTabsDragLeave(event: DragEvent<HTMLElement>) {
    if (!isPlaylistFolderDrag(event)) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    playlistFolderDropDepthRef.current = Math.max(0, playlistFolderDropDepthRef.current - 1)

    if (playlistFolderDropDepthRef.current === 0) {
      setIsPlaylistFolderDropTarget(false)
    }
  }

  async function importDroppedFolderAsPlaylist(dataTransfer: DataTransfer | null) {
    playlistFolderDropDepthRef.current = 0
    setIsPlaylistFolderDropTarget(false)

    if (!dataTransfer) {
      return
    }

    const droppedPaths = getDroppedFilePaths(dataTransfer)

    if (droppedPaths.length > 0) {
      const directoryPaths = await window.playerDesktop.filterDirectoryPaths(droppedPaths)
      const normalizedDirectoryPaths = new Set(directoryPaths.map((directoryPath) => directoryPath.toLowerCase()))
      const filePaths = droppedPaths.filter((droppedPath) => !normalizedDirectoryPaths.has(droppedPath.toLowerCase()))

      for (const directoryPath of directoryPaths) {
        const files = await window.playerDesktop.collectAudioFilesFromPath(directoryPath)

        if (files.length === 0) {
          continue
        }

        const pathParts = directoryPath.split(/[/\\]/).filter(Boolean)
        const playlistName = pathParts.at(-1) ?? `Playlist ${playlists.length + 1}`
        await onDropDesktopFolderAsPlaylist(playlistName, files)
      }

      if (filePaths.length > 0) {
        const collectedDesktopFiles = (
          await Promise.all(filePaths.map((filePath) => window.playerDesktop.collectAudioFilesFromPath(filePath)))
        ).flat()

        if (collectedDesktopFiles.length > 0) {
          await onDropDesktopFolderAsPlaylist('', collectedDesktopFiles)
        }
      }

      return
    }

    const directoryEntries = getDirectoryEntries(dataTransfer)
    const droppedFiles = getDroppedFiles(dataTransfer)
    const looseFiles = droppedFiles.filter((file) => !(file.webkitRelativePath || '').includes('/'))

    for (const directoryEntry of directoryEntries) {
      const files = await readDirectoryFiles(directoryEntry)

      if (files.length === 0) {
        continue
      }

      await onDropFolderAsPlaylist(directoryEntry.name, files)
    }

    if (looseFiles.length > 0) {
      await onDropFolderAsPlaylist('', looseFiles)
    }
  }

  async function handlePlaylistTabsDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    event.stopPropagation()
    await importDroppedFolderAsPlaylist(event.dataTransfer)
  }

  function handleOpenSaveDialog() {
    setPlaylistName(preferredSavePlaylistName?.trim() || 'Minha Playlist')
    setIncludeAudioFiles(false)
    setSaveValidationMessage('')
    setIsSaveDialogOpen(true)
    setIsSaveMenuOpen(false)
    setIsSortMenuOpen(false)
    setMessageDialog(null)
  }

  function handleCloseSaveDialog() {
    if (isSavingPlaylist) {
      return
    }

    setIsSaveDialogOpen(false)
    setSaveValidationMessage('')
  }

  async function handleConfirmSavePlaylist() {
    const trimmedPlaylistName = playlistName.trim()

    if (!isValidPlaylistName(trimmedPlaylistName)) {
      setSaveValidationMessage('Use um nome válido, sem caracteres como \\ / : * ? " < > |.')
      return
    }

    setIsSavingPlaylist(true)
    setSaveValidationMessage('')

    const result = await onSavePlaylist(trimmedPlaylistName, includeAudioFiles)

    setIsSavingPlaylist(false)

    if (result.status === 'cancelled') {
      setIsSaveDialogOpen(false)
      setSaveValidationMessage('')
      return
    }

    if (result.status === 'error') {
      setSaveValidationMessage(result.message)
      setMessageDialog({
        tone: 'error',
        message: result.message,
      })
      return
    }

    setMessageDialog({
      tone: 'success',
      message: 'Playlist salva com sucesso.',
      detail: result.exportPath,
    })
    setIsSaveDialogOpen(false)
    setSaveValidationMessage('')
  }

  async function handleSaveCurrentPlaylistClick() {
    if (!canSaveCurrentPlaylist) {
      handleOpenSaveDialog()
      return
    }

    setIsSaveMenuOpen(false)
    setMessageDialog(null)
    setSaveValidationMessage('')
    setIsSavingPlaylist(true)

    const result = await onSaveCurrentPlaylist()

    setIsSavingPlaylist(false)

    if (result.status === 'cancelled') {
      return
    }

    if (result.status === 'error') {
      setMessageDialog({
        tone: 'error',
        message: result.message,
      })
      return
    }

    setMessageDialog({
      tone: 'success',
      message: 'Playlist salva com sucesso.',
      detail: result.exportPath,
    })
  }

  function handleClearCacheClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    setIsClearCacheDialogOpen(true)
  }

  function handleShowTrackBClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onShowTrackB()
  }

  function handleShowEffectsModeClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onShowEffectsMode()
  }

  function handleShowVideoPlayerClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onShowVideoPlayer()
  }

  function handleShowImagePlayerClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onShowImagePlayer()
  }

  function handleShowDmxPanelClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onShowDmxPanel()
  }

  function handleCloseClearCacheDialog() {
    if (isClearingCache) {
      return
    }

    setIsClearCacheDialogOpen(false)
  }

  async function handleConfirmClearCache() {
    setIsClearingCache(true)
    setMessageDialog(null)
    setSaveValidationMessage('')
    setSearchTerm('')

    try {
      await onClearCache()
      setIsClearCacheDialogOpen(false)
    } finally {
      setIsClearingCache(false)
    }
  }

  function handleOpenHelpClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onOpenHelp()
  }

  function handleOpenSettingsClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onOpenSettings()
  }

  function handleLockSystemClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onLockSystem()
  }

  function assignItemToEffectCard(buttonId: string) {
    if (!effectAssignmentItem) {
      return
    }

    const previousButtonId = soundEffectCards.find(
      (card) => card.filePath && card.filePath === effectAssignmentItem.filePath,
    )?.id ?? null
    const targetCard = soundEffectCards.find((card) => card.id === buttonId)

    if (buttonId === previousButtonId) {
      setEffectAssignmentConfirmation({ mode: 'remove', buttonId })
      return
    }

    if (targetCard?.filePath) {
      const emptyButtonId = soundEffectCards.find((card) => !card.filePath)?.id ?? null
      setEffectAssignmentConfirmation({ mode: 'replace', buttonId, emptyButtonId })
      return
    }

    completeEffectAssignment(buttonId)
  }

  function completeEffectAssignment(buttonId: string, moveCurrentToButtonId: string | null = null) {
    if (!effectAssignmentItem) {
      return
    }

    const previousButtonId = soundEffectCards.find(
      (card) => card.filePath && card.filePath === effectAssignmentItem.filePath,
    )?.id ?? null
    onAssignPlaylistItemToSoundEffect(buttonId, effectAssignmentItem.itemId, previousButtonId, moveCurrentToButtonId)
    setEffectAssignmentItem(null)
    setEffectAssignmentConfirmation(null)
  }

  function openEffectAssignmentMenu(event: ReactMouseEvent<HTMLButtonElement>, itemId: string, playlistId: string, filePath: string | null) {
    const rect = event.currentTarget.getBoundingClientRect()
    const menuWidth = 188
    const menuHeight = 246
    const viewportPadding = 12
    const x = Math.max(viewportPadding, Math.round(rect.left - menuWidth - 6))
    const y = Math.max(viewportPadding, Math.round(rect.top - menuHeight - 6))
    setEffectAssignmentItem({ itemId, playlistId, filePath, x, y })
  }

  async function handleToggleFullscreenClick() {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    await onToggleFullscreen()
  }

  async function handleOpenSavedPlaylist() {
    setMessageDialog(null)
    setSaveValidationMessage('')
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    setIsOpeningPlaylist(true)

    const result = await onOpenSavedPlaylist()

    setIsOpeningPlaylist(false)

    if (result.status === 'cancelled') {
      return
    }

    if (result.status === 'error') {
      setMessageDialog({
        tone: 'error',
        message: result.message,
      })
      return
    }

    setMessageDialog({
      tone: 'success',
      message: 'Playlist carregada com sucesso.',
      detail: result.playlistName,
    })
    setSearchTerm('')
  }

  function handlePlayAnnouncementClick(announcementId: 'campainha' | 'boasvindas' | 'inicio' | 'intervalo' | 'despedida' | 'sino') {
    setIsSaveMenuOpen(false)
    setIsAnnouncementsMenuOpen(false)
    setIsPlayersMenuOpen(false)
    setIsSortMenuOpen(false)
    onPlayAnnouncement(announcementId)
  }

  function handleSearchFolderClick() {
    setIsSaveMenuOpen(false)
    setIsSortMenuOpen(false)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
    void onSearchFolder()
  }

  function handleSearchFilesClick() {
    setIsSaveMenuOpen(false)
    setIsSortMenuOpen(false)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
    void onSearchFiles()
  }

  function handleSortAlphabeticalClick() {
    setIsSortMenuOpen(false)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
    onSortAlphabetically()
  }

  function handleSortByInclusionClick() {
    setIsSortMenuOpen(false)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
    onSortByInclusion()
  }

  function handleSortVideosFirstClick() {
    setIsSortMenuOpen(false)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
    onSortVideosFirst()
  }

  async function handleRefreshListClick() {
    setIsSortMenuOpen(false)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
    const summary = await onRefreshList()

    if (!summary) {
      return
    }

    setRefreshSummary(summary)
    setIsRefreshSummaryOpen(true)
  }

  function handlePlaylistItemSelection(event: ReactMouseEvent<HTMLLIElement>, itemId: string, isFromAnotherPlaylist: boolean) {
    if (isFromAnotherPlaylist || (event.target as HTMLElement).closest('button, input, a, select, textarea')) {
      return
    }

    if (event.shiftKey && selectionAnchorId) {
      const anchorIndex = items.findIndex((item) => item.id === selectionAnchorId)
      const itemIndex = items.findIndex((item) => item.id === itemId)

      if (anchorIndex >= 0 && itemIndex >= 0) {
        const start = Math.min(anchorIndex, itemIndex)
        const end = Math.max(anchorIndex, itemIndex)
        const rangeIds = items.slice(start, end + 1).map((item) => item.id)
        setSelectedItemIds((current) => (event.ctrlKey ? new Set([...current, ...rangeIds]) : new Set(rangeIds)))
        return
      }
    }

    if (event.ctrlKey) {
      setSelectedItemIds((current) => {
        const next = new Set(current)

        if (next.has(itemId)) {
          next.delete(itemId)
        } else {
          next.add(itemId)
        }

        return next
      })
      setSelectionAnchorId(itemId)
      return
    }

    setSelectedItemIds(new Set([itemId]))
    setSelectionAnchorId(itemId)
  }

  function openSelectedItemRenameDialog() {
    const [itemId] = selectedItemIds
    const item = items.find((candidate) => candidate.id === itemId)

    if (!item) {
      return
    }

    setPlaylistNameDraft(item.name)
    setPlaylistNameValidationMessage('')
    setPlaylistNameDialog({ mode: 'rename-media', itemId })
  }

  function removeSelectedPlaylistItems() {
    if (selectedItemIds.size === 0) {
      return
    }

    onRemovePlaylistItems([...selectedItemIds])
    setSelectedItemIds(new Set())
    setSelectionAnchorId(null)
  }

  function handleSaveDialogKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      void handleConfirmSavePlaylist()
    }
  }

  function showFloatingTooltip(text: string, element: HTMLElement) {
    const content = text.trim()

    if (!content) {
      setFloatingTooltip(null)
      return
    }

    const rect = element.getBoundingClientRect()
    setFloatingTooltip({
      text: content,
      x: rect.left + rect.width / 2,
      y: rect.top - 10,
    })
  }

  function hideFloatingTooltip() {
    setFloatingTooltip(null)
  }

  function closeRefreshSummaryDialog() {
    setIsRefreshSummaryOpen(false)
  }

  function openCreatePlaylistDialog() {
    setPlaylistNameDraft(`Playlist ${playlists.length + 1}`)
    setPlaylistNameValidationMessage('')
    setPlaylistNameDialog({ mode: 'create' })
  }

  function openRenamePlaylistDialog(playlistId: string) {
    const playlist = playlists.find((candidate) => candidate.id === playlistId)

    if (!playlist) {
      return
    }

    setPlaylistContextMenu(null)
    setPlaylistNameDraft(playlist.name)
    setPlaylistNameValidationMessage('')
    setPlaylistNameDialog({ mode: 'rename', playlistId })
  }

  function closePlaylistNameDialog() {
    if (isImportingNewPlaylistFolder) {
      return
    }

    setPlaylistNameDialog(null)
    setPlaylistNameDraft('')
    setPlaylistNameValidationMessage('')
  }

  function submitPlaylistNameDialog() {
    if (!playlistNameDialog) {
      return
    }

    const trimmedName = playlistNameDraft.trim()

    if (!trimmedName || (playlistNameDialog.mode !== 'rename-media' && !isValidPlaylistName(trimmedName))) {
      setPlaylistNameValidationMessage(playlistNameDialog.mode === 'rename-media' ? 'Digite um nome válido para a mídia.' : 'Digite um nome válido para a playlist.')
      return
    }

    if (playlistNameDialog.mode === 'create') {
      onCreatePlaylist(trimmedName)
    } else if (playlistNameDialog.playlistId) {
      onRenamePlaylist(playlistNameDialog.playlistId, trimmedName)
    } else if (playlistNameDialog.itemId) {
      onRenamePlaylistItem(playlistNameDialog.itemId, trimmedName)
    }

    closePlaylistNameDialog()
  }

  function handlePlaylistNameDialogKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitPlaylistNameDialog()
    }
  }

  async function handleImportFolderToNewPlaylist() {
    setPlaylistNameValidationMessage('')
    setIsImportingNewPlaylistFolder(true)

    try {
      const hasStartedImport = await onSelectFolderForNewPlaylist()

      if (hasStartedImport) {
        setPlaylistNameDialog(null)
        setPlaylistNameDraft('')
        setPlaylistNameValidationMessage('')
      }
    } finally {
      setIsImportingNewPlaylistFolder(false)
    }
  }

  function handlePlaylistTabContextMenu(event: ReactMouseEvent<HTMLElement>, playlistId: string) {
    event.preventDefault()
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu({ playlistId, x: event.clientX, y: event.clientY })
  }

  function handlePlaylistBlankContextMenu(event: ReactMouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement | null

    if (target?.closest('.playlist-row, .playlist-folder-button, .playlist-notes-input')) {
      return
    }

    event.preventDefault()
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu({ playlistId: activePlaylistId, x: event.clientX, y: event.clientY })
  }

  function handleDeletePlaylistFromContext() {
    if (!playlistContextMenu) {
      return
    }

    setPlaylistDeleteConfirmation({ playlistId: playlistContextMenu.playlistId })
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
  }

  function handlePlaylistColorSelection(color: string) {
    if (!playlistContextMenu) {
      return
    }

    onSetPlaylistColor(playlistContextMenu.playlistId, color)
    setIsPlaylistContextSortOpen(false)
    setPlaylistContextMenu(null)
  }

  function requestDeletePlaylist(playlistId: string) {
    setPlaylistDeleteConfirmation({ playlistId })
  }

  function closePlaylistDeleteConfirmation() {
    setPlaylistDeleteConfirmation(null)
  }

  function confirmDeletePlaylist() {
    if (!playlistDeleteConfirmation) {
      return
    }

    onClosePlaylist(playlistDeleteConfirmation.playlistId)
    setPlaylistDeleteConfirmation(null)
  }

  function cleanupPlaylistTabPointerDrag() {
    playlistTabPointerDragRef.current = null
    setDraggedPlaylistId(null)
    setPlaylistTabDropTarget(null)
    document.body.style.removeProperty('user-select')
    document.body.style.removeProperty('cursor')
  }

  function findPlaylistTabDropTarget(sourcePlaylistId: string, clientX: number, clientY: number) {
    const tabShells = Array.from(document.querySelectorAll<HTMLElement>('[data-playlist-id]'))
    const sourceIndex = tabShells.findIndex((tabShell) => tabShell.dataset.playlistId?.trim() === sourcePlaylistId)

    for (const element of document.elementsFromPoint(clientX, clientY)) {
      if (!(element instanceof HTMLElement)) {
        continue
      }

      const tabShell = element.closest<HTMLElement>('[data-playlist-id]')

      if (!tabShell) {
        continue
      }

      const playlistId = tabShell.dataset.playlistId?.trim()

      if (!playlistId) {
        return null
      }

      const targetIndex = tabShells.indexOf(tabShell)
      return {
        playlistId,
        placement: sourceIndex >= 0 && sourceIndex < targetIndex ? 'after' : 'before',
      } as const
    }

    return null
  }

  function handleWindowPlaylistTabMouseMove(event: MouseEvent) {
    const pointerDrag = playlistTabPointerDragRef.current

    if (!pointerDrag) {
      return
    }

    if (!pointerDrag.didDrag) {
      const distance = Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY)

      if (distance < 6) {
        return
      }

      pointerDrag.didDrag = true
      setDraggedPlaylistId(pointerDrag.playlistId)
      document.body.style.setProperty('user-select', 'none')
      document.body.style.setProperty('cursor', 'grabbing')
    }

    const hoveredDropTarget = findPlaylistTabDropTarget(pointerDrag.playlistId, event.clientX, event.clientY)
    const nextDropTarget =
      hoveredDropTarget && hoveredDropTarget.playlistId !== pointerDrag.playlistId ? hoveredDropTarget : null

    pointerDrag.dropTarget = nextDropTarget
    setPlaylistTabDropTarget(nextDropTarget)
  }

  function handleWindowPlaylistTabMouseUp() {
    const pointerDrag = playlistTabPointerDragRef.current

    if (!pointerDrag) {
      return
    }

    const shouldMove =
      pointerDrag.didDrag &&
      Boolean(pointerDrag.dropTarget) &&
      pointerDrag.dropTarget?.playlistId !== pointerDrag.playlistId

    if (pointerDrag.didDrag) {
      suppressPlaylistTabClickRef.current = pointerDrag.playlistId
    }

    if (shouldMove && pointerDrag.dropTarget) {
      onMovePlaylistRef.current(pointerDrag.playlistId, pointerDrag.dropTarget.playlistId, pointerDrag.dropTarget.placement)
    }

    cleanupPlaylistTabPointerDrag()
  }

  function handlePlaylistTabMouseDown(event: ReactMouseEvent<HTMLButtonElement>, playlistId: string) {
    if (event.button !== 0 || playlists.length <= 1) {
      return
    }

    playlistTabPointerDragRef.current = {
      playlistId,
      startX: event.clientX,
      startY: event.clientY,
      didDrag: false,
      dropTarget: null,
    }
  }

  function handlePlaylistTabClick(playlistId: string) {
    if (suppressPlaylistTabClickRef.current === playlistId) {
      suppressPlaylistTabClickRef.current = null
      return
    }

    onSelectPlaylist(playlistId)
  }

  useEffect(() => {
    window.addEventListener('mousemove', handleWindowPlaylistTabMouseMove)
    window.addEventListener('mouseup', handleWindowPlaylistTabMouseUp)
    window.addEventListener('blur', cleanupPlaylistTabPointerDrag)

    return () => {
      window.removeEventListener('mousemove', handleWindowPlaylistTabMouseMove)
      window.removeEventListener('mouseup', handleWindowPlaylistTabMouseUp)
      window.removeEventListener('blur', cleanupPlaylistTabPointerDrag)
      cleanupPlaylistTabPointerDrag()
    }
  }, [])

  function handlePlaylistColumnResizePointerDown(event: ReactMouseEvent<HTMLButtonElement>) {
    if (event.button !== 0 || resolvedPlaylistTitleColumnWidth === null) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    playlistColumnResizeRef.current = {
      startX: event.clientX,
      startWidth: resolvedPlaylistTitleColumnWidth,
    }
    document.body.style.setProperty('user-select', 'none')
    document.body.style.setProperty('cursor', 'col-resize')
  }

  useEffect(() => {
    function handleWindowPointerMove(event: MouseEvent) {
      const resizeState = playlistColumnResizeRef.current

      if (!resizeState || playlistTableWidth <= 0) {
        return
      }

      const nextWidth = clampPlaylistTitleColumnWidth(
        resizeState.startWidth + (event.clientX - resizeState.startX),
        playlistTableWidth,
      )

      setPlaylistTitleColumnWidth(nextWidth)
    }

    function handleWindowPointerUp() {
      if (!playlistColumnResizeRef.current) {
        return
      }

      playlistColumnResizeRef.current = null
      document.body.style.removeProperty('user-select')
      document.body.style.removeProperty('cursor')
    }

    window.addEventListener('mousemove', handleWindowPointerMove)
    window.addEventListener('mouseup', handleWindowPointerUp)
    window.addEventListener('blur', handleWindowPointerUp)

    return () => {
      window.removeEventListener('mousemove', handleWindowPointerMove)
      window.removeEventListener('mouseup', handleWindowPointerUp)
      window.removeEventListener('blur', handleWindowPointerUp)
      handleWindowPointerUp()
    }
  }, [playlistTableWidth])

  return (
    <section className={`playlist-panel ${isDesktopDropTarget ? 'is-desktop-drop-target' : ''} ${isSaveMenuOpen ? 'is-menu-open' : ''}`}>
      <div className="panel-heading">
        <div
          ref={playlistTabsRowRef}
          className={`playlist-tabs-row ${isPlaylistFolderDropTarget ? 'is-folder-drop-target' : ''}`}
          onDragEnter={handlePlaylistTabsDragEnter}
          onDragOver={handlePlaylistTabsDragOver}
          onDragLeave={handlePlaylistTabsDragLeave}
          onDrop={(event) => void handlePlaylistTabsDrop(event)}
        >
          <div className="playlist-save-menu-shell" ref={saveMenuRef}>
            <button
              className="playlist-save-button playlist-options-button"
              type="button"
              onClick={() => {
                setIsSortMenuOpen(false)
                setIsSaveMenuOpen((current) => {
                  const nextValue = !current

                  if (!nextValue) {
                    setIsAnnouncementsMenuOpen(false)
                    setIsPlayersMenuOpen(false)
                  }

                  return nextValue
                })
              }}
              disabled={isOpeningPlaylist}
              title="Menu"
              aria-label="Menu"
              aria-haspopup="menu"
              aria-expanded={isSaveMenuOpen}
            >
              {isOpeningPlaylist ? 'Abrindo...' : 'Menu'}
            </button>
            <div className="playlist-quick-actions" aria-label="Atalhos rápidos">
              <button
                className="playlist-quick-action"
                type="button"
                onClick={() => void handleToggleFullscreenClick()}
                title="Tela Cheia (F11)"
                aria-label="Tela Cheia"
              >
                <PlaylistMenuIcon icon="fullscreen" />
              </button>
              <button
                className="playlist-quick-action"
                type="button"
                onClick={handleLockSystemClick}
                title="Bloquear"
                aria-label="Bloquear"
              >
                <PlaylistMenuIcon icon="lock" />
              </button>
            </div>
            {isSaveMenuOpen ? (
              <div className="playlist-save-menu" role="menu" aria-label="Menu da playlist">
                <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => void handleOpenSavedPlaylist()}>
                  <PlaylistMenuLabel icon="open" label="Abrir Playlist" />
                </button>
                <button
                  className="playlist-save-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => void handleSaveCurrentPlaylistClick()}
                  disabled={items.length === 0 || isLoading || isSavingPlaylist}
                >
                  <PlaylistMenuLabel icon="save" label="Salvar Playlist" />
                </button>
                <button
                  className="playlist-save-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={handleOpenSaveDialog}
                  disabled={items.length === 0 || isLoading || isSavingPlaylist}
                >
                  <PlaylistMenuLabel icon="save-as" label="Salvar Playlist Como" />
                </button>
                <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={handleClearCacheClick}>
                  <PlaylistMenuLabel icon="clear-cache" label="Limpar Cachê" />
                </button>
                <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => void handleToggleFullscreenClick()}>
                  <PlaylistMenuLabel icon="fullscreen" label="Tela Cheia (F11)" />
                </button>
                <div className="playlist-save-menu-anchor">
                  <button
                    className="playlist-save-menu-item playlist-save-menu-item-with-chevron"
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isAnnouncementsMenuOpen}
                    onClick={() => {
                      setIsPlayersMenuOpen(false)
                      setIsAnnouncementsMenuOpen((current) => !current)
                    }}
                  >
                    <PlaylistMenuLabel icon="announcements" label="Anúncios" />
                    <span className="playlist-save-menu-chevron" aria-hidden="true">
                      ▸
                    </span>
                  </button>
                  {isAnnouncementsMenuOpen ? (
                    <div className="playlist-save-submenu" role="menu" aria-label="Opções de anúncios">
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => handlePlayAnnouncementClick('campainha')}>
                        Campainha
                      </button>
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => handlePlayAnnouncementClick('sino')}>
                        Anúncio Sino
                      </button>
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => handlePlayAnnouncementClick('boasvindas')}>
                        Anúncio de Boas-vindas
                      </button>
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => handlePlayAnnouncementClick('inicio')}>
                        Anúncio de Início
                      </button>
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => handlePlayAnnouncementClick('intervalo')}>
                        Anúncio de Intervalo
                      </button>
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={() => handlePlayAnnouncementClick('despedida')}>
                        Anúncio de Despedida
                      </button>
                    </div>
                  ) : null}
                </div>
                <div className="playlist-save-menu-anchor">
                  <button
                    className="playlist-save-menu-item playlist-save-menu-item-with-chevron"
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isPlayersMenuOpen}
                    onClick={() => {
                      setIsAnnouncementsMenuOpen(false)
                      setIsPlayersMenuOpen((current) => !current)
                    }}
                  >
                    <PlaylistMenuLabel icon="players" label="Pistas/Players" />
                    <span className="playlist-save-menu-chevron" aria-hidden="true">
                      ▸
                    </span>
                  </button>
                  {isPlayersMenuOpen ? (
                    <div className="playlist-save-submenu" role="menu" aria-label="Opções de pistas e players">
                      <button
                        className={`playlist-save-menu-item ${!isEffectsModeEnabled && trackBDisplayMode === 'audio' ? 'is-selected' : ''}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={!isEffectsModeEnabled && trackBDisplayMode === 'audio'}
                        onClick={handleShowTrackBClick}
                      >
                        Exibir Pista B Áudios
                      </button>
                      <button
                        className={`playlist-save-menu-item ${isEffectsModeEnabled ? 'is-selected' : ''}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isEffectsModeEnabled}
                        onClick={handleShowEffectsModeClick}
                      >
                        Exibir Efeitos Sonoros
                      </button>
                      <button
                        className={`playlist-save-menu-item ${!isEffectsModeEnabled && trackBDisplayMode === 'video' ? 'is-selected' : ''}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={!isEffectsModeEnabled && trackBDisplayMode === 'video'}
                        onClick={handleShowVideoPlayerClick}
                      >
                        Exibir Video Player
                      </button>
                      <button
                        className={`playlist-save-menu-item ${!isEffectsModeEnabled && trackBDisplayMode === 'image' ? 'is-selected' : ''}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={!isEffectsModeEnabled && trackBDisplayMode === 'image'}
                        onClick={handleShowImagePlayerClick}
                      >
                        Exibir Image Player
                      </button>
                      <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={onShowRecordingPanel}>
                        Exibir Gravação/Microfones
                      </button>
                      <button
                        className={`playlist-save-menu-item ${!isEffectsModeEnabled && trackBDisplayMode === 'dmx' ? 'is-selected' : ''}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={!isEffectsModeEnabled && trackBDisplayMode === 'dmx'}
                        onClick={handleShowDmxPanelClick}
                      >
                        Exibir Iluminação DMX
                      </button>
                    </div>
                  ) : null}
                </div>
                <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={handleOpenSettingsClick}>
                  <PlaylistMenuLabel icon="settings" label="Configurações" />
                </button>
                <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={handleLockSystemClick}>
                  <PlaylistMenuLabel icon="lock" label="Bloquear" />
                </button>
                <button className="playlist-save-menu-item" type="button" role="menuitem" onClick={handleOpenHelpClick}>
                  <PlaylistMenuLabel icon="help" label="Ajuda" />
                </button>
              </div>
            ) : null}
          </div>

          <div className="playlist-tabs-scroll" role="tablist" aria-label="Playlists">
            <div className="playlist-tabs">
              {playlists.map((playlist) => {
                const isActive = playlist.id === activePlaylistId

                return (
                  <div
                    key={playlist.id}
                    data-playlist-id={playlist.id}
                    className={`playlist-tab-shell ${isActive ? 'is-active' : ''} ${
                      draggedPlaylistId === playlist.id ? 'is-dragging' : ''
                    } ${playlistTabDropTarget?.playlistId === playlist.id ? 'is-drop-target' : ''} ${
                      playlistTabDropTarget?.playlistId === playlist.id && playlistTabDropTarget.placement === 'before'
                        ? 'is-drop-before'
                        : ''
                    } ${
                      playlistTabDropTarget?.playlistId === playlist.id && playlistTabDropTarget.placement === 'after'
                        ? 'is-drop-after'
                        : ''
                    }`}
                    style={getPlaylistTabColorStyle(playlist.color)}
                    onContextMenu={(event) => handlePlaylistTabContextMenu(event, playlist.id)}
                  >
                    <button
                      className={`playlist-tab ${playlists.length > 1 ? 'is-reorderable' : ''}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-grabbed={draggedPlaylistId === playlist.id}
                      onMouseDown={(event) => handlePlaylistTabMouseDown(event, playlist.id)}
                      onClick={() => handlePlaylistTabClick(playlist.id)}
                      title={`${playlist.name} (${playlist.itemCount})`}
                    >
                      <span className="playlist-tab-name">{playlist.name}</span>
                      <span className="playlist-tab-count">{playlist.itemCount}</span>
                    </button>
                    <button
                      className="playlist-tab-close"
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        requestDeletePlaylist(playlist.id)
                      }}
                      aria-label={`Fechar ${playlist.name}`}
                      title={`Fechar ${playlist.name}`}
                    >
                      ×
                    </button>
                  </div>
                )
              })}
              <button className="playlist-tab-add" type="button" onClick={openCreatePlaylistDialog} aria-label="Criar nova playlist" title="Criar nova playlist">
                +
              </button>
            </div>
          </div>
          <div
            className={`playlist-tabs-dropzone ${isPlaylistFolderDropTarget ? 'is-drop-target' : ''}`}
            aria-hidden="true"
          >
            <span>Arraste uma pasta aqui.</span>
          </div>
        </div>

        <div className="playlist-header-controls">
          <div className="playlist-actions" />
          <div className="playlist-tools">
            {selectedItemIds.size === 1 ? (
              <button
                className="playlist-selection-action"
                type="button"
                onClick={openSelectedItemRenameDialog}
                title="Renomear mídia selecionada"
                aria-label="Renomear mídia"
              >
                <PlaylistSelectionActionIcon action="rename" />
              </button>
            ) : null}
            {selectedItemIds.size > 0 ? (
              <button
                className="playlist-selection-action is-danger"
                type="button"
                onClick={removeSelectedPlaylistItems}
                title={`Deletar ${selectedItemIds.size === 1 ? 'mídia selecionada' : `${selectedItemIds.size} mídias selecionadas`} da playlist`}
                aria-label="Deletar mídia"
              >
                <PlaylistSelectionActionIcon action="delete" />
              </button>
            ) : null}
            <button
              className="playlist-refresh-button"
              type="button"
              onClick={() => void handleRefreshListClick()}
              disabled={!hasAnyPlaylistItem || isLoading}
              title={isLoading ? 'Atualizando playlists' : 'Atualizar playlists'}
              aria-label={isLoading ? 'Atualizando playlists' : 'Atualizar playlists'}
            >
              <img className="playlist-refresh-button-icon" src={atualizarPlaylistIcon} alt="" aria-hidden="true" />
            </button>
            <label className="playlist-search" aria-label="Pesquisar mídia na playlist">
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Pesquisar mídia"
                spellCheck={false}
              />
            </label>
          </div>
        </div>
      </div>

      <div
        className="playlist-table"
        ref={playlistScrollRef}
        style={playlistTableStyle}
        onContextMenu={handlePlaylistBlankContextMenu}
        onDragEnterCapture={handlePlaylistDragEnterCapture}
        onDragOverCapture={handlePlaylistDragOverCapture}
        onDragLeaveCapture={handlePlaylistDragLeaveCapture}
        onDropCapture={(event) => void handlePlaylistDropCapture(event)}
        onDragEnter={handlePlaylistDragEnter}
        onDragOver={handlePlaylistDragOver}
        onDragLeave={handlePlaylistDragLeave}
        onDrop={(event) => void handlePlaylistDrop(event)}
      >
        {isDesktopDropTarget ? (
          <div className="playlist-drop-hint" aria-hidden="true">
            Arraste músicas e vídeos para cá para adicioná-los na playlist. Eles ficarão no topo da lista.
          </div>
        ) : null}
        <ul className="playlist-list">
          {items.length === 0 ? (
            <li className="playlist-empty">
              <div className="playlist-empty-content">
                <span>Nenhuma mídia carregada ainda.</span>
                <div className="playlist-empty-actions">
                  <button
                    className="playlist-folder-button playlist-empty-button"
                    type="button"
                    onClick={onSearchFolder}
                    disabled={isLoading}
                    title="Selecionar uma pasta com músicas, vídeos e imagens"
                    aria-label={isLoading ? 'Carregando pasta de mídias' : 'Selecionar pasta de mídias'}
                  >
                    <img className="playlist-empty-action-icon" src={folderIcon} alt="" aria-hidden="true" />
                  </button>
                  <button
                    className="playlist-folder-button playlist-empty-button is-secondary"
                    type="button"
                    onClick={onSearchFiles}
                    disabled={isLoading}
                    title="Selecionar arquivos de mídia"
                    aria-label={isLoading ? 'Carregando arquivos de mídia' : 'Selecionar arquivos de mídia'}
                  >
                    <img className="playlist-empty-action-icon" src={multimediaIcon} alt="" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          ) : visibleItems.length === 0 ? (
            <li className="playlist-empty">Nenhuma mídia encontrada.</li>
          ) : (
            visibleItems.map(({ item, index, playlistId, playlistName, isFromAnotherPlaylist }) => {
              const isAssignedToTrackA = assignedTrackItemIds.A === item.id
              const isAssignedToTrackB = assignedTrackItemIds.B === item.id
              const isAssignedToVideoPlayer = assignedTrackItemIds.video === item.id
              const isAssignedToImagePlayer = assignedTrackItemIds.image === item.id
              const assignedSoundEffectCardIndex = item.filePath
                ? soundEffectCards.findIndex((card) => card.filePath === item.filePath)
                : -1
              const titleName = stripDisplayedExtension(item.name)
              const titleLabel = isImagePlaylistItem(item)
                ? titleName
                : `${titleName} (${typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0 ? formatTime(item.duration) : '--:--'})`

              return (
                <li
                key={item.id}
                className={[
                  'playlist-row',
                  isAssignedToTrackA ? 'is-assigned-to-track is-assigned-to-track-a' : '',
                  isAssignedToTrackB ? 'is-assigned-to-track is-assigned-to-track-b' : '',
                  isAssignedToVideoPlayer ? 'is-assigned-to-track is-assigned-to-video-player' : '',
                  isAssignedToImagePlayer ? 'is-assigned-to-track is-assigned-to-image-player' : '',
                  assignedSoundEffectCardIndex >= 0 ? 'is-assigned-to-track is-assigned-to-sound-effect' : '',
                  selectedItemIds.has(item.id) && !isFromAnotherPlaylist ? 'is-selected' : '',
                  draggedItemId === item.id ? 'is-dragging' : '',
                  rowContextMenu?.itemId === item.id && rowContextMenu.playlistId === playlistId ? 'is-context-selected' : '',
                  dragIndicator?.itemId === item.id && dragIndicator.placement === 'before' ? 'drop-before' : '',
                  dragIndicator?.itemId === item.id && dragIndicator.placement === 'after' ? 'drop-after' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                draggable={!normalizedSearchTerm}
                onDragStart={(event) => handleDragStart(event, item.id)}
                onDragEnd={handleDragEnd}
                onDragOver={(event) => handleRowDragOver(event, item.id)}
                onClick={(event) => handlePlaylistItemSelection(event, item.id, isFromAnotherPlaylist)}
                onContextMenu={(event) => handleRowContextMenu(event, item.id, playlistId)}
                onDragLeave={() => {
                  if (dragIndicator?.itemId === item.id) {
                    setDragIndicator(null)
                  }
                }}
                onDrop={(event) => handleRowDrop(event, item.id)}
              >
                <span className="playlist-row-media-indicator">
                  <span className="playlist-sequence">{index + 1}</span>
                  <img
                    className="playlist-media-type-icon"
                    src={isVisualPlaylistItem(item) ? (isImagePlaylistItem(item) ? imageIcon : videoIcon) : noteIcon}
                    alt=""
                    aria-hidden="true"
                  />
                </span>
                <div className="playlist-title-cell">
                  <strong>
                    <span className="playlist-title-text">
                      <span>
                        {titleLabel}
                      </span>
                    </span>
                  </strong>
                  {isFromAnotherPlaylist ? <span className="playlist-origin-badge">{playlistName}</span> : null}
                </div>
                <button
                  className="playlist-column-resizer"
                  type="button"
                  aria-label="Redimensionar colunas de nome e anotações"
                  title="Arraste para redimensionar as colunas"
                  onMouseDown={handlePlaylistColumnResizePointerDown}
                  onClick={(event) => event.preventDefault()}
                />
                <div className={`playlist-notes-cell ${truncatedNotesItemIds.has(item.id) ? 'has-hidden-text' : ''}`}>
                  <input
                    ref={(element) => {
                      if (element) {
                        notesInputRefs.current.set(item.id, element)
                      } else {
                        notesInputRefs.current.delete(item.id)
                      }
                    }}
                    className="playlist-notes-input"
                    type="text"
                    value={item.notes}
                    onChange={(event) => onNotesChange(item.id, event.target.value, playlistId)}
                    placeholder="Anotações"
                    spellCheck={false}
                    draggable={false}
                    onPointerDown={(event) => event.stopPropagation()}
                    onDragStart={(event) => event.stopPropagation()}
                    onMouseEnter={(event) => showFloatingTooltip(item.notes || 'Anotações', event.currentTarget)}
                    onMouseLeave={hideFloatingTooltip}
                    onFocus={(event) => showFloatingTooltip(item.notes || 'Anotações', event.currentTarget)}
                    onBlur={hideFloatingTooltip}
                  />
                  {truncatedNotesItemIds.has(item.id) ? (
                    <span className="playlist-notes-overflow-indicator" title="Há mais texto nesta anotação" aria-label="Há mais texto nesta anotação">
                      ...
                    </span>
                  ) : null}
                </div>
                <div className="quick-actions">
                  {isVisualPlaylistItem(item) ? (
                      <button
                        className={
                          isImagePlaylistItem(item)
                            ? isAssignedToImagePlayer
                              ? 'is-assigned-to-track'
                              : ''
                            : isAssignedToVideoPlayer
                              ? 'is-assigned-to-track'
                              : ''
                        }
                        type="button"
                        onClick={() => (isImagePlaylistItem(item) ? onSendToImagePlayer(item.id, playlistId) : onSendToVideoPlayer(item.id, playlistId))}
                      >
                        {isImagePlaylistItem(item) ? 'Image Player' : 'Video Player'}
                      </button>
                  ) : (
                    <>
                      <button
                        className={isAssignedToTrackA ? 'is-assigned-to-track' : ''}
                        type="button"
                        onClick={() => onAssignToTrack('A', item.id, false, playlistId)}
                      >
                        Pista A
                      </button>
                      <button
                        className={isAssignedToTrackB ? 'is-assigned-to-track' : ''}
                        type="button"
                        onClick={() => onAssignToTrack('B', item.id, false, playlistId)}
                      >
                        Pista B
                      </button>
                      <button
                        className={`quick-action-fx ${assignedSoundEffectCardIndex >= 0 ? 'is-assigned-to-sound-effect' : ''}`}
                        type="button"
                        onClick={(event) => openEffectAssignmentMenu(event, item.id, playlistId, item.filePath ?? null)}
                        title="Enviar para um card de Efeitos Sonoros"
                      >
                        {assignedSoundEffectCardIndex >= 0 ? `FX (${assignedSoundEffectCardIndex + 1})` : 'FX'}
                      </button>
                    </>
                  )}
                </div>
                </li>
              )
            })
          )}
        </ul>
      </div>

      {playlistNameDialog ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={closePlaylistNameDialog}>
          <div
            className="playlist-dialog playlist-name-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-name-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span className="playlist-dialog-eyebrow">{playlistNameDialog.mode === 'rename-media' ? 'Mídia' : 'Playlists'}</span>
              <h2 id="playlist-name-dialog-title" className="playlist-dialog-title">
                {playlistNameDialog.mode === 'create' ? 'Nova Playlist' : playlistNameDialog.mode === 'rename-media' ? 'Renomear Mídia' : 'Renomear Playlist'}
              </h2>
            </div>

            <label className="playlist-dialog-field">
              <span className="playlist-dialog-label">{playlistNameDialog.mode === 'rename-media' ? 'Nome da mídia' : 'Nome da playlist'}</span>
              <input
                ref={playlistNameDialogInputRef}
                className="playlist-dialog-input"
                type="text"
                value={playlistNameDraft}
                onChange={(event) => {
                  setPlaylistNameDraft(event.target.value)
                  if (playlistNameValidationMessage) {
                    setPlaylistNameValidationMessage('')
                  }
                }}
                onKeyDown={handlePlaylistNameDialogKeyDown}
                placeholder="Nome da playlist"
                spellCheck={false}
              />
            </label>

            {playlistNameDialog.mode === 'create' ? (
              <div className="playlist-dialog-choice playlist-dialog-import-choice">
                <span className="playlist-dialog-label">Ou selecione uma pasta para criar e importar automaticamente</span>
                <button
                  className="playlist-dialog-button is-secondary playlist-dialog-import-button"
                  type="button"
                  onClick={() => void handleImportFolderToNewPlaylist()}
                  disabled={isImportingNewPlaylistFolder}
                >
                  {isImportingNewPlaylistFolder ? 'Importando...' : 'Importar Pasta'}
                </button>
              </div>
            ) : null}

            <div className="playlist-dialog-feedback" aria-live="polite">
              {playlistNameValidationMessage}
            </div>

            <div className="playlist-dialog-actions">
              <button
                className="playlist-dialog-button is-secondary"
                type="button"
                onClick={closePlaylistNameDialog}
                disabled={isImportingNewPlaylistFolder}
              >
                Cancelar
              </button>
              <button
                className="playlist-dialog-button is-primary"
                type="button"
                onClick={submitPlaylistNameDialog}
                disabled={isImportingNewPlaylistFolder}
              >
                {playlistNameDialog.mode === 'create' ? 'Criar' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {typeof document !== 'undefined' && effectAssignmentItem
        ? createPortal(
            <div
              ref={effectAssignmentMenuRef}
              className="playlist-fx-context-menu"
              role="menu"
              aria-label="Selecionar card de efeito sonoro"
              style={{ left: effectAssignmentItem.x, top: effectAssignmentItem.y }}
            >
              {soundEffectCards.map((card, index) => (
                <button
                  key={card.id}
                  className={
                    card.filePath &&
                    card.filePath === effectAssignmentItem.filePath &&
                    soundEffectCards.findIndex((candidate) => candidate.filePath === effectAssignmentItem.filePath) === index
                      ? 'is-assigned'
                      : ''
                  }
                  type="button"
                  role="menuitem"
                  onClick={() => assignItemToEffectCard(card.id)}
                >
                  FX ({index + 1})
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}

      {effectAssignmentConfirmation ? (
        <div
          className="playlist-dialog-backdrop playlist-effect-assignment-backdrop"
          role="presentation"
          onClick={() => setEffectAssignmentConfirmation(null)}
        >
          <div
            className="playlist-dialog playlist-dialog-danger"
            role="dialog"
            aria-modal="true"
            aria-labelledby="effect-assignment-confirmation-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span className="playlist-dialog-eyebrow">Efeitos Sonoros</span>
              <h2 id="effect-assignment-confirmation-title" className="playlist-dialog-title">
                {effectAssignmentConfirmation.mode === 'remove' ? 'Retirar música do Card?' : 'Card já possui uma música'}
              </h2>
            </div>
            <p className="playlist-effect-assignment-message">
              {effectAssignmentConfirmation.mode === 'remove'
                ? 'A música será removida deste Card de efeitos sonoros.'
                : 'Escolha o que fazer com a música que já está neste Card antes de inserir a nova.'}
            </p>
            <div className="playlist-dialog-actions">
              <button
                className="playlist-dialog-button is-secondary"
                type="button"
                onClick={() => setEffectAssignmentConfirmation(null)}
              >
                Cancelar
              </button>
              {effectAssignmentConfirmation.mode === 'remove' ? (
                <button
                  className="playlist-dialog-button is-primary"
                  type="button"
                  onClick={() => {
                    onRemoveSoundEffectAudio(effectAssignmentConfirmation.buttonId)
                    setEffectAssignmentItem(null)
                    setEffectAssignmentConfirmation(null)
                  }}
                >
                  Retirar música
                </button>
              ) : (
                <>
                  <button
                    className="playlist-dialog-button is-secondary"
                    type="button"
                    onClick={() => completeEffectAssignment(effectAssignmentConfirmation.buttonId)}
                  >
                    Retirar música atual
                  </button>
                  <button
                    className="playlist-dialog-button is-primary"
                    type="button"
                    disabled={!effectAssignmentConfirmation.emptyButtonId}
                    title={effectAssignmentConfirmation.emptyButtonId ? undefined : 'Não há Card vazio disponível'}
                    onClick={() =>
                      completeEffectAssignment(
                        effectAssignmentConfirmation.buttonId,
                        effectAssignmentConfirmation.emptyButtonId,
                      )
                    }
                  >
                    Deslocar música atual para Card Vazio
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {playlistDeleteConfirmation ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={closePlaylistDeleteConfirmation}>
          <div
            className="playlist-dialog playlist-dialog-danger"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-delete-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span className="playlist-dialog-eyebrow">Atenção</span>
              <h2 id="playlist-delete-dialog-title" className="playlist-dialog-title">
                Excluir Playlist
              </h2>
            </div>

            <div className="playlist-dialog-copy">
              <p>
                Deseja realmente excluir a playlist{' '}
                <strong>
                  {playlists.find((playlist) => playlist.id === playlistDeleteConfirmation.playlistId)?.name ?? 'selecionada'}
                </strong>
                ?
              </p>
              <p>Essa ação remove a aba e as músicas carregadas nela.</p>
            </div>

            <div className="playlist-dialog-actions">
              <button className="playlist-dialog-button is-secondary" type="button" onClick={closePlaylistDeleteConfirmation}>
                Cancelar
              </button>
              <button className="playlist-dialog-button is-danger" type="button" onClick={confirmDeletePlaylist}>
                Excluir Playlist
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isSaveDialogOpen ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={handleCloseSaveDialog}>
          <div
            className="playlist-dialog playlist-save-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-save-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span className="playlist-dialog-eyebrow">Salvar Playlist</span>
              <h2 id="playlist-save-dialog-title" className="playlist-dialog-title">
                Nome do pacote
              </h2>
            </div>

            <label className="playlist-dialog-field">
              <span className="playlist-dialog-label">Nome da playlist</span>
              <input
                ref={saveDialogInputRef}
                className="playlist-dialog-input"
                type="text"
                value={playlistName}
                onChange={(event) => setPlaylistName(event.target.value)}
                onKeyDown={handleSaveDialogKeyDown}
                placeholder="Minha Playlist"
                spellCheck={false}
                disabled={isSavingPlaylist}
              />
            </label>

            <div className="playlist-dialog-choice">
              <span className="playlist-dialog-label">Salvar arquivos das músicas no pacote</span>
              <button
                className={`playlist-dialog-switch ${includeAudioFiles ? 'is-on' : 'is-off'}`}
                type="button"
                role="switch"
                aria-checked={includeAudioFiles}
                aria-label="Salvar arquivos das músicas no pacote"
                onClick={() => setIncludeAudioFiles((current) => !current)}
                disabled={isSavingPlaylist}
              >
                <span className="playlist-dialog-switch-track" aria-hidden="true">
                  <span className="playlist-dialog-switch-thumb" />
                </span>
                <span className="playlist-dialog-switch-text">{includeAudioFiles ? 'Ligado' : 'Desligado'}</span>
              </button>
            </div>

            <div className="playlist-dialog-copy playlist-save-dialog-copy">
              <p>Você pode definir um nome e escolher um local onde deseja colocar o Salvamento.</p>
              <p>
                Com a opção <strong>"Salvar Mídias Ligado"</strong>, o programa criará um pacote completo, com o arquivo do salvamento e uma cópia das mídias dentro de uma pasta com o nome que definiu.
              </p>
              <p>
                Com a opção <strong>"Salvar Mídias Desligado"</strong>, será salvo apenas o arquivo com as informações, completando todo o estado e configurações atuais do sistema. Nesse caso, se os nomes das mídias forem alteradas ou mudadas de local, elas precisaram ser buscadas manualmente depois conforme o sistema solicitar.
              </p>
            </div>

            <div className="playlist-dialog-feedback" aria-live="polite">
              {saveValidationMessage}
            </div>

            <div className="playlist-dialog-actions">
              <button className="playlist-dialog-button is-secondary" type="button" onClick={handleCloseSaveDialog}>
                Cancelar
              </button>
              <button
                className="playlist-dialog-button is-primary"
                type="button"
                onClick={() => void handleConfirmSavePlaylist()}
                disabled={isSavingPlaylist}
              >
                {isSavingPlaylist ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isClearCacheDialogOpen ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={handleCloseClearCacheDialog}>
          <div
            className="playlist-dialog playlist-dialog-danger"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-clear-cache-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span className="playlist-dialog-eyebrow">Atenção</span>
              <h2 id="playlist-clear-cache-dialog-title" className="playlist-dialog-title">
                Limpar Cachê
              </h2>
            </div>

            <div className="playlist-dialog-copy">
              <p>Isso vai limpar o cachê, apagar a playlist atual e restaurar o app para o estado inicial de fábrica.</p>
              <p>Deseja continuar?</p>
            </div>

            <div className="playlist-dialog-actions">
              <button
                className="playlist-dialog-button is-secondary"
                type="button"
                onClick={handleCloseClearCacheDialog}
                disabled={isClearingCache}
              >
                Cancelar
              </button>
              <button
                className="playlist-dialog-button is-danger"
                type="button"
                onClick={() => void handleConfirmClearCache()}
                disabled={isClearingCache}
              >
                {isClearingCache ? 'Limpando...' : 'Limpar Cachê'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isRefreshSummaryOpen && refreshSummary ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={closeRefreshSummaryDialog}>
          <div
            className="playlist-dialog playlist-refresh-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-refresh-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span id="playlist-refresh-dialog-title" className="playlist-dialog-eyebrow">
                Atualização das Playlists
              </span>
            </div>

            <div className="playlist-dialog-copy">
              <p>
                {refreshSummary.updatedCount === 0 &&
                refreshSummary.renamedCount === 0 &&
                refreshSummary.missingCount === 0
                  ? 'Nenhuma mudança foi encontrada nos arquivos monitorados.'
                  : 'A atualização encontrou alterações na playlist monitorada.'}
              </p>
            </div>

            <div className="playlist-refresh-summary">
              <div className="playlist-refresh-item">
                <span className="playlist-refresh-label">Arquivos verificados</span>
                <strong>{refreshSummary.scannedCount}</strong>
              </div>
              <div className="playlist-refresh-item">
                <span className="playlist-refresh-label">Sem alteração</span>
                <strong>{refreshSummary.unchangedCount}</strong>
              </div>
              <div className="playlist-refresh-item">
                <span className="playlist-refresh-label">Atualizados</span>
                <strong>{refreshSummary.updatedCount}</strong>
              </div>
              <div className="playlist-refresh-item">
                <span className="playlist-refresh-label">Renomeados / movidos</span>
                <strong>{refreshSummary.renamedCount}</strong>
              </div>
              <div className="playlist-refresh-item">
                <span className="playlist-refresh-label">Não encontrados</span>
                <strong>{refreshSummary.missingCount}</strong>
              </div>
            </div>

            <div className="playlist-dialog-actions">
              <button className="playlist-dialog-button is-primary" type="button" onClick={closeRefreshSummaryDialog}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {messageDialog ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={() => setMessageDialog(null)}>
          <div
            className="playlist-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="playlist-message-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <span id="playlist-message-dialog-title" className="playlist-dialog-eyebrow">
                {messageDialog.tone === 'error' ? 'Aviso' : messageDialog.tone === 'success' ? 'Concluído' : 'Informação'}
              </span>
            </div>

            <div className="playlist-dialog-copy">
              <p>{messageDialog.message}</p>
              {messageDialog.detail ? <p className="playlist-message-detail">{messageDialog.detail}</p> : null}
            </div>

            <div className="playlist-dialog-actions">
              <button className="playlist-dialog-button is-primary" type="button" onClick={() => setMessageDialog(null)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {volumePrompt ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={closeVolumePrompt}>
          <div
            className="playlist-dialog playlist-volume-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-volume-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <div className="playlist-volume-dialog-topbar">
                <span className="playlist-dialog-eyebrow playlist-volume-eyebrow">Volume Baixo Detectado</span>
                <button
                  className="playlist-volume-dialog-close"
                  type="button"
                  onClick={closeVolumePrompt}
                  aria-label="Cancelar"
                  title="Cancelar"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="playlist-volume-hero">
              <p className="playlist-volume-current">
                A {volumePrompt.trackId === 'A' ? 'Pista A' : 'Pista B'} está em apenas <strong>{volumePrompt.currentVolumePercent}%</strong>.
              </p>
              <p className="playlist-volume-question">Deseja aumentar o volume antes de executar esta música?</p>
            </div>

            <div className="playlist-volume-actions">
              <button className="playlist-dialog-button is-secondary" type="button" onClick={handleKeepCurrentVolume}>
                Manter atual
              </button>
              <button className="playlist-dialog-button is-primary" type="button" onClick={() => handleConfirmVolumePrompt(50)}>
                50%
              </button>
              <button className="playlist-dialog-button is-primary" type="button" onClick={() => handleConfirmVolumePrompt(80)}>
                80%
              </button>
              <button className="playlist-dialog-button is-primary" type="button" onClick={() => handleConfirmVolumePrompt(100)}>
                100%
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {oppositeTrackPrompt ? (
        <div className="playlist-dialog-backdrop" role="presentation" onClick={closeOppositeTrackPrompt}>
          <div
            className="playlist-dialog playlist-volume-dialog playlist-opposite-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="playlist-opposite-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-dialog-header">
              <div className="playlist-volume-dialog-topbar">
                <span className="playlist-dialog-eyebrow playlist-volume-eyebrow">Mídia na Pista Oposta</span>
                <button
                  className="playlist-volume-dialog-close"
                  type="button"
                  onClick={closeOppositeTrackPrompt}
                  aria-label="Cancelar"
                  title="Cancelar"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="playlist-volume-hero playlist-opposite-hero">
              <p id="playlist-opposite-dialog-title" className="playlist-opposite-copy">
                Foi detectada uma mídia em execução na {oppositeTrackPrompt.oppositeTrackId === 'A' ? 'Pista A' : 'Pista B'}.
              </p>
              <p className="playlist-volume-question">
                Deseja interromper a pista oposta antes de executar esta música?
              </p>
            </div>

            <div className="playlist-volume-opposite playlist-opposite-controls">
              <div className="playlist-volume-opposite-toggle">
                <span className="playlist-dialog-label playlist-volume-opposite-label">
                  Interromper {oppositeTrackPrompt.oppositeTrackId === 'A' ? 'Pista A' : 'Pista B'}
                </span>
                <button
                  className={`playlist-dialog-switch ${oppositeTrackPrompt.shouldStopOppositeTrack ? 'is-on' : 'is-off'}`}
                  type="button"
                  role="switch"
                  aria-checked={oppositeTrackPrompt.shouldStopOppositeTrack}
                  aria-label={`Interromper ${oppositeTrackPrompt.oppositeTrackId === 'A' ? 'Pista A' : 'Pista B'}`}
                  onClick={handleToggleStopOppositeTrack}
                >
                  <span className="playlist-dialog-switch-track" aria-hidden="true">
                    <span className="playlist-dialog-switch-thumb" />
                  </span>
                  <span className="playlist-dialog-switch-text">
                    {oppositeTrackPrompt.shouldStopOppositeTrack ? 'Ligado' : 'Desligado'}
                  </span>
                </button>
              </div>
            </div>

            <div className="playlist-dialog-actions playlist-opposite-actions">
              <button className="playlist-dialog-button is-secondary" type="button" onClick={closeOppositeTrackPrompt}>
                Cancelar
              </button>
              <button className="playlist-dialog-button is-primary" type="button" onClick={handleConfirmOppositeTrackPrompt}>
                Executar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {typeof document !== 'undefined' && floatingTooltip
        ? createPortal(
            <div
              className="playlist-floating-tooltip"
              style={{
                left: floatingTooltip.x,
                top: floatingTooltip.y,
              }}
              role="tooltip"
            >
              {floatingTooltip.text}
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && rowContextMenu
        ? createPortal(
            <div
              ref={rowContextMenuRef}
              className="playlist-row-context-menu"
              style={{ left: rowContextMenu.x, top: rowContextMenu.y }}
              role="menu"
              aria-label="Ações rápidas da mídia"
            >
              {(() => {
                const contextItem = resolveVisiblePlaylistItem(rowContextMenu.itemId, rowContextMenu.playlistId)

                if (!contextItem) {
                  return null
                }

                if (isImagePlaylistItem(contextItem)) {
                  return (
                    <>
                      <button
                        className="playlist-row-context-item"
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setRowContextMenu(null)
                          onSendToImagePlayer(rowContextMenu.itemId, rowContextMenu.playlistId)
                        }}
                      >
                        Executar no Image Player
                      </button>
                      <button
                        className="playlist-row-context-item"
                        type="button"
                        role="menuitem"
                        onClick={() => void handlePreviewVideo(rowContextMenu.itemId, rowContextMenu.playlistId)}
                      >
                        Pré-Visualizar
                      </button>
                    </>
                  )
                }

                if (isVisualPlaylistItem(contextItem)) {
                  return (
                    <>
                      <button
                        className="playlist-row-context-item"
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setRowContextMenu(null)
                          onSendToVideoPlayer(rowContextMenu.itemId, rowContextMenu.playlistId)
                        }}
                      >
                        Executar no Vídeo Player
                      </button>
                      <button
                        className="playlist-row-context-item"
                        type="button"
                        role="menuitem"
                        onClick={() => void handlePreviewVideo(rowContextMenu.itemId, rowContextMenu.playlistId)}
                      >
                        Pré-Visualizar
                      </button>
                    </>
                  )
                }

                return (
                  <>
                    <button
                      className="playlist-row-context-item"
                      type="button"
                      role="menuitem"
                      onClick={() => handlePlayItemOnTrack('A', rowContextMenu.itemId, rowContextMenu.playlistId)}
                    >
                      Executar na Pista A
                    </button>
                    <button
                      className="playlist-row-context-item"
                      type="button"
                      role="menuitem"
                      onClick={() => handlePlayItemOnTrack('B', rowContextMenu.itemId, rowContextMenu.playlistId)}
                    >
                      Executar na Pista B
                    </button>
                    <button
                      className="playlist-row-context-item"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setRowContextMenu(null)
                        void onPreviewPrivateAudio(rowContextMenu.itemId, rowContextMenu.playlistId)
                      }}
                    >
                        Pré-Visualizar
                    </button>
                  </>
                )
              })()}
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && playlistContextMenu
        ? createPortal(
            <div
              ref={playlistContextMenuRef}
              className="playlist-row-context-menu playlist-tab-context-menu"
              style={{ left: playlistContextMenu.x, top: playlistContextMenu.y }}
              role="menu"
              aria-label="Ações da playlist"
            >
              <button
                className="playlist-row-context-item"
                type="button"
                role="menuitem"
                onClick={handleSearchFolderClick}
              >
                Inserir Pasta de Mídias
              </button>
              <button
                className="playlist-row-context-item"
                type="button"
                role="menuitem"
                onClick={handleSearchFilesClick}
              >
                Inserir Arquivos Avulsos
              </button>
              <div className="playlist-row-context-item-anchor">
                <button
                  className="playlist-row-context-item playlist-row-context-item-with-chevron"
                  type="button"
                  role="menuitem"
                  aria-expanded={isPlaylistContextSortOpen}
                  onClick={() => setIsPlaylistContextSortOpen((current) => !current)}
                >
                  <span>Ordenar</span>
                  <span className="playlist-row-context-chevron" aria-hidden="true">
                    {isPlaylistContextSortOpen ? '▸' : '▸'}
                  </span>
                </button>
                {isPlaylistContextSortOpen ? (
                  <div className="playlist-row-context-submenu" role="group" aria-label="Opções de ordenação da playlist">
                    <button className="playlist-row-context-item playlist-row-context-subitem" type="button" role="menuitem" onClick={handleSortAlphabeticalClick}>
                      Ordem Alfabética
                    </button>
                    <button className="playlist-row-context-item playlist-row-context-subitem" type="button" role="menuitem" onClick={handleSortByInclusionClick}>
                      Ordem de Inclusão
                    </button>
                    <button className="playlist-row-context-item playlist-row-context-subitem" type="button" role="menuitem" onClick={handleSortVideosFirstClick}>
                      Vídeos Primeiro
                    </button>
                  </div>
                ) : null}
              </div>
              <button
                className="playlist-row-context-item"
                type="button"
                role="menuitem"
                onClick={() => void handleRefreshListClick()}
              >
                Atualizar Playlist
              </button>
              <button
                className="playlist-row-context-item"
                type="button"
                role="menuitem"
                onClick={() => openRenamePlaylistDialog(playlistContextMenu.playlistId)}
              >
                Renomear Playlist
              </button>
              <button
                className="playlist-row-context-item"
                type="button"
                role="menuitem"
                onClick={handleDeletePlaylistFromContext}
              >
                Excluir Playlist
              </button>
              <div className="playlist-context-color-section" role="group" aria-label="Personalizar cor da playlist">
                <span className="playlist-context-color-label">Personalizar Cor</span>
                <div className="playlist-context-color-options">
                  {PLAYLIST_TAB_COLOR_OPTIONS.map((option) => {
                    const currentPlaylist = playlists.find((playlist) => playlist.id === playlistContextMenu.playlistId)
                    const isSelected = currentPlaylist?.color === option.id

                    return (
                      <button
                        key={option.id}
                        className={`playlist-context-color-swatch ${isSelected ? 'is-selected' : ''}`}
                        type="button"
                        onClick={() => handlePlaylistColorSelection(option.id)}
                        aria-label={`Selecionar cor ${option.label}`}
                        title={option.label}
                        style={{ '--playlist-context-swatch-color': option.preview } as CSSProperties}
                      />
                    )
                  })}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  )
}
