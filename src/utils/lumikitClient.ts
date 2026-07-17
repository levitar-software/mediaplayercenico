import type {
  LumikitCueButton,
  LumikitCueButtonMode,
  LumikitFader,
  LumikitIntegrationSettings,
  LumikitProtocol,
  PersistedLumikitState,
} from '../types'

export const LUMIKIT_WEB_REMOTE_PORT = 5000

export const DEFAULT_LUMIKIT_SETTINGS: LumikitIntegrationSettings = {
  enabled: true,
  host: '192.168.1.18',
  protocol: 'http',
  requestTimeoutMs: 1500,
  showSuccessNotifications: false,
  showErrorNotifications: true,
}

const HOST_PATTERN =
  /^(localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?|\d{1,3}(?:\.\d{1,3}){3})$/i

export function createDefaultLumikitCueButtons(): LumikitCueButton[] {
  return Array.from({ length: 20 }, (_, index) => {
    const cueNumber = index

    return {
      id: `lumikit-cue-${cueNumber}`,
      actionId: `lumikit.button.${cueNumber}.toggle`,
      label: `Cue ${cueNumber}`,
      pressPathOrUrl: `/services/cues_press/0/${cueNumber}`,
      releasePathOrUrl: `/services/cues_release/0/${cueNumber}`,
      mode: 'toggle',
      isActive: false,
      enabled: true,
    }
  })
}

export function createDefaultLumikitFaders(): LumikitFader[] {
  return []
}

function normalizeProtocol(value: unknown): LumikitProtocol {
  return value === 'https' ? 'https' : 'http'
}

function normalizeTimeoutMs(value: unknown) {
  const numericValue = Number(value)

  if (!Number.isFinite(numericValue)) {
    return DEFAULT_LUMIKIT_SETTINGS.requestTimeoutMs
  }

  return Math.min(10000, Math.max(500, Math.round(numericValue)))
}

function normalizeButtonMode(value: unknown): LumikitCueButtonMode {
  return value === 'momentary' || value === 'pressOnly' || value === 'toggle' ? value : 'toggle'
}

function normalizeDefaultCueLabel(value: unknown, index: number) {
  const defaultLabel = `Cue ${index}`
  const legacyLabel = `Cue ${index + 1}`

  if (typeof value !== 'string' || !value.trim() || value.trim() === legacyLabel) {
    return defaultLabel
  }

  return value.trim().slice(0, 48)
}

function normalizeDefaultCuePath(value: unknown, index: number, action: 'press' | 'release') {
  const defaultPath = `/services/cues_${action}/0/${index}`
  const legacyPath = `/services/cues_${action}/0/${index + 1}`

  if (typeof value !== 'string' || !value.trim() || value.trim() === legacyPath) {
    return defaultPath
  }

  return value.trim()
}

function normalizeDefaultCueActionId(value: unknown, index: number, mode: LumikitCueButtonMode) {
  const suffix = mode === 'toggle' ? 'toggle' : 'press'
  const defaultActionId = `lumikit.button.${index}.${suffix}`
  const legacyActionId = `lumikit.button.${index + 1}.${suffix}`

  if (typeof value !== 'string' || !value.trim() || value.trim() === legacyActionId) {
    return defaultActionId
  }

  return value.trim()
}

export function normalizeLumikitHostInput(input: string, fallbackProtocol: LumikitProtocol = 'http') {
  const trimmedInput = input.trim()

  if (!trimmedInput) {
    throw new Error('Informe o IP ou endereço do Web Remote do Lumikit Show.')
  }

  const inputWithProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmedInput)
    ? trimmedInput
    : `${fallbackProtocol}://${trimmedInput}`

  let parsedUrl: URL

  try {
    parsedUrl = new URL(inputWithProtocol)
  } catch {
    throw new Error('IP ou endereço inválido para o Web Remote do Lumikit Show.')
  }

  const protocol = normalizeProtocol(parsedUrl.protocol.replace(':', ''))
  const host = parsedUrl.hostname.trim()

  if (!host || !HOST_PATTERN.test(host)) {
    throw new Error('IP ou endereço inválido para o Web Remote do Lumikit Show.')
  }

  return {
    host,
    protocol,
  }
}

export function normalizeLumikitSettings(settings?: Partial<LumikitIntegrationSettings> | null): LumikitIntegrationSettings {
  const protocol = normalizeProtocol(settings?.protocol)
  let host: string
  let normalizedProtocol = protocol

  try {
    const normalizedInput = normalizeLumikitHostInput(
      typeof settings?.host === 'string' ? settings.host : DEFAULT_LUMIKIT_SETTINGS.host,
      protocol,
    )
    host = normalizedInput.host
    normalizedProtocol = normalizedInput.protocol
  } catch {
    host = DEFAULT_LUMIKIT_SETTINGS.host
  }

  return {
    enabled: typeof settings?.enabled === 'boolean' ? settings.enabled : DEFAULT_LUMIKIT_SETTINGS.enabled,
    host,
    protocol: normalizedProtocol,
    requestTimeoutMs: normalizeTimeoutMs(settings?.requestTimeoutMs),
    showSuccessNotifications:
      typeof settings?.showSuccessNotifications === 'boolean'
        ? settings.showSuccessNotifications
        : DEFAULT_LUMIKIT_SETTINGS.showSuccessNotifications,
    showErrorNotifications:
      typeof settings?.showErrorNotifications === 'boolean'
        ? settings.showErrorNotifications
        : DEFAULT_LUMIKIT_SETTINGS.showErrorNotifications,
  }
}

