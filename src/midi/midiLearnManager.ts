import type { AppActionDefinition } from '../actions/actionRegistry'
import { createMidiBindingFromMessage } from './midiBindingsStorage'
import { isMeaningfulMidiMessage } from './midiMessageParser'
import type { MidiLearnDraft, NormalizedMidiMessage } from './midiTypes'

export class MidiLearnManager {
  private learningAction: AppActionDefinition | null = null
  private lockedDraft: MidiLearnDraft | null = null
  private lastCapturedAt = 0

  start(action: AppActionDefinition) {
    this.learningAction = action
    this.lockedDraft = null
    this.lastCapturedAt = 0
  }

  stop() {
    this.learningAction = null
    this.lockedDraft = null
    this.lastCapturedAt = 0
  }

  getCurrentActionId() {
    return this.learningAction?.actionId ?? null
  }

  consumeMessage(message: NormalizedMidiMessage) {
    if (!this.learningAction || this.lockedDraft) {
      return null
    }

    if (!isMeaningfulMidiMessage(message)) {
      return null
    }

    if (this.learningAction.controlType === 'absolute' && message.type !== 'controlChange' && message.type !== 'pitchBend') {
      return null
    }

    if (Date.now() - this.lastCapturedAt < 40) {
      return null
    }

    this.lastCapturedAt = Date.now()
    this.lockedDraft = {
      action: this.learningAction,
      message,
      binding: createMidiBindingFromMessage(this.learningAction.actionId, this.learningAction.name, message.type, message),
    }

    return this.lockedDraft
  }

  clearDraft() {
    this.lockedDraft = null
  }
}
