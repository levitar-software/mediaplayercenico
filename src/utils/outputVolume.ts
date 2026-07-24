import { getFaderGain } from './masterFaderGain'

export function getOutputVolume(localVolume: number, outputGain: number): number {
  return Math.min(1, Math.max(0, localVolume)) * Math.min(1, Math.max(0, outputGain))
}

export function getFaderOutputVolume(localVolume: number, outputGain: number): number {
  return getOutputVolume(getFaderGain(localVolume * 100), outputGain)
}

export function getCombinedOutputVolume(...gains: number[]): number {
  return gains.reduce((result, gain) => result * Math.min(1, Math.max(0, gain)), 1)
}
