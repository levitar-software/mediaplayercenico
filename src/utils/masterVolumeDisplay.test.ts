import { describe, expect, it } from 'vitest'
import { shouldShowMasterVolumeValue } from './masterVolumeDisplay'

describe('master volume display', () => {
  it('hides intermediate fade values while retaining whole percentages', () => {
    expect(shouldShowMasterVolumeValue(72)).toBe(true)
    expect(shouldShowMasterVolumeValue(71.6641907196606)).toBe(false)
  })
})
