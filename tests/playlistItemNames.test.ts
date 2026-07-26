import { describe, expect, it } from 'vitest'
import { filterPlaylistItemsByUniqueName } from '../src/utils/playlistItemNames'

describe('filterPlaylistItemsByUniqueName', () => {
  it('omits existing and repeated names without considering case', () => {
    const result = filterPlaylistItemsByUniqueName(
      [{ name: 'Nova.mp3' }, { name: 'nova.mp3' }, { name: 'Outra.mp3' }],
      [{ name: 'Existente.mp3' }],
    )

    expect(result).toEqual([{ name: 'Nova.mp3' }, { name: 'Outra.mp3' }])
  })

  it('preserves differently named media and the first duplicate candidate', () => {
    const result = filterPlaylistItemsByUniqueName([
      { name: ' Primeira.mp3 ' },
      { name: 'PRIMEIRA.MP3' },
      { name: 'Segunda.mp3' },
    ])

    expect(result).toEqual([{ name: ' Primeira.mp3 ' }, { name: 'Segunda.mp3' }])
  })
})
