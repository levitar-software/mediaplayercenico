export const FADER_WHEEL_SENSITIVITY_OPTIONS = [
  { id: 'low', label: 'Baixa', description: 'de 2% em 2%' },
  { id: 'medium', label: 'Media', description: 'de 0,5% em 0,5%' },
  { id: 'high', label: 'Alta', description: 'de 0,1% em 0,1%' },
] as const

export type FaderWheelSensitivity = (typeof FADER_WHEEL_SENSITIVITY_OPTIONS)[number]['id']
export type FaderMiddleClickAction = 'none' | 'mute' | 'fade'

export const DEFAULT_MOUSE_WHEEL_FADERS_ENABLED = true
export const DEFAULT_FADER_WHEEL_SENSITIVITY: FaderWheelSensitivity = 'medium'
export const DEFAULT_FADER_MIDDLE_CLICK_ACTION: FaderMiddleClickAction = 'fade'
export const DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS = 5

const FADER_WHEEL_STEP_BY_SENSITIVITY: Record<FaderWheelSensitivity, number> = {
  low: 0.02,
  medium: 0.005,
  high: 0.001,
}

export function normalizeFaderWheelSensitivity(value: unknown): FaderWheelSensitivity {
  return value === 'low' || value === 'medium' || value === 'high' ? value : DEFAULT_FADER_WHEEL_SENSITIVITY
}

export function normalizeFaderMiddleClickAction(value: unknown): FaderMiddleClickAction {
  return value === 'none' || value === 'mute' || value === 'fade' ? value : DEFAULT_FADER_MIDDLE_CLICK_ACTION
}

export function normalizeFaderMiddleClickFadeSeconds(value: unknown): number {
  const seconds = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_FADER_MIDDLE_CLICK_FADE_SECONDS
  return Math.min(15, Math.max(1, seconds))
}

export function getMiddleClickFadeTarget(currentVolume: number, lastAudibleVolume: number): number {
  if (currentVolume > 0.0001) {
    return 0
  }

  const rememberedVolume = Math.min(1, Math.max(0, lastAudibleVolume))
  return rememberedVolume > 0.0001 ? rememberedVolume : 1
}

export function getInterruptedFadeTarget(activeTargetVolume: number, lastAudibleVolume: number): number {
  return activeTargetVolume <= 0.0001 ? getMiddleClickFadeTarget(0, lastAudibleVolume) : 0
}

export function getLastAudibleVolume(previousVolume: number, nextVolume: number, isFadeAnimating: boolean): number {
  const clampedNextVolume = Math.min(1, Math.max(0, nextVolume))

  if (isFadeAnimating || clampedNextVolume <= 0.0001) {
    return previousVolume
  }

  return clampedNextVolume
}

export function getFaderWheelStep(
  sensitivity: FaderWheelSensitivity,
  options?: {
    isFineAdjustment?: boolean
  },
) {
  const baseStep = FADER_WHEEL_STEP_BY_SENSITIVITY[sensitivity]

  if (!options?.isFineAdjustment) {
    return baseStep
  }

  return Math.max(0.0005, baseStep / 2)
}

function clampValue(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function getDirectionalWheelDelta(deltaY: number, deltaX = 0) {
  const dominantDelta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX

  if (Math.abs(dominantDelta) < 0.01) {
    return 0
  }

  return dominantDelta < 0 ? 1 : -1
}

export function getNextFaderWheelValue(options: {
  currentValue: number
  step: number
  deltaY: number
  deltaX?: number
  min?: number
  max?: number
}) {
  const direction = getDirectionalWheelDelta(options.deltaY, options.deltaX ?? 0)

  if (direction === 0) {
    return clampValue(options.currentValue, options.min ?? 0, options.max ?? 1)
  }

  return clampValue(
    options.currentValue + direction * options.step,
    options.min ?? 0,
    options.max ?? 1,
  )
}
