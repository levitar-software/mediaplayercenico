import { getActionDefinition } from '../actions/actionRegistry'
import type { MidiBinding, MidiBindingMode, MidiSettings, MidiMessageType } from './midiTypes'

export const DEFAULT_MIDI_SETTINGS: MidiSettings = {
  enabled: false,
  bindings: [],
  learnModeEnabled: false,
}

function normalizeMidiMessageType(value: unknown): MidiMessageType {
  return value === 'noteOn' ||
    value === 'noteOff' ||
    value === 'controlChange' ||
    value === 'programChange' ||
    value === 'pitchBend' ||
    value === 'unknown'
    ? value
    : 'unknown'
}

function normalizeMidiBindingMode(value: unknown): MidiBindingMode {
  return value === 'trigger' ||
    value === 'toggle' ||
    value === 'hold' ||
    value === 'absolute' ||
    value === 'relative' ||
    value === 'increment' ||
    value === 'decrement'
    ? value
    : 'trigger'
}

function clampNormalized(value: unknown, fallback: number | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback
  }

  return Math.min(1, Math.max(0, value))
}

export function getDefaultMidiBindingMode(actionId: string): MidiBindingMode {
  const action = getActionDefinition(actionId)

  switch (action?.controlType) {
    case 'absolute':
    case 'fader':
      return 'absolute'
    case 'increment':
      return 'increment'
    case 'decrement':
      return 'decrement'
    case 'toggle':
      return 'toggle'
    default:
      return 'trigger'
  }
}

export function normalizeMidiBinding(candidate: unknown): MidiBinding | null {
  if (!candidate || typeof candidate !== 'object') {
    return null
  }

  const binding = candidate as Partial<MidiBinding>

  if (typeof binding.actionId !== 'string' || !getActionDefinition(binding.actionId)) {
    return null
  }

  const type = normalizeMidiMessageType(binding.type)

  if (type === 'unknown') {
    return null
  }

  const id = typeof binding.id === 'string' && binding.id.trim().length > 0 ? binding.id.trim() : `midi-${binding.actionId}`

  return {
    id,
    actionId: binding.actionId,
    label: typeof binding.label === 'string' && binding.label.trim().length > 0 ? binding.label.trim() : binding.actionId,
    inputId: typeof binding.inputId === 'string' && binding.inputId.trim().length > 0 ? binding.inputId.trim() : undefined,
    inputName: typeof binding.inputName === 'string' && binding.inputName.trim().length > 0 ? binding.inputName.trim() : undefined,
    channel: typeof binding.channel === 'number' && Number.isInteger(binding.channel) && binding.channel >= 1 && binding.channel <= 16 ? binding.channel : undefined,
    type,
    note: typeof binding.note === 'number' && Number.isInteger(binding.note) && binding.note >= 0 ? binding.note : undefined,
    controller:
      typeof binding.controller === 'number' && Number.isInteger(binding.controller) && binding.controller >= 0 ? binding.controller : undefined,
    mode: normalizeMidiBindingMode(binding.mode ?? getDefaultMidiBindingMode(binding.actionId)),
    minValue: clampNormalized(binding.minValue, undefined),
    maxValue: clampNormalized(binding.maxValue, undefined),
    invert: Boolean(binding.invert),
    enabled: typeof binding.enabled === 'boolean' ? binding.enabled : true,
  }
}

export function normalizeMidiBindings(candidate: unknown) {
  if (!Array.isArray(candidate)) {
    return [] as MidiBinding[]
  }

  return candidate.flatMap((binding) => {
    const normalized = normalizeMidiBinding(binding)
    return normalized ? [normalized] : []
  })
}

export function normalizeMidiSettings(candidate: unknown): MidiSettings {
  if (!candidate || typeof candidate !== 'object') {
    return { ...DEFAULT_MIDI_SETTINGS }
  }

  const settings = candidate as Partial<MidiSettings>

  return {
    enabled: typeof settings.enabled === 'boolean' ? settings.enabled : DEFAULT_MIDI_SETTINGS.enabled,
    preferredInputId:
      typeof settings.preferredInputId === 'string' && settings.preferredInputId.trim().length > 0
        ? settings.preferredInputId.trim()
        : undefined,
    preferredInputName:
      typeof settings.preferredInputName === 'string' && settings.preferredInputName.trim().length > 0
        ? settings.preferredInputName.trim()
        : undefined,
    bindings: normalizeMidiBindings(settings.bindings),
    learnModeEnabled: typeof settings.learnModeEnabled === 'boolean' ? settings.learnModeEnabled : false,
  }
}

export function createMidiBindingFromMessage(actionId: string, label: string, messageType: MidiMessageType, message: {
  inputId: string
  inputName: string
  channel: number
  note?: number
  controller?: number
}) {
  return {
    id: `midi-${actionId}`,
    actionId,
    label,
    inputId: message.inputId,
    inputName: message.inputName,
    channel: message.channel,
    type: messageType,
    note: message.note,
    controller: message.controller,
    mode: getDefaultMidiBindingMode(actionId),
    minValue: 0,
    maxValue: 1,
    invert: false,
    enabled: true,
  } satisfies MidiBinding
}
