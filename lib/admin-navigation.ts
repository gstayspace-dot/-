export function adminDestination(raw: string | null) {
  if (!raw || !/^\/admin(?:\/|$)/.test(raw) || raw.includes('\\') || /[\r\n]/.test(raw) || /^\/admin\/login(?:[/?#]|$)/.test(raw)) return '/admin/products'
  return raw
}
