import type { AppActionDefinition } from '../actions/actionRegistry'

export type MidiMessageType =
  | 'noteOn'
  | 'noteOff'
  | 'controlChange'
  | 'programChange'
  | 'pitchBend'
  | 'unknown'

export type MidiBindingMode =
  | 'trigger'
  | 'toggle'
  | 'hold'
  | 'absolute'
  | 'relative'
  | 'increment'
  | 'decrement'

export type MidiPermissionState = 'idle' | 'granted' | 'denied' | 'unsupported' | 'error'
export type MidiManagerAvailability = 'idle' | 'ready' | 'unsupported' | 'permission-denied' | 'error'

export type NormalizedMidiMessage = {
  inputId: string
  inputName: string
  channel: number
  type: MidiMessageType
  note?: number
  controller?: number
  value?: number
  normalizedValue?: number
  velocity?: number
  rawData: number[]
  timestamp: number
}

export type MidiBinding = {
  id: string
  actionId: string
  label: string
  inputId?: string
  inputName?: string
  channel?: number
  type: MidiMessageType
  note?: number
  controller?: number
  mode: MidiBindingMode
  minValue?: number
  maxValue?: number
  invert?: boolean
  enabled: boolean
}

export type MidiSettings = {
  enabled: boolean
  preferredInputId?: string
  preferredInputName?: string
  bindings: MidiBinding[]
  learnModeEnabled?: boolean
}

export type MidiInputSummary = {
  id: string
  name: string
  manufacturer?: string
  state: 'connected' | 'disconnected'
}

export type MidiManagerState = {
  availability: MidiManagerAvailability
  permission: MidiPermissionState
  isEnabled: boolean
  isSupported: boolean
  isSecureContext: boolean
  requestMidiAccessAvailable: boolean
  selectedInputId: string | null
  connectedInputIds: string[]
  inputs: MidiInputSummary[]
  outputsCount: number
  lastMessage: NormalizedMidiMessage | null
  lastNotice: string | null
  currentOrigin: string | null
}

export type MidiLearnDraft = {
  action: AppActionDefinition
  message: NormalizedMidiMessage
  binding: MidiBinding
}

export interface WebMidiInput {
  id: string
  name?: string
  manufacturer?: string
  state?: 'connected' | 'disconnected'
  onmidimessage: ((event: { data?: ArrayLike<number> | null; receivedTime?: number }) => void) | null
}

export interface WebMidiPortChangeEvent {
  port?: Partial<WebMidiInput> & { type?: 'input' | 'output' }
}

export interface WebMidiAccessLike {
  inputs: Map<string, WebMidiInput>
  outputs?: Map<string, unknown>
  onstatechange: ((event: WebMidiPortChangeEvent) => void) | null
}
