import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('sound effects layout', () => {
  it('removes the general effects volume control and uses its height for the cards', async () => {
    const [source, styles] = await Promise.all([
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8'),
    ])

    expect(source).not.toContain('effect-volume-row')
    expect(source).not.toContain('onVolumeChange: (nextVolume: number) => void')
    expect(styles).toMatch(/\.effect-panel\s*\{[\s\S]*grid-template-rows: minmax\(0, 1fr\);[\s\S]*gap: 0;/)
    expect(styles).toMatch(/\.effects-grid\s*\{[\s\S]*grid-template-rows: repeat\(2, minmax\(0, 1fr\)\);[\s\S]*height: 100%;/)
    expect(styles).toMatch(/\.effect-pad\s*\{[\s\S]*min-height: 0;[\s\S]*height: 100%;/)
  })

  it('adds a Stop control between playback and repeat while shortening each card fader', async () => {
    const [panelSource, appSource, styles] = await Promise.all([
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'App.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8'),
    ])

    expect(panelSource).toContain('onStopButton: (buttonId: string) => void')
    expect(panelSource).toMatch(/effect-transport-button[\s\S]*effect-stop-button[\s\S]*effect-repeat-button/)
    expect(panelSource).toContain('className="effect-stop-icon"')
    expect(appSource).toContain('onStopButton={stopSoundEffectById}')
    expect(styles).toContain('width: 66px')
    expect(styles).toContain('.effect-stop-button')
    expect(styles).toContain('.effect-stop-icon')
  })

  it('keeps the card fader above and separate from the lower control row', async () => {
    const styles = await readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8')
    const actionsRule = styles.match(/\.effect-pad-actions\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    const sideRule = styles.match(/\.effect-pad-side\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    const faderRule = styles.match(/\.effect-card-volume\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''

    expect(actionsRule).toContain('align-self: end')
    expect(actionsRule).toContain('padding-bottom: 2px')
    expect(sideRule).toContain('align-items: start')
    expect(faderRule).toContain('height: 74px')
  })

  it('positions the activity graph slightly lower in the card', async () => {
    const styles = await readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8')
    const graphRule = styles.match(/\.effect-mini-graph\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''

    expect(graphRule).toContain('transform: translateY(14px)')
  })
})
