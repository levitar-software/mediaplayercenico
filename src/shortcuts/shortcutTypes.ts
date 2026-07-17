export type ShortcutInputType = 'keyboard' | 'mediaKey' | 'midi' | 'hid'

// Stream Deck e similares podem funcionar enviando atalhos de teclado.
// Controladoras MIDI e HID exigem adaptadores dedicados no futuro; os tipos
// abaixo deixam essa expansao preparada sem acoplar esta primeira etapa.

export type ShortcutControlType = 'button' | 'toggle' | 'fader' | 'increment' | 'decrement' | 'absolute'

export interface ShortcutBinding {
  id: string
  actionId: string
  inputType: ShortcutInputType
  key?: string
  code?: string
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  midiChannel?: number
  midiControl?: number
  hidUsage?: string
  label: string
  enabled: boolean
}

export interface ShortcutActionDefinition {
  actionId: string
  name: string
  category: string
  description: string
  controlType: ShortcutControlType
}

export interface ShortcutNormalizedInput {
  inputType: 'keyboard' | 'mediaKey'
  key: string
  code?: string
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  label: string
}

export interface ShortcutConflictState {
  actionId: string
  incomingBinding: ShortcutBinding
  conflictingBinding: ShortcutBinding
}
