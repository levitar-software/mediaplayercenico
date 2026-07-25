import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import './CrossfaderControl.css'
import { NumberStepper } from './NumberStepper'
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
  microphoneModeTargetVolumePercent: number
  onMicrophoneModeTargetVolumePercentChange: (volume: number) => void
  microphoneModeFadeSeconds: number
  onMicrophoneModeFadeSecondsChange: (seconds: number) => void
  minMicrophoneModeFadeSeconds: number
  maxMicrophoneModeFadeSeconds: number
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
  microphoneModeTargetVolumePercent,
  onMicrophoneModeTargetVolumePercentChange,
  microphoneModeFadeSeconds,
  onMicrophoneModeFadeSecondsChange,
  minMicrophoneModeFadeSeconds,
  maxMicrophoneModeFadeSeconds,
  isFaderWheelEnabled,
  faderWheelSensitivity,
  faderMiddleClickAction,
  onToggleMasterMute,
  onToggleMasterFade,
}: CrossfaderControlProps) {
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [microphoneMenuPosition, setMicrophoneMenuPosition] = useState<{ x: number; y: number } | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isMicrophoneDialogOpen, setIsMicrophoneDialogOpen] = useState(false)
  const [draftSeconds, setDraftSeconds] = useState(String(seconds))
  const [draftMicrophoneVolume, setDraftMicrophoneVolume] = useState(String(microphoneModeTargetVolumePercent))
  const [draftMicrophoneFadeSeconds, setDraftMicrophoneFadeSeconds] = useState(String(microphoneModeFadeSeconds))
  const [validationMessage, setValidationMessage] = useState('')
  const menuRef = useRef<HTMLDivElement | null>(null)
  const microphoneMenuRef = useRef<HTMLDivElement | null>(null)
  const dialogInputRef = useRef<HTMLInputElement | null>(null)
  const microphoneDialogInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!menuPosition && !microphoneMenuPosition) {
      return
    }

    function handlePointerDown(event: MouseEvent) {
      if (menuRef.current?.contains(event.target as Node) || microphoneMenuRef.current?.contains(event.target as Node)) {
        return
      }

      setMenuPosition(null)
      setMicrophoneMenuPosition(null)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuPosition(null)
        setMicrophoneMenuPosition(null)
      }
    }

    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [menuPosition, microphoneMenuPosition])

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
    if (!isMicrophoneDialogOpen) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      microphoneDialogInputRef.current?.focus()
      microphoneDialogInputRef.current?.select()
    }, 10)

    return () => window.clearTimeout(focusTimer)
  }, [isMicrophoneDialogOpen])

  useEffect(() => {
    if (!isDialogOpen && !isMicrophoneDialogOpen) {
      return
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsDialogOpen(false)
        setIsMicrophoneDialogOpen(false)
        setValidationMessage('')
        setDraftSeconds(String(seconds))
        setDraftMicrophoneVolume(String(microphoneModeTargetVolumePercent))
        setDraftMicrophoneFadeSeconds(String(microphoneModeFadeSeconds))
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isDialogOpen, isMicrophoneDialogOpen, microphoneModeFadeSeconds, microphoneModeTargetVolumePercent, seconds])

  function handleContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    setMenuPosition({ x: event.clientX, y: event.clientY })
  }

  function handleMicrophoneContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    setMicrophoneMenuPosition({ x: event.clientX, y: event.clientY })
  }

  function handleEditMicrophoneVolume() {
    setMicrophoneMenuPosition(null)
    setDraftMicrophoneVolume(String(microphoneModeTargetVolumePercent))
    setDraftMicrophoneFadeSeconds(String(microphoneModeFadeSeconds))
    setValidationMessage('')
    setIsMicrophoneDialogOpen(true)
  }

  function closeMicrophoneDialog() {
    setIsMicrophoneDialogOpen(false)
    setValidationMessage('')
    setDraftMicrophoneVolume(String(microphoneModeTargetVolumePercent))
    setDraftMicrophoneFadeSeconds(String(microphoneModeFadeSeconds))
  }

  function submitMicrophoneVolume() {
    const nextVolume = Number(draftMicrophoneVolume.trim())
    const nextFadeSeconds = Number.parseInt(draftMicrophoneFadeSeconds.trim(), 10)

    if (!Number.isFinite(nextVolume) || !Number.isInteger(nextVolume) || nextVolume < 0 || nextVolume > 100) {
      setValidationMessage('Digite um percentual inteiro entre 0% e 100%.')
      return
    }

    if (!Number.isInteger(nextFadeSeconds) || nextFadeSeconds < minMicrophoneModeFadeSeconds || nextFadeSeconds > maxMicrophoneModeFadeSeconds) {
      setValidationMessage(`Digite um tempo inteiro entre ${minMicrophoneModeFadeSeconds}s e ${maxMicrophoneModeFadeSeconds}s.`)
      return
    }

    onMicrophoneModeTargetVolumePercentChange(nextVolume)
    onMicrophoneModeFadeSecondsChange(nextFadeSeconds)
    setIsMicrophoneDialogOpen(false)
    setValidationMessage('')
  }

  function adjustMicrophoneFadeSeconds(delta: number) {
    const currentValue = Number.parseInt(draftMicrophoneFadeSeconds, 10)
    const baseValue = Number.isInteger(currentValue) ? currentValue : microphoneModeFadeSeconds
    const nextValue = Math.min(maxMicrophoneModeFadeSeconds, Math.max(minMicrophoneModeFadeSeconds, baseValue + delta))
    setDraftMicrophoneFadeSeconds(String(nextValue))
    setValidationMessage('')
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

    const nextVolume = getNextFaderWheelValue({
      currentValue: masterVolume,
      step: getFaderWheelStep(faderWheelSensitivity, { isFineAdjustment: event.shiftKey }) * 100,
      deltaY: event.deltaY,
      deltaX: event.deltaX,
      min: 0,
      max: 100,
    })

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
          <span
            className={`master-volume-value ${shouldShowMasterVolumeValue(masterVolume) ? '' : 'is-hidden'}`}
            aria-hidden={!shouldShowMasterVolumeValue(masterVolume)}
          >
            {masterVolume}%
          </span>
          <div className="master-volume-slider-shell">
            <input
              className="master-volume-slider"
              type="range"
              min="0"
              max="1000"
              step="1"
              value={Math.round(masterVolume * 10)}
              onChange={(event) => onMasterVolumeChange(Number(event.target.value) / 10)}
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
          onContextMenu={handleMicrophoneContextMenu}
          title={
            isMicrophoneModeActive
              ? 'Desativar Modo Orador e restaurar os faders anteriores'
              : `Ativar Modo Orador e reduzir o Volume Master para ${microphoneModeTargetVolumePercent}%`
          }
          aria-label={
            isMicrophoneModeActive
              ? 'Desativar Modo Orador e restaurar os faders anteriores'
              : `Ativar Modo Orador e reduzir o Volume Master para ${microphoneModeTargetVolumePercent}%`
          }
        >
          <span className="microphone-mode-label">Modo Orador</span>
          <span className="microphone-mode-target-volume">{microphoneModeTargetVolumePercent}%</span>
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
              Personalizar Tempo
            </button>
          </div>
        ) : null}

        {microphoneMenuPosition ? (
          <div
            ref={microphoneMenuRef}
            className="crossfader-context-menu"
            style={{ left: microphoneMenuPosition.x, top: microphoneMenuPosition.y }}
            role="menu"
          >
            <button className="crossfader-context-item" type="button" onClick={handleEditMicrophoneVolume} role="menuitem">
              Personalizar Volume/Tempo
            </button>
          </div>
        ) : null}
      </div>

      {typeof document !== 'undefined' && isDialogOpen
        ? createPortal(
        <div className="crossfader-dialog-backdrop" role="presentation" onClick={closeDialog}>
          <div
            className="crossfader-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Configurar tempo do crossfader"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="crossfader-dialog-title">Tempo do Crossfader</h2>

            <div className="crossfader-dialog-field crossfader-dialog-field-compact">
              <span className="crossfader-dialog-label">Tempo em segundos</span>
              <NumberStepper
                inputRef={dialogInputRef}
                inputClassName="crossfader-dialog-input"
                value={draftSeconds}
                min={minSeconds}
                max={maxSeconds}
                ariaLabel="Tempo do Crossfader"
                onChange={(value) => {
                  setDraftSeconds(value)
                  if (validationMessage) {
                    setValidationMessage('')
                  }
                }}
                onKeyDown={handleDialogKeyDown}
              />
            </div>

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
        </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && isMicrophoneDialogOpen
        ? createPortal(
        <div className="crossfader-dialog-backdrop" role="presentation" onClick={closeMicrophoneDialog}>
          <div
            className="crossfader-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Configurar volume e tempo do Modo Orador"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="crossfader-dialog-title">Volume e Tempo do Modo Orador</h2>

            <label className="crossfader-dialog-field crossfader-dialog-field-compact">
              <span className="crossfader-dialog-label">Percentual do volume</span>
              <NumberStepper
                inputRef={microphoneDialogInputRef}
                inputClassName="crossfader-dialog-input"
                min={0}
                max={100}
                value={draftMicrophoneVolume}
                ariaLabel="Percentual do volume"
                onChange={(value) => {
                  setDraftMicrophoneVolume(value)
                  if (validationMessage) setValidationMessage('')
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    submitMicrophoneVolume()
                  }
                }}
              />
            </label>

            <div className="crossfader-dialog-field crossfader-dialog-field-compact">
              <span className="crossfader-dialog-label">Tempo em segundos</span>
              <span className="crossfader-dialog-stepper">
                <button
                  className="crossfader-dialog-stepper-button"
                  type="button"
                  onClick={() => adjustMicrophoneFadeSeconds(-1)}
                  aria-label="Diminuir tempo em um segundo"
                >
                  −
                </button>
                <input
                  className="crossfader-dialog-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={draftMicrophoneFadeSeconds}
                  onChange={(event) => {
                    setDraftMicrophoneFadeSeconds(event.target.value.replace(/[^0-9]/g, ''))
                    if (validationMessage) setValidationMessage('')
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      submitMicrophoneVolume()
                    }
                  }}
                />
                <button
                  className="crossfader-dialog-stepper-button"
                  type="button"
                  onClick={() => adjustMicrophoneFadeSeconds(1)}
                  aria-label="Aumentar tempo em um segundo"
                >
                  +
                </button>
              </span>
            </div>

            <div className="crossfader-dialog-feedback" aria-live="polite">
              {validationMessage || `Valores atuais: ${microphoneModeTargetVolumePercent}% em ${microphoneModeFadeSeconds}s`}
            </div>

            <div className="crossfader-dialog-actions">
              <button className="crossfader-dialog-button is-secondary" type="button" onClick={closeMicrophoneDialog}>
                Cancelar
              </button>
              <button className="crossfader-dialog-button is-primary" type="button" onClick={submitMicrophoneVolume}>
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
}
