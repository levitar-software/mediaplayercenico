import type { ShortcutBinding, ShortcutNormalizedInput } from './shortcutTypes'

const MEDIA_KEYS = new Set([
  'MediaPlayPause',
  'MediaStop',
  'MediaTrackNext',
  'MediaTrackPrevious',
  'AudioVolumeUp',
  'AudioVolumeDown',
  'AudioVolumeMute',
])

const MODIFIER_ONLY_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'])

function normalizeKeyName(key: string) {
  switch (key) {
    case ' ':
      return 'Espaco'
    case 'Escape':
      return 'Esc'
    case 'ArrowUp':
      return 'Seta Cima'
    case 'ArrowDown':
      return 'Seta Baixo'
    case 'ArrowLeft':
      return 'Seta Esquerda'
    case 'ArrowRight':
      return 'Seta Direita'
    case 'MediaPlayPause':
      return 'MediaPlayPause'
    case 'MediaStop':
      return 'MediaStop'
    case 'MediaTrackNext':
      return 'MediaTrackNext'
    case 'MediaTrackPrevious':
      return 'MediaTrackPrevious'
    case 'AudioVolumeUp':
      return 'AudioVolumeUp'
    case 'AudioVolumeDown':
      return 'AudioVolumeDown'
    case 'AudioVolumeMute':
      return 'AudioVolumeMute'
    default:
      return key.length === 1 ? key.toUpperCase() : key
  }
}

function buildShortcutLabel(parts: string[]) {
  return parts.join(' + ')
}

export function isMediaKey(key: string) {
  return MEDIA_KEYS.has(key)
}

export function isShortcutBindingAssigned(binding: ShortcutBinding | null | undefined) {
  return Boolean(binding && binding.key && binding.label.trim().length > 0)
}

export function formatShortcutBindingLabel(binding: Pick<ShortcutBinding, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'label'> | null | undefined) {
  if (!binding || !binding.key) {
    return 'Sem atalho'
  }

  return binding.label.trim().length > 0 ? binding.label : 'Sem atalho'
}

export function normalizeKeyboardEvent(event: KeyboardEvent): ShortcutNormalizedInput | null {
  if (!event.key || MODIFIER_ONLY_KEYS.has(event.key)) {
    return null
  }

  const keyName = normalizeKeyName(event.key)
  const parts = [
    event.ctrlKey ? 'Ctrl' : '',
    event.shiftKey ? 'Shift' : '',
    event.altKey ? 'Alt' : '',
    event.metaKey ? 'Win' : '',
    keyName,
  ].filter(Boolean)

  return {
    inputType: isMediaKey(event.key) ? 'mediaKey' : 'keyboard',
    key: event.key,
    code: event.code || undefined,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    metaKey: event.metaKey,
    label: buildShortcutLabel(parts),
  }
}

export function createShortcutBindingFromInput(actionId: string, input: ShortcutNormalizedInput): ShortcutBinding {
  return {
    id: `shortcut-${actionId}`,
    actionId,
    inputType: input.inputType,
    key: input.key,
    code: input.code,
    ctrlKey: input.ctrlKey,
    shiftKey: input.shiftKey,
    altKey: input.altKey,
    metaKey: input.metaKey,
    label: input.label,
    enabled: true,
  }
}

export function clearShortcutBinding(actionId: string): ShortcutBinding {
  return {
    id: `shortcut-${actionId}`,
    actionId,
    inputType: 'keyboard',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: '',
    enabled: false,
  }
}

export function getShortcutGestureKey(binding: Pick<ShortcutBinding, 'inputType' | 'key' | 'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>) {
  return [
    binding.inputType,
    binding.key ?? '',
    binding.code ?? '',
    binding.ctrlKey ? '1' : '0',
    binding.shiftKey ? '1' : '0',
    binding.altKey ? '1' : '0',
    binding.metaKey ? '1' : '0',
  ].join('|')
}

export function doesBindingMatchInput(binding: ShortcutBinding, input: ShortcutNormalizedInput) {
  if (!binding.enabled || !binding.key) {
    return false
  }

  if (binding.inputType !== input.inputType) {
    return false
  }

  if (binding.ctrlKey !== input.ctrlKey || binding.shiftKey !== input.shiftKey || binding.altKey !== input.altKey || binding.metaKey !== input.metaKey) {
    return false
  }

  if (binding.inputType === 'mediaKey') {
    return binding.key === input.key
  }

  if (binding.code && input.code) {
    return binding.code === input.code
  }

  return binding.key === input.key
}

export function shouldIgnoreShortcutEvent(event: KeyboardEvent) {
  const target = event.target instanceof HTMLElement ? event.target : document.activeElement instanceof HTMLElement ? document.activeElement : null

  if (!target) {
    return false
  }

  if (target.isContentEditable) {
    return true
  }

  const tagName = target.tagName
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true
  }

  return Boolean(target.closest('[contenteditable="true"]'))
}
