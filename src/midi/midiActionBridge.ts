import type { MidiBinding, NormalizedMidiMessage } from './midiTypes'

type MidiDispatchPayload =
  | {
      kind: 'trigger'
      actionId: string
      binding: MidiBinding
    }
  | {
      kind: 'absolute'
      actionId: string
      binding: MidiBinding
      value: number
    }
  | {
      kind: 'relative'
      actionId: string
      binding: MidiBinding
      delta: number
    }

type MidiDispatchHandler = (payload: MidiDispatchPayload) => void

const TRIGGER_COOLDOWN_MS = 110
const ABSOLUTE_THROTTLE_MS = 16

export class MidiActionBridge {
  private lastTriggeredAt = new Map<string, number>()
  private lastAbsoluteAt = new Map<string, number>()
  private lastAbsoluteValue = new Map<string, number>()
  private readonly onDispatch: MidiDispatchHandler

  constructor(onDispatch: MidiDispatchHandler) {
    this.onDispatch = onDispatch
  }

  processMessage(bindings: MidiBinding[], message: NormalizedMidiMessage) {
    for (const binding of bindings) {
      if (!binding.enabled || !this.matchesBinding(binding, message)) {
        continue
      }

      switch (binding.mode) {
        case 'absolute':
          this.dispatchAbsolute(binding, message)
          break
        case 'relative':
          this.dispatchRelative(binding, message)
          break
        case 'increment':
        case 'decrement':
        case 'trigger':
        case 'toggle':
        case 'hold':
          this.dispatchTriggerLike(binding, message)
          break
      }
    }
  }

  private matchesBinding(binding: MidiBinding, message: NormalizedMidiMessage) {
    if (binding.inputId && binding.inputId !== message.inputId) {
      return false
    }

    if (binding.channel && binding.channel !== message.channel) {
      return false
    }

    if (binding.type !== message.type) {
      return false
    }

    if (typeof binding.note === 'number' && binding.note !== message.note) {
      return false
    }

    if (typeof binding.controller === 'number' && binding.controller !== message.controller) {
      return false
    }

    return true
  }

  private dispatchTriggerLike(binding: MidiBinding, message: NormalizedMidiMessage) {
    const isPressed = isMidiPress(message)
    const isReleased = isMidiRelease(message)

    if (binding.mode === 'hold') {
      if (!isPressed && !isReleased) {
        return
      }

      this.onDispatch({
        kind: 'trigger',
        actionId: binding.actionId,
        binding,
      })
      return
    }

    if (!isPressed) {
      return
    }

    const now = Date.now()
    if (now - (this.lastTriggeredAt.get(binding.id) ?? 0) < TRIGGER_COOLDOWN_MS) {
      return
    }

    this.lastTriggeredAt.set(binding.id, now)
    this.onDispatch({
      kind: 'trigger',
      actionId: binding.actionId,
      binding,
    })
  }

  private dispatchAbsolute(binding: MidiBinding, message: NormalizedMidiMessage) {
    if (typeof message.normalizedValue !== 'number') {
      return
    }

    const value = applyBindingRange(binding, message.normalizedValue)
    const now = Date.now()

    if (now - (this.lastAbsoluteAt.get(binding.id) ?? 0) < ABSOLUTE_THROTTLE_MS) {
      return
    }

    if (Math.abs(value - (this.lastAbsoluteValue.get(binding.id) ?? -1)) < 0.003) {
      return
    }

    this.lastAbsoluteAt.set(binding.id, now)
    this.lastAbsoluteValue.set(binding.id, value)
    this.onDispatch({
      kind: 'absolute',
      actionId: binding.actionId,
      binding,
      value,
    })
  }

  private dispatchRelative(binding: MidiBinding, message: NormalizedMidiMessage) {
    if (typeof message.value !== 'number') {
      return
    }

    const delta = deriveRelativeDelta(message.value)

    if (delta === 0) {
      return
    }

    this.onDispatch({
      kind: 'relative',
      actionId: binding.actionId,
      binding,
      delta: binding.invert ? -delta : delta,
    })
  }
}

function isMidiPress(message: NormalizedMidiMessage) {
  if (message.type === 'noteOn') {
    return (message.velocity ?? message.value ?? 0) > 0
  }

  if (message.type === 'controlChange') {
    return (message.value ?? 0) >= 64
  }

  if (message.type === 'programChange') {
    return true
  }

  return false
}

function isMidiRelease(message: NormalizedMidiMessage) {
  if (message.type === 'noteOff') {
    return true
  }

  if (message.type === 'controlChange') {
    return (message.value ?? 0) < 64
  }

  return false
}

function applyBindingRange(binding: MidiBinding, value: number) {
  const minValue = typeof binding.minValue === 'number' ? binding.minValue : 0
  const maxValue = typeof binding.maxValue === 'number' ? binding.maxValue : 1
  const clamped = Math.min(1, Math.max(0, value))
  const ranged = minValue + (maxValue - minValue) * clamped

  return binding.invert ? maxValue - (ranged - minValue) : ranged
}

function deriveRelativeDelta(value: number) {
  if (value === 0 || value === 64) {
    return 0
  }

  if (value > 64) {
    return -Math.min(1, (128 - value) / 63)
  }

  return Math.min(1, value / 63)
}
