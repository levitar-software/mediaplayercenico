import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { NumberStepper } from './NumberStepper'
import type { LumikitCueButton, LumikitCueButtonMode, LumikitIntegrationSettings } from '../types'
import luzAcessaIcon from '../../assets/luz-acessa.png'
import luzApagadaIcon from '../../assets/luz-apagada.png'
import './LumikitPanel.css'

interface LumikitPanelProps {
  settings: LumikitIntegrationSettings
  buttons: LumikitCueButton[]
  pendingButtonIds: Set<string>
  isBlackoutActive: boolean
  onButtonCommand: (buttonId: string, command: 'press' | 'release', activeAfter?: boolean) => Promise<void>
  onBlackoutToggle: () => Promise<void>
  onUpdateButton: (buttonId: string, patch: Partial<LumikitCueButton>) => void
}

interface EditorState {
  buttonId: string
  label: string
  mode: LumikitCueButtonMode
  enabled: boolean
  color: string
  page: string
  cue: string
}

function getButtonNumber(buttonId: string) {
  const match = buttonId.match(/(\d+)$/)
  return match ? Number(match[1]) : 0
}

function getCueAddress(pathOrUrl: string) {
  const trimmedValue = pathOrUrl.trim()
  let path = trimmedValue

  if (/^https?:\/\//i.test(trimmedValue)) {
    try {
      path = new URL(trimmedValue).pathname
    } catch {
      return null
    }
  }

  const match = path.match(/^\/services\/cues_(?:press|release)\/(\d+)\/(\d+)$/)

  if (!match) {
    return null
  }

  return {
    page: match[1],
    cue: match[2],
  }
}

function getEditorCueAddress(button: LumikitCueButton) {
  return getCueAddress(button.pressPathOrUrl) ?? getCueAddress(button.releasePathOrUrl) ?? {
    page: '0',
    cue: String(getButtonNumber(button.id)),
  }
}

