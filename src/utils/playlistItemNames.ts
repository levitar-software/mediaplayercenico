function normalizePlaylistItemName(name: string) {
  return name.trim().toLocaleLowerCase('pt-BR')
}

export function filterPlaylistItemsByUniqueName<T extends { name: string }>(
  items: T[],
  existingItems: Array<{ name: string }> = [],
) {
  const names = new Set(existingItems.map((item) => normalizePlaylistItemName(item.name)))

  return items.filter((item) => {
    const name = normalizePlaylistItemName(item.name)

    if (names.has(name)) {
      return false
    }

    names.add(name)
    return true
  })
}
