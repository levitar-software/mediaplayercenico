import {
  forwardRef,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import type { PlaybackRate, TrackId, TrackPlaybackMode, TrackState } from '../types'
import type { AudioOutputDevice } from '../utils/audioDeviceManager'
import { DEFAULT_AUDIO_OUTPUT_DEVICE_ID } from '../utils/outputBusManager'
import {
  getFaderWheelStep,
  getNextFaderWheelValue,
  type FaderMiddleClickAction,
  type FaderWheelSensitivity,
} from '../utils/faderWheel'
import { formatTime } from '../utils/format'
import { getFaderOutputVolume } from '../utils/outputVolume'
import type { TrackPlayerHandle } from './TrackPlayer'
import { NumberStepper } from './NumberStepper'
import './TrackPlayer.css'
import musicaAnteriorIcon from '../../assets/musicaAnterior.png'
import musicaProximaIcon from '../../assets/musicaProxima.png'
import projetorIcon from '../../assets/projetorIcone.png'
import musicaRepetirIcon from '../../assets/musicaRepetir.png'
import saidaAudioIcon from '../../assets/saida-audio.png'
import comSomIcon from '../../assets/com-som.png'
import semSomIcon from '../../assets/sem-som.png'
import olhoAbertoIcon from '../../assets/olho-aberto.png'
import olhoFechadoIcon from '../../assets/olho-fechado.png'
import transicaoIcon from '../../assets/transicao.png'

interface VideoTrackPlayerProps {
  title: string
  track: TrackState
  outputGain?: number
  playRequestToken: number
  autoProjectionRequest: {
    token: number
    displayId?: number
  }
  onAssignItem: (trackId: TrackId, itemId: string, shouldPlay?: boolean) => void
  onTrackChange: (trackId: TrackId, patch: Partial<TrackState>) => void
  onTrackEnded: (trackId: TrackId) => void
  onLoadPrevious: (trackId: TrackId) => void
  onSetPlaybackMode: (trackId: TrackId, mode: TrackPlaybackMode) => void
  onLoadNext: (trackId: TrackId) => void
  hasPrevious: boolean
  hasNext: boolean
  playlistPosition: number | null
  adjacentTrackLabel: string
  allowPlaylistMode: boolean
  onRequestProjection?: () => Promise<boolean>
  audioOutputDevices?: AudioOutputDevice[]
  outputDeviceId?: string
  outputDeviceLabel?: string
  isOutputUnavailable?: boolean
  unavailableOutputBehavior?: 'fallbackToDefault' | 'blockAndWarn'
  fallbackOutputDeviceId?: string
  fallbackOutputDeviceLabel?: string
  allowDirectOutputSwitchWhilePlaying?: boolean
  onOutputDeviceChange?: (trackId: TrackId, deviceId: string) => void
  onOutputWarning?: (trackId: TrackId, message: string) => void
  outputWarningLabel?: string
  isFaderWheelEnabled: boolean
  faderWheelSensitivity: FaderWheelSensitivity
  faderMiddleClickAction: FaderMiddleClickAction
  middleClickFadeSeconds?: number
}

type HTMLMediaElementWithSinkId = HTMLMediaElement & {
  setSinkId?: (sinkId: string) => Promise<void>
}

const DEFAULT_FADE_SECONDS = 5
const MIN_FADE_SECONDS = 1
const MAX_FADE_SECONDS = 30
const MIN_PREVIEW_VISUAL_ADJUSTMENT = 0.4
const MAX_PREVIEW_VISUAL_ADJUSTMENT = 2
const DEFAULT_IMAGE_DISPLAY_SECONDS = 5
const MIN_IMAGE_DISPLAY_SECONDS = 1
const MAX_IMAGE_DISPLAY_SECONDS = 300
const IMAGE_FADE_TRANSITION_MS = 800
const REWIND_OPTIONS = [
  { label: '-4x', multiplier: 4 },
  { label: '-2x', multiplier: 2 },
]
const SPEED_OPTIONS: Array<{ label: string; rate: PlaybackRate }> = [
  { label: 'Slow', rate: 0.5 },
  { label: '+2x', rate: 2 },
  { label: '+4x', rate: 4 },
]
const IMAGE_EXTENSIONS = new Set(['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'BMP', 'SVG'])

function stripDisplayedExtension(name: string) {
  return name.replace(/\.(mp3|wav|mp4|m4v|mov|webm|avi|mkv|mpeg|jpg|jpeg|png|gif|webp|bmp|svg)$/i, '')
}

function isImagePlaylistItem(item: Pick<TrackState, 'loadedItem'>['loadedItem']) {
  return Boolean(item && IMAGE_EXTENSIONS.has(item.extension.toUpperCase()))
}

function clampPreviewVisualAdjustment(value: number) {
  return Math.min(MAX_PREVIEW_VISUAL_ADJUSTMENT, Math.max(MIN_PREVIEW_VISUAL_ADJUSTMENT, value))
}

function clampPreviewCropAxis(value: number) {
  return Math.min(100, Math.max(0, value))
}

function normalizePreviewRotation(value: number) {
  return ((Math.round(value / 90) * 90) % 360 + 360) % 360
}

function getPreviewCropPresentation(track: TrackState) {
  const top = clampPreviewCropAxis(track.previewCropTop ?? 0)
  const right = clampPreviewCropAxis(track.previewCropRight ?? 0)
  const bottom = clampPreviewCropAxis(track.previewCropBottom ?? 0)
  const left = clampPreviewCropAxis(track.previewCropLeft ?? 0)
  const width = Math.max(10, 100 - left - right)
  const height = Math.max(10, 100 - top - bottom)
  const isActive = top > 0.01 || right > 0.01 || bottom > 0.01 || left > 0.01

  return {
    isActive,
    top,
    right,
    bottom,
    left,
    width,
    height,
    centerX: left + width / 2,
    centerY: top + height / 2,
    zoom: isActive ? Math.max(100 / width, 100 / height) : 1,
  }
}

function getTrackPreviewMediaAspect(mediaSize: { width: number; height: number } | null) {
  if (!mediaSize || mediaSize.width <= 0 || mediaSize.height <= 0) {
    return null
  }

  return mediaSize.width / mediaSize.height
}

function hexToRgba(hex: string, opacity: number) {
  const normalized = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'
  const red = Number.parseInt(normalized.slice(1, 3), 16)
  const green = Number.parseInt(normalized.slice(3, 5), 16)
  const blue = Number.parseInt(normalized.slice(5, 7), 16)
  return `rgba(${red}, ${green}, ${blue}, ${Math.min(1, Math.max(0, opacity))})`
}

function getTextBorderColor(hex: string, opacity: number) {
  return hexToRgba(hex, Math.min(1, Math.max(0.58, opacity + 0.2)))
}

function getVideoPlaybackErrorMessage(video: HTMLVideoElement, fallback = 'Não foi possível iniciar a reprodução deste vídeo.') {
  const mediaError = video.error

  if (!mediaError) {
    return fallback
  }

  switch (mediaError.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'A reprodução do vídeo foi interrompida antes de iniciar.'
    case MediaError.MEDIA_ERR_NETWORK:
      return 'Não foi possível acessar o arquivo de vídeo.'
    case MediaError.MEDIA_ERR_DECODE:
      return 'O vídeo foi carregado, mas o codec não pôde ser decodificado pelo player.'
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'Este formato ou codec de vídeo não é compatível com o player.'
    default:
      return fallback
  }
}

function getProjectionRequestSignature(request: unknown) {
  return JSON.stringify(request ?? null)
}

async function waitForVideoReady(video: HTMLVideoElement) {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return
  }

  await new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      cleanup()
      reject(new Error('timeout'))
    }, 5000)

    function cleanup() {
      window.clearTimeout(timeoutId)
      video.removeEventListener('loadedmetadata', handleReady)
      video.removeEventListener('canplay', handleReady)
      video.removeEventListener('error', handleError)
    }

    function handleReady() {
      cleanup()
      resolve()
    }

    function handleError() {
      cleanup()
      reject(new Error('media-error'))
    }

    video.addEventListener('loadedmetadata', handleReady, { once: true })
    video.addEventListener('canplay', handleReady, { once: true })
    video.addEventListener('error', handleError, { once: true })
  })
}