function buildCuePaths(page: number, cue: number) {
  return {
    pressPathOrUrl: `/services/cues_press/${page}/${cue}`,
    releasePathOrUrl: `/services/cues_release/${page}/${cue}`,
  }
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

function createEditorState(button: LumikitCueButton): EditorState {
  const cueAddress = getEditorCueAddress(button)

  return {
    buttonId: button.id,
    label: button.label,
    mode: button.mode,
    enabled: button.enabled,
    color: button.color ?? '#57d673',
    page: cueAddress.page,
    cue: cueAddress.cue,
  }
}

export function LumikitPanel({
  settings,
  buttons,
  pendingButtonIds,
  isBlackoutActive,
  onButtonCommand,
  onBlackoutToggle,
  onUpdateButton,
}: LumikitPanelProps) {
  const contextMenuRef = useRef<HTMLDivElement | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [contextMenu, setContextMenu] = useState<{ buttonId: string; x: number; y: number } | null>(null)
  const [editorMessage, setEditorMessage] = useState('')
  const momentaryPressedIdsRef = useRef(new Set<string>())
  const editorInputRef = useRef<HTMLInputElement | null>(null)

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
    if (!editor) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      editorInputRef.current?.focus()
      editorInputRef.current?.select()
    }, 10)

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeEditor()
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [editor?.buttonId])

  function closeEditor() {
    setEditor(null)
    setEditorMessage('')
  }

  function openEditor(button: LumikitCueButton) {
    setEditor(createEditorState(button))
    setEditorMessage('')
  }

  function handleButtonContextMenu(event: ReactMouseEvent<HTMLElement>, buttonId: string) {
    event.preventDefault()
    setContextMenu({
      buttonId,
      ...getClampedMenuPosition(event.clientX, event.clientY, 172, 54),
    })
  }

  function handleEditContextButton() {
    if (!contextMenu) {
      return
    }

    const button = buttons.find((candidate) => candidate.id === contextMenu.buttonId)
    setContextMenu(null)

    if (button) {
      openEditor(button)
    }
  }

  function updateEditor(patch: Partial<EditorState>) {
    setEditor((current) => (current ? { ...current, ...patch } : current))
    setEditorMessage('')
  }

  function submitEditor() {
    if (!editor) {
      return
    }

    const label = editor.label.trim()
    const page = Number(editor.page)
    const cue = Number(editor.cue)

    if (!label) {
      setEditorMessage('Digite um nome para o botão.')
      return
    }

    if (!Number.isInteger(page) || page < 0 || !Number.isInteger(cue) || cue < 0) {
      setEditorMessage('Use Página e Cue maiores ou iguais a 0.')
      return
    }

    const buttonNumber = getButtonNumber(editor.buttonId)
    const cuePaths = buildCuePaths(page, cue)

    onUpdateButton(editor.buttonId, {
      label,
      ...cuePaths,
      mode: editor.mode,
      enabled: editor.enabled,
      color: editor.color,
      actionId: `lumikit.button.${buttonNumber}.${editor.mode === 'toggle' ? 'toggle' : editor.mode === 'momentary' ? 'press' : 'press'}`,
      lastError: undefined,
    })
    closeEditor()
  }

  async function handleMomentaryRelease(buttonId: string) {
    if (!momentaryPressedIdsRef.current.has(buttonId)) {
      return
    }

    momentaryPressedIdsRef.current.delete(buttonId)
    await onButtonCommand(buttonId, 'release', false)
  }

  async function handleButtonPointerDown(event: ReactPointerEvent<HTMLButtonElement>, button: LumikitCueButton) {
    if (button.mode !== 'momentary' || event.button !== 0) {
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    momentaryPressedIdsRef.current.add(button.id)
    await onButtonCommand(button.id, 'press', true)
  }

  async function handleButtonClick(button: LumikitCueButton) {
    if (button.mode === 'momentary') {
      return
    }

    if (button.mode === 'pressOnly') {
      await onButtonCommand(button.id, 'press')
      return
    }

    if (button.isActive) {
      await onButtonCommand(button.id, 'release', false)
      return
    }

    await onButtonCommand(button.id, 'press', true)
  }

  return (
    <>
      <article className="track-panel lumikit-panel accent-ocean">
        <header className="track-header lumikit-track-header">
          <div className="track-title-row lumikit-header-fader">
            <button
              className={`volume-toggle-button lumikit-fader-toggle ${isBlackoutActive ? 'is-on' : 'is-off'}`}
              type="button"
              onClick={() => void onBlackoutToggle()}
              disabled={pendingButtonIds.has('lumikit-blackout')}
              aria-pressed={isBlackoutActive}
              aria-label={isBlackoutActive ? 'Desligar blackout' : 'Ligar blackout'}
              title="Blackout"
            >
              <img className="lumikit-blackout-icon" src={isBlackoutActive ? luzApagadaIcon : luzAcessaIcon} alt="" aria-hidden="true" />
            </button>
            <div className="volume-main lumikit-fader-main">
              <input type="range" min="0" max="100" value={0} disabled readOnly />
              <span>0%</span>
            </div>
          </div>
          <div className="track-header-actions">
            <p className="track-kicker">Cues - Lumikit Show</p>
          </div>
        </header>

        <div className="lumikit-grid" role="group" aria-label="Cues do Lumikit">
          {buttons.map((button) => {
            const isConfigured = Boolean(button.pressPathOrUrl.trim()) && (button.mode === 'pressOnly' || Boolean(button.releasePathOrUrl.trim()))
            const isPending = pendingButtonIds.has(button.id)
            const isUnavailable = !settings.enabled || !settings.host.trim() || !button.enabled || !isConfigured

            return (
              <div
                key={button.id}
                className={`lumikit-pad ${button.isActive ? 'is-active' : ''} ${button.lastError ? 'has-error' : ''} ${
                  isUnavailable ? 'is-disabled' : ''
                } ${isPending ? 'is-pending' : ''}`}
                style={button.color ? ({ '--lumikit-accent': button.color } as CSSProperties) : undefined}
                onContextMenu={(event) => handleButtonContextMenu(event, button.id)}
              >
                <button
                  className="lumikit-pad-main"
                  type="button"
                  disabled={!button.enabled || !isConfigured}
                  onClick={() => void handleButtonClick(button)}
                  onPointerDown={(event) => void handleButtonPointerDown(event, button)}
                  onPointerUp={() => void handleMomentaryRelease(button.id)}
                  onPointerCancel={() => void handleMomentaryRelease(button.id)}
                  onPointerLeave={(event) => {
                    if (event.buttons > 0) {
                      void handleMomentaryRelease(button.id)
                    }
                  }}
                  aria-pressed={button.mode === 'toggle' ? button.isActive : undefined}
                  aria-label={`${button.label} ${button.mode}`}
                >
                  <span className="lumikit-pad-label">{button.label}</span>
                  {button.lastError ? <span className="lumikit-pad-error">!</span> : null}
                </button>
              </div>
            )
          })}
        </div>
      </article>

      {typeof document !== 'undefined' && contextMenu
        ? createPortal(
            <div
              ref={contextMenuRef}
              className="track-context-menu lumikit-context-menu"
              style={{ left: contextMenu.x, top: contextMenu.y }}
              role="menu"
              aria-label="Ações da Cue"
            >
              <button className="track-context-item" type="button" role="menuitem" onClick={handleEditContextButton}>
                Editar Botão
              </button>
            </div>,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' && editor
        ? createPortal(
            <div className="track-dialog-backdrop" role="presentation" onClick={closeEditor}>
              <div className="track-dialog lumikit-editor" role="dialog" aria-modal="true" aria-labelledby="lumikit-editor-title" onClick={(event) => event.stopPropagation()}>
                <div className="track-dialog-header">
                  <span className="track-dialog-eyebrow">DMX / Lumikit</span>
                  <h2 id="lumikit-editor-title" className="track-dialog-title">
                    Configurar botão
                  </h2>
                </div>

                <div className="lumikit-editor-grid">
                  <label className="track-dialog-field lumikit-name-field">
                    <span className="track-dialog-label">Nome do botão</span>
                    <input
                      ref={editorInputRef}
                      className="track-dialog-input"
                      type="text"
                      value={editor.label}
                      onChange={(event) => updateEditor({ label: event.target.value })}
                      spellCheck={false}
                    />
                  </label>

                  <label className="track-dialog-field lumikit-mode-field">
                    <span className="track-dialog-label">Modo de comportamento</span>
                    <select className="track-dialog-input" value={editor.mode} onChange={(event) => updateEditor({ mode: event.target.value as LumikitCueButtonMode })}>
                      <option value="toggle">Liga/Desliga</option>
                      <option value="momentary">Enquanto Pressionado</option>
                      <option value="pressOnly">Clique Rápido</option>
                    </select>
                  </label>

                  <div className="lumikit-quick-row">
                    <div className="track-dialog-field lumikit-number-field">
                      <span className="track-dialog-label">Página</span>
                      <NumberStepper inputClassName="track-dialog-input" min={0} value={editor.page} ariaLabel="Página" onChange={(page) => updateEditor({ page })} />
                    </div>
                    <div className="track-dialog-field lumikit-number-field">
                      <span className="track-dialog-label">Cue</span>
                      <NumberStepper inputClassName="track-dialog-input" min={0} value={editor.cue} ariaLabel="Cue" onChange={(cue) => updateEditor({ cue })} />
                    </div>
                  </div>

                  <label className="lumikit-enabled-row">
                    <input type="checkbox" checked={editor.enabled} onChange={(event) => updateEditor({ enabled: event.target.checked })} />
                    <span>Botão ativo no painel</span>
                  </label>
                </div>

                <div className="track-dialog-feedback" aria-live="polite">
                  {editorMessage}
                </div>

                <div className="track-dialog-actions">
                  <button className="track-dialog-button is-secondary" type="button" onClick={closeEditor}>
                    Cancelar
                  </button>
                  <button className="track-dialog-button is-primary" type="button" onClick={submitEditor}>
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
