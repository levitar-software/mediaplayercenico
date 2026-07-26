import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('microphone Bluetooth visibility', () => {
  it('filters disconnected Bluetooth-style capture endpoints before rendering microphone cards', async () => {
    const source = await readFile(projectFile('src', 'components', 'MicrophoneManagerPanel.tsx'), 'utf8')

    expect(source).toContain('function isBluetoothCaptureEndpoint(endpoint: NativeCaptureEndpoint)')
    expect(source).toContain("'hands-free'")
    expect(source).toContain("'wireless'")
    expect(source).toContain('!isEndpointAvailable(endpoint) && isBluetoothCaptureEndpoint(endpoint)')
  })
})
