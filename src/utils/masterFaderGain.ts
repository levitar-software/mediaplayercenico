export function getFaderGain(percent: number): number {
  const normalized = Math.min(100, Math.max(0, percent)) / 100

  if (normalized === 0) {
    return 0
  }

  return normalized ** 3
}

export function getMasterFaderGain(percent: number): number {
  return getFaderGain(percent)
}
