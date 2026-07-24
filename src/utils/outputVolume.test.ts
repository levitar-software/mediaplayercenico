import { describe, expect, it } from 'vitest'
import { getCombinedOutputVolume, getFaderOutputVolume, getOutputVolume } from './outputVolume'

describe('getOutputVolume', () => {
  it('preserva o ganho Master ao atualizar o volume local', () => {
    expect(getOutputVolume(0.8, 0.177828)).toBeCloseTo(0.1422624, 6)
    expect(getOutputVolume(1, 0.707946)).toBeCloseTo(0.707946, 6)
    expect(getOutputVolume(0, 0.177828)).toBe(0)
  })

  it('converte a posição local antes de combinar com o ganho de saída', () => {
    expect(getFaderOutputVolume(0, 1)).toBe(0)
    expect(getFaderOutputVolume(0.5, 1)).toBeCloseTo(10 ** (-30 / 20), 6)
    expect(getFaderOutputVolume(0.5, 0)).toBe(0)
  })

  it('combina painel de efeitos, card e Master sem reconverter percentuais', () => {
    expect(getCombinedOutputVolume(0.5, 0.5, 1)).toBeCloseTo(0.25, 6)
    expect(getCombinedOutputVolume(0.5, 0, 1)).toBe(0)
    expect(getCombinedOutputVolume(2, 1, 1)).toBe(1)
  })
})
