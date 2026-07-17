import type { NormalizedMidiMessage } from './midiTypes'

const MIDI_MAX_VALUE = 127

export function parseMidiMessage(inputId: string, inputName: string, data: ArrayLike<number> | null | undefined, timestamp: number) {
  const rawData = Array.from(data ?? []).map((value) => Number(value) & 0xff)

  if (rawData.length === 0) {
    return null
  }

  const status = rawData[0]

  if (status >= 0xf8 || status === 0xfe) {
    return null
  }

  const command = status & 0xf0
  const channel = (status & 0x0f) + 1
  const data1 = rawData[1]
  const data2 = rawData[2]

  const baseMessage: Omit<NormalizedMidiMessage, 'type'> = {
    inputId,
    inputName,
    channel,
    rawData,
    timestamp,
  }

  switch (command) {
    case 0x80:
      return {
        ...baseMessage,
        type: 'noteOff',
        note: data1,
        velocity: data2 ?? 0,
        value: data2 ?? 0,
        normalizedValue: normalizeMidiValue(data2 ?? 0),
      } satisfies NormalizedMidiMessage
    case 0x90:
      if ((data2 ?? 0) === 0) {
        return {
          ...baseMessage,
          type: 'noteOff',
          note: data1,
          velocity: 0,
          value: 0,
          normalizedValue: 0,
        } satisfies NormalizedMidiMessage
      }

      return {
        ...baseMessage,
        type: 'noteOn',
        note: data1,
        velocity: data2 ?? 0,
        value: data2 ?? 0,
        normalizedValue: normalizeMidiValue(data2 ?? 0),
      } satisfies NormalizedMidiMessage
    case 0xb0:
      return {
        ...baseMessage,
        type: 'controlChange',
        controller: data1,
        value: data2 ?? 0,
        normalizedValue: normalizeMidiValue(data2 ?? 0),
      } satisfies NormalizedMidiMessage
    case 0xc0:
      return {
        ...baseMessage,
        type: 'programChange',
        value: data1 ?? 0,
        normalizedValue: normalizeMidiValue(data1 ?? 0),
      } satisfies NormalizedMidiMessage
    case 0xe0: {
      const lsb = data1 ?? 0
      const msb = data2 ?? 0
      const pitchValue = (msb << 7) | lsb
      return {
        ...baseMessage,
        type: 'pitchBend',
        value: pitchValue,
        normalizedValue: Math.min(1, Math.max(0, pitchValue / 16383)),
      } satisfies NormalizedMidiMessage
    }
    default:
      return {
        ...baseMessage,
        type: 'unknown',
      } satisfies NormalizedMidiMessage
  }
}

export function normalizeMidiValue(value: number) {
  return Math.min(1, Math.max(0, (Number.isFinite(value) ? value : 0) / MIDI_MAX_VALUE))
}

export function isMeaningfulMidiMessage(message: NormalizedMidiMessage) {
  if (message.type === 'unknown') {
    return false
  }

  if (message.type === 'noteOff') {
    return false
  }

  return true
}
