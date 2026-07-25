import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import type { SoundEffectButton } from '../types'
import type { AudioOutputDevice } from '../utils/audioDeviceManager'
import {
  getFaderWheelStep,
  getNextFaderWheelValue,
  type FaderMiddleClickAction,
  type FaderWheelSensitivity,
} from '../utils/faderWheel'
import { DEFAULT_AUDIO_OUTPUT_DEVICE_ID } from '../utils/outputBusManager'
import './SoundEffectsPanel.css'
import comSomIcon from '../../assets/com-som.png'
import repetirEfeitoIcon from '../../assets/repetirEfeito.png'
import semSomIcon from '../../assets/sem-som.png'

const EFFECT_CARD_MIME = 'application/x-player-sound-effect-card'

interface MiniPlaybackGraphProps {
  isPlaying: boolean
}

function MiniPlaybackGraph({ isPlaying }: MiniPlaybackGraphProps) {
  return (
    <div className={`effect-mini-graph ${isPlaying ? 'is-playing' : ''}`} aria-hidden="true">
      {[5, 9, 14, 8, 11].map((height, index) => (
        <span key={index} className="effect-mini-graph-bar" style={{ height, animationDelay: `${index * 90}ms` }} />
      ))}
    </div>
  )
}

interface SoundEffectsPanelProps {
  buttons: SoundEffectButton[]
  volume: number
  buttonPlaybackStates: Record<string, 'idle' | 'loading' | 'playing' | 'paused'>
  buttonPlaybackProgress: Record<string, number>
  buttonPlaybackDurations: Record<string, number>
  audioOutputDevices: AudioOutputDevice[]
  getOutputDeviceLabel: (deviceId: string) => string
  onToggleMute: () => void
  onToggleFade: () => void
  onToggleButtonFade: (buttonId: string) => void
  onPlayButton: (buttonId: string) => void
  onPauseButton: (buttonId: string) => void
  onRestartButton: (buttonId: string, shouldPlay: boolean) => void
  onButtonProgressChange: (buttonId: string, progress: number) => void
  onVolumeChange: (nextVolume: number) => void
  onButtonVolumeChange: (buttonId: string, nextVolume: number) => void
  onButtonRepeatAlwaysChange: (buttonId: string, repeatAlways: boolean) => void
  onButtonOutputDeviceChange: (buttonId: string, deviceId: string) => void
  onChooseOutputDevice: (buttonId: string) => Promise<void>
  onTestOutput: (deviceId: string) => Promise<void>
  onRenameButton: (buttonId: string, nextName: string) => void
  onAssignAudio: (buttonId: string) => Promise<void>
  onRemoveAudio: (buttonId: string) => void
  onMoveCard: (sourceButtonId: string, targetButtonId: string) => void
  onAssignPlaylistItem: (buttonId: string, itemId: string) => void
  isFaderWheelEnabled: boolean
  faderWheelSensitivity: FaderWheelSensitivity
  faderMiddleClickAction: FaderMiddleClickAction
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

export function SoundEffectsPanel({
  buttons,
  volume,
  buttonPlaybackStates,
  buttonPlaybackProgress,
  buttonPlaybackDurations,
  audioOutputDevices,
  getOutputDeviceLabel,
  onToggleMute,
  onToggleFade,
  onToggleButtonFade,
  onPlayButton,
  onPauseButton,
  onRestartButton,
  onButtonProgressChange,
  onVolumeChange,
  onButtonVolumeChange,
  onButtonRepeatAlwaysChange,
  onButtonOutputDeviceChange,
  onChooseOutputDevice,
  onTestOutput,
  onRenameButton,
  onAssignAudio,
  onRemoveAudio,
  onMoveCard,
  onAssignPlaylistItem,
  isFaderWheelEnabled,
  faderWheelSensitivity,
  faderMiddleClickAction,
}: SoundEffectsPanelProps) {
  const contextMenuRef = useRef<HTMLDivElement | null>(null)
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const lastAudibleButtonVolumesRef = useRef<Record<string, number>>({})
  const [contextMenu, setContextMenu] = useState<{ buttonId: string; x: number; y: number } | null>(null)
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null)
  const [moveSourceButtonId, setMoveSourceButtonId] = useState<string | null>(null)
  const [moveTargetButtonId, setMoveTargetButtonId] = useState<string>('')
  const [dragSourceButtonId, setDragSourceButtonId] = useState<string | null>(null)
  const [dragTargetButtonId, setDragTargetButtonId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [validationMessage, setValidationMessage] = useState('')

  function formatEffectTime(seconds: number) {
    const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
    const minutes = Math.floor(safeSeconds / 60)
    const remainingSeconds = safeSeconds % 60

    return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
  }

  useEffect(() => {
    if (!contextMenu) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (contextMenuRef.current?.contains(event.target as Node)) {
        return
      }

      setContextMenu(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setContextMenu(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [contextMenu])

  useEffect(() => {
    if (!renameTargetId) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      renameInputRef.current?.focus()
      renameInputRef.current?.select()
    }, 10)

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeRenameDialog()
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [renameTargetId])

  useEffect(() => {
    if (!moveSourceButtonId) {
      return
    }

    const fallbackTarget = buttons.find((button) => button.id !== moveSourceButtonId)?.id ?? ''
    setMoveTargetButtonId(fallbackTarget)

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeMoveDialog()
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [buttons, moveSourceButtonId])

  function closeRenameDialog() {
    setRenameTargetId(null)
    setDraftName('')
    setValidationMessage('')
  }

  function closeMoveDialog() {
    setMoveSourceButtonId(null)
    setMoveTargetButtonId('')
  }

  function handleButtonContextMenu(event: ReactMouseEvent<HTMLElement>, buttonId: string) {
    event.preventDefault()
    setContextMenu({
      buttonId,
      ...getClampedMenuPosition(event.clientX, event.clientY, 232, 260),
    })
  }

  function openRenameDialog() {
    if (!contextMenu) {
      return
    }

    const selectedButton = buttons.find((button) => button.id === contextMenu.buttonId)
    setDraftName(selectedButton?.name ?? '')
    setRenameTargetId(contextMenu.buttonId)
    setContextMenu(null)
  }

  function openMoveDialog() {
    if (!contextMenu) {
      return
    }

    setMoveSourceButtonId(contextMenu.buttonId)
    setContextMenu(null)
  }

  async function handleAssignAudioClick() {
    if (!contextMenu) {
      return
    }

    const targetId = contextMenu.buttonId
    setContextMenu(null)
    await onAssignAudio(targetId)
  }

  function handleRestartAudioClick(shouldPlay: boolean) {
    if (!contextMenu) {
      return
    }

    onRestartButton(contextMenu.buttonId, shouldPlay)
    setContextMenu(null)
  }

  function isSavedDeviceDisconnected(deviceId: string) {
    return deviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && !audioOutputDevices.some((device) => device.deviceId === deviceId)
  }

  function getMenuButton() {
    if (!contextMenu) {
      return null
    }

    return buttons.find((button) => button.id === contextMenu.buttonId) ?? null
  }

  async function handleChooseOutputClick() {
    if (!contextMenu) {
      return
    }

    const targetId = contextMenu.buttonId
    setContextMenu(null)
    await onChooseOutputDevice(targetId)
  }

  async function handleTestOutputClick() {
    const selectedButton = getMenuButton()

    if (!selectedButton) {
      return
    }

    setContextMenu(null)
    await onTestOutput(selectedButton.outputDeviceId)
  }

  function handleRemoveAudioClick() {
    if (!contextMenu) {
      return
    }

    onRemoveAudio(contextMenu.buttonId)
    setContextMenu(null)
  }

  function submitMoveCard() {
    if (!moveSourceButtonId || !moveTargetButtonId || moveSourceButtonId === moveTargetButtonId) {
      return
    }

    onMoveCard(moveSourceButtonId, moveTargetButtonId)
    closeMoveDialog()
  }

  function submitRename() {
    if (!renameTargetId) {
      return
    }

    const trimmedName = draftName.trim()

    if (!trimmedName) {
      setValidationMessage('Digite um nome para o botão.')
      return
    }

    onRenameButton(renameTargetId, trimmedName)
    closeRenameDialog()
  }

  function handleRenameInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitRename()
    }
  }

  function handleVolumeSliderChange(event: ChangeEvent<HTMLInputElement>) {
    onVolumeChange(Number(event.target.value) / 1000)
  }

  function handleMainVolumeWheel(event: ReactWheelEvent<HTMLInputElement>) {
    if (!isFaderWheelEnabled) {
      return
    }

    event.preventDefault()

    onVolumeChange(
      getNextFaderWheelValue({
        currentValue: volume,
        step: getFaderWheelStep(faderWheelSensitivity, { isFineAdjustment: event.shiftKey }),
        deltaY: event.deltaY,
        deltaX: event.deltaX,
      }),
    )
  }

  function toggleButtonMute(buttonId: string, currentVolume: number) {
    if (currentVolume > 0.0001) {
      lastAudibleButtonVolumesRef.current[buttonId] = currentVolume
      onButtonVolumeChange(buttonId, 0)
      return
    }

    onButtonVolumeChange(buttonId, Math.max(0.05, lastAudibleButtonVolumesRef.current[buttonId] || 1))
  }

  function handleButtonWheel(event: ReactWheelEvent<HTMLInputElement>, buttonId: string, currentVolume: number) {
    if (!isFaderWheelEnabled) {
      return
    }

    event.preventDefault()

    onButtonVolumeChange(
      buttonId,
      getNextFaderWheelValue({
        currentValue: currentVolume,
        step: getFaderWheelStep(faderWheelSensitivity, { isFineAdjustment: event.shiftKey }),
        deltaY: event.deltaY,
        deltaX: event.deltaX,
      }),
    )
  }

  function handleMainVolumeMiddleMouseDown(event: ReactMouseEvent<HTMLInputElement>) {
    if (event.button !== 1) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    if (faderMiddleClickAction === 'mute') {
      onToggleMute()
      return
    }

    if (faderMiddleClickAction === 'fade') {
      onToggleFade()
    }
  }

  function handleButtonVolumeMiddleMouseDown(
    event: ReactMouseEvent<HTMLInputElement>,
    buttonId: string,
    currentVolume: number,
  ) {
    if (event.button !== 1) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    if (faderMiddleClickAction === 'mute') {
      toggleButtonMute(buttonId, currentVolume)
      return
    }

    if (faderMiddleClickAction === 'fade') {
      onToggleButtonFade(buttonId)
    }
  }

  function getDraggedPlaylistItemId(event: DragEvent<HTMLElement>) {
    return event.dataTransfer.getData('text/plain').trim()
  }

  function getDraggedEffectCardId(event: DragEvent<HTMLElement>) {
    return event.dataTransfer.getData(EFFECT_CARD_MIME).trim()
  }

  function handleButtonDragStart(event: DragEvent<HTMLDivElement>, buttonId: string) {
    if (event.target instanceof HTMLInputElement) {
      event.preventDefault()
      return
    }

    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(EFFECT_CARD_MIME, buttonId)
    setDragSourceButtonId(buttonId)
    setDragTargetButtonId(null)
  }

  function handleButtonDragEnd() {
    setDragSourceButtonId(null)
    setDragTargetButtonId(null)
  }

  function handleButtonDragEnter(event: DragEvent<HTMLDivElement>, buttonId: string) {
    const isEffectCardDrag = event.dataTransfer.types.includes(EFFECT_CARD_MIME)
    const isPlaylistItemDrag = event.dataTransfer.types.includes('text/plain')

    if (!isEffectCardDrag && !isPlaylistItemDrag) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = isEffectCardDrag ? 'move' : 'copy'
    setDragTargetButtonId(buttonId)
  }

  function handleButtonDragOver(event: DragEvent<HTMLDivElement>, buttonId: string) {
    const isEffectCardDrag = event.dataTransfer.types.includes(EFFECT_CARD_MIME)
    const isPlaylistItemDrag = event.dataTransfer.types.includes('text/plain')

    if (!isEffectCardDrag && !isPlaylistItemDrag) {
      return
    }

    event.preventDefault()
    event.dataTransfer.dropEffect = isEffectCardDrag ? 'move' : 'copy'
    setDragTargetButtonId(buttonId)
  }

  function handleButtonDrop(event: DragEvent<HTMLDivElement>, buttonId: string) {
    event.preventDefault()
    const draggedEffectCardId = getDraggedEffectCardId(event)
    const itemId = getDraggedPlaylistItemId(event)
    setDragSourceButtonId(null)
    setDragTargetButtonId(null)

    if (draggedEffectCardId && draggedEffectCardId !== buttonId) {
      onMoveCard(draggedEffectCardId, buttonId)
      return
    }

    if (itemId) {
      onAssignPlaylistItem(buttonId, itemId)
    }
  }

  function handlePrimaryAction(buttonId: string, playbackState: 'idle' | 'loading' | 'playing' | 'paused') {
    if (playbackState === 'loading') {
      return
    }

    if (playbackState === 'playing') {
      onPauseButton(buttonId)
      return
    }

    onPlayButton(buttonId)
  }

  const isVolumeOn = volume > 0.0001
  const shouldOpenEffectSubmenusToLeft = Boolean(contextMenu && contextMenu.x + 232 + 360 > window.innerWidth - 12)
  const shouldOpenEffectSubmenusUpward = Boolean(contextMenu && contextMenu.y + 420 > window.innerHeight - 12)

  return (
    <>
      <article className="track-panel effect-panel accent-ocean">
        <div className="effects-grid" role="group" aria-label="Pads de efeitos sonoros">
          {buttons.map((button) => {
            const isConfigured = Boolean(button.audioFile)
            const playbackState = buttonPlaybackStates[button.id] ?? 'idle'
            const isPlaying = playbackState === 'playing'
            const isLoading = playbackState === 'loading'
            const isOutputDisconnected = isSavedDeviceDisconnected(button.outputDeviceId)
            const playbackProgress = Math.min(1, Math.max(0, buttonPlaybackProgress[button.id] ?? 0))
            const playbackDuration = buttonPlaybackDurations[button.id] ?? 0
            const primaryActionLabel = isLoading
              ? 'Carregando efeito'
              : isPlaying
                ? 'Pausar efeito'
                : playbackState === 'paused'
                  ? 'Continuar efeito'
                  : 'Tocar efeito'

            return (
              <div
                key={button.id}
                className={`effect-pad ${isConfigured ? 'is-configured' : 'is-empty'} ${isPlaying ? 'is-active' : ''} ${isLoading ? 'is-loading' : ''} ${
                  dragTargetButtonId === button.id ? 'is-drop-target' : ''
                } ${dragSourceButtonId === button.id ? 'is-drag-source' : ''} ${isOutputDisconnected ? 'has-missing-output' : ''}`}
                onContextMenu={(event) => handleButtonContextMenu(event, button.id)}
                onDragEnter={(event) => handleButtonDragEnter(event, button.id)}
                onDragOver={(event) => handleButtonDragOver(event, button.id)}
                onDragLeave={() => {
                  if (dragTargetButtonId === button.id) {
                    setDragTargetButtonId(null)
                  }
                }}
                onDrop={(event) => handleButtonDrop(event, button.id)}
                title={isOutputDisconnected ? `Saída indisponível: ${getOutputDeviceLabel(button.outputDeviceId)}` : undefined}
              >
                <div
                  className="effect-pad-main"
                  draggable
                  onDragStart={(event) => handleButtonDragStart(event, button.id)}
                  onDragEnd={handleButtonDragEnd}
                  onClick={() => handlePrimaryAction(button.id, playbackState)}
                  title={button.audioFile ? `${button.name} - ${button.audioFile.name}` : `${button.name} - Sem arquivo`}
                  aria-label={
                    button.audioFile
                      ? `${isLoading ? 'Carregando' : isPlaying ? 'Tocando' : playbackState === 'paused' ? 'Pausado' : 'Pronto'} efeito ${button.name}`
                      : `Botão ${button.name} sem arquivo associado`
                  }
                >
                  <span className="effect-pad-name">{button.name}</span>
                  {isOutputDisconnected ? (
                    <span className="effect-output-warning" aria-label={`Saída indisponível: ${getOutputDeviceLabel(button.outputDeviceId)}`}>
                      !
                    </span>
                  ) : null}
                  <MiniPlaybackGraph isPlaying={isPlaying} />
                  <div className="effect-pad-actions" role="group" aria-label={`Controles do efeito ${button.name}`}>
                    <button
                      className="effect-transport-button"
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        handlePrimaryAction(button.id, playbackState)
                      }}
                      disabled={!button.audioFile || isLoading}
                      title={primaryActionLabel}
                      aria-label={`${primaryActionLabel} ${button.name}`}
                    >
                      <span className={`effect-transport-icon ${isPlaying ? 'is-pause' : 'is-play'}`} aria-hidden="true" />
                    </button>
                    <button
                      className={`effect-repeat-button ${button.repeatAlways ? 'is-active' : ''}`}
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation()
                        onButtonRepeatAlwaysChange(button.id, !button.repeatAlways)
                      }}
                      disabled={!button.audioFile}
                      title={button.repeatAlways ? 'Desativar repetir sempre' : 'Ativar repetir sempre'}
                      aria-label={button.repeatAlways ? `Desativar repetir sempre para ${button.name}` : `Ativar repetir sempre para ${button.name}`}
                      aria-pressed={button.repeatAlways}
                    >
                      <img className="effect-repeat-icon" src={repetirEfeitoIcon} alt="" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="effect-pad-side">
                  <label className="effect-card-volume" aria-label={`Volume do efeito ${button.name}`}>
                    <input
                      type="range"
                      min="0"
                      max="1000"
                      step="1"
                      value={Math.round(button.volume * 1000)}
                      onChange={(event) => onButtonVolumeChange(button.id, Number(event.target.value) / 1000)}
                      onWheel={(event) => handleButtonWheel(event, button.id, button.volume)}
                      onMouseDown={(event) => handleButtonVolumeMiddleMouseDown(event, button.id, button.volume)}
                      style={{ '--effect-card-volume-progress': `${button.volume * 100}%` } as CSSProperties}
                    />
                  </label>
                </div>
                <div className="effect-progress-wrapper">
                  <span className="effect-progress-time is-current">{formatEffectTime(playbackProgress * playbackDuration)}</span>
                  <input
                    className="effect-progress-input"
                    type="range"
                    min="0"
                    max="1000"
                    value={Math.round(playbackProgress * 1000)}
                    disabled={!button.audioFile || isLoading}
                    draggable={false}
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                    onDragStart={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                    }}
                    onChange={(event) => onButtonProgressChange(button.id, Number(event.target.value) / 1000)}
                    aria-label={`Progresso do efeito ${button.name}`}
                  />
                  <span className="effect-progress-time is-duration">{formatEffectTime(playbackDuration)}</span>
                </div>
              </div>
            )
          })}
        </div>

        <div className="volume-row effect-volume-row">
          <button
            className={`volume-toggle-button effect-volume-toggle ${isVolumeOn ? 'is-on' : 'is-off'}`}
            type="button"
            onClick={onToggleMute}
            aria-label={isVolumeOn ? 'Desativar volume dos efeitos' : 'Ativar volume dos efeitos'}
            title={isVolumeOn ? 'Volume On' : 'Volume Off'}
          >
            <img
              className="volume-toggle-icon"
              src={isVolumeOn ? comSomIcon : semSomIcon}
              alt=""
              aria-hidden="true"
            />
          </button>
          <div className="volume-main">
            <input
              type="range"
              min="0"
              max="1000"
              step="1"
              value={Math.round(volume * 1000)}
              onChange={handleVolumeSliderChange}
              onWheel={handleMainVolumeWheel}
              onMouseDown={handleMainVolumeMiddleMouseDown}
            />
            <span>{Math.round(volume * 100)}%</span>
          </div>
        </div>
      </article>

      {typeof document !== 'undefined' && contextMenu
        ? createPortal(
            <div
              ref={contextMenuRef}
              className={`track-context-menu effect-context-menu ${shouldOpenEffectSubmenusToLeft ? 'opens-submenus-left' : ''} ${
                shouldOpenEffectSubmenusUpward ? 'opens-submenus-upward' : ''
              }`}
              style={{ left: contextMenu.x, top: contextMenu.y }}
              role="menu"
              aria-label="Ações do efeito sonoro"
            >
              {getMenuButton()?.audioFile ? (
                <>
                  <button className="track-context-item" type="button" role="menuitem" onClick={openRenameDialog}>
                    Nomear Card
                  </button>
                  <div className="effect-submenu-wrap">
                    <button className="track-context-item effect-submenu-trigger" type="button" role="menuitem" aria-haspopup="menu">
                      Reiniciar Música
                      <span className="effect-submenu-chevron" aria-hidden="true">
                        ▸
                      </span>
                    </button>
                    <div className="track-context-menu effect-restart-submenu" role="menu" aria-label="Opções para reiniciar música">
                      <button className="track-context-item" type="button" role="menuitem" onClick={() => handleRestartAudioClick(true)}>
                        Reiniciar e Executar
                      </button>
                      <button className="track-context-item" type="button" role="menuitem" onClick={() => handleRestartAudioClick(false)}>
                        Reiniciar e Pausar
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
              <button className="track-context-item" type="button" role="menuitem" onClick={() => void handleAssignAudioClick()}>
              {getMenuButton()?.audioFile ? 'Substituir Música' : 'Inserir Música'}
              </button>
              {getMenuButton()?.audioFile ? (
                <>
                  <button className="track-context-item" type="button" role="menuitem" onClick={handleRemoveAudioClick}>
                    Retirar Música
                  </button>
                  <button className="track-context-item" type="button" role="menuitem" onClick={openMoveDialog}>
                    Mover Card
                  </button>
                </>
              ) : null}
              <div className="effect-submenu-wrap">
                <button className="track-context-item effect-submenu-trigger" type="button" role="menuitem" aria-haspopup="menu">
                  Saída de Áudio
                  <span className="effect-submenu-chevron" aria-hidden="true">
                    ▸
                  </span>
                </button>
                <div className="track-context-menu effect-output-submenu" role="menu" aria-label="Saída de áudio do efeito">
                  {(() => {
                    const selectedButton = getMenuButton()
                    const selectedOutputDeviceId = selectedButton?.outputDeviceId ?? DEFAULT_AUDIO_OUTPUT_DEVICE_ID
                    return audioOutputDevices.map((device) => (
                      <button
                        key={device.deviceId}
                        className={`track-context-item effect-output-item ${selectedOutputDeviceId === device.deviceId ? 'is-selected' : ''}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selectedOutputDeviceId === device.deviceId}
                        onClick={() => {
                          if (!contextMenu) {
                            return
                          }

                          onButtonOutputDeviceChange(contextMenu.buttonId, device.deviceId)
                          setContextMenu(null)
                        }}
                      >
                        {device.label}
                      </button>
                    ))
                  })()}
                  <button className="track-context-item" type="button" role="menuitem" onClick={() => void handleChooseOutputClick()}>
                    Escolher outra saída...
                  </button>
                  <button className="track-context-item" type="button" role="menuitem" onClick={() => void handleTestOutputClick()}>
                    Testar Saída
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && renameTargetId
        ? createPortal(
            <div className="track-dialog-backdrop" role="presentation" onClick={closeRenameDialog}>
              <div
                className="track-dialog effect-rename-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="effect-rename-dialog-title"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="track-dialog-header">
                  <span className="track-dialog-eyebrow">Efeitos Sonoros</span>
                  <h2 id="effect-rename-dialog-title" className="track-dialog-title">
                    Nome do Card
                  </h2>
                </div>

                <div className="track-dialog-actions effect-rename-dialog-actions effect-rename-dialog-actions--top">
                  <button className="track-dialog-button is-secondary" type="button" onClick={closeRenameDialog}>
                    Cancelar
                  </button>
                  <button className="track-dialog-button is-primary" type="button" onClick={submitRename}>
                    Salvar
                  </button>
                </div>

                <label className="track-dialog-field effect-rename-dialog-field">
                  <input
                    ref={renameInputRef}
                    className="track-dialog-input effect-rename-dialog-input"
                    type="text"
                    value={draftName}
                    onChange={(event) => {
                      setDraftName(event.target.value)
                      if (validationMessage) {
                        setValidationMessage('')
                      }
                    }}
                    onKeyDown={handleRenameInputKeyDown}
                    spellCheck={false}
                  />
                </label>

                <div className="track-dialog-feedback effect-rename-dialog-feedback" aria-live="polite">
                  {validationMessage}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && moveSourceButtonId
        ? createPortal(
            <div className="track-dialog-backdrop" role="presentation" onClick={closeMoveDialog}>
              <div className="track-dialog effect-move-dialog" role="dialog" aria-modal="true" aria-labelledby="effect-move-dialog-title" onClick={(event) => event.stopPropagation()}>
                <div className="track-dialog-header">
                  <span className="track-dialog-eyebrow">Efeitos Sonoros</span>
                  <h2 id="effect-move-dialog-title" className="track-dialog-title">
                    Mover Card
                  </h2>
                  <p className="track-dialog-text">Escolha para qual card deseja mover este conteúdo.</p>
                </div>

                <div className="effect-move-options" role="radiogroup" aria-label="Destino do card">
                  {buttons
                    .filter((button) => button.id !== moveSourceButtonId)
                    .map((button) => (
                      <button
                        key={button.id}
                        className={`effect-move-option ${moveTargetButtonId === button.id ? 'is-selected' : ''} ${
                          button.audioFile ? 'has-audio' : ''
                        }`}
                        type="button"
                        onClick={() => setMoveTargetButtonId(button.id)}
                        aria-pressed={moveTargetButtonId === button.id}
                      >
                        <span className="effect-move-option-name">{button.name}</span>
                        {button.audioFile ? <span className="effect-move-option-audio">{button.audioFile.name}</span> : null}
                      </button>
                    ))}
                </div>

                <div className="track-dialog-feedback effect-move-feedback" aria-live="polite">
                  {(() => {
                    const targetButton = buttons.find((button) => button.id === moveTargetButtonId)

                    if (!targetButton?.audioFile) {
                      return ''
                    }

                    return `A música "${targetButton.audioFile.name}" deste card irá entrar no card atual.`
                  })()}
                </div>

                <div className="track-dialog-actions">
                  <button className="track-dialog-button is-secondary" type="button" onClick={closeMoveDialog}>
                    Cancelar
                  </button>
                  <button className="track-dialog-button is-primary" type="button" onClick={submitMoveCard} disabled={!moveTargetButtonId}>
                    Mover
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