export function normalizeLumikitCueButton(button: Partial<LumikitCueButton> | null | undefined, index: number): LumikitCueButton {
  const defaultButton = createDefaultLumikitCueButtons()[index] ?? createDefaultLumikitCueButtons()[0]
  const label = normalizeDefaultCueLabel(button?.label, index)
  const mode = normalizeButtonMode(button?.mode)
  const cueNumber = index

  return {
    id:
      typeof button?.id === 'string' && button.id.trim() && button.id.trim() !== `lumikit-cue-${index + 1}`
        ? button.id.trim()
        : defaultButton.id,
    actionId: normalizeDefaultCueActionId(button?.actionId, cueNumber, mode),
    label,
    pressPathOrUrl: normalizeDefaultCuePath(button?.pressPathOrUrl, index, 'press'),
    releasePathOrUrl: normalizeDefaultCuePath(button?.releasePathOrUrl, index, 'release'),
    mode,
    isActive: Boolean(button?.isActive),
    color: typeof button?.color === 'string' && /^#[0-9a-f]{6}$/i.test(button.color) ? button.color : undefined,
    enabled: typeof button?.enabled === 'boolean' ? button.enabled : defaultButton.enabled,
    lastError: typeof button?.lastError === 'string' && button.lastError.trim() ? button.lastError.trim().slice(0, 180) : undefined,
  }
}

export function normalizeLumikitCueButtons(buttons?: Partial<LumikitCueButton>[] | null): LumikitCueButton[] {
  const defaults = createDefaultLumikitCueButtons()

  if (!Array.isArray(buttons) || buttons.length === 0) {
    return defaults
  }

  return defaults.map((defaultButton, index) => normalizeLumikitCueButton(buttons[index] ?? defaultButton, index))
}

export function normalizeLumikitFaders(faders?: Partial<LumikitFader>[] | null): LumikitFader[] {
  if (!Array.isArray(faders)) {
    return createDefaultLumikitFaders()
  }

  return faders.flatMap((fader, index) => {
    if (!fader || typeof fader !== 'object') {
      return []
    }

    return [
      {
        id: typeof fader.id === 'string' && fader.id.trim() ? fader.id.trim() : `lumikit-fader-${index + 1}`,
        label: typeof fader.label === 'string' && fader.label.trim() ? fader.label.trim().slice(0, 48) : `Fader ${index + 1}`,
        value: Number.isFinite(fader.value) ? Number(fader.value) : 0,
        min: Number.isFinite(fader.min) ? Number(fader.min) : 0,
        max: Number.isFinite(fader.max) ? Number(fader.max) : 100,
        urlTemplate: typeof fader.urlTemplate === 'string' ? fader.urlTemplate.trim() : '',
        enabled: typeof fader.enabled === 'boolean' ? fader.enabled : true,
      },
    ]
  })
}

export function normalizePersistedLumikitState(state?: Partial<PersistedLumikitState> | null): PersistedLumikitState {
  return {
    settings: normalizeLumikitSettings(state?.settings),
    buttons: normalizeLumikitCueButtons(state?.buttons),
    faders: normalizeLumikitFaders(state?.faders),
  }
}

export function getLumikitBaseUrl(settings: LumikitIntegrationSettings): string {
  const normalizedSettings = normalizeLumikitSettings(settings)

  if (!normalizedSettings.host.trim()) {
    throw new Error('Configure o IP do Web Remote do Lumikit nas Configurações.')
  }

  return `${normalizedSettings.protocol}://${normalizedSettings.host}:${LUMIKIT_WEB_REMOTE_PORT}`
}

export function buildLumikitUrl(pathOrUrl: string, settings: LumikitIntegrationSettings): string {
  const trimmedPathOrUrl = pathOrUrl.trim()

  if (!trimmedPathOrUrl) {
    throw new Error('URL ou caminho do comando Lumikit vazio.')
  }

  if (/^https?:\/\//i.test(trimmedPathOrUrl)) {
    return new URL(trimmedPathOrUrl).toString()
  }

  if (!trimmedPathOrUrl.startsWith('/')) {
    throw new Error('Use um caminho iniciado por / ou uma URL completa.')
  }

  const baseUrl = getLumikitBaseUrl(settings).replace(/\/+$/, '')
  const commandPath = trimmedPathOrUrl.replace(/^\/+/, '')

  return `${baseUrl}/${commandPath}`
}

export async function requestLumikitUrl(url: string, timeoutMs: number) {
  return window.playerDesktop.lumikitRequest({
    url,
    method: 'GET',
    timeoutMs,
  })
}
