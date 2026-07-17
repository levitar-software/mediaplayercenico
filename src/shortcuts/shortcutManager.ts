import { doesBindingMatchInput, normalizeKeyboardEvent, shouldIgnoreShortcutEvent } from './keyboardInputAdapter'
import type { ShortcutBinding, ShortcutControlType } from './shortcutTypes'

type ShortcutHandler = () => void | Promise<void>

export class ShortcutManager {
  private bindings: ShortcutBinding[] = []
  private handlers = new Map<string, { handler: ShortcutHandler; controlType: ShortcutControlType }>()
  private target: Window | null = null
  private enabled = true

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (!this.enabled || shouldIgnoreShortcutEvent(event)) {
      return
    }

    const input = normalizeKeyboardEvent(event)
    if (!input) {
      return
    }

    const matchingBinding = this.bindings.find((binding) => doesBindingMatchInput(binding, input))
    if (!matchingBinding) {
      return
    }

    const action = this.handlers.get(matchingBinding.actionId)
    if (!action) {
      return
    }

    if (event.repeat && action.controlType !== 'increment' && action.controlType !== 'decrement' && action.controlType !== 'fader') {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    Promise.resolve(action.handler()).catch(() => undefined)
  }

  attach(target: Window = window) {
    this.detach()
    this.target = target
    this.target.addEventListener('keydown', this.handleKeyDown)
  }

  detach() {
    if (!this.target) {
      return
    }

    this.target.removeEventListener('keydown', this.handleKeyDown)
    this.target = null
  }

  setBindings(bindings: ShortcutBinding[]) {
    this.bindings = bindings
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
  }

  registerAction(actionId: string, controlType: ShortcutControlType, handler: ShortcutHandler) {
    this.handlers.set(actionId, { handler, controlType })
  }

  unregisterAction(actionId: string) {
    this.handlers.delete(actionId)
  }

  dispose() {
    this.detach()
    this.handlers.clear()
  }
}
