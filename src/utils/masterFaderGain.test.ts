import { describe, expect, it } from 'vitest'
import { getFaderGain, getMasterFaderGain } from './masterFaderGain'

describe('getMasterFaderGain', () => {
  it('converte a posição do Master em uma curva de 60 dB', () => {
    expect(getMasterFaderGain(0)).toBe(0)
    expect(getMasterFaderGain(100)).toBe(1)
    expect(getMasterFaderGain(50)).toBeCloseTo(10 ** (-30 / 20), 6)
    expect(getMasterFaderGain(90)).toBeCloseTo(10 ** (-6 / 20), 6)
    expect(getMasterFaderGain(75)).toBeGreaterThan(getMasterFaderGain(50))
  })

  it('converte qualquer fader para uma curva de -60 dB a 0 dB', () => {
    expect(getFaderGain(0)).toBe(0)
    expect(getFaderGain(1)).toBeCloseTo(10 ** (-59.4 / 20), 6)
    expect(getFaderGain(50)).toBeCloseTo(10 ** (-30 / 20), 6)
    expect(getFaderGain(100)).toBe(1)
    expect(getFaderGain(-10)).toBe(0)
    expect(getFaderGain(200)).toBe(1)
  })
})
