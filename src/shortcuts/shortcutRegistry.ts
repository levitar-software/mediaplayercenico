import { getActionDefinition, getActionRegistryForInput, groupActionsByCategory } from '../actions/actionRegistry'
import { createShortcutBindingFromInput } from './keyboardInputAdapter'
import type { ShortcutActionDefinition, ShortcutBinding, ShortcutNormalizedInput } from './shortcutTypes'

export const SHORTCUT_FADER_STEP = 0.05
export const shortcutActionRegistry: ShortcutActionDefinition[] = getActionRegistryForInput('keyboard')

const defaultShortcutInputs: Record<string, ShortcutNormalizedInput> = {
  'trackA.playPause': {
    inputType: 'keyboard',
    key: ' ',
    code: 'Space',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Espaco',
  },
  'trackB.playPause': {
    inputType: 'keyboard',
    key: ' ',
    code: 'Space',
    ctrlKey: false,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    label: 'Shift + Espaco',
  },
  'trackA.stop': {
    inputType: 'keyboard',
    key: 's',
    code: 'KeyS',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'S',
  },
  'trackB.stop': {
    inputType: 'keyboard',
    key: 's',
    code: 'KeyS',
    ctrlKey: false,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    label: 'Shift + S',
  },
  'effects.effect1.trigger': {
    inputType: 'keyboard',
    key: 'F1',
    code: 'F1',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'F1',
  },
  'effects.effect2.trigger': {
    inputType: 'keyboard',
    key: 'F2',
    code: 'F2',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'F2',
  },
  'effects.effect3.trigger': {
    inputType: 'keyboard',
    key: 'F3',
    code: 'F3',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'F3',
  },
  'effects.effect4.trigger': {
    inputType: 'keyboard',
    key: 'F4',
    code: 'F4',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'F4',
  },
  'effects.stopAll': {
    inputType: 'keyboard',
    key: 'Escape',
    code: 'Escape',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Esc',
  },
  'trackA.volumeUp': {
    inputType: 'keyboard',
    key: 'ArrowUp',
    code: 'ArrowUp',
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Ctrl + Seta Cima',
  },
  'trackA.volumeDown': {
    inputType: 'keyboard',
    key: 'ArrowDown',
    code: 'ArrowDown',
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Ctrl + Seta Baixo',
  },
  'trackB.volumeUp': {
    inputType: 'keyboard',
    key: 'ArrowUp',
    code: 'ArrowUp',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    label: 'Ctrl + Shift + Seta Cima',
  },
  'trackB.volumeDown': {
    inputType: 'keyboard',
    key: 'ArrowDown',
    code: 'ArrowDown',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    label: 'Ctrl + Shift + Seta Baixo',
  },
  'crossfader.stepTowardA': {
    inputType: 'keyboard',
    key: 'ArrowLeft',
    code: 'ArrowLeft',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Seta Esquerda',
  },
  'crossfader.stepTowardB': {
    inputType: 'keyboard',
    key: 'ArrowRight',
    code: 'ArrowRight',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Seta Direita',
  },
  'crossfader.fullA': {
    inputType: 'keyboard',
    key: 'Home',
    code: 'Home',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'Home',
  },
  'crossfader.fullB': {
    inputType: 'keyboard',
    key: 'End',
    code: 'End',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    label: 'End',
  },
}

export function getShortcutActionDefinition(actionId: string) {
  const action = getActionDefinition(actionId)
  return action && action.supportedInputs.includes('keyboard') ? action : null
}

export function getDefaultShortcutBindings(): ShortcutBinding[] {
  return shortcutActionRegistry.map((action) => {
    const input = defaultShortcutInputs[action.actionId]
    return input
      ? createShortcutBindingFromInput(action.actionId, input)
      : {
          id: `shortcut-${action.actionId}`,
          actionId: action.actionId,
          inputType: 'keyboard',
          ctrlKey: false,
          shiftKey: false,
          altKey: false,
          metaKey: false,
          label: '',
          enabled: false,
        }
  })
}

export function groupShortcutActionsByCategory() {
  return groupActionsByCategory('keyboard')
}
