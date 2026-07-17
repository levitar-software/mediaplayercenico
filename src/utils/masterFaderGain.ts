const MASTER_FADER_RANGE_DB = 30

export function getMasterFaderGain(percent: number): number {
  const normalized = Math.min(100, Math.max(0, percent)) / 100

  if (normalized === 0) {
    return 0
  }

  return 10 ** (((normalized - 1) * MASTER_FADER_RANGE_DB) / 20)
}
