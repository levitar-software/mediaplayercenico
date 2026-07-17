import { describe, expect, it } from 'vitest'
import { getInterruptedFadeTarget, getLastAudibleVolume, getMiddleClickFadeTarget, normalizeFaderMiddleClickFadeSeconds } from './faderWheel'

describe('middle-click fade settings', () => {
  it('uses 5 seconds by default and alternates the fade target', () => {
    expect(normalizeFaderMiddleClickFadeSeconds(undefined)).toBe(5)
    expect(normalizeFaderMiddleClickFadeSeconds(20)).toBe(15)
    expect(getMiddleClickFadeTarget(0.8, 0.8)).toBe(0)
    expect(getMiddleClickFadeTarget(0, 0.8)).toBe(0.8)
  })

  it('restores a full audible level when no previous volume was recorded', () => {
    expect(getMiddleClickFadeTarget(0, 0)).toBe(1)
  })

  it('preserves the remembered level while a fade animation changes the volume', () => {
    expect(getLastAudibleVolume(0.8, 0.4, true)).toBe(0.8)
  })

  it('reverses an interrupted fade toward its previous audible level', () => {
    expect(getInterruptedFadeTarget(0, 0.8)).toBe(0.8)
    expect(getInterruptedFadeTarget(0.8, 0.8)).toBe(0)
  })
})
