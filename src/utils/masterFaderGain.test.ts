import { describe, expect, it } from 'vitest'
import { getMasterFaderGain } from './masterFaderGain'

describe('getMasterFaderGain', () => {
  it('converte a posição do Master em uma curva de 30 dB', () => {
    expect(getMasterFaderGain(0)).toBe(0)
    expect(getMasterFaderGain(100)).toBe(1)
    expect(getMasterFaderGain(50)).toBeCloseTo(10 ** (-15 / 20), 6)
    expect(getMasterFaderGain(90)).toBeCloseTo(10 ** (-3 / 20), 6)
    expect(getMasterFaderGain(75)).toBeGreaterThan(getMasterFaderGain(50))
  })
})
