import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('sound effects context menu', () => {
  it('calls the insert action Substituir Música when the card already has audio', async () => {
    const source = await readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8')

    expect(source).toContain("getMenuButton()?.audioFile ? 'Substituir Música' : 'Inserir Música'")
  })

  it('uses the same arrow character as the main menu for each submenu trigger', async () => {
    const [source, styles] = await Promise.all([
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8'),
    ])
    const chevronRule = styles.match(/\.effect-submenu-chevron\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''

    expect(source.match(/<span className="effect-submenu-chevron" aria-hidden="true">\s*▸\s*<\/span>/g)).toHaveLength(2)
    expect(chevronRule).toContain('color: rgba(244, 240, 232, 0.56)')
    expect(chevronRule).toContain('font-size: 0.72rem')
  })

  it('flips effect submenus away from viewport edges', async () => {
    const [source, styles] = await Promise.all([
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8'),
    ])

    expect(source).toContain('contextMenu.x + 232 + 360 > window.innerWidth - 12')
    expect(source).toContain('contextMenu.y + 420 > window.innerHeight - 12')
    expect(source).toContain("opens-submenus-left")
    expect(source).toContain("opens-submenus-upward")
    expect(styles).toContain('.effect-context-menu.opens-submenus-left .effect-output-submenu')
    expect(styles).toContain('right: calc(100% - 1px)')
    expect(styles).toContain('.effect-context-menu.opens-submenus-upward .effect-output-submenu')
    expect(styles).toContain('bottom: 0')
  })
})
