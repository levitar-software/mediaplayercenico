import {
  forwardRef,
  useCallback,
  useEffectEvent,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import type { PlaybackRate, PlaylistItem, TrackId, TrackPlaybackMode, TrackState, WaveformEntry } from '../types'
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
import { Waveform } from './Waveform'
import { NumberStepper } from './NumberStepper'
import './TrackPlayer.css'
import musicaAnteriorIcon from '../../assets/musicaAnterior.png'
import musicaProximaIcon from '../../assets/musicaProxima.png'
import musicaRepetirIcon from '../../assets/musicaRepetir.png'
import comSomIcon from '../../assets/com-som.png'
import semSomIcon from '../../assets/sem-som.png'
import saidaAudioIcon from '../../assets/saida-audio.png'

const DEFAULT_FADE_SECONDS = 5
const MIN_FADE_SECONDS = 1
const MAX_FADE_SECONDS = 30
const REWIND_OPTIONS = [
  { label: '-4x', multiplier: 4 },
  { label: '-2x', multiplier: 2 },
]
const SPEED_OPTIONS: Array<{ label: string; rate: PlaybackRate }> = [
  { label: 'Slow', rate: 0.5 },
  { label: '+2x', rate: 2 },
  { label: '+4x', rate: 4 },
]

interface TrackPlayerProps {
  title: string
  accent: 'sun' | 'ocean'
  track: TrackState
  outputGain?: number
  playRequestToken: number
  waveform?: WaveformEntry
  onAssignItem: (trackId: TrackId, itemId: string) => void
  onTrackChange: (trackId: TrackId, patch: Partial<TrackState>) => void
  onResolveDuration?: (itemId: string, duration: number) => void
  onTrackEnded: (trackId: TrackId) => void
  onWaveformNeeded: (item: PlaylistItem) => void
  onLoadPrevious: (trackId: TrackId) => void
  onSetPlaybackMode: (trackId: TrackId, mode: TrackPlaybackMode) => void
  onLoadNext: (trackId: TrackId) => void
  hasPrevious: boolean
  hasNext: boolean
  playlistPosition: number | null
  showTrackNavigation: boolean
  adjacentTrackLabel: string
  allowPlaylistMode: boolean
  auxiliaryAction?: {
    label: string
    isActive: boolean
    onClick: () => void
  }
  audioOutputDevices: AudioOutputDevice[]
  outputDeviceId: string
  outputDeviceLabel: string
  isOutputUnavailable: boolean
  unavailableOutputBehavior: 'fallbackToDefault' | 'blockAndWarn'
  fallbackOutputDeviceId?: string
  fallbackOutputDeviceLabel?: string
  allowDirectOutputSwitchWhilePlaying: boolean
  onOutputDeviceChange: (trackId: TrackId, deviceId: string) => void
  onOutputWarning: (trackId: TrackId, message: string) => void
  isFaderWheelEnabled: boolean
  faderWheelSensitivity: FaderWheelSensitivity
  faderMiddleClickAction: FaderMiddleClickAction
  middleClickFadeSeconds?: number
}

export interface TrackPlayerHandle {
  playNow: () => Promise<boolean>
  stopNow: () => void
  pauseNow: () => void
  togglePlayPauseNow: () => Promise<boolean | void>
  restartNow: () => Promise<boolean>
  setVolumeNow: (volume: number) => void
  toggleFadeNow: () => void
  isProjectionActiveNow: () => boolean
  closeProjectionNow: () => Promise<void>
  clearProjectionStateNow: () => void
}

type HTMLMediaElementWithSinkId = HTMLMediaElement & {
  setSinkId?: (sinkId: string) => Promise<void>
}

function stripDisplayedExtension(name: string) {
  return name.replace(/\.(mp3|wav|mp4|m4v|mov|webm|avi|mkv|mpeg|jpg|jpeg|png|gif|webp|bmp|svg)$/i, '')
}

async function waitForReadyToPlay(audio: HTMLAudioElement) {
  if (audio.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return
  }

  await new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      cleanup()
      reject(new Error('timeout'))
    }, 5000)

    function cleanup() {
      window.clearTimeout(timeoutId)
      audio.removeEventListener('canplay', handleCanPlay)
      audio.removeEventListener('error', handleError)
    }

    function handleCanPlay() {
      cleanup()
      resolve()
    }

    function handleError() {
      cleanup()
      reject(new Error('media-error'))
    }

    audio.addEventListener('canplay', handleCanPlay, { once: true })
    audio.addEventListener('error', handleError, { once: true })
  })
}

