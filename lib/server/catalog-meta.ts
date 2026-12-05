import 'server-only'
import { BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID, parseProductMeta, parseProductMetaRegistry } from '../supabaseClient'
import { transaction } from './db'

// Metadata uses the same server database as the v2 catalogue, including registries.
export async function catalogMeta() {
  return transaction(async client => {
    const rows = (await client.query<{ id: string; specs: string | null }>('SELECT id,specs FROM public.products ORDER BY created_at DESC')).rows
    const registry = (id: string, prefix: string): string[] => {
      const specs = rows.find(row => row.id === id)?.specs
      if (!specs?.startsWith(prefix)) return []
      try {
        const parsed: unknown = JSON.parse(specs.slice(prefix.length))
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string').map(v => v.trim()).filter(Boolean) : []
      } catch { return [] }
    }
    const overrides = parseProductMetaRegistry(rows.find(row => row.id === PRODUCT_META_REGISTRY_PRODUCT_ID)?.specs)
    const meta = rows.filter(row => ![BRAND_REGISTRY_PRODUCT_ID, CATEGORY_REGISTRY_PRODUCT_ID, PRODUCT_META_REGISTRY_PRODUCT_ID].includes(row.id)).map(row => ({ id: row.id, ...parseProductMeta(row.specs), ...(overrides[row.id] ?? {}) }))
    const sorted = (values: string[]) => Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko-KR'))
    return {
      meta,
      brands: sorted([...registry(BRAND_REGISTRY_PRODUCT_ID, '[[BRAND_REGISTRY]]\n'), ...meta.map(item => item.brand)]),
      categories: sorted([...registry(CATEGORY_REGISTRY_PRODUCT_ID, '[[CATEGORY_REGISTRY]]\n'), ...meta.map(item => item.category)]),
    }
  }, true)
}
