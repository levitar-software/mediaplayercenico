import { describe, expect, it } from 'vitest'
import { getOutputVolume } from './outputVolume'

describe('getOutputVolume', () => {
  it('preserva o ganho Master ao atualizar o volume local', () => {
    expect(getOutputVolume(0.8, 0.177828)).toBeCloseTo(0.1422624, 6)
    expect(getOutputVolume(1, 0.707946)).toBeCloseTo(0.707946, 6)
    expect(getOutputVolume(0, 0.177828)).toBe(0)
  })
})
