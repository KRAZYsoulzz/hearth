export function isHiddenEvent(title: unknown): boolean {
  if (typeof title !== 'string' || !title.trim()) return false
  return /\bubc\b/i.test(title)
}

export function filterHiddenEvents<T = unknown>(list: T[]): T[] {
  if (!Array.isArray(list)) return []
  return list.filter((item) => {
    if (!item) return false
    const title = typeof item === 'object' && 'title' in item ? (item as { title?: unknown }).title : undefined
    return !isHiddenEvent(title)
  })
}