export const TrackPlayer = forwardRef<TrackPlayerHandle, TrackPlayerProps>(function TrackPlayer({
  title,
  accent,
  track,
  outputGain = 1,
  playRequestToken,
  waveform,
  onAssignItem,
  onTrackChange,
  onResolveDuration,
  onTrackEnded,
  onWaveformNeeded,
  onLoadPrevious,
  onSetPlaybackMode,
  onLoadNext,
  hasPrevious,
  hasNext,
  playlistPosition,
  showTrackNavigation,
  adjacentTrackLabel,
  allowPlaylistMode,
  auxiliaryAction,
  audioOutputDevices,
  outputDeviceId,
  outputDeviceLabel,
  isOutputUnavailable,
  unavailableOutputBehavior,
  fallbackOutputDeviceId = DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
  fallbackOutputDeviceLabel = 'Saída padrão alternativa',
  allowDirectOutputSwitchWhilePlaying,
  onOutputDeviceChange,
  onOutputWarning,
  isFaderWheelEnabled,
  faderWheelSensitivity,
  faderMiddleClickAction,
  middleClickFadeSeconds = 5,
}, ref) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const lastHandledPlayRequestRef = useRef(0)
  const fadeFrameRef = useRef<number | null>(null)
  const rewindFrameRef = useRef<number | null>(null)
  const rewindStateRef = useRef<{ multiplier: number; lastTimestamp: number } | null>(null)
  const fadeMenuRef = useRef<HTMLDivElement | null>(null)
  const repeatMenuRef = useRef<HTMLDivElement | null>(null)
  const outputMenuRef = useRef<HTMLDivElement | null>(null)
  const fadeDialogInputRef = useRef<HTMLInputElement | null>(null)
  const currentVolumeRef = useRef(track.volume)
  const lastAudibleVolumeRef = useRef(track.volume > 0.0001 ? track.volume : 0.8)
  const dropDepthRef = useRef(0)
  const [isDropTarget, setIsDropTarget] = useState(false)
  const [fadeSeconds, setFadeSeconds] = useState(DEFAULT_FADE_SECONDS)
  const [isFading, setIsFading] = useState(false)
  const [fadeTargetVolume, setFadeTargetVolume] = useState<number | null>(null)
  const [fadeMenuPosition, setFadeMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [repeatMenuPosition, setRepeatMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [outputMenuPosition, setOutputMenuPosition] = useState<{ x: number; y: number; align: 'left' | 'right' } | null>(null)
  const [isFadeDialogOpen, setIsFadeDialogOpen] = useState(false)
  const [draftFadeSeconds, setDraftFadeSeconds] = useState(String(DEFAULT_FADE_SECONDS))
  const [fadeValidationMessage, setFadeValidationMessage] = useState('')
  const notifyTrackEnded = useEffectEvent(() => {
    onTrackEnded(track.trackId)
  })

  const notifyOutputWarning = useEffectEvent((message: string) => {
    onOutputWarning(track.trackId, message)
  })

  async function applyOutputDeviceForPlayback() {
    const audio = audioRef.current as HTMLMediaElementWithSinkId | null
    const normalizedDeviceId = outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID

    if (!audio) {
      return false
    }

    if (isOutputUnavailable) {
      if (unavailableOutputBehavior === 'blockAndWarn') {
        notifyOutputWarning(
          `${title} não foi reproduzida porque a saída "${outputDeviceLabel}" está indisponível. Selecione outra saída ou altere essa opção nas configurações.`,
        )
        return false
      }

      notifyOutputWarning(
        `${title} está configurada para "${outputDeviceLabel}", mas essa saída está indisponível. O áudio será reproduzido temporariamente na saída padrão.`,
      )
    }

    const targetDeviceId = isOutputUnavailable ? DEFAULT_AUDIO_OUTPUT_DEVICE_ID : normalizedDeviceId
    const alternativeFallbackDeviceId = fallbackOutputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID

    if (typeof audio.setSinkId !== 'function') {
      if (targetDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
        notifyOutputWarning('Este Chromium/Electron não permite escolher a saída desta pista. Usando a saída padrão do sistema.')
      }

      return true
    }

    try {
      await audio.setSinkId(targetDeviceId)
      return true
    } catch {
      if (unavailableOutputBehavior === 'blockAndWarn' && targetDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
        notifyOutputWarning(`${title} não foi reproduzida porque não foi possível usar a saída "${outputDeviceLabel}".`)
        return false
      }

      try {
        if (alternativeFallbackDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && alternativeFallbackDeviceId !== targetDeviceId) {
          await audio.setSinkId(alternativeFallbackDeviceId)
          notifyOutputWarning(
            `${title} usará temporariamente a saída alternativa configurada "${fallbackOutputDeviceLabel}" porque "${outputDeviceLabel}" não pôde ser acessada.`,
          )
          return true
        }

        await audio.setSinkId(DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
        notifyOutputWarning(`${title} usará temporariamente a saída padrão porque "${outputDeviceLabel}" não pôde ser acessada.`)
        return true
      } catch {
        notifyOutputWarning(`Não foi possível configurar a saída de áudio da ${title}.`)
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
    const audio = audioRef.current

    if (!audio) {
      return
    }

    const duration = track.duration || audio.duration
    const maxTime = Number.isFinite(duration) && duration > 0 ? duration : Number.MAX_SAFE_INTEGER
    const nextTime = Math.min(maxTime, Math.max(0, audio.currentTime + deltaSeconds))

    audio.currentTime = nextTime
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

    const audio = audioRef.current
    if (!audio || audio.currentTime <= 0) {
      stopRewind()
      return
    }

    rewindFrameRef.current = window.requestAnimationFrame(tickRewind)
  }

  function startRewind(multiplier: number) {
    const audio = audioRef.current

    if (!track.loadedItem || !audio) {
      return
    }

    stopRewind()

    if (track.playbackRate !== 1) {
      audio.playbackRate = 1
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
    const audio = audioRef.current
    const nextVolume = Math.min(1, Math.max(0, track.volume))

    currentVolumeRef.current = nextVolume
    if (nextVolume > 0.0001 && fadeFrameRef.current === null) {
      lastAudibleVolumeRef.current = nextVolume
    }

    if (!audio) {
      return
    }

    audio.volume = getFaderOutputVolume(nextVolume, outputGain)
  }, [outputGain, track.volume])

  useEffect(() => {
    const audio = audioRef.current

    if (!audio) {
      return
    }

    audio.playbackRate = track.playbackRate
  }, [track.loadedItem, track.playbackRate])

  useEffect(() => {
    const audio = audioRef.current

    if (!audio) {
      return
    }

    audio.loop = track.repeatEnabled
  }, [track.repeatEnabled])

  useEffect(() => {
    return () => {
      cancelFadeAnimation()
      stopRewind()
    }
  }, [])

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
    const audio = audioRef.current

    if (!audio) {
      return
    }

    const media = audio

    function syncTime() {
      onTrackChange(track.trackId, { currentTime: media.currentTime })
    }

    function syncMetadata() {
      const nextDuration = Number.isFinite(media.duration) ? media.duration : 0

      if (track.loadedItem?.id && nextDuration > 0) {
        onResolveDuration?.(track.loadedItem.id, nextDuration)
      }

      onTrackChange(track.trackId, {
        duration: nextDuration,
        currentTime: media.currentTime,
      })
    }

    function syncPlay() {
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
        error: 'Não foi possível reproduzir este arquivo.',
      })
    }

    media.addEventListener('timeupdate', syncTime)
    media.addEventListener('seeking', syncTime)
    media.addEventListener('seeked', syncTime)
    media.addEventListener('loadedmetadata', syncMetadata)
    media.addEventListener('durationchange', syncMetadata)
    media.addEventListener('canplay', syncMetadata)
    media.addEventListener('play', syncPlay)
    media.addEventListener('pause', syncPause)
    media.addEventListener('ended', syncEnd)
    media.addEventListener('error', syncError)

    return () => {
      media.pause()
      media.removeEventListener('timeupdate', syncTime)
      media.removeEventListener('seeking', syncTime)
      media.removeEventListener('seeked', syncTime)
      media.removeEventListener('loadedmetadata', syncMetadata)
      media.removeEventListener('durationchange', syncMetadata)
      media.removeEventListener('canplay', syncMetadata)
      media.removeEventListener('play', syncPlay)
      media.removeEventListener('pause', syncPause)
      media.removeEventListener('ended', syncEnd)
      media.removeEventListener('error', syncError)
    }
  }, [onTrackChange, track.trackId])

  useEffect(() => {
    const audio = audioRef.current

    if (!audio) {
      return
    }

    stopRewind()
    audio.pause()
    audio.currentTime = 0
    onTrackChange(track.trackId, {
      isPlaying: false,
      isPaused: false,
      currentTime: 0,
      error: null,
    })

    if (!track.loadedItem) {
      audio.removeAttribute('src')
      audio.load()
      return
    }

    audio.src = track.loadedItem.objectUrl
    audio.load()
    onWaveformNeeded(track.loadedItem)
  }, [onTrackChange, onWaveformNeeded, track.loadVersion, track.loadedItem?.objectUrl, track.trackId])

  useEffect(() => {
    const audio = audioRef.current as HTMLMediaElementWithSinkId | null

    if (!audio || isOutputUnavailable || typeof audio.setSinkId !== 'function') {
      return
    }

    if (track.isPlaying && !allowDirectOutputSwitchWhilePlaying) {
      return
    }

    const applySelectedOutput = async () => {
      try {
        await audio.setSinkId(outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
        return
      } catch {
        if (track.isPlaying && allowDirectOutputSwitchWhilePlaying) {
          await new Promise((resolve) => window.setTimeout(resolve, 140))
          await audio.setSinkId(outputDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID)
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
          await audio.setSinkId(fallbackOutputDeviceId)
          notifyOutputWarning(`A saída padrão do sistema falhou em ${title}. A saída padrão alternativa "${fallbackOutputDeviceLabel}" foi aplicada.`)
          return
        } catch {
          // Fall through to the generic warning below.
        }
      }

      notifyOutputWarning(`Não foi possível aplicar a saída "${outputDeviceLabel}" na ${title}.`)
    })
  }, [
    allowDirectOutputSwitchWhilePlaying,
    fallbackOutputDeviceId,
    fallbackOutputDeviceLabel,
    isOutputUnavailable,
    notifyOutputWarning,
    outputDeviceId,
    outputDeviceLabel,
    title,
    track.isPlaying,
  ])

  const handlePlay = useCallback(async () => {
    const audio = audioRef.current

    if (!track.loadedItem || !audio) {
      return false
    }

    try {
      onTrackChange(track.trackId, { error: null })
      const canUseOutput = await applyOutputDeviceForPlayback()

      if (!canUseOutput) {
        onTrackChange(track.trackId, {
          isPlaying: false,
          isPaused: false,
        })
        return false
      }

      await waitForReadyToPlay(audio)
      await audio.play()
      return true
    } catch (error) {
      const message =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'O navegador bloqueou a reprodução automática. Clique em Tocar novamente.'
          : error instanceof DOMException && error.name === 'NotSupportedError'
            ? 'Este arquivo não parece compatível com a reprodução do navegador.'
            : 'Não foi possível iniciar a reprodução deste áudio.'

      onTrackChange(track.trackId, {
        isPlaying: false,
        isPaused: false,
        error: message,
      })
      return false
    }
  }, [onTrackChange, track.loadedItem, track.trackId, outputDeviceId, outputDeviceLabel, isOutputUnavailable, unavailableOutputBehavior])

  useEffect(() => {
    if (playRequestToken <= lastHandledPlayRequestRef.current) {
      return
    }

    lastHandledPlayRequestRef.current = playRequestToken
    void handlePlay()
  }, [handlePlay, playRequestToken])

  const handleStop = useCallback(() => {
    const audio = audioRef.current
    if (!audio) {
      return
    }

    audio.pause()
    audio.currentTime = 0
    onTrackChange(track.trackId, {
      isPlaying: false,
      isPaused: false,
      currentTime: 0,
    })
  }, [onTrackChange, track.trackId])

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
        handlePause()
      },
      togglePlayPauseNow() {
        return track.isPlaying ? Promise.resolve(handlePause()) : handlePlay()
      },
      restartNow() {
        const audio = audioRef.current

        if (audio) {
          audio.currentTime = 0
        }

        onTrackChange(track.trackId, { currentTime: 0 })
        return handlePlay()
      },
      setVolumeNow(volume: number) {
        const audio = audioRef.current
        const nextVolume = Math.min(1, Math.max(0, volume))

        currentVolumeRef.current = nextVolume

        if (!audio) {
          return
        }

        audio.volume = getFaderOutputVolume(nextVolume, outputGain)
      },
      toggleFadeNow() {
        handleFadeToggle()
      },
      isProjectionActiveNow() {
        return false
      },
      closeProjectionNow() {
        return Promise.resolve()
      },
      clearProjectionStateNow() {
        // Audio tracks do not project visual media.
      },
    }),
    [handlePlay, handleStop, onTrackChange, outputGain, track.isPlaying, track.trackId],
  )

  function handlePause() {
    audioRef.current?.pause()
  }

  function handleTogglePlayPause() {
    if (track.isPlaying) {
      handlePause()
      return
    }

    void handlePlay()
  }

  function handleSeek(progress: number) {
    const audio = audioRef.current
    if (!audio) {
      return
    }

    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : track.duration

    if (!Number.isFinite(duration) || duration <= 0) {
      return
    }

    const clampedProgress = Math.min(1, Math.max(0, progress))
    audio.currentTime = duration * clampedProgress
    onTrackChange(track.trackId, { currentTime: audio.currentTime })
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

  function handleProgressChange(event: ChangeEvent<HTMLInputElement>) {
    handleSeek(Number(event.target.value) / 1000)
  }

  function handleProgressPointer(event: ReactPointerEvent<HTMLInputElement>) {
    if (event.type === 'pointermove' && (event.buttons & 1) !== 1) {
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()

    if (rect.width <= 0) {
      return
    }

    handleSeek((event.clientX - rect.left) / rect.width)
  }

  function handleSetPlaybackRate(nextPlaybackRate: PlaybackRate) {
    const resolvedPlaybackRate: PlaybackRate = track.playbackRate === nextPlaybackRate ? 1 : nextPlaybackRate
    const audio = audioRef.current

    if (audio) {
      audio.playbackRate = resolvedPlaybackRate
    }

    onTrackChange(track.trackId, { playbackRate: resolvedPlaybackRate })
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    dropDepthRef.current = 0
    setIsDropTarget(false)
    const itemId = event.dataTransfer.getData('text/plain')

    if (itemId) {
      onAssignItem(track.trackId, itemId)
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
    const estimatedMenuHeight = allowPlaylistMode ? 176 : 136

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
      const audio = audioRef.current

      currentVolumeRef.current = nextVolume
      if (audio) {
        audio.volume = getFaderOutputVolume(nextVolume, outputGain)
      }
      onTrackChange(track.trackId, { volume: nextVolume })

      if (progress < 1) {
        fadeFrameRef.current = window.requestAnimationFrame(tick)
        return
      }

      fadeFrameRef.current = null
      currentVolumeRef.current = targetVolume
      if (audio) {
        audio.volume = getFaderOutputVolume(targetVolume, outputGain)
      }
      onTrackChange(track.trackId, { volume: targetVolume })
      setFadeTargetVolume(null)
      setIsFading(false)
    }

    fadeFrameRef.current = window.requestAnimationFrame(tick)
  }

  const progress = track.duration > 0 ? track.currentTime / track.duration : 0
  const isStopped = Boolean(track.loadedItem && !track.isPlaying && !track.isPaused && track.currentTime <= 0.05)
  const effectiveVolumePercent = Math.round(Math.min(1, Math.max(0, track.volume)) * 100)
  const fadeLabel =
    isFading && fadeTargetVolume !== null
      ? fadeTargetVolume <= 0.0001
        ? 'Fade In'
        : 'Fade Out'
      : effectiveVolumePercent <= 0
        ? 'Fade In'
        : 'Fade Out'
  const isVisuallyDimmed = !track.loadedItem || !track.isPlaying || effectiveVolumePercent <= 0
  const shouldShowMutedProgress = Boolean(track.loadedItem && track.isPlaying && effectiveVolumePercent <= 0)
  const isVolumeOn = effectiveVolumePercent > 0
  const playbackMode: TrackPlaybackMode = track.repeatEnabled ? 'repeat' : track.endAction
  const hasOpenOverlay = Boolean(fadeMenuPosition || repeatMenuPosition || isFadeDialogOpen || track.error)
  const outputDevicesForSelect = audioOutputDevices
  const repeatButtonTitle =
    playbackMode === 'repeat'
      ? 'Desativar repetição automática desta pista'
      : playbackMode === 'next-on-b'
        ? track.trackId === 'A'
          ? 'Ao terminar esta faixa, tocar a música já carregada na Pista B'
          : 'Ao terminar esta faixa, tocar a música já carregada na Pista A'
        : playbackMode === 'playlist'
          ? 'Playlist automática habilitada nesta pista'
          : 'Ativar repetição automática desta pista. Clique com o botão direito para mais opções.'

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
      onOutputDeviceChange(track.trackId, deviceId)
      setOutputMenuPosition(null)
    },
    [onOutputDeviceChange, track.trackId],
  )

  return (
    <>
      <article
        className={`track-panel accent-${accent} ${isDropTarget ? 'drop-target' : ''} ${track.isPlaying ? 'is-playing' : ''} ${
          isVisuallyDimmed ? 'is-dimmed' : ''
        } ${hasOpenOverlay ? 'has-open-overlay' : ''} ${shouldShowMutedProgress ? 'has-muted-progress-visibility' : ''}`}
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
        <audio ref={audioRef} preload="auto" hidden />

        <div className="track-header">
          <h2 className="track-title-row">
            {playlistPosition ? <span className="track-number-badge">{playlistPosition}</span> : null}
            <span>{track.loadedItem ? stripDisplayedExtension(track.loadedItem.name) : 'Aguardando um Áudio ser arrastado aqui...'}</span>
          </h2>
          <div className="track-header-actions">
            <button
              className={`track-output-select-wrap ${isOutputUnavailable ? 'is-unavailable' : ''}`}
              type="button"
              title={
                isOutputUnavailable
                  ? `${title} configurada para saída indisponível: ${outputDeviceLabel}.`
                  : `Saída da ${title}.`
              }
              aria-label={`Saída da ${title}: ${outputDeviceLabel}`}
              aria-haspopup="menu"
              aria-expanded={outputMenuPosition ? 'true' : 'false'}
              onClick={handleOpenOutputMenu}
              onContextMenu={handleOutputContextMenu}
            >
              <span className="sr-only">Saída da {title}</span>
              <img className="track-output-icon" src={saidaAudioIcon} alt="" aria-hidden="true" />
            </button>
            <p className="track-kicker">{title}</p>
          </div>
        </div>

        <Waveform
          peaks={waveform?.peaks ?? []}
          progress={progress}
          status={waveform?.status ?? 'idle'}
          onSeek={handleSeek}
        />

        <div className="time-row">
          <span className="time-value time-value-start">{formatTime(track.currentTime)}</span>
          <div className="speed-button-group" role="group" aria-label={`Controle de velocidade da ${title}`}>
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
                  title={isActive ? `Desativar ${option.label} e voltar para 1x` : `${option.label} nesta pista`}
                  aria-label={isActive ? `Desativar ${option.label} e voltar para 1x` : `Ajustar velocidade da pista para ${option.label}`}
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
                title={`Rebobinar ${option.label} nesta pista`}
                aria-label={`Rebobinar ${option.label} nesta pista`}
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
                  title={isActive ? `Desativar ${option.label} e voltar para 1x` : `${option.label} nesta pista`}
                  aria-label={isActive ? `Desativar ${option.label} e voltar para 1x` : `Ajustar velocidade da pista para ${option.label}`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
          <span className="time-value time-value-end">{formatTime(track.duration)}</span>
        </div>

        <input
          className="scrub-input"
          type="range"
          min="0"
          max="1000"
          step="1"
          value={Math.round(progress * 1000)}
          onInput={(event) => handleSeek(Number(event.currentTarget.value) / 1000)}
          onChange={handleProgressChange}
          onPointerDown={handleProgressPointer}
          onPointerMove={handleProgressPointer}
          aria-label={`Barra de progresso da ${title}`}
          disabled={!track.loadedItem}
        />

        <div className="controls-row">
          <button
            className={`control-button control-toggle ${track.isPlaying ? 'is-pausing' : 'is-ready'}`}
            type="button"
            onClick={handleTogglePlayPause}
            disabled={!track.loadedItem}
            title={track.isPlaying ? 'Pausar' : 'Tocar'}
            aria-label={track.isPlaying ? 'Pausar' : 'Tocar'}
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
          <div className="transport-actions" aria-label={`Navegação da ${title}`}>
            {showTrackNavigation ? (
              <button
                className="icon-button"
                type="button"
                onClick={() => onLoadPrevious(track.trackId)}
                disabled={!hasPrevious}
                title="Inserir e rodar a música anterior da playlist"
                aria-label="Inserir e rodar a música anterior da playlist"
              >
                <img className="icon-previous" src={musicaAnteriorIcon} alt="" aria-hidden="true" />
              </button>
            ) : null}
            {showTrackNavigation ? (
              <button
                className="icon-button"
                type="button"
                onClick={() => onLoadNext(track.trackId)}
                disabled={!hasNext}
                title="Inserir e rodar a próxima música da playlist"
                aria-label="Inserir e rodar a próxima música da playlist"
              >
                <img className="icon-next" src={musicaProximaIcon} alt="" aria-hidden="true" />
              </button>
            ) : null}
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
            {auxiliaryAction ? (
              <button
                className={`icon-button icon-button-label ${auxiliaryAction.isActive ? 'is-active' : ''}`}
                type="button"
                onClick={auxiliaryAction.onClick}
                title={auxiliaryAction.label}
                aria-label={auxiliaryAction.label}
              >
                <span>{auxiliaryAction.label}</span>
              </button>
            ) : null}
          </div>
        </div>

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
              id={`volume-${track.trackId}`}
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

        {typeof document !== 'undefined' && repeatMenuPosition
          ? createPortal(
              <div
                ref={repeatMenuRef}
                className="track-context-menu repeat-context-menu"
                style={{ left: repeatMenuPosition.x, top: repeatMenuPosition.y }}
                role="menu"
              >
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
                aria-label={`Saídas de áudio da ${title}`}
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

                <div className="track-dialog-field track-dialog-field-compact">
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
                </div>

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
    </>
  )
})
