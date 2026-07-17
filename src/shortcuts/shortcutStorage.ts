import { clearShortcutBinding, getShortcutGestureKey, isShortcutBindingAssigned } from './keyboardInputAdapter'
import { getDefaultShortcutBindings, getShortcutActionDefinition } from './shortcutRegistry'
import type { ShortcutBinding } from './shortcutTypes'

function normalizeShortcutBinding(candidate: unknown): ShortcutBinding | null {
  if (!candidate || typeof candidate !== 'object') {
    return null
  }

  const binding = candidate as Partial<ShortcutBinding>
  if (typeof binding.actionId !== 'string' || !getShortcutActionDefinition(binding.actionId)) {
    return null
  }

  return {
    id: typeof binding.id === 'string' && binding.id.trim().length > 0 ? binding.id : `shortcut-${binding.actionId}`,
    actionId: binding.actionId,
    inputType: binding.inputType === 'mediaKey' || binding.inputType === 'midi' || binding.inputType === 'hid' ? binding.inputType : 'keyboard',
    key: typeof binding.key === 'string' && binding.key.trim().length > 0 ? binding.key : undefined,
    code: typeof binding.code === 'string' && binding.code.trim().length > 0 ? binding.code : undefined,
    ctrlKey: Boolean(binding.ctrlKey),
    shiftKey: Boolean(binding.shiftKey),
    altKey: Boolean(binding.altKey),
    metaKey: Boolean(binding.metaKey),
    midiChannel: typeof binding.midiChannel === 'number' ? binding.midiChannel : undefined,
    midiControl: typeof binding.midiControl === 'number' ? binding.midiControl : undefined,
    hidUsage: typeof binding.hidUsage === 'string' && binding.hidUsage.trim().length > 0 ? binding.hidUsage : undefined,
    label: typeof binding.label === 'string' ? binding.label : '',
    enabled: Boolean(binding.enabled),
  }
}

export function normalizeShortcutBindings(candidate: unknown) {
  const defaults = getDefaultShortcutBindings()
  const byActionId = new Map(defaults.map((binding) => [binding.actionId, binding]))
  const normalizedCandidateBindings = (Array.isArray(candidate) ? candidate : [])
    .map((rawBinding) => normalizeShortcutBinding(rawBinding))
    .filter((binding): binding is ShortcutBinding => Boolean(binding))
  const usedGestures = new Set<string>()

  for (const normalized of normalizedCandidateBindings) {
    if (!isShortcutBindingAssigned(normalized)) {
      byActionId.set(normalized.actionId, clearShortcutBinding(normalized.actionId))
    }
  }

  for (const binding of byActionId.values()) {
    if (isShortcutBindingAssigned(binding)) {
      usedGestures.add(getShortcutGestureKey(binding))
    }
  }

  for (const normalized of normalizedCandidateBindings) {
    if (!isShortcutBindingAssigned(normalized)) {
      continue
    }

    const existingDefault = byActionId.get(normalized.actionId)
    if (existingDefault && isShortcutBindingAssigned(existingDefault)) {
      usedGestures.delete(getShortcutGestureKey(existingDefault))
    }

    const gestureKey = getShortcutGestureKey(normalized)
    if (usedGestures.has(gestureKey)) {
      if (existingDefault && isShortcutBindingAssigned(existingDefault)) {
        usedGestures.add(getShortcutGestureKey(existingDefault))
      }
      continue
    }

    usedGestures.add(gestureKey)
    byActionId.set(normalized.actionId, normalized)
  }

  return defaults.map((binding) => byActionId.get(binding.actionId) ?? binding)
}