export const VideoTrackPlayer = forwardRef<TrackPlayerHandle, VideoTrackPlayerProps>(function VideoTrackPlayer(
  {
    title,
    track,
    outputGain = 1,
    playRequestToken,
    autoProjectionRequest,
    onAssignItem,
    onTrackChange,
    onTrackEnded,
    onLoadPrevious,
    onSetPlaybackMode,
    onLoadNext,
    hasPrevious,
    hasNext,
    playlistPosition,
    adjacentTrackLabel,
    allowPlaylistMode,
    onRequestProjection,
    audioOutputDevices = [],
    outputDeviceId = DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
    outputDeviceLabel = 'Saída padrão do sistema',
    isOutputUnavailable = false,
    unavailableOutputBehavior = 'blockAndWarn',
    fallbackOutputDeviceId = DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
    fallbackOutputDeviceLabel = 'Saída padrão alternativa',
    allowDirectOutputSwitchWhilePlaying = false,
    onOutputDeviceChange,
    onOutputWarning,
    outputWarningLabel = title,
    isFaderWheelEnabled,
    faderWheelSensitivity,
    faderMiddleClickAction,
    middleClickFadeSeconds = 5,
  },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const imageNextRef = useRef<HTMLImageElement | null>(null)
  const previewShellRef = useRef<HTMLDivElement | null>(null)
  const lastHandledPlayRequestRef = useRef(0)
  const lastHandledAutoProjectionRequestRef = useRef(0)
  const lastProjectionRequestSignatureRef = useRef<string | null>(null)
  const fadeFrameRef = useRef<number | null>(null)
  const rewindFrameRef = useRef<number | null>(null)
  const rewindStateRef = useRef<{ multiplier: number; lastTimestamp: number } | null>(null)
  const imageFadeCommitTimerRef = useRef<number | null>(null)
  const previewImageUrlRef = useRef<string | null>(null)
  const previewMediaKindRef = useRef<'image' | 'video' | null>(null)
  const fadeMenuRef = useRef<HTMLDivElement | null>(null)
  const repeatMenuRef = useRef<HTMLDivElement | null>(null)
  const projectionMenuRef = useRef<HTMLDivElement | null>(null)
  const outputMenuRef = useRef<HTMLDivElement | null>(null)
  const fadeDialogInputRef = useRef<HTMLInputElement | null>(null)
  const imageDurationDialogInputRef = useRef<HTMLInputElement | null>(null)
  const imageCurrentTimeRef = useRef(track.currentTime)
  const currentVolumeRef = useRef(track.volume)
  const lastAudibleVolumeRef = useRef(track.volume > 0.0001 ? track.volume : 0.8)
  const dropDepthRef = useRef(0)
  const stalledPlaybackTimerRef = useRef<number | null>(null)
  const [isDropTarget, setIsDropTarget] = useState(false)
  const [fadeSeconds, setFadeSeconds] = useState(DEFAULT_FADE_SECONDS)
  const [isFading, setIsFading] = useState(false)
  const [fadeTargetVolume, setFadeTargetVolume] = useState<number | null>(null)
  const [fadeMenuPosition, setFadeMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [repeatMenuPosition, setRepeatMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [projectionMenuPosition, setProjectionMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [outputMenuPosition, setOutputMenuPosition] = useState<{ x: number; y: number; align: 'left' | 'right' } | null>(null)
  const [projectionDisplays, setProjectionDisplays] = useState<
    Array<{
      id: number
      label: string
      isPrimary: boolean
      size: { width: number; height: number }
    }>
  >([])
  const [isFadeDialogOpen, setIsFadeDialogOpen] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isProjectionActive, setIsProjectionActive] = useState(false)
  const [isProjectionBlackout, setIsProjectionBlackout] = useState(false)
  const [isManualProjectionBlackout, setIsManualProjectionBlackout] = useState(false)
  const [activeProjectionDisplayId, setActiveProjectionDisplayId] = useState<number | null>(null)
  const [isLoadingProjectionDisplays, setIsLoadingProjectionDisplays] = useState(false)
  const [draftFadeSeconds, setDraftFadeSeconds] = useState(String(DEFAULT_FADE_SECONDS))
  const [fadeValidationMessage, setFadeValidationMessage] = useState('')
  const [isImageDurationDialogOpen, setIsImageDurationDialogOpen] = useState(false)
  const [draftImageDuration, setDraftImageDuration] = useState(String(DEFAULT_IMAGE_DISPLAY_SECONDS))
  const [imageDurationValidationMessage, setImageDurationValidationMessage] = useState('')
  const [previewShellSize, setPreviewShellSize] = useState({ width: 0, height: 0 })
  const [previewMediaSize, setPreviewMediaSize] = useState<{ width: number; height: number } | null>(null)
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(track.loadedItem?.objectUrl ?? null)
  const [previewNextImageUrl, setPreviewNextImageUrl] = useState<string | null>(null)
  const [isPreviewImageFading, setIsPreviewImageFading] = useState(false)
  const [showRepeatPlaylistHint, setShowRepeatPlaylistHint] = useState(false)
  const isLoadedImage = isImagePlaylistItem(track.loadedItem)
  const isImagePlayer = title === 'Image Player'
  const notifyTrackEnded = useEffectEvent(() => {
    onTrackEnded(track.trackId)
  })

  const notifyOutputWarning = useEffectEvent((message: string) => {
    onOutputWarning?.(track.trackId, message)
  })

  async function applyOutputDeviceForPlayback() {
    const video = videoRef.current as HTMLMediaElementWithSinkId | null
    const normalizedDeviceId = outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID

    if (!video || isLoadedImage) {
      return true
    }

    if (isOutputUnavailable) {
      if (unavailableOutputBehavior === 'blockAndWarn') {
        notifyOutputWarning(
          `${outputWarningLabel} não foi reproduzida porque a saída "${outputDeviceLabel}" está indisponível. Selecione outra saída ou altere essa opção nas configurações.`,
        )
        return false
      }

      notifyOutputWarning(
        `${outputWarningLabel} está configurada para "${outputDeviceLabel}", mas essa saída está indisponível. O áudio será reproduzido temporariamente na saída padrão.`,
      )
    }

    const targetDeviceId = isOutputUnavailable ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID : normalizedDeviceId
    const alternativeFallbackDeviceId = fallbackOutputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID

    if (typeof video.setSinkId !== 'function') {
      if (targetDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
        notifyOutputWarning('Este Chromium/Electron não permite escolher a saída deste vídeo. Usando a saída padrão do sistema.')
      }

      return true
    }

    try {
      await video.setSinkId(targetDeviceId)
      return true
    } catch {
      if (unavailableOutputBehavior === 'blockAndWarn' && targetDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
        notifyOutputWarning(`${outputWarningLabel} não foi reproduzida porque não foi possível usar a saída "${outputDeviceLabel}".`)
        return false
      }

      try {
        if (alternativeFallbackDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && alternativeFallbackDeviceId !== targetDeviceId) {
          await video.setSinkId(alternativeFallbackDeviceId)
          notifyOutputWarning(
            `${outputWarningLabel} usará temporariamente a saída alternativa configurada "${fallbackOutputDeviceLabel}" porque "${outputDeviceLabel}" não pôde ser acessada.`,
          )
          return true
        }

        await video.setSinkId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
        notifyOutputWarning(`${outputWarningLabel} usará temporariamente a saída padrão porque "${outputDeviceLabel}" não pôde ser acessada.`)
        return true
      } catch {
        notifyOutputWarning(`Não foi possível configurar a saída de áudio de ${outputWarningLabel}.`)
        return false
      }
    }
  }

  function cancelFadeAnimation() {
    if (fadeFrameRef.current !== null) {
      window.cancelAnimationFrame(fadeFrameRef.current)
      fadeFrameRef.current = null
    }

    setIsFading(false)
    setFadeTargetVolume(null)
  }

  function stopRewind() {
    if (rewindFrameRef.current !== null) {
      window.cancelAnimationFrame(rewindFrameRef.current)
      rewindFrameRef.current = null
    }

    rewindStateRef.current = null
  }

  function seekBySeconds(deltaSeconds: number) {
    if (track.loadedItem && isImagePlaylistItem(track.loadedItem)) {
      return
    }

    const video = videoRef.current

    if (!video) {
      return
    }

    const duration = track.duration || video.duration
    const maxTime = Number.isFinite(duration) && duration > 0 ? duration : Number.MAX_SAFE_INTEGER
    const nextTime = Math.min(maxTime, Math.max(0, video.currentTime + deltaSeconds))

    video.currentTime = nextTime
    setIsProjectionBlackout(false)
    onTrackChange(track.trackId, { currentTime: nextTime })
  }

  function tickRewind(timestamp: number) {
    const rewindState = rewindStateRef.current

    if (!rewindState) {
      return
    }

    const elapsedSeconds = Math.max(0, (timestamp - rewindState.lastTimestamp) / 1000)
    rewindState.lastTimestamp = timestamp
    seekBySeconds(-elapsedSeconds * rewindState.multiplier)

    const video = videoRef.current
    if (!video || video.currentTime <= 0) {
      stopRewind()
      return
    }

    rewindFrameRef.current = window.requestAnimationFrame(tickRewind)
  }

  function startRewind(multiplier: number) {
    const video = videoRef.current

    if (!track.loadedItem || isImagePlaylistItem(track.loadedItem) || !video) {
      return
    }

    stopRewind()

    if (track.playbackRate !== 1) {
      video.playbackRate = 1
      onTrackChange(track.trackId, { playbackRate: 1 })
    }

    seekBySeconds(-multiplier)
    rewindStateRef.current = {
      multiplier,
      lastTimestamp: performance.now(),
    }
    rewindFrameRef.current = window.requestAnimationFrame(tickRewind)
  }

  useEffect(() => {
    const video = videoRef.current
    const nextVolume = Math.min(1, Math.max(0, track.volume))

    currentVolumeRef.current = nextVolume
    if (nextVolume > 0.0001 && fadeFrameRef.current === null) {
      lastAudibleVolumeRef.current = nextVolume
    }

    if (!video) {
      return
    }

    video.volume = getFaderOutputVolume(nextVolume, outputGain)
  }, [outputGain, track.volume])

  useEffect(() => {
    return () => {
      cancelFadeAnimation()
      stopRewind()
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current

    if (!video) {
      return
    }

    video.playbackRate = track.playbackRate
  }, [track.loadedItem, track.playbackRate])

  useEffect(() => {
    const video = videoRef.current

    if (!video) {
      return
    }

    video.loop = track.repeatEnabled
  }, [track.repeatEnabled])

  useEffect(() => {
    if (!fadeMenuPosition) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (fadeMenuRef.current?.contains(event.target as Node)) {
        return
      }

      setFadeMenuPosition(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setFadeMenuPosition(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [fadeMenuPosition])

  useEffect(() => {
    if (!repeatMenuPosition) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (repeatMenuRef.current?.contains(event.target as Node)) {
        return
      }

      setRepeatMenuPosition(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setRepeatMenuPosition(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [repeatMenuPosition])

  useEffect(() => {
    if (!projectionMenuPosition) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (projectionMenuRef.current?.contains(event.target as Node)) {
        return
      }

      setProjectionMenuPosition(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProjectionMenuPosition(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [projectionMenuPosition])

  useEffect(() => {
    if (!outputMenuPosition) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (outputMenuRef.current?.contains(event.target as Node)) {
        return
      }

      setOutputMenuPosition(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOutputMenuPosition(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [outputMenuPosition])

  useEffect(() => {
    if (!isFadeDialogOpen) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      fadeDialogInputRef.current?.focus()
      fadeDialogInputRef.current?.select()
    }, 10)

    return () => {
      window.clearTimeout(focusTimer)
    }
  }, [isFadeDialogOpen])

  useEffect(() => {
    if (!isImageDurationDialogOpen) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      imageDurationDialogInputRef.current?.focus()
      imageDurationDialogInputRef.current?.select()
    }, 10)

    return () => {
      window.clearTimeout(focusTimer)
    }
  }, [isImageDurationDialogOpen])

  useEffect(() => {
    if (!isFadeDialogOpen) {
      return
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsFadeDialogOpen(false)
        setFadeValidationMessage('')
        setDraftFadeSeconds(String(fadeSeconds))
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isFadeDialogOpen, fadeSeconds])

  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(document.fullscreenElement === previewShellRef.current)
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [])

  useEffect(() => {
    if (!previewShellRef.current) {
      return
    }

    function syncPreviewShellSize() {
      const previewShell = previewShellRef.current

      if (!previewShell) {
        return
      }

      const rect = previewShell.getBoundingClientRect()
      const nextWidth = Math.max(0, rect.width)
      const nextHeight = Math.max(0, rect.height)

      setPreviewShellSize((current) =>
        Math.abs(current.width - nextWidth) < 0.5 && Math.abs(current.height - nextHeight) < 0.5
          ? current
          : { width: nextWidth, height: nextHeight },
      )
    }

    syncPreviewShellSize()
    const observer = new ResizeObserver(() => {
      syncPreviewShellSize()
    })
    observer.observe(previewShellRef.current)

    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    setPreviewMediaSize(null)
  }, [track.loadedItem?.objectUrl, isLoadedImage])

  useEffect(() => {
    return () => {
      if (imageFadeCommitTimerRef.current !== null) {
        window.clearTimeout(imageFadeCommitTimerRef.current)
        imageFadeCommitTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const nextSourceUrl = isLoadedImage ? track.loadedItem?.objectUrl ?? null : null
    const previousMediaKind = previewMediaKindRef.current
    const previousSourceUrl = previewImageUrlRef.current

    if (!nextSourceUrl) {
      if (imageFadeCommitTimerRef.current !== null) {
        window.clearTimeout(imageFadeCommitTimerRef.current)
        imageFadeCommitTimerRef.current = null
      }

      previewMediaKindRef.current = isLoadedImage ? 'image' : 'video'
      previewImageUrlRef.current = null
      setPreviewImageUrl(null)
      setPreviewNextImageUrl(null)
      setIsPreviewImageFading(false)
      return
    }

    const shouldFade =
      track.imageTransition === 'fade' &&
      previousMediaKind === 'image' &&
      Boolean(previousSourceUrl) &&
      previousSourceUrl !== nextSourceUrl

    previewMediaKindRef.current = 'image'

    if (shouldFade) {
      if (imageFadeCommitTimerRef.current !== null) {
        window.clearTimeout(imageFadeCommitTimerRef.current)
        imageFadeCommitTimerRef.current = null
      }

      setPreviewImageUrl(previousSourceUrl)
      setPreviewNextImageUrl(nextSourceUrl)
      setIsPreviewImageFading(false)
      return
    }

    previewImageUrlRef.current = nextSourceUrl
    setPreviewImageUrl(nextSourceUrl)
    setPreviewNextImageUrl(null)
    setIsPreviewImageFading(false)
  }, [isLoadedImage, track.imageTransition, track.loadedItem?.objectUrl])

  useEffect(() => {
    function syncMediaSize() {
      if (isLoadedImage) {
        const image = imageNextRef.current && !imageNextRef.current.classList.contains('is-hidden') ? imageNextRef.current : imageRef.current

        if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
          return
        }

        setPreviewMediaSize((current) =>
          current && current.width === image.naturalWidth && current.height === image.naturalHeight
            ? current
            : { width: image.naturalWidth, height: image.naturalHeight },
        )
        return
      }

      const video = videoRef.current

      if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return
      }

      setPreviewMediaSize((current) =>
        current && current.width === video.videoWidth && current.height === video.videoHeight
          ? current
          : { width: video.videoWidth, height: video.videoHeight },
      )
    }

    if (isLoadedImage) {
      const image = imageRef.current
      const nextImage = imageNextRef.current

      if (!image && !nextImage) {
        return
      }

      if (nextImage?.complete) {
        syncMediaSize()
      } else if (image?.complete) {
        syncMediaSize()
      }

      image?.addEventListener('load', syncMediaSize)
      nextImage?.addEventListener('load', syncMediaSize)
      return () => {
        image?.removeEventListener('load', syncMediaSize)
        nextImage?.removeEventListener('load', syncMediaSize)
      }
    }

    const video = videoRef.current

    if (!video) {
      return
    }

    syncMediaSize()
    video.addEventListener('loadedmetadata', syncMediaSize)
    return () => {
      video.removeEventListener('loadedmetadata', syncMediaSize)
    }
  }, [track.loadedItem?.objectUrl, isLoadedImage])

  const handlePreviewNextImageLoad = useCallback(() => {
    if (!previewNextImageUrl) {
      return
    }

    setIsPreviewImageFading(true)

    if (imageFadeCommitTimerRef.current !== null) {
      window.clearTimeout(imageFadeCommitTimerRef.current)
    }

    imageFadeCommitTimerRef.current = window.setTimeout(() => {
      previewImageUrlRef.current = previewNextImageUrl
      setPreviewImageUrl(previewNextImageUrl)
      setPreviewNextImageUrl(null)
      setIsPreviewImageFading(false)
      imageFadeCommitTimerRef.current = null
    }, IMAGE_FADE_TRANSITION_MS)
  }, [previewNextImageUrl])

  useEffect(() => {
    return () => {
      void window.playerDesktop.closeProjection()
    }
  }, [])

  useEffect(() => {
    let isCancelled = false

    async function loadProjectionDisplays() {
      try {
        const displays = await window.playerDesktop.getProjectionDisplays()

        if (!isCancelled) {
          setProjectionDisplays(displays)
        }
      } catch {
        if (!isCancelled) {
          setProjectionDisplays([])
        }
      }
    }

    void loadProjectionDisplays()

    return () => {
      isCancelled = true
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current

    if (!video) {
      return
    }

    stopRewind()
    const media = video

    function syncTime() {
      onTrackChange(track.trackId, { currentTime: media.currentTime })
    }

    function syncMetadata() {
      onTrackChange(track.trackId, {
        duration: Number.isFinite(media.duration) ? media.duration : 0,
        currentTime: media.currentTime,
      })
    }

    function syncPlay() {
      setIsProjectionBlackout(false)
      onTrackChange(track.trackId, {
        isPlaying: true,
        isPaused: false,
        error: null,
      })
    }

    function syncPause() {
      onTrackChange(track.trackId, {
        isPlaying: false,
        isPaused: media.currentTime > 0 && media.currentTime < (media.duration || Number.MAX_SAFE_INTEGER),
      })
    }

    function syncEnd() {
      setIsProjectionBlackout(true)
      media.currentTime = 0
      onTrackChange(track.trackId, {
        isPlaying: false,
        isPaused: false,
        currentTime: 0,
      })
      notifyTrackEnded()
    }

    function syncError() {
      onTrackChange(track.trackId, {
        isPlaying: false,
        isPaused: false,
        error: getVideoPlaybackErrorMessage(media, 'Não foi possível reproduzir este vídeo.'),
      })
    }

    media.addEventListener('timeupdate', syncTime)
    media.addEventListener('loadedmetadata', syncMetadata)
    media.addEventListener('play', syncPlay)
    media.addEventListener('pause', syncPause)
    media.addEventListener('ended', syncEnd)
    media.addEventListener('error', syncError)

    return () => {
      if (stalledPlaybackTimerRef.current !== null) {
        window.clearTimeout(stalledPlaybackTimerRef.current)
        stalledPlaybackTimerRef.current = null
      }
      media.pause()
      media.removeEventListener('timeupdate', syncTime)
      media.removeEventListener('loadedmetadata', syncMetadata)
      media.removeEventListener('play', syncPlay)
      media.removeEventListener('pause', syncPause)
      media.removeEventListener('ended', syncEnd)
      media.removeEventListener('error', syncError)
    }
  }, [onTrackChange, track.trackId])

  useEffect(() => {
    const video = videoRef.current
    const loadedItem = track.loadedItem
    const initialCurrentTime = Math.max(0, track.currentTime)
    let isCancelled = false

    if (!video) {
      return
    }

    const media = video

    if (loadedItem && isImagePlaylistItem(loadedItem)) {
      media.pause()
      media.removeAttribute('src')
      media.load()
      onTrackChange(track.trackId, {
        isPlaying: false,
        isPaused: false,
        currentTime: 0,
        duration: 0,
        error: null,
      })
      setIsProjectionBlackout(false)
      return
    }

    media.pause()
    media.currentTime = 0
    onTrackChange(track.trackId, {
      isPlaying: false,
      isPaused: false,
      currentTime: initialCurrentTime,
      error: null,
    })
    setIsProjectionBlackout(false)

    if (!loadedItem) {
      media.removeAttribute('src')
      media.load()
      return
    }

    const item = loadedItem

    async function loadVideoSource() {
      const nextSource = item.objectUrl

      if (isCancelled) {
        return
      }

      media.addEventListener(
        'loadedmetadata',
        () => {
          if (initialCurrentTime > 0 && Number.isFinite(media.duration)) {
            media.currentTime = Math.min(initialCurrentTime, media.duration)
          }
        },
        { once: true },
      )
      media.src = nextSource
      media.load()
    }

    void loadVideoSource().catch(() => {
      if (!isCancelled) {
        onTrackChange(track.trackId, {
          isPlaying: false,
          isPaused: false,
          error: 'Não foi possível carregar o arquivo de vídeo.',
        })
      }
    })

    return () => {
      isCancelled = true
    }
  }, [onTrackChange, track.loadVersion, track.loadedItem, track.trackId])

  useEffect(() => {
    const video = videoRef.current as HTMLMediaElementWithSinkId | null

    if (!video || isLoadedImage || isOutputUnavailable || typeof video.setSinkId !== 'function') {
      return
    }

    if (track.isPlaying && !allowDirectOutputSwitchWhilePlaying) {
      return
    }

    const applySelectedOutput = async () => {
      try {
        await video.setSinkId(outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
        return
      } catch {
        if (track.isPlaying && allowDirectOutputSwitchWhilePlaying) {
          await new Promise((resolve) => window.setTimeout(resolve, 140))
          await video.setSinkId(outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
          return
        }

        throw new Error('sink-switch-failed')
      }
    }

    void applySelectedOutput().catch(async () => {
      if (
        (outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID) === DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
        fallbackOutputDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID
      ) {
        try {
          await video.setSinkId(fallbackOutputDeviceId)
          notifyOutputWarning(
            `A saída padrão do sistema falhou em ${outputWarningLabel}. A saída padrão alternativa "${fallbackOutputDeviceLabel}" foi aplicada.`,
          )
          return
        } catch {
          // Fall through to the generic warning below.
        }
      }

      notifyOutputWarning(`Não foi possível aplicar a saída "${outputDeviceLabel}" em ${outputWarningLabel}.`)
    })
  }, [
    allowDirectOutputSwitchWhilePlaying,
    fallbackOutputDeviceId,
    fallbackOutputDeviceLabel,
    isLoadedImage,
    isOutputUnavailable,
    notifyOutputWarning,
    outputDeviceId,
    outputDeviceLabel,
    outputWarningLabel,
    track.isPlaying,
  ])

  const handlePlay = useCallback(async () => {
    const video = videoRef.current

    if (!track.loadedItem) {
      return false
    }

    if (isImagePlaylistItem(track.loadedItem)) {
      setIsProjectionBlackout(false)
      onTrackChange(track.trackId, {
        isPlaying: true,
        isPaused: false,
        currentTime: 0,
        duration: track.duration > 0 ? track.duration : track.imageDisplayDuration,
        error: null,
      })
      return true
    }

    if (!video) {
      return false
    }

    try {
      setIsProjectionBlackout(false)
      onTrackChange(track.trackId, { error: null })
      if (video.readyState === HTMLMediaElement.HAVE_NOTHING) {
        video.load()
      }
      const canUseOutput = await applyOutputDeviceForPlayback()

      if (!canUseOutput) {
        onTrackChange(track.trackId, {
          isPlaying: false,
          isPaused: false,
        })
        return false
      }

      await waitForVideoReady(video)
      const timeBeforePlay = video.currentTime
      await video.play()
      if (stalledPlaybackTimerRef.current !== null) {
        window.clearTimeout(stalledPlaybackTimerRef.current)
      }
      stalledPlaybackTimerRef.current = window.setTimeout(() => {
        if (!video.paused && !video.ended && Math.abs(video.currentTime - timeBeforePlay) < 0.05) {
          onTrackChange(track.trackId, {
            isPlaying: false,
            isPaused: false,
            error: 'O player iniciou, mas os frames do vídeo não avançaram. Este arquivo pode usar um codec que o Electron não consegue reproduzir.',
          })
        }
        stalledPlaybackTimerRef.current = null
      }, 1400)
      return true
    } catch (error) {
      const message =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'O navegador bloqueou a reprodução automática. Clique em Tocar novamente.'
          : error instanceof DOMException && error.name === 'NotSupportedError'
            ? 'Este vídeo não parece compatível com a reprodução do navegador.'
            : getVideoPlaybackErrorMessage(video)

      onTrackChange(track.trackId, {
        isPlaying: false,
        isPaused: false,
        error: message,
      })
      return false
    }
  }, [isLoadedImage, isOutputUnavailable, onTrackChange, outputDeviceId, outputDeviceLabel, outputWarningLabel, track.duration, track.imageDisplayDuration, track.loadedItem, track.trackId, unavailableOutputBehavior])

  useEffect(() => {
    if (playRequestToken <= lastHandledPlayRequestRef.current) {
      return
    }

    lastHandledPlayRequestRef.current = playRequestToken
    void handlePlay()
  }, [handlePlay, playRequestToken])

  useEffect(() => {
    if (!isLoadedImage || !track.isPlaying) {
      return
    }

    const displaySeconds = track.duration > 0 ? track.duration : track.imageDisplayDuration
    const timer = window.setTimeout(() => {
      notifyTrackEnded()
    }, displaySeconds * 1000)

    return () => window.clearTimeout(timer)
  }, [isLoadedImage, track.isPlaying, track.duration, track.imageDisplayDuration, track.loadedItem?.objectUrl])

  useEffect(() => {
    imageCurrentTimeRef.current = track.currentTime
  }, [track.currentTime])

  useEffect(() => {
    if (!isImagePlayer || track.repeatEnabled) {
      setShowRepeatPlaylistHint(false)
    }
  }, [isImagePlayer, track.repeatEnabled])

  useEffect(() => {
    if (!isLoadedImage || !track.isPlaying || track.duration <= 0) {
      return
    }

    const tickMs = 100
    const interval = window.setInterval(() => {
      const nextCurrentTime = Math.min(track.duration, imageCurrentTimeRef.current + tickMs / 1000)
      imageCurrentTimeRef.current = nextCurrentTime
      onTrackChange(track.trackId, { currentTime: nextCurrentTime })
    }, tickMs)

    return () => window.clearInterval(interval)
  }, [isLoadedImage, track.isPlaying, track.duration, track.trackId, onTrackChange])

  const handleStop = useCallback(() => {
    if (track.loadedItem && isImagePlaylistItem(track.loadedItem)) {
      setIsProjectionBlackout(false)
      onTrackChange(track.trackId, {
        endAction: 'none',
        isPlaying: false,
        isPaused: false,
        currentTime: 0,
      })
      return
    }

    const video = videoRef.current

    if (!video) {
      return
    }

    video.pause()
    video.currentTime = 0
    setIsProjectionBlackout(false)
    onTrackChange(track.trackId, {
      isPlaying: false,
      isPaused: false,
      currentTime: 0,
    })
  }, [onTrackChange, track.loadedItem, track.trackId])

  useImperativeHandle(
    ref,
    () => ({
      playNow() {
        return handlePlay()
      },
      stopNow() {
        handleStop()
      },
      pauseNow() {
        if (track.loadedItem && isImagePlaylistItem(track.loadedItem)) {
          handleStop()
          return
        }

        videoRef.current?.pause()
      },
      togglePlayPauseNow() {
        return track.isPlaying ? Promise.resolve(videoRef.current?.pause()) : handlePlay()
      },
      restartNow() {
        if (track.loadedItem && isImagePlaylistItem(track.loadedItem)) {
          handleStop()
          return handlePlay()
        }

        const video = videoRef.current
        if (video) {
          video.currentTime = 0
        }

        onTrackChange(track.trackId, { currentTime: 0 })
        return handlePlay()
      },
      setVolumeNow(volume: number) {
        const video = videoRef.current
        const nextVolume = Math.min(1, Math.max(0, volume))

        currentVolumeRef.current = nextVolume
        if (nextVolume > 0.0001) {
          lastAudibleVolumeRef.current = nextVolume
        }

        if (!video) {
          return
        }

        video.volume = getFaderOutputVolume(nextVolume, outputGain)
      },
      toggleFadeNow() {
        handleFadeToggle()
      },
      isProjectionActiveNow() {
        return isProjectionActive
      },
      closeProjectionNow() {
        return handleCloseProjection()
      },
      clearProjectionStateNow() {
        setIsProjectionActive(false)
        setActiveProjectionDisplayId(null)
      },
    }),
    [
      handlePlay,
      handleStop,
      handleCloseProjection,
      onTrackChange,
      track.isPlaying,
      track.loadedItem,
      track.trackId,
      outputGain,
      isProjectionActive,
      setIsProjectionActive,
      setActiveProjectionDisplayId,
    ],
  )

  function handleTogglePlayPause() {
    if (track.loadedItem && isImagePlaylistItem(track.loadedItem)) {
      if (track.isPlaying) {
        handleStop()
        return
      }

      void handlePlay()
      return
    }

    if (track.isPlaying) {
      videoRef.current?.pause()
      return
    }

    void handlePlay()
  }

  function handleSeek(progress: number) {
    if (track.loadedItem && isImagePlaylistItem(track.loadedItem)) {
      return
    }

    const video = videoRef.current

    if (!video) {
      return
    }

    const duration = track.duration || video.duration

    if (!Number.isFinite(duration) || duration <= 0) {
      return
    }

    video.currentTime = duration * progress
    setIsProjectionBlackout(false)
    onTrackChange(track.trackId, { currentTime: video.currentTime })
  }

  function handleProgressChange(event: ChangeEvent<HTMLInputElement>) {
    handleSeek(Number(event.target.value) / 1000)
  }

  function handleSetPlaybackRate(nextPlaybackRate: PlaybackRate) {
    const resolvedPlaybackRate: PlaybackRate = track.playbackRate === nextPlaybackRate ? 1 : nextPlaybackRate
    const video = videoRef.current

    if (video) {
      video.playbackRate = resolvedPlaybackRate
    }

    onTrackChange(track.trackId, { playbackRate: resolvedPlaybackRate })
  }

  function handleVolumeChange(event: ChangeEvent<HTMLInputElement>) {
    cancelFadeAnimation()
    const nextVolume = Number(event.target.value) / 1000

    currentVolumeRef.current = nextVolume
    if (nextVolume > 0.0001) {
      lastAudibleVolumeRef.current = nextVolume
    }

    onTrackChange(track.trackId, { volume: nextVolume })
  }

  function handleVolumeWheel(event: ReactWheelEvent<HTMLInputElement>) {
    if (!isFaderWheelEnabled) {
      return
    }

    event.preventDefault()
    cancelFadeAnimation()

    const nextVolume = getNextFaderWheelValue({
      currentValue: currentVolumeRef.current,
      step: getFaderWheelStep(faderWheelSensitivity, { isFineAdjustment: event.shiftKey }),
      deltaY: event.deltaY,
      deltaX: event.deltaX,
    })

    currentVolumeRef.current = nextVolume
    if (nextVolume > 0.0001) {
      lastAudibleVolumeRef.current = nextVolume
    }

    onTrackChange(track.trackId, { volume: nextVolume })
  }

  function handleVolumeMiddleMouseDown(event: ReactMouseEvent<HTMLInputElement>) {
    if (event.button !== 1) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    if (faderMiddleClickAction === 'mute') {
      handleToggleMute()
      return
    }

    if (faderMiddleClickAction === 'fade') {
      handleFadeToggle(middleClickFadeSeconds)
    }
  }

  function handleToggleMute() {
    cancelFadeAnimation()
    const currentVolume = Math.min(1, Math.max(0, track.volume))

    if (currentVolume > 0.0001) {
      lastAudibleVolumeRef.current = currentVolume
      currentVolumeRef.current = 0
      onTrackChange(track.trackId, { volume: 0 })
      return
    }

    const restoredVolume = Math.min(1, Math.max(0.05, lastAudibleVolumeRef.current || 0.8))
    currentVolumeRef.current = restoredVolume
    lastAudibleVolumeRef.current = restoredVolume
    onTrackChange(track.trackId, { volume: restoredVolume })
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    dropDepthRef.current = 0
    setIsDropTarget(false)
    const itemId = event.dataTransfer.getData('text/plain')

    if (itemId) {
      onAssignItem(track.trackId, itemId, false)
    }
  }

  function handleFadeContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    setFadeMenuPosition({ x: event.clientX, y: event.clientY })
  }

  function getClampedMenuPosition(x: number, y: number, menuWidth: number, menuHeight: number) {
    const viewportPadding = 12
    const maxX = Math.max(viewportPadding, window.innerWidth - menuWidth - viewportPadding)
    const maxY = Math.max(viewportPadding, window.innerHeight - menuHeight - viewportPadding)

    return {
      x: Math.min(Math.max(viewportPadding, Math.round(x)), maxX),
      y: Math.min(Math.max(viewportPadding, Math.round(y)), maxY),
    }
  }

  function openRepeatMenuAtPosition(x: number, y: number) {
    const estimatedMenuWidth = allowPlaylistMode ? 228 : 206
    const estimatedMenuHeight = isImagePlayer ? 44 : allowPlaylistMode ? 176 : 136

    setRepeatMenuPosition(getClampedMenuPosition(x, y, estimatedMenuWidth, estimatedMenuHeight))
  }

  function handleRepeatContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    openRepeatMenuAtPosition(event.clientX, event.clientY)
  }

  function handleRepeatMenuClick(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    openRepeatMenuAtPosition(event.clientX, event.clientY)
  }

  function handleSelectPlaybackMode(mode: TrackPlaybackMode) {
    setRepeatMenuPosition(null)
    onSetPlaybackMode(track.trackId, mode)
  }

  function handleOpenFadeDialog() {
    setFadeMenuPosition(null)
    setDraftFadeSeconds(String(fadeSeconds))
    setFadeValidationMessage('')
    setIsFadeDialogOpen(true)
  }

  function handleQuickFade(durationSeconds: number) {
    setFadeMenuPosition(null)
    handleFadeToggle(durationSeconds)
  }

  function closeFadeDialog() {
    setIsFadeDialogOpen(false)
    setFadeValidationMessage('')
    setDraftFadeSeconds(String(fadeSeconds))
  }

  function submitFadeSeconds() {
    const nextSeconds = Number.parseInt(draftFadeSeconds.trim(), 10)

    if (Number.isNaN(nextSeconds)) {
      setFadeValidationMessage('Digite um valor inteiro em segundos.')
      return
    }

    if (nextSeconds < MIN_FADE_SECONDS || nextSeconds > MAX_FADE_SECONDS) {
      setFadeValidationMessage(`Escolha um valor entre ${MIN_FADE_SECONDS}s e ${MAX_FADE_SECONDS}s.`)
      return
    }

    setFadeSeconds(nextSeconds)
    setIsFadeDialogOpen(false)
    setFadeValidationMessage('')
  }

  function handleFadeDialogKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitFadeSeconds()
    }
  }

  function openImageDurationDialog() {
    setRepeatMenuPosition(null)
    setDraftImageDuration(String(track.imageDisplayDuration))
    setImageDurationValidationMessage('')
    setIsImageDurationDialogOpen(true)
  }

  function closeImageDurationDialog() {
    setIsImageDurationDialogOpen(false)
    setImageDurationValidationMessage('')
    setDraftImageDuration(String(track.imageDisplayDuration))
  }

  function submitImageDuration() {
    const nextSeconds = Number.parseInt(draftImageDuration.trim(), 10)

    if (Number.isNaN(nextSeconds)) {
      setImageDurationValidationMessage('Digite um valor inteiro em segundos.')
      return
    }

    if (nextSeconds < MIN_IMAGE_DISPLAY_SECONDS || nextSeconds > MAX_IMAGE_DISPLAY_SECONDS) {
      setImageDurationValidationMessage(`Escolha um valor entre ${MIN_IMAGE_DISPLAY_SECONDS}s e ${MAX_IMAGE_DISPLAY_SECONDS}s.`)
      return
    }

    onTrackChange(track.trackId, { imageDisplayDuration: nextSeconds })
    setIsImageDurationDialogOpen(false)
    setImageDurationValidationMessage('')
  }

  function handleImageDurationDialogKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitImageDuration()
    }
  }

  function handleFadeToggle(durationSeconds = fadeSeconds) {
    const activeFadeTargetVolume = fadeTargetVolume
    const shouldReverseCurrentFade = isFading && activeFadeTargetVolume !== null

    cancelFadeAnimation()

    const startVolume = Math.min(1, Math.max(0, currentVolumeRef.current))
    if (startVolume > 0.0001 && !shouldReverseCurrentFade) {
      lastAudibleVolumeRef.current = startVolume
    }

    const restoreVolume = Math.min(1, Math.max(0.05, lastAudibleVolumeRef.current || 0.8))
    const targetVolume = shouldReverseCurrentFade
      ? activeFadeTargetVolume <= 0.0001 ? restoreVolume : 0
      : startVolume <= 0.0001 ? restoreVolume : 0
    const startedAt = performance.now()
    setFadeTargetVolume(targetVolume)
    setIsFading(true)

    function tick(now: number) {
      const elapsed = now - startedAt
      const progress = Math.min(1, elapsed / (durationSeconds * 1000))
      const easedProgress = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2
      const nextVolume = startVolume + (targetVolume - startVolume) * easedProgress
      const video = videoRef.current

      currentVolumeRef.current = nextVolume
      if (video) {
        video.volume = getFaderOutputVolume(nextVolume, outputGain)
      }
      onTrackChange(track.trackId, { volume: nextVolume })

      if (progress < 1) {
        fadeFrameRef.current = window.requestAnimationFrame(tick)
        return
      }

      fadeFrameRef.current = null
      currentVolumeRef.current = targetVolume
      if (video) {
        video.volume = getFaderOutputVolume(targetVolume, outputGain)
      }
      onTrackChange(track.trackId, { volume: targetVolume })
      setFadeTargetVolume(null)
      setIsFading(false)
    }

    fadeFrameRef.current = window.requestAnimationFrame(tick)
  }

  async function handleToggleFullscreen() {
    const previewShell = previewShellRef.current

    if (!previewShell || !track.loadedItem) {
      return
    }

    if (!document.fullscreenEnabled) {
      onTrackChange(track.trackId, {
        error: 'Tela cheia não está disponível neste ambiente.',
      })
      return
    }

    try {
      if (document.fullscreenElement === previewShell) {
        await document.exitFullscreen()
        return
      }

      await previewShell.requestFullscreen({ navigationUI: 'hide' })
    } catch (error) {
      console.error('Erro ao alternar tela cheia:', error)
      onTrackChange(track.trackId, {
        error: `Não foi possível abrir ${isImagePlayer ? 'a imagem' : 'o vídeo'} em tela cheia.`,
      })
    }
  }

  function buildProjectionRequest(options?: { forcePlaying?: boolean }) {
    const loadedItem = track.loadedItem
    const video = videoRef.current

    if (!loadedItem) {
      return null
    }

    const currentTime = video?.currentTime ?? track.currentTime
    const isVideoElementPlaying = Boolean(video && !video.paused && !video.ended)
    const isImage = isImagePlaylistItem(loadedItem)
    const brightness = clampPreviewVisualAdjustment(track.previewBrightness ?? 1)
    const contrast = clampPreviewVisualAdjustment(track.previewContrast ?? 1)
    const cropPresentation = getPreviewCropPresentation(track)
    const rotation = normalizePreviewRotation(track.previewRotation ?? 0)
    const mediaKind: 'image' | 'video' = isImage ? 'image' : 'video'
    const isPlaybackActive = isImage || Boolean(options?.forcePlaying) || track.isPlaying || isVideoElementPlaying
    const shouldBlackoutProjection =
      isManualProjectionBlackout || (!isImage && (isProjectionBlackout || (!isPlaybackActive && !track.isPaused && currentTime <= 0.05)))

    return {
      filePath: loadedItem.filePath ?? null,
      objectUrl: loadedItem.objectUrl,
      name: loadedItem.name,
      mediaKind,
      currentTime: isImage ? 0 : currentTime,
      isPlaying: isPlaybackActive,
      playbackRate: track.playbackRate,
      brightness,
      contrast,
      cropEnabled: cropPresentation.isActive,
      cropX: cropPresentation.centerX,
      cropY: cropPresentation.centerY,
      cropTop: clampPreviewCropAxis(track.previewCropTop ?? 0),
      cropRight: clampPreviewCropAxis(track.previewCropRight ?? 0),
      cropBottom: clampPreviewCropAxis(track.previewCropBottom ?? 0),
      cropLeft: clampPreviewCropAxis(track.previewCropLeft ?? 0),
      rotation,
      textEnabled: track.previewTextEnabled,
      text: track.previewText,
      textX: track.previewTextX ?? 50,
      textY: track.previewTextY ?? 50,
      textWidth: track.previewTextWidth ?? 24,
      textHeight: track.previewTextHeight ?? 10,
      textFont: track.previewTextFont ?? 'Poppins',
      textFontSize: track.previewTextFontSize ?? 32,
      textAlign: track.previewTextAlign ?? 'left',
      textBold: track.previewTextBold,
      textItalic: track.previewTextItalic,
      textUnderline: track.previewTextUnderline,
      textColor: track.previewTextColor ?? '#ffffff',
      textBackgroundColor: track.previewTextBackgroundColor ?? '#000000',
      textOpacity: track.previewTextOpacity ?? 0.72,
      muted: true,
      volume: 0,
      isBlackout: shouldBlackoutProjection,
      isEnded: isProjectionBlackout,
      imageTransition: isImage ? track.imageTransition : 'none',
    }
  }

  async function handleProjectionResult(result: Awaited<ReturnType<typeof window.playerDesktop.syncProjection>>) {
    if (result.status === 'active') {
      setIsProjectionActive(true)
      setActiveProjectionDisplayId(result.displayId)
      return
    }

    setIsProjectionActive(false)
    setActiveProjectionDisplayId(null)
    lastProjectionRequestSignatureRef.current = null

    if (result.status === 'error') {
      onTrackChange(track.trackId, { error: result.message })
    }
  }

  async function handleProjectionButtonClick(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()

    if (isProjectionActive) {
      await handleCloseProjection()
      return
    }

    if (!track.loadedItem) {
      return
    }

    if (projectionMenuPosition) {
      setProjectionMenuPosition(null)
      return
    }

    setIsLoadingProjectionDisplays(true)
    const fallbackBounds = event.currentTarget.getBoundingClientRect()
    const anchorX = event.clientX > 0 ? event.clientX : fallbackBounds.right
    const anchorY = event.clientY > 0 ? event.clientY : fallbackBounds.bottom + 8
    setProjectionMenuPosition(getClampedMenuPosition(anchorX, anchorY, 268, 220))

    try {
      const displays = await window.playerDesktop.getProjectionDisplays()
      setProjectionDisplays(displays)
      const secondaryDisplays = displays.filter((display) => !display.isPrimary)

      if (secondaryDisplays.length === 1) {
        setProjectionMenuPosition(null)
        await handleOpenProjection(secondaryDisplays[0].id)
        return
      }
    } catch {
      setProjectionDisplays([])
      onTrackChange(track.trackId, { error: 'Não foi possível listar as telas disponíveis para projeção.' })
    } finally {
      setIsLoadingProjectionDisplays(false)
    }
  }

  async function requestProjectionPermission(): Promise<boolean> {
    if (isProjectionActive || !onRequestProjection) {
      return true
    }

    return onRequestProjection()
  }

  async function handleOpenProjection(displayId: number, options?: { ensurePlayback?: boolean }) {
    try {
      const allowed = await requestProjectionPermission()

      if (!allowed) {
        return
      }

      if (options?.ensurePlayback) {
        const didPlay = await handlePlay()

        if (!didPlay) {
          return
        }
      }

      const displays = await window.playerDesktop.getProjectionDisplays()
      setProjectionDisplays(displays)
      const request = buildProjectionRequest(options?.ensurePlayback ? { forcePlaying: true } : undefined)

      if (!request) {
        return
      }

      setProjectionMenuPosition(null)
      const result = await window.playerDesktop.openProjection(displayId, request)
      await handleProjectionResult(result)
    } catch {
      onTrackChange(track.trackId, { error: 'Não foi possível enviar o vídeo para o projetor.' })
    }
  }

  async function handleCloseProjection() {
    setProjectionMenuPosition(null)

    try {
      await window.playerDesktop.syncProjection(null)
      lastProjectionRequestSignatureRef.current = null
      setIsProjectionActive(false)
      setActiveProjectionDisplayId(null)
    } catch {
      onTrackChange(track.trackId, { error: 'Não foi possível encerrar a projeção atual.' })
    }
  }

  useEffect(() => {
    if (!isProjectionActive) {
      lastProjectionRequestSignatureRef.current = null
      return
    }

    const request = buildProjectionRequest()
    const requestSignature = getProjectionRequestSignature(request)

    if (!request) {
      const syncTimer = window.setTimeout(() => {
        void window.playerDesktop.syncProjection(null).then(handleProjectionResult)
      }, 80)

      return () => {
        window.clearTimeout(syncTimer)
      }
    }

    if (lastProjectionRequestSignatureRef.current === requestSignature) {
      return
    }

    const syncTimer = window.setTimeout(() => {
      lastProjectionRequestSignatureRef.current = requestSignature
      void window.playerDesktop.syncProjection(request).then(handleProjectionResult)
    }, 80)

    return () => {
      window.clearTimeout(syncTimer)
    }
  }, [
    isProjectionActive,
    isProjectionBlackout,
    isManualProjectionBlackout,
    track.currentTime,
    track.isPlaying,
    track.loadedItem,
    track.playbackRate,
    track.previewBrightness,
    track.previewContrast,
    track.previewCropEnabled,
    track.previewCropX,
    track.previewCropY,
    track.previewCropTop,
    track.previewCropRight,
    track.previewCropBottom,
    track.previewCropLeft,
    track.previewRotation,
    track.previewTextEnabled,
    track.previewText,
    track.previewTextX,
    track.previewTextY,
    track.previewTextWidth,
    track.previewTextHeight,
    track.previewTextFont,
    track.previewTextFontSize,
    track.previewTextAlign,
    track.previewTextBold,
    track.previewTextItalic,
    track.previewTextUnderline,
    track.previewTextColor,
    track.previewTextBackgroundColor,
    track.previewTextOpacity,
  ])

  useEffect(() => {
    if (autoProjectionRequest.token <= lastHandledAutoProjectionRequestRef.current || !track.loadedItem) {
      return
    }

    lastHandledAutoProjectionRequestRef.current = autoProjectionRequest.token
    if (typeof autoProjectionRequest.displayId !== 'number') {
      return
    }

    setIsProjectionActive(true)
    setActiveProjectionDisplayId(autoProjectionRequest.displayId)

    let isCancelled = false

    void window.playerDesktop
      .getProjectionDisplays()
      .then((displays) => {
        if (!isCancelled) {
          setProjectionDisplays(displays)
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setProjectionDisplays([])
        }
      })

    return () => {
      isCancelled = true
    }
  }, [autoProjectionRequest, track.loadedItem, track.currentTime, track.isPlaying, track.volume])

  const progress = track.duration > 0 ? track.currentTime / track.duration : 0
  const effectiveVolumePercent = Math.round(Math.min(1, Math.max(0, track.volume)) * 100)
  const cropPresentation = getPreviewCropPresentation(track)
  const previewMediaAspect = getTrackPreviewMediaAspect(previewMediaSize)
  const previewHasVisualAdjustments =
    track.previewBrightness !== null || track.previewContrast !== null || cropPresentation.isActive || track.previewRotation !== null
  const visualPreviewFrameStyle: CSSProperties | undefined =
    cropPresentation.isActive && previewMediaAspect && previewShellSize.width > 0.5 && previewShellSize.height > 0.5
      ? (() => {
          const shellAspect = previewShellSize.width / previewShellSize.height
          const cropAspect = Math.max(0.01, previewMediaAspect * (cropPresentation.width / cropPresentation.height))
          let frameWidth = previewShellSize.width
          let frameHeight = previewShellSize.height

          if (cropAspect >= shellAspect) {
            frameHeight = previewShellSize.width / cropAspect
          } else {
            frameWidth = previewShellSize.height * cropAspect
          }

          return {
            width: `${frameWidth}px`,
            height: `${frameHeight}px`,
          }
        })()
      : undefined
  const visualPreviewStyle: CSSProperties | undefined =
    previewHasVisualAdjustments
      ? (() => {
          const brightness = clampPreviewVisualAdjustment(track.previewBrightness ?? 1)
          const contrast = clampPreviewVisualAdjustment(track.previewContrast ?? 1)
          const rotation = normalizePreviewRotation(track.previewRotation ?? 0)

          if (cropPresentation.isActive && previewMediaAspect && previewShellSize.width > 0.5 && previewShellSize.height > 0.5) {
            const shellAspect = previewShellSize.width / previewShellSize.height
            const cropAspect = Math.max(0.01, previewMediaAspect * (cropPresentation.width / cropPresentation.height))
            let frameWidth = previewShellSize.width
            let frameHeight = previewShellSize.height

            if (cropAspect >= shellAspect) {
              frameHeight = previewShellSize.width / cropAspect
            } else {
              frameWidth = previewShellSize.height * cropAspect
            }

            const mediaWidth = frameWidth * (100 / cropPresentation.width)
            const mediaHeight = frameHeight * (100 / cropPresentation.height)
            const mediaLeft = -((cropPresentation.left / 100) * mediaWidth)
            const mediaTop = -((cropPresentation.top / 100) * mediaHeight)

            return {
              filter: `brightness(${brightness}) contrast(${contrast})`,
              width: `${mediaWidth}px`,
              height: `${mediaHeight}px`,
              left: `${mediaLeft}px`,
              top: `${mediaTop}px`,
              objectFit: 'fill',
              objectPosition: '0 0',
              transform: `rotate(${rotation}deg)`,
            }
          }

          return {
            filter: `brightness(${brightness}) contrast(${contrast})`,
            width: '100%',
            height: '100%',
            left: '0',
            top: '0',
            objectFit: 'contain',
            objectPosition: '50% 50%',
            transform: `rotate(${rotation}deg)`,
          }
        })()
      : undefined
  const shouldShowTextOverlay = track.previewTextEnabled && track.previewText.trim().length > 0
  const visualTextOverlayStyle: CSSProperties | undefined = shouldShowTextOverlay
    ? (() => {
        let textX = track.previewTextX ?? 50
        let textY = track.previewTextY ?? 50
        let textWidth = track.previewTextWidth ?? 24
        let textHeight = track.previewTextHeight ?? 10

        if (cropPresentation.isActive) {
          textX = ((textX - cropPresentation.left) / cropPresentation.width) * 100
          textY = ((textY - cropPresentation.top) / cropPresentation.height) * 100
          textWidth = (textWidth / cropPresentation.width) * 100
          textHeight = (textHeight / cropPresentation.height) * 100
        }

        return {
          left: `${Math.min(100, Math.max(0, textX))}%`,
          top: `${Math.min(100, Math.max(0, textY))}%`,
          width: `${Math.min(100, Math.max(0.1, textWidth))}%`,
          height: `${Math.min(100, Math.max(0.1, textHeight))}%`,
          fontFamily: `'${track.previewTextFont ?? 'Poppins'}', sans-serif`,
          fontSize: `${track.previewTextFontSize ?? 32}px`,
          textAlign: track.previewTextAlign ?? 'left',
          fontWeight: track.previewTextBold ? 800 : 700,
          fontStyle: track.previewTextItalic ? 'italic' : 'normal',
          textDecoration: track.previewTextUnderline ? 'underline' : 'none',
          color: track.previewTextColor ?? '#ffffff',
          backgroundColor: hexToRgba(track.previewTextBackgroundColor ?? '#000000', track.previewTextOpacity ?? 0.72),
          borderColor: getTextBorderColor(track.previewTextBackgroundColor ?? '#000000', track.previewTextOpacity ?? 0.72),
        }
      })()
    : undefined
  const fadeLabel =
    isFading && fadeTargetVolume !== null
      ? fadeTargetVolume <= 0.0001
        ? 'Fade In'
        : 'Fade Out'
      : effectiveVolumePercent <= 0
        ? 'Fade In'
        : 'Fade Out'
  const isVisuallyDimmed = !track.loadedItem || (!isLoadedImage && (!track.isPlaying || effectiveVolumePercent <= 0))
  const shouldShowMutedProgress = Boolean(track.loadedItem && !isLoadedImage && track.isPlaying && effectiveVolumePercent <= 0)
  const isStopped = Boolean(track.loadedItem && !track.isPlaying && !track.isPaused && track.currentTime <= 0.05)
  const isVolumeOn = effectiveVolumePercent > 0
  const hasLoadedVideo = Boolean(track.loadedItem)
  const secondaryProjectionDisplays = projectionDisplays.filter((display) => !display.isPrimary)
  const visibleProjectionDisplays = secondaryProjectionDisplays.length > 0 ? secondaryProjectionDisplays : projectionDisplays
  const hasSecondaryProjectionDisplay = secondaryProjectionDisplays.length > 0
  const playbackMode: TrackPlaybackMode = track.repeatEnabled ? 'repeat' : track.endAction
  const hasOpenOverlay = Boolean(fadeMenuPosition || repeatMenuPosition || projectionMenuPosition || isFadeDialogOpen || track.error)
  const mediaNoun = isImagePlayer ? 'imagem' : 'vídeo'
  const mediaPlayerLabel = isImagePlayer ? 'image player' : 'video player'
  const repeatButtonTitle = isImagePlayer
    ? track.repeatEnabled
      ? 'Desabilitar Playlist'
      : 'Habilitar Playlist'
    : playbackMode === 'repeat'
      ? `Desativar repetição automática do ${mediaPlayerLabel}`
      : playbackMode === 'next-on-b'
        ? `Ao terminar est${isImagePlayer ? 'a imagem' : 'e vídeo'}, tocar o próximo ${mediaNoun} da playlist`
        : playbackMode === 'playlist'
          ? `Playlist automática habilitada no ${mediaPlayerLabel}`
          : `Ativar repetição automática do ${mediaPlayerLabel}. Clique com o botão direito para mais opções.`
  const waitingTitle = title === 'Image Player' ? 'Aguardando uma Imagem ser arrastada aqui...' : 'Aguardando um Vídeo ser arrastado aqui...'
  const shouldShowOutputControls = Boolean(onOutputDeviceChange && !isImagePlayer)
  const shouldShowImageTimeline = true
  const shouldShowImageAudioControls = !isImagePlayer
  const outputDevicesForSelect = audioOutputDevices

  function handleImagePlayPauseClick() {
    if (track.endAction === 'playlist') {
      onTrackChange(track.trackId, {
        endAction: 'none',
        isPlaying: false,
        isPaused: false,
        error: null,
      })
      return
    }

    onTrackChange(track.trackId, {
      endAction: 'playlist',
      isPlaying: true,
      isPaused: false,
      duration: track.duration > 0 ? track.duration : track.imageDisplayDuration,
      error: null,
    })
  }

  function handleToggleImageTransition() {
    if (!isImagePlayer) {
      return
    }

    const isEnablingFade = track.imageTransition !== 'fade'

    if (isEnablingFade && !track.repeatEnabled) {
      setShowRepeatPlaylistHint(true)
      return
    }

    onTrackChange(track.trackId, {
      imageTransition: isEnablingFade ? 'fade' : 'none',
    })
  }

  function handleToggleImageRepeatEnabled() {
    const nextRepeatEnabled = !track.repeatEnabled
    onTrackChange(track.trackId, {
      repeatEnabled: nextRepeatEnabled,
      imageTransition: !nextRepeatEnabled && track.imageTransition === 'fade' ? 'none' : track.imageTransition,
    })

    if (nextRepeatEnabled) {
      setShowRepeatPlaylistHint(false)
    }
  }

  function handleToggleManualProjectionBlackout() {
    setIsManualProjectionBlackout((current) => !current)
  }

  const controlsRow = (
    <div className="controls-row">
      <button
        className={`control-button control-toggle ${track.isPlaying ? 'is-pausing' : 'is-ready'}`}
        type="button"
        onClick={isImagePlayer ? handleImagePlayPauseClick : handleTogglePlayPause}
        onContextMenu={isImagePlayer ? handleRepeatContextMenu : undefined}
        disabled={!track.loadedItem}
        title={isImagePlayer ? (track.isPlaying ? 'Pausar avanço automático' : 'Iniciar avanço automático') : track.isPlaying ? 'Pausar' : 'Tocar'}
        aria-label={isImagePlayer ? (track.isPlaying ? 'Pausar avanço automático' : 'Iniciar avanço automático') : track.isPlaying ? 'Pausar' : 'Tocar'}
      >
        {track.isPlaying ? '❚❚' : '▶'}
      </button>
      <button
        className={`control-button control-stop ${isStopped ? 'is-active' : ''}`}
        type="button"
        onClick={handleStop}
        disabled={!track.loadedItem}
        title="Parar"
        aria-label="Parar"
      >
        ■
      </button>
      <div className="transport-actions" aria-label={`Navegação do ${title}`}>
        <button
          className="icon-button"
          type="button"
          onClick={() => onLoadPrevious(track.trackId)}
          disabled={!hasPrevious}
          title={`Inserir e ${isImagePlayer ? 'exibir' : 'rodar'} o ${mediaNoun} anterior da playlist`}
          aria-label={`Inserir e ${isImagePlayer ? 'exibir' : 'rodar'} o ${mediaNoun} anterior da playlist`}
        >
          <img className="icon-previous" src={musicaAnteriorIcon} alt="" aria-hidden="true" />
        </button>
        <button
          className="icon-button"
          type="button"
          onClick={() => onLoadNext(track.trackId)}
          disabled={!hasNext}
          title={`Inserir e ${isImagePlayer ? 'exibir' : 'rodar'} o próximo ${mediaNoun} da playlist`}
          aria-label={`Inserir e ${isImagePlayer ? 'exibir' : 'rodar'} o próximo ${mediaNoun} da playlist`}
        >
          <img className="icon-next" src={musicaProximaIcon} alt="" aria-hidden="true" />
        </button>
        {isImagePlayer ? (
          <div className={`playlist-hint-anchor ${showRepeatPlaylistHint ? 'is-highlighted' : ''}`}>
            {showRepeatPlaylistHint ? (
              <div className="playlist-hint-bubble" role="status" aria-live="polite">
                <button
                  className="playlist-hint-close"
                  type="button"
                  onClick={() => setShowRepeatPlaylistHint(false)}
                  aria-label="Fechar dica de Habilitar Playlist"
                >
                  ×
                </button>
                <p>É necessário ativar a opção "Habilitar Playlist" para funcionar a transição de imagens.</p>
              </div>
            ) : null}
            <button
              className={`icon-button ${track.repeatEnabled ? 'is-active' : ''}`}
              type="button"
              onClick={handleToggleImageRepeatEnabled}
              onContextMenu={handleRepeatContextMenu}
              title={`${track.repeatEnabled ? 'Desabilitar Playlist' : 'Habilitar Playlist'}. Clique com o botão direito para ajustar o tempo de transição das imagens.`}
              aria-label={`${track.repeatEnabled ? 'Desabilitar Playlist' : 'Habilitar Playlist'}. Clique com o botão direito para ajustar o tempo de transição das imagens.`}
            >
              <img className="icon-repeat" src={musicaRepetirIcon} alt="" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            className={`icon-button ${playbackMode !== 'none' ? 'is-active' : ''}`}
            type="button"
            onClick={handleRepeatMenuClick}
            onContextMenu={handleRepeatContextMenu}
            title={repeatButtonTitle}
            aria-label={repeatButtonTitle}
          >
            <img className="icon-repeat" src={musicaRepetirIcon} alt="" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )

  const handleOpenOutputMenu = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    const align = track.trackId === 'B' ? 'right' : 'left'
    setOutputMenuPosition((current) =>
      current
        ? null
        : {
            x: align === 'right' ? rect.right : rect.left,
            y: rect.bottom + 6,
            align,
          },
    )
  }, [track.trackId])

  const handleOutputContextMenu = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    const align = track.trackId === 'B' ? 'right' : 'left'
    setOutputMenuPosition({
      x: align === 'right' ? rect.right : rect.left,
      y: rect.bottom + 6,
      align,
    })
  }, [track.trackId])

  const handleSelectOutputDevice = useCallback(
    (deviceId: string) => {
      onOutputDeviceChange?.(track.trackId, deviceId)
      setOutputMenuPosition(null)
    },
    [onOutputDeviceChange, track.trackId],
  )

  return (
    <>
      <article
        className={`track-panel track-panel-video accent-ocean ${isImagePlayer ? 'is-image-player' : ''} ${isDropTarget ? 'drop-target' : ''} ${
          track.isPlaying ? 'is-playing' : ''
        } ${isVisuallyDimmed ? 'is-dimmed' : ''} ${hasOpenOverlay ? 'has-open-overlay' : ''} ${
          shouldShowMutedProgress ? 'has-muted-progress-visibility' : ''
        }`}
        onDragEnter={(event) => {
          event.preventDefault()
          dropDepthRef.current += 1
          if (!isDropTarget) {
            setIsDropTarget(true)
          }
        }}
        onDragOver={(event) => {
          event.preventDefault()
        }}
        onDragLeave={() => {
          dropDepthRef.current = Math.max(0, dropDepthRef.current - 1)
          if (dropDepthRef.current === 0) {
            setIsDropTarget(false)
          }
        }}
        onDrop={handleDrop}
      >
        <div className="track-header">
          <h2 className="track-title-row">
            {playlistPosition ? <span className="track-number-badge">{playlistPosition}</span> : null}
            <span>{track.loadedItem ? stripDisplayedExtension(track.loadedItem.name) : waitingTitle}</span>
          </h2>
          <div className="track-header-actions">
            {shouldShowOutputControls ? (
              <>
                <button
                  className={`track-output-select-wrap ${isOutputUnavailable ? 'is-unavailable' : ''}`}
                  type="button"
                  title={
                    isOutputUnavailable
                      ? `${title} configurado para saída indisponível: ${outputDeviceLabel}.`
                      : `Saída do ${title}.`
                  }
                  aria-label={`Saída do ${title}: ${outputDeviceLabel}`}
                  aria-haspopup="menu"
                  aria-expanded={outputMenuPosition ? 'true' : 'false'}
                  onClick={handleOpenOutputMenu}
                  onContextMenu={handleOutputContextMenu}
                >
                  <span className="sr-only">Saída do {title}</span>
                  <img className="track-output-icon" src={saidaAudioIcon} alt="" aria-hidden="true" />
                </button>
              </>
            ) : null}
            <p className="track-kicker">{title}</p>
          </div>
        </div>

        <div className="video-stage">
          <div ref={previewShellRef} className={`video-preview-shell ${hasLoadedVideo ? '' : 'is-empty'}`}>
            <div className="video-preview-crop-frame" style={visualPreviewFrameStyle}>
              <video
                ref={videoRef}
                className={`video-preview ${isLoadedImage ? 'is-hidden' : ''}`}
                style={visualPreviewStyle}
                playsInline
                preload="auto"
                onDoubleClick={handleToggleFullscreen}
              />
              {isLoadedImage ? (
                <>
                  <img
                    ref={imageRef}
                    className={`video-preview video-preview-image transition-layer ${
                      previewImageUrl ? (isPreviewImageFading ? 'is-hidden' : '') : 'is-hidden'
                    }`}
                    src={previewImageUrl ?? undefined}
                    alt=""
                    style={visualPreviewStyle}
                    draggable={false}
                    onDoubleClick={handleToggleFullscreen}
                  />
                  <img
                    ref={imageNextRef}
                    className={`video-preview video-preview-image transition-layer ${
                      previewNextImageUrl ? (isPreviewImageFading ? '' : 'is-hidden') : 'is-hidden'
                    }`}
                    src={previewNextImageUrl ?? undefined}
                    alt=""
                    style={visualPreviewStyle}
                    draggable={false}
                    onLoad={handlePreviewNextImageLoad}
                    onDoubleClick={handleToggleFullscreen}
                  />
                </>
              ) : null}
              {shouldShowTextOverlay ? (
                <div className="video-preview-text-overlay" style={visualTextOverlayStyle}>
                  {track.previewText}
                </div>
              ) : null}
            </div>
            {!hasLoadedVideo ? <div className="video-preview-placeholder">Arraste um vídeo ou imagem da playlist para visualizar aqui.</div> : null}
          </div>
          <div className="video-overlay">
            <div className="video-preview-toolbar" aria-label={`Ações extras do ${title}`}>
              <div className="video-preview-toolbar-group video-preview-toolbar-group-left">
                <button
                  className={`icon-button icon-fullscreen-button ${isFullscreen ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleToggleFullscreen}
                  disabled={!track.loadedItem}
                  title={
                    isFullscreen
                      ? 'Sair da tela cheia'
                      : `Visualizar ${isImagePlayer ? 'imagem' : 'vídeo'} em tela cheia`
                  }
                  aria-label={
                    isFullscreen
                      ? 'Sair da tela cheia'
                      : `Visualizar ${isImagePlayer ? 'imagem' : 'vídeo'} em tela cheia`
                  }
                  aria-pressed={isFullscreen}
                >
                  ⛶
                </button>
              </div>
              <div className="video-preview-toolbar-group video-preview-toolbar-group-right">
                <button
                  className={`icon-button icon-projector-button ${isProjectionActive ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleProjectionButtonClick}
                  disabled={!track.loadedItem || !hasSecondaryProjectionDisplay}
                  title={
                    !hasSecondaryProjectionDisplay
                      ? 'Nenhuma tela secundária detectada'
                      : isProjectionActive
                        ? 'Projeção ativa'
                        : `Enviar ${mediaNoun} para projetor`
                  }
                  aria-label={
                    !hasSecondaryProjectionDisplay
                      ? 'Nenhuma tela secundária detectada'
                      : isProjectionActive
                        ? 'Projeção ativa. Abrir opções de projeção.'
                        : `Enviar ${mediaNoun} para projetor`
                  }
                  aria-pressed={isProjectionActive}
                >
                  <img className="icon-projector" src={projetorIcon} alt="" aria-hidden="true" />
                </button>
                <button
                  className={`icon-button icon-button-label icon-blackout-button ${isProjectionActive || isManualProjectionBlackout ? 'is-active' : ''}`}
                  type="button"
                  onClick={handleToggleManualProjectionBlackout}
                  disabled={!track.loadedItem}
                  title={isManualProjectionBlackout ? 'Remover pano preto do projetor' : 'Aplicar pano preto no projetor'}
                  aria-label={isManualProjectionBlackout ? 'Remover pano preto do projetor' : 'Aplicar pano preto no projetor'}
                  aria-pressed={isManualProjectionBlackout}
                >
                  <img
                    className="icon-blackout-eye"
                    src={isManualProjectionBlackout ? olhoFechadoIcon : olhoAbertoIcon}
                    alt=""
                    aria-hidden="true"
                  />
                  <span className="sr-only">{isManualProjectionBlackout ? 'Remover pano preto do projetor' : 'Aplicar pano preto no projetor'}</span>
                </button>
                {isImagePlayer ? (
                  <button
                    className={`icon-button icon-transition-button ${track.imageTransition === 'fade' ? 'is-active' : ''}`}
                    type="button"
                    onClick={handleToggleImageTransition}
                    disabled={!track.loadedItem}
                    title={track.imageTransition === 'fade' ? 'Transição fade ativada' : 'Ativar transição fade'}
                    aria-label={track.imageTransition === 'fade' ? 'Desativar transição fade' : 'Ativar transição fade'}
                    aria-pressed={track.imageTransition === 'fade'}
                  >
                    <img className="icon-transition" src={transicaoIcon} alt="" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="video-overlay-controls">
              <div className="video-waveform-spacer" aria-hidden="true" />

              {shouldShowImageTimeline ? (
                <>
                  <div className="time-row">
                    <span className="time-value time-value-start">{formatTime(track.currentTime)}</span>
                    {!isImagePlayer ? (
                      <div className="speed-button-group" role="group" aria-label={`Controle de velocidade do ${title}`}>
                        {SPEED_OPTIONS.slice(0, 1).map((option) => {
                          const isActive = track.playbackRate === option.rate

                          return (
                            <button
                              key={option.label}
                              className={`speed-toggle-button ${isActive ? 'is-active' : ''}`}
                              type="button"
                              onClick={() => handleSetPlaybackRate(option.rate)}
                              disabled={!track.loadedItem}
                              aria-pressed={isActive}
                              title={isActive ? `Desativar ${option.label} e voltar para 1x` : `${option.label} no video player`}
                              aria-label={isActive ? `Desativar ${option.label} e voltar para 1x` : `Ajustar velocidade do video player para ${option.label}`}
                            >
                              {option.label}
                            </button>
                          )
                        })}
                        {REWIND_OPTIONS.map((option) => (
                          <button
                            key={option.label}
                            className="speed-toggle-button"
                            type="button"
                            onPointerDown={(event) => {
                              event.preventDefault()
                              startRewind(option.multiplier)
                            }}
                            onPointerUp={stopRewind}
                            onPointerLeave={stopRewind}
                            onPointerCancel={stopRewind}
                            onBlur={stopRewind}
                            disabled={!track.loadedItem}
                            aria-pressed={false}
                            title={`Rebobinar ${option.label} no video player`}
                            aria-label={`Rebobinar ${option.label} no video player`}
                          >
                            {option.label}
                          </button>
                        ))}
                        {SPEED_OPTIONS.slice(1).map((option) => {
                          const isActive = track.playbackRate === option.rate

                          return (
                            <button
                              key={option.label}
                              className={`speed-toggle-button ${isActive ? 'is-active' : ''}`}
                              type="button"
                              onClick={() => handleSetPlaybackRate(option.rate)}
                              disabled={!track.loadedItem}
                              aria-pressed={isActive}
                              title={isActive ? `Desativar ${option.label} e voltar para 1x` : `${option.label} no video player`}
                              aria-label={isActive ? `Desativar ${option.label} e voltar para 1x` : `Ajustar velocidade do video player para ${option.label}`}
                            >
                              {option.label}
                            </button>
                          )
                        })}
                      </div>
                    ) : null}
                    <span className="time-value time-value-end">{formatTime(track.duration)}</span>
                  </div>

                  <input
                    className="scrub-input"
                    type="range"
                    min="0"
                    max="1000"
                    value={Math.round(progress * 1000)}
                    onChange={handleProgressChange}
                    disabled={!track.loadedItem || isLoadedImage}
                    aria-label={`Barra de progresso da ${title}`}
                  />
                </>
              ) : null}

              {controlsRow}

              {shouldShowImageAudioControls ? (
                <div className="volume-row">
                  <div className="fade-stack">
                    <button
                      className={`volume-toggle-button ${isVolumeOn ? 'is-on' : 'is-off'}`}
                      type="button"
                      onClick={handleToggleMute}
                      aria-label={isVolumeOn ? 'Desativar volume desta pista' : 'Ativar volume desta pista'}
                      title={isVolumeOn ? 'Volume On' : 'Volume Off'}
                    >
                      <img
                        className="volume-toggle-icon"
                        src={isVolumeOn ? comSomIcon : semSomIcon}
                        alt=""
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      className={`fade-button ${isFading ? 'is-fading' : ''}`}
                      type="button"
                      onClick={() => handleFadeToggle()}
                      onContextMenu={handleFadeContextMenu}
                      disabled={!track.loadedItem}
                      title={`${fadeLabel} (${fadeSeconds}s). Clique com o botão direito para alterar o tempo.`}
                      aria-label={`${fadeLabel} do volume em ${fadeSeconds} segundos. Clique com o botão direito para alterar o tempo.`}
                    >
                      <span className="fade-button-label">{fadeLabel}</span>
                      <span className="fade-button-duration">({fadeSeconds}s)</span>
                    </button>
                  </div>
                  <div className="volume-main">
                    <input
                      id={`video-volume-${track.trackId}`}
                      type="range"
                      min="0"
                      max="1000"
                      step="1"
                      value={Math.round(track.volume * 1000)}
                      onChange={handleVolumeChange}
                      onWheel={handleVolumeWheel}
                      onMouseDown={handleVolumeMiddleMouseDown}
                    />
                    <span>{Math.round(track.volume * 100)}%</span>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {typeof document !== 'undefined' && fadeMenuPosition
          ? createPortal(
              <div
                ref={fadeMenuRef}
                className="track-context-menu fade-context-menu"
                style={{ left: fadeMenuPosition.x, top: fadeMenuPosition.y }}
                role="menu"
              >
                <button className="track-context-item" type="button" onClick={() => handleQuickFade(fadeSeconds)} role="menuitem">
                  Fade Padrão
                </button>
                <button className="track-context-item" type="button" onClick={() => handleQuickFade(3)} role="menuitem">
                  Fade Rápido
                </button>
                <button className="track-context-item" type="button" onClick={() => handleQuickFade(15)} role="menuitem">
                  Fade Longo
                </button>
                <button className="track-context-item" type="button" onClick={handleOpenFadeDialog} role="menuitem">
                  Personalizar Tempo Padrão
                </button>
              </div>,
              document.body,
            )
          : null}

        {typeof document !== 'undefined' && projectionMenuPosition
          ? createPortal(
              <div
                ref={projectionMenuRef}
                className="track-context-menu projection-context-menu"
                style={{ left: projectionMenuPosition.x, top: projectionMenuPosition.y }}
                role="menu"
              >
                <div className="projection-context-title">Enviar para tela</div>
                {isLoadingProjectionDisplays ? <div className="projection-context-empty">Carregando telas...</div> : null}
                {!isLoadingProjectionDisplays && visibleProjectionDisplays.length === 0 ? (
                  <div className="projection-context-empty">Nenhuma tela encontrada.</div>
                ) : null}
                {!isLoadingProjectionDisplays
                  ? visibleProjectionDisplays.map((display) => (
                      <button
                        key={display.id}
                        className={`track-context-item ${activeProjectionDisplayId === display.id ? 'is-selected' : ''}`}
                        type="button"
                        onClick={() => handleOpenProjection(display.id)}
                        role="menuitem"
                      >
                        {display.label}
                        {display.isPrimary ? ' (principal)' : ''} - {display.size.width}x{display.size.height}
                      </button>
                    ))
                  : null}
                {isProjectionActive ? (
                  <button className="track-context-item projection-close-item" type="button" onClick={handleCloseProjection} role="menuitem">
                    Fechar projeção
                  </button>
                ) : null}
              </div>,
              document.body,
            )
          : null}

        {typeof document !== 'undefined' && outputMenuPosition
          ? createPortal(
              <div
                ref={outputMenuRef}
                className="track-context-menu track-output-menu"
                style={{
                  left: outputMenuPosition.x,
                  top: outputMenuPosition.y,
                  transform: outputMenuPosition.align === 'right' ? 'translateX(-100%)' : undefined,
                }}
                role="menu"
                aria-label={`Saídas de áudio do ${title}`}
              >
                {outputDevicesForSelect.map((device) => (
                  <button
                    key={device.deviceId}
                    className={`track-context-item ${outputDeviceId === device.deviceId ? 'is-selected' : ''}`}
                    type="button"
                    onClick={() => handleSelectOutputDevice(device.deviceId)}
                    role="menuitemradio"
                    aria-checked={outputDeviceId === device.deviceId}
                  >
                    {device.label}
                  </button>
                ))}
              </div>,
              document.body,
            )
          : null}

        {typeof document !== 'undefined' && repeatMenuPosition
          ? createPortal(
              <div
                ref={repeatMenuRef}
                className="track-context-menu repeat-context-menu"
                style={{ left: repeatMenuPosition.x, top: repeatMenuPosition.y }}
                role="menu"
              >
                {isImagePlayer ? (
                  <button
                    className="track-context-item"
                    type="button"
                    onClick={() => {
                      setRepeatMenuPosition(null)
                      openImageDurationDialog()
                    }}
                    role="menuitem"
                  >
                    Tempo de transição das imagens
                  </button>
                ) : (
                  <>
                    <button
                      className={`track-context-item ${playbackMode === 'none' ? 'is-selected' : ''}`}
                      type="button"
                      onClick={() => handleSelectPlaybackMode('none')}
                      role="menuitem"
                    >
                      Não Repetir Faixa
                    </button>
                    <button
                      className={`track-context-item ${playbackMode === 'repeat' ? 'is-selected' : ''}`}
                      type="button"
                      onClick={() => handleSelectPlaybackMode('repeat')}
                      role="menuitem"
                    >
                      Repetir Faixa
                    </button>
                    <button
                      className={`track-context-item ${playbackMode === 'next-on-b' ? 'is-selected' : ''}`}
                      type="button"
                      onClick={() => handleSelectPlaybackMode('next-on-b')}
                      role="menuitem"
                    >
                      {adjacentTrackLabel}
                    </button>
                    {allowPlaylistMode ? (
                      <button
                        className={`track-context-item ${playbackMode === 'playlist' ? 'is-selected' : ''}`}
                        type="button"
                        onClick={() => handleSelectPlaybackMode('playlist')}
                        role="menuitem"
                      >
                        Habilitar Playlist
                      </button>
                    ) : null}
                  </>
                )}
              </div>,
              document.body,
            )
          : null}

      </article>

      {typeof document !== 'undefined' && isFadeDialogOpen
        ? createPortal(
            <div className="track-dialog-backdrop" role="presentation" onClick={closeFadeDialog}>
              <div
                className="track-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={`Tempo do fade da ${title}`}
                onClick={(event) => event.stopPropagation()}
              >
                <h2 className="track-dialog-title">Tempo dos Fades In/Out</h2>

                <label className="track-dialog-field track-dialog-field-compact">
                  <span className="track-dialog-label">Tempo em segundos</span>
                  <NumberStepper
                    inputRef={fadeDialogInputRef}
                    inputClassName="track-dialog-input"
                    value={draftFadeSeconds}
                    min={MIN_FADE_SECONDS}
                    max={MAX_FADE_SECONDS}
                    ariaLabel="Tempo dos fades"
                    onChange={(value) => {
                      setDraftFadeSeconds(value)
                      if (fadeValidationMessage) {
                        setFadeValidationMessage('')
                      }
                    }}
                    onKeyDown={handleFadeDialogKeyDown}
                  />
                </label>

                <div className="track-dialog-feedback" aria-live="polite">
                  {fadeValidationMessage || `Valor atual: ${fadeSeconds}s`}
                </div>

                <div className="track-dialog-actions">
                  <button className="track-dialog-button is-secondary" type="button" onClick={closeFadeDialog}>
                    Cancelar
                  </button>
                  <button className="track-dialog-button is-primary" type="button" onClick={submitFadeSeconds}>
                    Salvar
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && isImageDurationDialogOpen
        ? createPortal(
            <div className="track-dialog-backdrop" role="presentation" onClick={closeImageDurationDialog}>
              <div
                className="track-dialog"
                role="dialog"
                aria-modal="true"
                aria-label="Tempo de transição das imagens"
                onClick={(event) => event.stopPropagation()}
              >
                <h2 className="track-dialog-title">Tempo Para Transições</h2>

                <label className="track-dialog-field track-dialog-field-compact">
                  <span className="track-dialog-label">Tempo em segundos</span>
                  <NumberStepper
                    inputRef={imageDurationDialogInputRef}
                    inputClassName="track-dialog-input"
                    value={draftImageDuration}
                    min={MIN_IMAGE_DISPLAY_SECONDS}
                    max={MAX_IMAGE_DISPLAY_SECONDS}
                    ariaLabel="Tempo de transição"
                    onChange={(value) => {
                      setDraftImageDuration(value)
                      if (imageDurationValidationMessage) {
                        setImageDurationValidationMessage('')
                      }
                    }}
                    onKeyDown={handleImageDurationDialogKeyDown}
                  />
                </label>

                <div className="track-dialog-feedback" aria-live="polite">
                  {imageDurationValidationMessage || `Valor atual: ${track.imageDisplayDuration}s`}
                </div>

                <div className="track-dialog-actions">
                  <button className="track-dialog-button is-secondary" type="button" onClick={closeImageDurationDialog}>
                    Cancelar
                  </button>
                  <button className="track-dialog-button is-primary" type="button" onClick={submitImageDuration}>
                    Salvar
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
})
