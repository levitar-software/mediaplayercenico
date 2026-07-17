import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import './CrossfaderControl.css'
import {
  getFaderWheelStep,
  getNextFaderWheelValue,
  type FaderMiddleClickAction,
  type FaderWheelSensitivity,
} from '../utils/faderWheel'
import { shouldShowMasterVolumeValue } from '../utils/masterVolumeDisplay'

const crossoverArrows = new URL('../../assets/setasCrossover.png', import.meta.url).href
const microphoneModeIcon = new URL('../../assets/microfoneModo.png', import.meta.url).href

interface CrossfaderControlProps {
  seconds: number
  isTransitioning: boolean
  onAutoTransition: () => void
  onSecondsChange: (seconds: number) => void
  minSeconds: number
  maxSeconds: number
  masterVolume: number
  onMasterVolumeChange: (volume: number) => void
  onMicrophoneMode: () => void
  isMicrophoneModeActive: boolean
  isFaderWheelEnabled: boolean
  faderWheelSensitivity: FaderWheelSensitivity
  faderMiddleClickAction: FaderMiddleClickAction
  onToggleMasterMute: () => void
  onToggleMasterFade: () => void
}

export function CrossfaderControl({
  seconds,
  isTransitioning,
  onAutoTransition,
  onSecondsChange,
  minSeconds,
  maxSeconds,
  masterVolume,
  onMasterVolumeChange,
  onMicrophoneMode,
  isMicrophoneModeActive,
  isFaderWheelEnabled,
  faderWheelSensitivity,
  faderMiddleClickAction,
  onToggleMasterMute,
  onToggleMasterFade,
}: CrossfaderControlProps) {
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [draftSeconds, setDraftSeconds] = useState(String(seconds))
  const [validationMessage, setValidationMessage] = useState('')
  const menuRef = useRef<HTMLDivElement | null>(null)
  const dialogInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!menuPosition) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (menuRef.current?.contains(event.target as Node)) {
        return
      }

      setMenuPosition(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuPosition(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [menuPosition])

  useEffect(() => {
    if (!isDialogOpen) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      dialogInputRef.current?.focus()
      dialogInputRef.current?.select()
    }, 10)

    return () => {
      window.clearTimeout(focusTimer)
    }
  }, [isDialogOpen])

  useEffect(() => {
    if (!isDialogOpen) {
      return
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsDialogOpen(false)
        setValidationMessage('')
        setDraftSeconds(String(seconds))
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isDialogOpen, seconds])

  function handleContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    setMenuPosition({ x: event.clientX, y: event.clientY })
  }

  function handleEditSeconds() {
    setMenuPosition(null)
    setDraftSeconds(String(seconds))
    setValidationMessage('')
    setIsDialogOpen(true)
  }

  function closeDialog() {
    setIsDialogOpen(false)
    setValidationMessage('')
    setDraftSeconds(String(seconds))
  }

  function submitSeconds() {
    const nextSeconds = Number.parseInt(draftSeconds.trim(), 10)

    if (Number.isNaN(nextSeconds)) {
      setValidationMessage('Digite um valor inteiro em segundos.')
      return
    }

    if (nextSeconds < minSeconds || nextSeconds > maxSeconds) {
      setValidationMessage(`Escolha um valor entre ${minSeconds}s e ${maxSeconds}s.`)
      return
    }

    onSecondsChange(nextSeconds)
    setIsDialogOpen(false)
    setValidationMessage('')
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitSeconds()
    }
  }

  function handleMasterVolumeWheel(event: ReactWheelEvent<HTMLInputElement>) {
    if (!isFaderWheelEnabled) {
      return
    }

    event.preventDefault()

    const nextVolume = Math.round(
      getNextFaderWheelValue({
        currentValue: masterVolume,
        step: getFaderWheelStep(faderWheelSensitivity, { isFineAdjustment: event.shiftKey }) * 100,
        deltaY: event.deltaY,
        deltaX: event.deltaX,
        min: 0,
        max: 100,
      }),
    )

    void onMasterVolumeChange(nextVolume)
  }

  function handleMasterVolumeMiddleMouseDown(event: ReactMouseEvent<HTMLInputElement>) {
    if (event.button !== 1) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    if (faderMiddleClickAction === 'mute') {
      onToggleMasterMute()
      return
    }

    if (faderMiddleClickAction === 'fade') {
      onToggleMasterFade()
    }
  }

  return (
    <>
      <div className="crossfader-control">
        <div className="master-volume-panel">
          <span className="master-volume-label">Master</span>
          {shouldShowMasterVolumeValue(masterVolume) ? <span className="master-volume-value">{masterVolume}%</span> : null}
          <div className="master-volume-slider-shell">
            <input
              className="master-volume-slider"
              type="range"
              min="0"
              max="100"
              value={masterVolume}
              onChange={(event) => onMasterVolumeChange(Number(event.target.value))}
              onWheel={handleMasterVolumeWheel}
              onMouseDown={handleMasterVolumeMiddleMouseDown}
              aria-label={`Volume master do app em ${masterVolume}%`}
            />
          </div>
        </div>

        <button
          className={`microphone-mode-button ${isMicrophoneModeActive ? 'is-active' : ''}`}
          type="button"
          onClick={onMicrophoneMode}
          title={
            isMicrophoneModeActive
              ? 'Desativar Modo Orador e restaurar os faders anteriores'
              : 'Ativar Modo Orador e reduzir os faders das duas pistas para 5%'
          }
          aria-label={
            isMicrophoneModeActive
              ? 'Desativar Modo Orador e restaurar os faders anteriores'
              : 'Ativar Modo Orador e reduzir os faders das duas pistas para 5%'
          }
        >
          <span className="microphone-mode-label">Modo Orador</span>
          <img className="microphone-mode-icon" src={microphoneModeIcon} alt="" aria-hidden="true" />
        </button>

        <div className="crossfader-stack">
          <span className="crossfader-title">Crossfader</span>

          <button
            className={`crossfader-action ${isTransitioning ? 'is-transitioning' : ''}`}
            type="button"
            onClick={onAutoTransition}
            onContextMenu={handleContextMenu}
            title="Clique para transição automática. Clique com o botão direito para alterar o tempo."
            aria-label={`Crossfader em ${seconds} segundos. Clique para transição automática. Clique com o botão direito para alterar o tempo.`}
          >
            <img className="crossfader-action-icon" src={crossoverArrows} alt="" aria-hidden="true" />
            <span className="crossfader-action-time">{seconds}s</span>
          </button>
        </div>

        {menuPosition ? (
          <div
            ref={menuRef}
            className="crossfader-context-menu"
            style={{ left: menuPosition.x, top: menuPosition.y }}
            role="menu"
          >
            <button className="crossfader-context-item" type="button" onClick={handleEditSeconds} role="menuitem">
              Alterar Tempo
            </button>
          </div>
        ) : null}
      </div>

      {isDialogOpen ? (
        <div className="crossfader-dialog-backdrop" role="presentation" onClick={closeDialog}>
          <div
            className="crossfader-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Configurar tempo do crossfader"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="crossfader-dialog-title">Tempo do Crossfader</h2>

            <label className="crossfader-dialog-field crossfader-dialog-field-compact">
              <span className="crossfader-dialog-label">Tempo em segundos</span>
              <input
                ref={dialogInputRef}
                className="crossfader-dialog-input"
                type="number"
                min={minSeconds}
                max={maxSeconds}
                step={1}
                value={draftSeconds}
                onChange={(event) => {
                  setDraftSeconds(event.target.value)
                  if (validationMessage) {
                    setValidationMessage('')
                  }
                }}
                onKeyDown={handleDialogKeyDown}
              />
            </label>

            <div className="crossfader-dialog-feedback" aria-live="polite">
              {validationMessage || `Valor atual: ${seconds}s`}
            </div>

            <div className="crossfader-dialog-actions">
              <button className="crossfader-dialog-button is-secondary" type="button" onClick={closeDialog}>
                Cancelar
              </button>
              <button className="crossfader-dialog-button is-primary" type="button" onClick={submitSeconds}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
