export function getOutputVolume(localVolume: number, outputGain: number): number {
  return Math.min(1, Math.max(0, localVolume)) * Math.min(1, Math.max(0, outputGain))
}
