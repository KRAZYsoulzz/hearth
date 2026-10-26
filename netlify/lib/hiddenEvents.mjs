export function isHiddenEvent(title) {
  if (typeof title !== 'string' || !title.trim()) return false
  return /\bubc\b/i.test(title)
}

export function filterHiddenEvents(list) {
  if (!Array.isArray(list)) return []
  return list.filter((item) => !isHiddenEvent(item?.title))
}
