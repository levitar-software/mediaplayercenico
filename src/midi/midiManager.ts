import type {
  MidiManagerState,
  NormalizedMidiMessage,
} from './midiTypes'

type MidiManagerCallbacks = {
  onStateChange?: (state: MidiManagerState) => void
  onMessage?: (message: NormalizedMidiMessage) => void
}

const DEFAULT_STATE: MidiManagerState = {
  availability: 'idle',
  permission: 'idle',
  isEnabled: false,
  isSupported: false,
  isSecureContext: false,
  requestMidiAccessAvailable: false,
  selectedInputId: null,
  connectedInputIds: [],
  inputs: [],
  outputsCount: 0,
  lastMessage: null,
  lastNotice: null,
  currentOrigin: null,
}

export class MidiManager {
  private state: MidiManagerState = { ...DEFAULT_STATE }
  private readonly callbacks: MidiManagerCallbacks
  private refreshTimerIds: number[] = []
  private stopNativeMidiStateListener: (() => void) | null = null
  private stopNativeMidiMessageListener: (() => void) | null = null
  private usingNativeBackend = false

  constructor(callbacks: MidiManagerCallbacks = {}) {
    this.callbacks = callbacks
  }

  getState() {
    return this.state
  }

  async enable(preferredInputId?: string | null) {
    this.clearRefreshTimers()
    this.detachNativeListeners()
    this.usingNativeBackend = false
    return this.enableNativeBackend(preferredInputId ?? null)
  }

  disable() {
    this.clearRefreshTimers()
    this.detachNativeListeners()
    this.usingNativeBackend = false
    this.updateState({
      ...DEFAULT_STATE,
      isSupported: this.state.isSupported,
      availability: this.state.isSupported ? 'idle' : this.state.availability,
      permission: this.state.permission,
    })
  }

  refresh(preferredInputId?: string | null) {
    void window.playerDesktop.refreshNativeMidi(preferredInputId ?? this.state.selectedInputId ?? '')
    return this.state
  }

  selectInput(inputId: string | null) {
    void window.playerDesktop.selectNativeMidiInput(inputId ?? '')
  }

  private updateState(nextState: MidiManagerState) {
    this.state = nextState
    this.callbacks.onStateChange?.(this.state)
  }

  private async enableNativeBackend(preferredInputId: string | null) {
    this.detachNativeListeners()
    this.usingNativeBackend = true
    this.stopNativeMidiStateListener = window.playerDesktop.onNativeMidiState((state) => {
      this.updateState(this.mapNativeState(state))
    })
    this.stopNativeMidiMessageListener = window.playerDesktop.onNativeMidiMessage((message) => {
      const normalizedMessage = this.mapNativeMessage(message)

      if (!normalizedMessage) {
        return
      }

      this.updateState({
        ...this.state,
        lastMessage: normalizedMessage,
      })
      this.callbacks.onMessage?.(normalizedMessage)
    })

    await window.playerDesktop.setNativeMidiEnabled(true, preferredInputId ?? '')
    const nativeState = await window.playerDesktop.getNativeMidiState()
    const mappedState = this.mapNativeState(nativeState)
    this.updateState(mappedState)
    return mappedState
  }

  private detachNativeListeners() {
    this.stopNativeMidiStateListener?.()
    this.stopNativeMidiMessageListener?.()
    this.stopNativeMidiStateListener = null
    this.stopNativeMidiMessageListener = null

    if (this.usingNativeBackend) {
      void window.playerDesktop.setNativeMidiEnabled(false, '')
    }
  }

  private mapNativeState(candidate: unknown): MidiManagerState {
    const state = candidate && typeof candidate === 'object' ? (candidate as Record<string, unknown>) : {}
    const inputs = Array.isArray(state.inputs)
      ? state.inputs.flatMap((input) => {
          if (!input || typeof input !== 'object') {
            return []
          }

          const summary = input as Record<string, unknown>
          if (typeof summary.id !== 'string' || typeof summary.name !== 'string') {
            return []
          }

          return [
            {
              id: summary.id,
              name: summary.name,
              manufacturer: typeof summary.manufacturer === 'string' ? summary.manufacturer : undefined,
              state: summary.state === 'disconnected' ? ('disconnected' as const) : ('connected' as const),
            },
          ]
        })
      : []

    return {
      ...DEFAULT_STATE,
      availability: 'ready',
      permission: state.permission === 'denied' ? 'denied' : 'granted',
      isEnabled: Boolean(state.enabled),
      isSupported: Boolean(state.available),
      isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
      requestMidiAccessAvailable: hasRequestMidiAccess(),
      currentOrigin: getCurrentOrigin(),
      selectedInputId: typeof state.selectedInputId === 'string' && state.selectedInputId.trim().length > 0 ? state.selectedInputId : null,
      connectedInputIds: inputs.filter((input) => input.state === 'connected').map((input) => input.id),
      inputs,
      outputsCount: typeof state.outputsCount === 'number' && Number.isFinite(state.outputsCount) ? state.outputsCount : 0,
      lastMessage: this.mapNativeMessage(state.lastMessage),
      lastNotice: typeof state.lastNotice === 'string' ? state.lastNotice : 'Backend MIDI nativo ativo.',
    }
  }

  private mapNativeMessage(candidate: unknown): NormalizedMidiMessage | null {
    if (!candidate || typeof candidate !== 'object') {
      return null
    }

    const message = candidate as Record<string, unknown>

    if (typeof message.inputId !== 'string' || typeof message.inputName !== 'string' || typeof message.channel !== 'number' || typeof message.type !== 'string') {
      return null
    }

    return {
      inputId: message.inputId,
      inputName: message.inputName,
      channel: Number(message.channel),
      type:
        message.type === 'noteOn' ||
        message.type === 'noteOff' ||
        message.type === 'controlChange' ||
        message.type === 'programChange' ||
        message.type === 'pitchBend'
          ? message.type
          : 'unknown',
      note: typeof message.note === 'number' ? Number(message.note) : undefined,
      controller: typeof message.controller === 'number' ? Number(message.controller) : undefined,
      value: typeof message.value === 'number' ? Number(message.value) : undefined,
      normalizedValue: typeof message.normalizedValue === 'number' ? Number(message.normalizedValue) : undefined,
      velocity: typeof message.velocity === 'number' ? Number(message.velocity) : undefined,
      rawData: Array.isArray(message.rawData) ? message.rawData.map((value) => Number(value)) : [],
      timestamp: typeof message.timestamp === 'number' ? Number(message.timestamp) : Date.now(),
    }
  }

  private clearRefreshTimers() {
    for (const timerId of this.refreshTimerIds) {
      window.clearTimeout(timerId)
    }

    this.refreshTimerIds = []
  }
}

function hasRequestMidiAccess() {
  return typeof navigator !== 'undefined' && typeof (navigator as Navigator & { requestMIDIAccess?: unknown }).requestMIDIAccess === 'function'
}

function getCurrentOrigin() {
  if (typeof window === 'undefined') {
    return null
  }

  return window.location.origin || `${window.location.protocol}//${window.location.host}`
}
