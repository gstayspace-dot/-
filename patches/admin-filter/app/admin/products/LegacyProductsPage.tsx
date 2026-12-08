'use client'
import { matchesAdminProductSearch } from '@/lib/admin-product-search'
import PurchaseConfigEditor from '@/app/components/PurchaseConfigEditor'
import { QuickOptionRows, QuickOptionsPanel } from '@/app/components/QuickOptionsEditor'
import { quickOptionRowsError, toQuickOptionPayload, type QuickOptionRow } from '@/lib/quick-options'

import { useState, useEffect, useCallback, useRef } from 'react'
import SupplierSelector from '@/app/components/SupplierSelector'
import type { Product } from '@/lib/types'
import { productValidationError } from '@/lib/product-validation'

const EMPTY_FORM = {
  name: '',
  supplierId: '',
  brand: '',
  category: '',
  imageUrl: '',
  originalPrice: '',
  livePrice: '',
  quantity: '',
  specs: '',
  description: '',
  isVisible: true,
  isBest: false,
  isLive: false,
}

const MAX_IMAGE_DATA_LENGTH = 400000

type OptimizedImage = {
  imageData: string
  detailImages: string[]
}

type SortOrderUpdate = {
  id: string
  sortOrder: number
}

type DropPlacement = 'before' | 'after'
type ProductGroup = 'live' | 'general'

type ListedProduct = Product & { listPosition?: number }
type ProductListResponse = {
  products?: ListedProduct[]
  total?: number
  groupTotal?: number
  limit?: number
  offset?: number
  nextOffset?: number
  hasMore?: boolean
  group?: string
}

type LiveStatusProduct = Pick<Product, 'id' | 'name' | 'livePrice'>

const PRODUCT_PAGE_SIZE = 40

function buildPaginationPages(currentPage: number, totalPages: number) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1)

  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1])
  return Array.from(pages)
    .filter(page => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b)
    .flatMap((page, index, sortedPages) => {
      if (index === 0) return [page]
      return page - sortedPages[index - 1] > 1 ? ['ellipsis' as const, page] : [page]
    })
}

async function fetchWithRetry(input: string, init?: RequestInit) {
  const first = await fetch(input, init)
  if (first.ok) return first

  await new Promise(resolve => setTimeout(resolve, 350))
  return fetch(input, init)
}

function applySortOrderUpdates(products: Product[], updates: SortOrderUpdate[]) {
  const orderById = new Map(updates.map(update => [update.id, update.sortOrder]))
  return products.map(product =>
    orderById.has(product.id)
      ? { ...product, sortOrder: orderById.get(product.id) }
      : product,
  )
}

function reorderProductsByDrop(
  products: Product[],
  draggedId: string,
  targetId: string,
  placement: DropPlacement,
) {
  const fromIndex = products.findIndex(product => product.id === draggedId)
  if (fromIndex < 0 || draggedId === targetId) return null

  const next = [...products]
  const [moved] = next.splice(fromIndex, 1)
  const targetIndexAfterRemoval = next.findIndex(product => product.id === targetId)
  if (targetIndexAfterRemoval < 0) return null

  const insertIndex = placement === 'after' ? targetIndexAfterRemoval + 1 : targetIndexAfterRemoval
  next.splice(insertIndex, 0, moved)

  if (insertIndex === fromIndex) return null
  return { products: next, targetIndex: insertIndex }
}

function optimizeUploadedImage(file: File): Promise<OptimizedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('이미지를 읽을 수 없습니다.'))
    reader.onload = () => {
      const image = new window.Image()
      image.onerror = () => reject(new Error('이미지 형식을 읽을 수 없습니다.'))
      image.onload = () => {
        const isTallDetailImage = image.height / image.width > 3
        const sourceChunkHeight = isTallDetailImage ? Math.min(image.width * 2, 2000) : image.height
        const detailImages: string[] = []
        for (let sourceTop = 0; sourceTop < image.height; sourceTop += sourceChunkHeight) {
          const sourceHeight = Math.min(sourceChunkHeight, image.height - sourceTop)
          let maxDimension = 1600
          let result = ''
          while (maxDimension >= 600) {
            const scale = Math.min(1, maxDimension / Math.max(image.width, sourceHeight))
            const width = Math.max(1, Math.round(image.width * scale))
            const height = Math.max(1, Math.round(sourceHeight * scale))
            const canvas = document.createElement('canvas')
            canvas.width = width
            canvas.height = height
            const context = canvas.getContext('2d')!
            context.fillStyle = '#ffffff'
            context.fillRect(0, 0, width, height)
            context.drawImage(image, 0, sourceTop, image.width, sourceHeight, 0, 0, width, height)
            for (const quality of [0.86, 0.78, 0.7, 0.62]) {
              result = canvas.toDataURL('image/jpeg', quality)
              if (result.length <= MAX_IMAGE_DATA_LENGTH) break
            }
            if (result.length <= MAX_IMAGE_DATA_LENGTH) break
            maxDimension = Math.round(maxDimension * 0.8)
          }
          detailImages.push(result)
        }
        resolve({ imageData: detailImages[0], detailImages })
      }
      image.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}

export default function AdminProductsPage() {
  const [saveError, setSaveError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadingDetail, setLoadingDetail] = useState<string | null>(null)
  const [bestSavingId, setBestSavingId] = useState<string | null>(null)
  const [processingImage, setProcessingImage] = useState(false)
  const submittingRef = useRef(false)
  const imageTask = useRef(0)
  const dataRequest = useRef(0)
  const [products, setProducts] = useState<Product[]>([])
  const [activeIds, setActiveIds] = useState<string[]>([])
  const [liveProducts, setLiveProducts] = useState<LiveStatusProduct[]>([])
  const [isSuper, setIsSuper] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [livingId, setLivingId] = useState<string | null>(null)
  const [isReordering, setIsReordering] = useState(false)
  const [movingOrderId, setMovingOrderId] = useState<string | null>(null)
  const [orderMoveInputs, setOrderMoveInputs] = useState<Record<string, string>>({})
  const [productGroup, setProductGroup] = useState<ProductGroup>('general')
  const [productTotal, setProductTotal] = useState(0)
  // While searching, productTotal counts matches; moves use the whole list's length.
  const [groupTotal, setGroupTotal] = useState(0)
  const [productCurrentOffset, setProductCurrentOffset] = useState(0)
  const [isLoadingProducts, setIsLoadingProducts] = useState(true)
  const [brands, setBrands] = useState<string[]>([])
  const [newBrand, setNewBrand] = useState('')
  const [isSavingBrand, setIsSavingBrand] = useState(false)
  const [categories, setCategories] = useState<string[]>([])
  const [newCategory, setNewCategory] = useState('')
  const [isSavingCategory, setIsSavingCategory] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [brandFilter, setBrandFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [dropPlacement, setDropPlacement] = useState<DropPlacement | null>(null)
  const [fileName, setFileName] = useState('')
  const [quickRows, setQuickRows] = useState<QuickOptionRow[]>([])
  const [quickOptionLabel, setQuickOptionLabel] = useState('')
  const [linkEditorKey, setLinkEditorKey] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const descriptionImageInputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLDivElement>(null)

  // ── Image helpers ──────────────────────────────────────────────────────────

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const task = ++imageTask.current
    setProcessingImage(true)
    try {
      const optimized = await optimizeUploadedImage(file)
      if (task !== imageTask.current) return
      setFileName(file.name)
      setForm(prev => ({
        ...prev,
        imageUrl: optimized.imageData,
        description: optimized.detailImages.length > 1
          ? prev.description + (prev.description ? '\n\n' : '') + optimized.detailImages.map((image, index) => `![${file.name}-${index + 1}](${image})`).join('\n\n')
          : prev.description,
      }))
      showToast(optimized.detailImages.length > 1 ? '긴 상세 이미지를 여러 장으로 나누어 저장했습니다.' : '모바일용으로 이미지가 자동 최적화되었습니다.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '이미지 처리에 실패했습니다.', 'error')
    } finally { if (task === imageTask.current) setProcessingImage(false) }
  }

  async function handleDescriptionImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const optimized = await optimizeUploadedImage(file)
      setForm(prev => ({
        ...prev,
        description: prev.description + (prev.description ? '\n\n' : '') + optimized.detailImages.map((image, index) => `![${file.name}-${index + 1}](${image})`).join('\n\n'),
      }))
      showToast(optimized.detailImages.length > 1 ? '긴 상세 이미지를 여러 장으로 나누어 저장했습니다.' : '모바일용으로 상세 이미지가 자동 최적화되었습니다.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '이미지 처리에 실패했습니다.', 'error')
    }
    e.target.value = ''
  }

  void handleFileChangeLegacy
  void handleDescriptionImageChangeLegacy

  function handleFileChangeLegacy(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)

    const reader = new FileReader()
    reader.onload = (ev) => {
      const img = new window.Image()
      img.onload = () => {
        // Resize to max 800×800, compress to JPEG 72% → ~100 KB per image
        const MAX = 1600
        let w = img.width, h = img.height
        if (w > MAX) { h = Math.round(h * MAX / w); w = MAX }
        if (h > MAX) { w = Math.round(w * MAX / h); h = MAX }
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
        setForm(prev => ({ ...prev, imageUrl: canvas.toDataURL(outputType, 0.88) }))
      }
      img.src = ev.target?.result as string
    }
    reader.readAsDataURL(file)
  }

  function clearImage() {
    setFileName('')
    setForm(prev => ({ ...prev, imageUrl: '' }))
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handleDescriptionImageChangeLegacy(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const img = new window.Image()
      img.onload = () => {
        const max = 1600
        let width = img.width
        let height = img.height
        if (width > max) { height = Math.round(height * max / width); width = max }
        if (height > max) { width = Math.round(width * max / height); height = max }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
        const imageData = canvas.toDataURL(outputType, 0.88)
        setForm(prev => ({
          ...prev,
          description: prev.description + (prev.description ? '\n\n' : '') + '![' + file.name + '](' + imageData + ')',
        }))
      }
      img.src = ev.target?.result as string
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  // ── Toast ──────────────────────────────────────────────────────────────────

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  // ── Data fetching ──────────────────────────────────────────────────────────

  const fetchData = useCallback(async (options?: { group?: ProductGroup; offset?: number; refreshAux?: boolean }) => {
    const nextGroup = options?.group ?? productGroup
    const nextOffset = options?.offset ?? 0
    const refreshAux = options?.refreshAux ?? true
    const params = new URLSearchParams({
      includeHidden: 'true',
      listOnly: 'true',
      paged: 'true',
      group: nextGroup,
      limit: String(PRODUCT_PAGE_SIZE),
      offset: String(nextOffset),
      fresh: String(Date.now()),
      q: searchQuery,
      brand: brandFilter,
      category: categoryFilter,
    })

    const requestId = ++dataRequest.current
    setIsLoadingProducts(true)
    setLoadError('')
    if (refreshAux) {
      void Promise.allSettled([
        fetch('/api/live?compact=true', { cache: 'no-store' }).then(async response => {
          if (!response.ok) return
          const data = await response.json()
          if (requestId !== dataRequest.current) return
          const live = data.products ?? []
          setActiveIds(live.map((product: LiveStatusProduct) => product.id)); setLiveProducts(live)
        }),
        fetch('/api/product-meta?registryOnly=true', { cache: 'no-store' }).then(async response => {
          if (!response.ok) return
          const data = await response.json()
          if (requestId !== dataRequest.current) return
          setBrands(prev => Array.from(new Set<string>([...prev, ...(data.brands ?? [])])).sort((a,b) => a.localeCompare(b,'ko')))
          setCategories(prev => Array.from(new Set<string>([...prev, ...(data.categories ?? [])])).sort((a,b) => a.localeCompare(b,'ko')))
        }),
      ])
    }
    try {
      const response = await fetchWithRetry(`/api/products?${params}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('products request failed')
      const payload = await response.json() as ProductListResponse | Product[]
      if (requestId !== dataRequest.current) return
      const prods = Array.isArray(payload) ? payload : payload.products ?? []
      setProducts(prods)
      setProductTotal(Array.isArray(payload) ? nextOffset + prods.length : payload.total ?? nextOffset + prods.length)
      setGroupTotal(Array.isArray(payload) ? 0 : payload.groupTotal ?? 0)
      setProductCurrentOffset(nextOffset)
      setBrands(prev => Array.from(new Set([...prev, ...prods.map(p => p.brand).filter(Boolean)])).sort((a,b) => a.localeCompare(b,'ko')))
      setCategories(prev => Array.from(new Set([...prev, ...prods.map(p => p.category).filter(Boolean)])).sort((a,b) => a.localeCompare(b,'ko')))
    } catch {
      if (requestId === dataRequest.current) setLoadError('상품 목록을 불러오지 못했습니다. 기존 목록은 유지했습니다. 새로고침을 눌러 다시 시도해주세요.')
    } finally {
      if (requestId === dataRequest.current) setIsLoadingProducts(false)
    }
  }, [productGroup, searchQuery, brandFilter, categoryFilter])

  useEffect(() => {
    fetchData({ group: productGroup, offset: 0 })
    fetch('/api/admin/me').then(r => r.json()).then(d => { if (d.role === 'super') setIsSuper(true) }).catch(() => {})
  }, [fetchData, productGroup])

  // ── Edit mode ──────────────────────────────────────────────────────────────

  async function startEdit(product: Product) {
    if (loadingDetail || isSubmitting) return
    setLoadingDetail(product.id)
    setSaveError('')
    try {
      const response = await fetchWithRetry(`/api/products/${product.id}?fresh=${Date.now()}`, { cache: 'no-store' })
      const detail = await response.json()
      if (!response.ok || !detail.id) throw new Error(detail.error || '상품 상세 정보를 불러오지 못했습니다. 다시 시도해주세요.')
      ++imageTask.current
      setProcessingImage(false)
      setEditingId(detail.id)
      setFileName(detail.imageUrl?.startsWith('data:') ? '(기존 이미지)' : '')
      setForm({
        name: detail.name,
        supplierId: detail.supplierId ?? '',
        brand: detail.brand,
        category: detail.category,
        imageUrl: detail.imageUrl,
        originalPrice: String(detail.originalPrice),
        livePrice: String(detail.livePrice),
        quantity: String(detail.quantity),
        specs: detail.specs,
        description: detail.description,
        isVisible: detail.isVisible,
        isBest: detail.isBest === true,
        isLive: detail.isLive === true,
      })
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '상품 상세 조회에 실패했습니다.')
    } finally { setLoadingDetail(null) }
  }

  function cancelEdit() {
    ++imageTask.current
    setProcessingImage(false)
    setSaveError('')
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFileName('')
    setQuickRows([])
    setQuickOptionLabel('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Derived ────────────────────────────────────────────────────────────────

  const discountPct =
    form.originalPrice && form.livePrice
      ? Math.round((1 - Number(form.livePrice) / Number(form.originalPrice)) * 100)
      : null

  const activeProducts = liveProducts
  const managedProducts = products.filter(product =>
    matchesAdminProductSearch(product, searchQuery) &&
    (!brandFilter || product.brand === brandFilter) &&
    (!categoryFilter || product.category === categoryFilter)
  )
  const totalProductPages = Math.max(1, Math.ceil(productTotal / PRODUCT_PAGE_SIZE))
  const currentProductPage = productTotal === 0
    ? 1
    : Math.min(Math.floor(productCurrentOffset / PRODUCT_PAGE_SIZE) + 1, totalProductPages)
  const productPageButtons = buildPaginationPages(currentProductPage, totalProductPages)
  // While searching, drag uses each result's whole-list number (listPosition) from the server.
  const searchPositionsReady = searchQuery === '' || (groupTotal > 0 && products.every(product => !!(product as ListedProduct).listPosition))
  const canDragReorder = searchPositionsReady && brandFilter === '' && categoryFilter === '' && products.length > 1 && !isReordering && !isLoadingProducts
  const productGroupLabel = productGroup === 'live' ? 'LIVE 송출상품' : '일반상품'

  // ── CRUD handlers ──────────────────────────────────────────────────────────

  function removeLoadedProduct(productId: string) {
    const isLoaded = products.some(product => product.id === productId)
    if (!isLoaded) return

    const nextTotal = Math.max(0, productTotal - 1)
    setProducts(prev => prev.filter(product => product.id !== productId))
    setProductTotal(nextTotal)
  }

  function handleProductGroupChange(nextGroup: ProductGroup) {
    if (nextGroup === productGroup || isLoadingProducts) return
    setProductGroup(nextGroup)
    setProductCurrentOffset(0)
    setBrandFilter('')
    setCategoryFilter('')
    setOrderMoveInputs({})
    resetProductDrag()
  }

  async function handleProductPageChange(page: number) {
    if (isLoadingProducts || page === currentProductPage || page < 1 || page > totalProductPages) return
    setOrderMoveInputs({})
    resetProductDrag()
    await fetchData({ group: productGroup, offset: (page - 1) * PRODUCT_PAGE_SIZE })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submittingRef.current || processingImage) return
    const validationError = productValidationError(form)
    if (validationError) { setSaveError(validationError); return }
    const pendingOptions = editingId ? [] : quickRows
    const optionError = quickOptionRowsError(pendingOptions)
    if (optionError) { setSaveError(optionError); return }
    submittingRef.current = true
    setIsSubmitting(true)
    setSaveError('')
    const wasEditing = Boolean(editingId)
    try {
      const res = await fetch(editingId ? `/api/products/${editingId}` : '/api/products', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const saved = await res.json().catch(() => null)
      if (!res.ok) throw new Error(saved?.error || `저장 실패 (${res.status}). 입력 내용은 유지했습니다.`)
      if (!saved?.id) throw new Error('저장 결과를 확인하지 못했습니다. 목록에서 상품을 확인한 후 다시 시도해주세요.')
      if (saved.warning) {
        setEditingId(saved.id)
        setSaveError(pendingOptions.length ? `${saved.warning}
옵션은 아직 저장되지 않았습니다. 저장 후 아래 [옵션 · 추가 구성 만들기]에서 다시 추가해주세요.` : saved.warning)
        return
      }
      let optionFailure = ''
      if (pendingOptions.length) {
        const optionResponse = await fetch(`/api/products/${saved.id}/quick-options`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(toQuickOptionPayload(pendingOptions, JSON.stringify({ variants: [], addons: [] }), quickOptionLabel)),
        }).catch(() => null)
        const optionResult = await optionResponse?.json().catch(() => null)
        if (!optionResponse?.ok) optionFailure = optionResult?.error || '옵션 저장에 실패했습니다.'
        else if (optionResult?.warnings?.length) optionFailure = optionResult.warnings.join(' ')
      }
      setForm(EMPTY_FORM)
      setFileName('')
      setQuickRows([])
      setQuickOptionLabel('')
      setEditingId(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      if (wasEditing) await fetchData({ group: productGroup, offset: productCurrentOffset })
      else {
        setBrandFilter(''); setCategoryFilter('')
        if (productGroup === 'general') await fetchData({ group: 'general', offset: 0 })
        else setProductGroup('general')
      }
      if (optionFailure) setSaveError(`대표 상품은 등록됐지만 옵션 저장에 문제가 있습니다: ${optionFailure}
목록에서 [${saved.name}] 수정을 눌러 옵션을 확인해주세요.`)
      showToast(wasEditing ? (saved.supplierFollowers > 0 ? `상품이 수정되었습니다! ✅ 하위 옵션 ${saved.supplierFollowers}개의 배송처도 함께 바꿨습니다.` : '상품이 수정되었습니다! ✅') : pendingOptions.length && !optionFailure ? `상품과 옵션 ${pendingOptions.length}개가 등록되었습니다!` : '상품이 등록되었습니다!')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '상품 저장에 실패했습니다. 입력 내용은 유지했습니다.')
    } finally { submittingRef.current = false; setIsSubmitting(false) }
  }

  async function handleBestChange(product: Product) {
    if (bestSavingId) return
    const isBest = !product.isBest
    setBestSavingId(product.id)
    setSaveError('')
    try {
      const res = await fetch(`/api/products/${product.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isBest }) })
      const saved = await res.json().catch(() => null)
      if (!res.ok) throw new Error(saved?.error || '베스트 저장에 실패했습니다.')
      setProducts(prev => prev.map(p => p.id === product.id ? { ...p, isBest: saved.isBest } : p))
      if (editingId === product.id) setForm(prev => ({ ...prev, isBest: saved.isBest }))
      if (saved.warning) { setSaveError(saved.warning); return }
      showToast(isBest ? (product.isVisible ? '메인 베스트에 등록했습니다.' : '베스트로 지정했습니다. 고객 페이지 노출을 켜면 메인에 표시됩니다.') : '베스트 등록을 해제했습니다.')
    } catch (error) { setSaveError(error instanceof Error ? error.message : '베스트 저장에 실패했습니다.') }
    finally { setBestSavingId(null) }
  }

  async function handleSetLive(productId: string) {
    if (activeIds.includes(productId)) return
    setLivingId(productId)
    try {
      const res = await fetch('/api/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      })
      const data = await res.json()
      if (!res.ok) { showToast(data.error ?? '송출 전환 실패.', 'error'); return }
      const liveProduct = products.find(product => product.id === productId)
      setActiveIds(prev => prev.includes(productId) ? prev : [...prev, productId])
      if (liveProduct) {
        setLiveProducts(prev => prev.some(product => product.id === productId)
          ? prev
          : [...prev, { id: liveProduct.id, name: liveProduct.name, livePrice: liveProduct.livePrice }])
      }
      if (productGroup === 'general') removeLoadedProduct(productId)
      showToast('🔴 LIVE 송출이 시작되었습니다!')
    } catch {
      showToast('송출 전환 실패.', 'error')
    } finally {
      setLivingId(null)
    }
  }

  async function handleStopLive(productId: string) {
    try {
      const res = await fetch('/api/live', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      })
      if (!res.ok) throw new Error()
      setActiveIds(prev => prev.filter(id => id !== productId))
      setLiveProducts(prev => prev.filter(product => product.id !== productId))
      if (productGroup === 'live') removeLoadedProduct(productId)
      showToast('송출이 중단되었습니다.')
    } catch {
      showToast('오류가 발생했습니다.', 'error')
    }
  }

  async function handleStopAll() {
    try {
      await fetch('/api/live', { method: 'DELETE' })
      setActiveIds([])
      await fetchData({ group: productGroup, offset: 0 })
      showToast('전체 송출이 중단되었습니다.')
    } catch {
      showToast('오류가 발생했습니다.', 'error')
    }
  }

  async function saveProductMove(productId: string, targetIndex: number, position: 'drop' | 'final' = 'drop'): Promise<{ updates: SortOrderUpdate[]; moved: number }> {
    const res = await fetch('/api/products/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, targetIndex, group: productGroup, position }),
    })
    const data = await res.json().catch(() => null) as { updates?: SortOrderUpdate[]; moved?: string[] } | null
    if (!res.ok) throw new Error()
    return { updates: Array.isArray(data?.updates) ? data.updates : [], moved: Array.isArray(data?.moved) ? data.moved.length : 1 }
  }

  async function handleMoveToOrder(productId: string, currentPageIndex: number) {
    if (brandFilter || categoryFilter) {
      showToast('브랜드/카테고리 필터를 해제한 뒤 순서를 이동해주세요.', 'error')
      return
    }
    const searchPosition = searchQuery ? (products[currentPageIndex] as ListedProduct | undefined)?.listPosition : undefined
    if (searchQuery && (!searchPosition || !groupTotal)) {
      showToast('전체 목록 순번을 확인하지 못했습니다. 새로고침 후 다시 시도해주세요.', 'error')
      return
    }
    const moveTotal = searchQuery ? groupTotal : productTotal

    const input = orderMoveInputs[productId]?.trim() ?? ''
    const targetPosition = Number(input)
    if (!Number.isInteger(targetPosition) || targetPosition < 1 || targetPosition > moveTotal) {
      showToast(`1부터 ${moveTotal.toLocaleString()} 사이의 순번을 입력하세요.`, 'error')
      return
    }

    const currentPosition = searchPosition ?? productCurrentOffset + currentPageIndex + 1
    if (targetPosition === currentPosition) {
      setOrderMoveInputs(prev => {
        const next = { ...prev }
        delete next[productId]
        return next
      })
      return
    }

    const targetIndex = targetPosition - 1
    const targetOffset = Math.floor(targetIndex / PRODUCT_PAGE_SIZE) * PRODUCT_PAGE_SIZE
    setMovingOrderId(productId)
    setIsReordering(true)
    try {
      const { moved } = await saveProductMove(productId, targetIndex, 'final')
      setOrderMoveInputs(prev => {
        const next = { ...prev }
        delete next[productId]
        return next
      })
      // While searching, stay on the same results page and show the new whole-list numbers.
      await fetchData({ group: productGroup, offset: searchQuery ? productCurrentOffset : targetOffset, refreshAux: false })
      showToast(moved > 1 ? `묶음 상품 ${moved}개를 함께 ${targetPosition.toLocaleString()}번째부터 이어지게 이동했습니다.` : `${targetPosition.toLocaleString()}번째로 이동했습니다.`)
    } catch {
      showToast('순번 이동 실패. 다시 시도해주세요.', 'error')
      await fetchData({ group: productGroup, offset: productCurrentOffset, refreshAux: false })
    } finally {
      setMovingOrderId(null)
      setIsReordering(false)
    }
  }

  function resetProductDrag() {
    setDraggingId(null)
    setDragOverId(null)
    setDropPlacement(null)
  }

  function handleProductDragStart(e: React.DragEvent<HTMLDivElement>, productId: string) {
    if (!canDragReorder) {
      e.preventDefault()
      return
    }
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', productId)
    setDraggingId(productId)
    setDragOverId(null)
    setDropPlacement(null)
  }

  function handleProductDragOver(e: React.DragEvent<HTMLDivElement>, targetId: string) {
    if (!canDragReorder || !draggingId || draggingId === targetId) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'

    const rect = e.currentTarget.getBoundingClientRect()
    const nextPlacement: DropPlacement = e.clientY - rect.top > rect.height / 2 ? 'after' : 'before'
    if (dragOverId !== targetId) setDragOverId(targetId)
    if (dropPlacement !== nextPlacement) setDropPlacement(nextPlacement)
  }

  function handleProductDragLeave(e: React.DragEvent<HTMLDivElement>, targetId: string) {
    if (dragOverId !== targetId) return
    const nextTarget = e.relatedTarget
    if (nextTarget instanceof Node && e.currentTarget.contains(nextTarget)) return
    setDragOverId(null)
    setDropPlacement(null)
  }

  async function handleProductDrop(e: React.DragEvent<HTMLDivElement>, targetId: string) {
    e.preventDefault()
    const productId = draggingId || e.dataTransfer.getData('text/plain')
    const placement = dropPlacement ?? 'before'
    resetProductDrag()

    if (!canDragReorder || !productId) return

    if (searchQuery) {
      // Search results are a slice of the whole list: move by whole-list numbers, then reload the results.
      const draggedPosition = (products.find(product => product.id === productId) as ListedProduct | undefined)?.listPosition
      const targetPosition = (products.find(product => product.id === targetId) as ListedProduct | undefined)?.listPosition
      if (!draggedPosition || !targetPosition || productId === targetId) return
      const targetAfterRemoval = targetPosition - 1 - (draggedPosition < targetPosition ? 1 : 0)
      const landingIndex = targetAfterRemoval + (placement === 'after' ? 1 : 0)
      if (landingIndex === draggedPosition - 1) return
      setIsReordering(true)
      try {
        const saved = await saveProductMove(productId, landingIndex)
        await fetchData({ group: productGroup, offset: productCurrentOffset, refreshAux: false })
        showToast(saved.moved > 1 ? `묶음 상품 ${saved.moved}개를 함께 이동했습니다.` : '상품 순서를 저장했습니다.')
      } catch {
        showToast('순서 저장 실패. 다시 시도해주세요.', 'error')
        await fetchData({ group: productGroup, offset: productCurrentOffset, refreshAux: false })
      } finally {
        setIsReordering(false)
      }
      return
    }

    const result = reorderProductsByDrop(products, productId, targetId, placement)
    if (!result) return

    setProducts(result.products)
    setIsReordering(true)
    try {
      const saved = await saveProductMove(productId, productCurrentOffset + result.targetIndex)
      if (saved.moved > 1) {
        // The server moved the whole bundle; reload so the list shows it together.
        await fetchData({ group: productGroup, offset: productCurrentOffset, refreshAux: false })
        showToast(`묶음 상품 ${saved.moved}개를 함께 이동했습니다.`)
      } else {
        setProducts(applySortOrderUpdates(result.products, saved.updates))
        showToast('상품 순서를 저장했습니다.')
      }
    } catch {
      showToast('순서 저장 실패. 다시 시도해주세요.', 'error')
      await fetchData({ group: productGroup, offset: productCurrentOffset })
    } finally {
      setIsReordering(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('상품을 삭제하시겠습니까?')) return
    setDeletingId(id)
    try {
      const res = await fetch(`/api/products/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      if (editingId === id) cancelEdit()
      await fetchData({ group: productGroup, offset: productCurrentOffset })
      showToast('상품이 삭제되었습니다.')
    } catch {
      showToast('삭제 실패.', 'error')
    } finally {
      setDeletingId(null)
    }
  }

  async function handleVisibilityChange(product: Product, isVisible: boolean) {
    setProducts(prev => prev.map(item => item.id === product.id ? { ...item, isVisible } : item))
    try {
      const res = await fetch(`/api/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isVisible }),
      })
      if (!res.ok) throw new Error()
      showToast(isVisible ? '고객 페이지에 상품을 노출했습니다.' : '고객 페이지에서 상품을 숨겼습니다.')
    } catch {
      setProducts(prev => prev.map(item => item.id === product.id ? { ...item, isVisible: product.isVisible } : item))
      showToast('노출 상태 변경에 실패했습니다.', 'error')
    }
  }

  async function handleCreateBrand(e: React.FormEvent) {
    e.preventDefault()
    const brand = newBrand.trim()
    if (!brand) {
      showToast('브랜드명을 입력하세요.', 'error')
      return
    }
    setIsSavingBrand(true)
    try {
      const res = await fetch('/api/brands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand }),
      })
      const data: { brands?: string[]; error?: string } = await res.json()
      if (!res.ok) throw new Error(data.error ?? '브랜드 생성에 실패했습니다.')
      setBrands(data.brands ?? [])
      setNewBrand('')
      setForm(prev => ({ ...prev, brand }))
      showToast('브랜드를 추가했습니다.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '브랜드 생성에 실패했습니다.', 'error')
    } finally {
      setIsSavingBrand(false)
    }
  }

  async function handleDeleteBrand(brand: string) {
    if (!confirm(`브랜드 "${brand}"을 삭제할까요?`)) return
    try {
      const res = await fetch('/api/brands', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand }),
      })
      const data: { brands?: string[]; error?: string } = await res.json()
      if (!res.ok) throw new Error(data.error ?? '브랜드 삭제에 실패했습니다.')
      setBrands(data.brands ?? [])
      if (form.brand === brand) setForm(prev => ({ ...prev, brand: '' }))
      if (brandFilter === brand) setBrandFilter('')
      showToast('브랜드를 삭제했습니다.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '브랜드 삭제에 실패했습니다.', 'error')
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault()
    const category = newCategory.trim()
    if (!category) return showToast('카테고리명을 입력하세요.', 'error')
    setIsSavingCategory(true)
    try {
      const res = await fetch('/api/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category }) })
      const data: { categories?: string[]; error?: string } = await res.json()
      if (!res.ok) throw new Error(data.error ?? '카테고리 생성에 실패했습니다.')
      setCategories(data.categories ?? [])
      setNewCategory('')
      setForm(prev => ({ ...prev, category }))
      showToast('카테고리를 추가했습니다.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '카테고리 생성에 실패했습니다.', 'error')
    } finally {
      setIsSavingCategory(false)
    }
  }

  async function handleDeleteCategory(category: string) {
    if (!confirm(`카테고리 "${category}"를 삭제할까요?`)) return
    try {
      const res = await fetch('/api/categories', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category }) })
      const data: { categories?: string[]; error?: string } = await res.json()
      if (!res.ok) throw new Error(data.error ?? '카테고리 삭제에 실패했습니다.')
      setCategories(data.categories ?? [])
      if (form.category === category) setForm(prev => ({ ...prev, category: '' }))
      if (categoryFilter === category) setCategoryFilter('')
      showToast('카테고리를 삭제했습니다.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '카테고리 삭제에 실패했습니다.', 'error')
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' })
    window.location.href = '/admin/login'
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen-safe bg-gray-50">

      {/* ── Nav ── */}
      <nav className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="text-xl font-black text-gray-900">🛠 관리자</span>
          <span className="text-gray-300">|</span>
          <span className="text-sm text-gray-600">상품 관리</span>
        </div>
        <div className="flex items-center gap-4">
          {isSuper && (
            <a href="/admin/accounts" className="text-sm text-purple-500 hover:text-purple-400 font-semibold transition-colors">
              👑 계정 관리
            </a>
          )}
          <a href="/admin/design" className="text-sm font-bold text-amber-700">쇼핑몰 디자인 설정</a>
          <a href="/admin/live-control" className="text-sm text-red-600 font-bold">OBS 방송</a>
          <a href="/admin/marketing" className="text-sm text-gray-500 hover:text-gray-700 font-medium">영상 마케팅</a>
          <a href="/admin/orders" className="text-sm text-gray-500 hover:text-gray-700 font-medium transition-colors">
              📋 주문 관리
            </a>
          <a href="/admin/chat" className="text-sm text-gray-500 hover:text-gray-700 font-medium transition-colors">
            💬 채팅 상담
          </a>
          <a href="/admin/qr" className="text-sm text-gray-500 hover:text-gray-700 font-medium transition-colors">
            📱 QR
          </a>
          <a href="/admin/toss" className="text-sm text-gray-500 hover:text-gray-700 font-medium transition-colors">
            💳 토스 준비
          </a>
          <a href="/living-live" target="_blank" rel="noopener noreferrer" className="text-sm text-orange-500 hover:text-orange-600 font-semibold transition-colors">
            📺 라이브 보기 →
          </a>
          <button
            onClick={handleLogout}
            className="text-sm text-gray-400 hover:text-red-500 transition-colors font-medium"
          >
            로그아웃
          </button>
        </div>
      </nav>

      {loadError && <div role="alert" className="max-w-6xl mx-auto mt-4 p-3 text-sm bg-amber-50 text-amber-800">{loadError}<button onClick={() => void fetchData({ offset: productCurrentOffset })} className="ml-3 underline">새로고침</button></div>}
      <div className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-5 gap-8">

        {/* ── LEFT: Form ── */}
        <div className="lg:col-span-2" ref={formRef}>
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden mb-4">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="font-bold text-gray-900 text-base">브랜드 관리</h2>
            </div>
            <div className="p-5 space-y-3">
              <form onSubmit={handleCreateBrand} className="flex gap-2">
                <input
                  type="text"
                  value={newBrand}
                  onChange={(e) => setNewBrand(e.target.value)}
                  placeholder="새 브랜드명"
                  className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                />
                <button
                  type="submit"
                  disabled={isSavingBrand}
                  className="px-4 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg,#ff6a00,#e53935)' }}
                >
                  추가
                </button>
              </form>
              <div className="flex flex-wrap gap-2">
                {brands.length === 0 ? (
                  <p className="text-xs text-gray-400">등록된 브랜드가 없습니다.</p>
                ) : brands.map(brand => (
                  <span key={brand} className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700">
                    {brand}
                    <button
                      type="button"
                      onClick={() => handleDeleteBrand(brand)}
                      className="text-orange-400 hover:text-red-500"
                      aria-label={`${brand} 삭제`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden mb-4">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="font-bold text-gray-900 text-base">카테고리 관리</h2>
            </div>
            <div className="p-5 space-y-3">
              <form onSubmit={handleCreateCategory} className="flex gap-2">
                <input type="text" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="새 카테고리명" className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition" />
                <button type="submit" disabled={isSavingCategory} className="px-4 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg,#ff6a00,#e53935)' }}>추가</button>
              </form>
              <div className="flex flex-wrap gap-2">
                {categories.length === 0 ? <p className="text-xs text-gray-400">등록된 카테고리가 없습니다.</p> : categories.map(category => (
                  <span key={category} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                    {category}
                    <button type="button" onClick={() => handleDeleteCategory(category)} className="text-blue-400 hover:text-red-500" aria-label={`${category} 삭제`}>×</button>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden sticky top-20">
            {/* Form header */}
            <div className={`px-5 py-4 ${editingId ? 'bg-gradient-to-r from-blue-500 to-indigo-600' : 'bg-gradient-to-r from-orange-500 to-red-500'}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-white font-bold text-base">
                  {editingId ? '✏️ 상품 수정 중' : '+ 새 상품 등록'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="text-white/80 hover:text-white text-sm font-semibold transition-colors"
                  >
                    취소 ×
                  </button>
                )}
              </div>
              {editingId && (
                <p className="text-white/70 text-xs mt-0.5">수정 후 [수정 완료] 버튼을 클릭하세요</p>
              )}
            </div>

            <form onSubmit={handleSubmit} noValidate aria-label="상품 등록 및 수정" className="p-5 space-y-4">
              {saveError && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm whitespace-pre-wrap">{saveError}</div>}
              {/* Product Name */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  상품명 <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  placeholder="ex) 스테인리스 냄비 세트 5종"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                />
              </div>

              {/* Image Upload */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  상품 이미지 <span className="text-gray-400 font-normal">(선택)</span>
                </label>

                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />

                {!fileName && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full border-2 border-dashed border-orange-300 rounded-xl py-3 px-4 text-sm text-orange-500 hover:bg-orange-50 active:scale-[0.99] transition-all flex items-center justify-center gap-2 font-medium"
                  >
                    📁 컴퓨터에서 이미지 선택
                  </button>
                )}

                {fileName && (
                  <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 rounded-xl px-3 py-2 text-sm">
                    <span className="text-orange-500 font-medium flex-1 truncate">✓ {fileName}</span>
                    <button type="button" onClick={clearImage} className="text-red-400 hover:text-red-600 font-bold text-base leading-none flex-shrink-0">×</button>
                  </div>
                )}

                {!fileName && (
                  <>
                    <div className="flex items-center gap-2 my-2">
                      <div className="flex-1 h-px bg-gray-200" />
                      <span className="text-[10px] text-gray-400 font-medium whitespace-nowrap">또는 URL 입력</span>
                      <div className="flex-1 h-px bg-gray-200" />
                    </div>
                    <input
                      type="text" inputMode="url" aria-label="상품 이미지 주소"
                      placeholder="https://..."
                      value={form.imageUrl}
                      onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                    />
                  </>
                )}

                {form.imageUrl && (
                  <div className="relative mt-2">
                    <img
                      src={form.imageUrl}
                      alt="preview"
                      className="h-28 w-full object-contain rounded-xl border border-gray-200 bg-gray-50"
                      onError={(e) => (e.currentTarget.style.display = 'none')}
                    />
                    <button
                      type="button"
                      onClick={clearImage}
                      className="absolute top-1.5 right-1.5 w-6 h-6 bg-red-500 hover:bg-red-600 text-white rounded-full text-xs font-bold flex items-center justify-center shadow"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>

              {editingId ? <>
                <QuickOptionsPanel key={`quick-${editingId}`} productId={editingId} onSaved={() => setLinkEditorKey(key => key + 1)} />
                <details className="rounded-xl border border-gray-200 p-3 text-sm">
                  <summary className="cursor-pointer font-semibold text-gray-600">고급: 이미 따로 등록된 상품을 연결 · 표시 이름 · 품절 관리</summary>
                  <PurchaseConfigEditor key={`${editingId}-${linkEditorKey}`} productId={editingId} />
                </details>
              </> : <section aria-label="옵션 · 추가 구성 만들기" className="space-y-3 rounded-xl border border-orange-300 bg-orange-50/40 p-3">
                <h3 className="font-bold">옵션 · 추가 구성 만들기 <span className="text-xs font-normal text-gray-500">(선택)</span></h3>
                <QuickOptionRows rows={quickRows} onChange={setQuickRows} optionLabel={quickOptionLabel} onOptionLabelChange={setQuickOptionLabel} disabled={isSubmitting} />
                <p className="text-[11px] text-gray-500">[+ 상품 등록]을 누르면 대표 상품과 옵션이 함께 저장됩니다.</p>
              </section>}
              <SupplierSelector value={form.supplierId} onChange={supplierId => setForm(previous => ({ ...previous, supplierId }))} />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">브랜드</label>
                  <select
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                  >
                    <option value="">브랜드 선택</option>
                    {brands.map(brand => <option key={brand} value={brand}>{brand}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">카테고리</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                  >
                    <option value="">카테고리 선택</option>
                    {categories.map(category => <option key={category} value={category}>{category}</option>)}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm font-bold mb-3"><input type="checkbox" checked={form.isBest} onChange={e => setForm({ ...form, isBest: e.target.checked })} />베스트 상품으로 노출</label>
                <label className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={form.isVisible}
                  onChange={(e) => setForm({ ...form, isVisible: e.target.checked })}
                  className="h-4 w-4 accent-orange-500"
                />
                고객 페이지에 상품 노출
              </label>

              {/* Prices */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    정상가 (₩) <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="number"
                    placeholder="89000"
                    value={form.originalPrice}
                    onChange={(e) => setForm({ ...form, originalPrice: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    라방특가 (₩) <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="number"
                    placeholder="35600"
                    value={form.livePrice}
                    onChange={(e) => setForm({ ...form, livePrice: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                  />
                </div>
              </div>

              {discountPct !== null && discountPct > 0 && (
                <div className="text-xs text-orange-600 font-bold bg-orange-50 rounded-lg px-3 py-1.5">
                  자동 할인율: {discountPct}% OFF
                </div>
              )}

              {/* Quantity */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  판매 수량 <span className="text-red-400">*</span>
                </label>
                <input
                  type="number"
                  placeholder="15"
                  min={0}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                />
              </div>

              {/* Specs */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">상세 사양</label>
                <textarea
                  rows={4}
                  placeholder={'재질: 316L 스테인리스\n인덕션 호환\n구성: 5종 세트'}
                  value={form.specs}
                  onChange={(e) => setForm({ ...form, specs: e.target.value })}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">상세 설명</label>
                <input ref={descriptionImageInputRef} type="file" accept="image/*" className="hidden" onChange={handleDescriptionImageChange} />
                <button
                  type="button"
                  onClick={() => descriptionImageInputRef.current?.click()}
                  className="mb-2 w-full border border-orange-200 bg-orange-50 rounded-xl py-2 text-xs font-semibold text-orange-600 hover:bg-orange-100"
                >
                  상세 설명에 이미지 첨부
                </button>
                <textarea
                  rows={7}
                  placeholder={'상품 상세 설명을 입력하세요.\n\n이미지: ![상품 이미지](https://...)\n링크: [구매 안내](https://...)\n또는 URL을 한 줄에 하나씩 입력하세요.'}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition resize-y"
                />
                <p className="text-[11px] text-gray-400 mt-1.5 leading-relaxed">
                  이미지 URL은 이미지로, 일반 URL은 클릭 가능한 링크로 고객 화면에 표시됩니다.
                </p>
              </div>

              <div className="flex gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="flex-1 bg-gray-100 text-gray-600 font-bold py-3 rounded-xl hover:bg-gray-200 active:scale-95 transition-all"
                  >
                    취소
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting || processingImage || Boolean(loadingDetail)}
                  className={`font-bold py-3 rounded-xl hover:opacity-90 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed text-white ${editingId ? 'flex-1' : 'w-full'}`}
                  style={{ background: editingId ? 'linear-gradient(135deg,#3b82f6,#6366f1)' : 'linear-gradient(135deg,#ff6a00,#e53935)' }}
                >
                  {processingImage ? '이미지 처리 중...' : isSubmitting
                    ? (editingId ? '수정 중...' : '등록 중...')
                    : (editingId ? '✅ 수정 완료' : '+ 상품 등록')}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* ── RIGHT: Product List ── */}
        <div className="lg:col-span-3 space-y-4">

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleProductGroupChange('live')}
              className={`rounded-xl border px-3 py-3 text-sm font-extrabold transition-colors ${
                productGroup === 'live'
                  ? 'border-red-400 bg-red-50 text-red-600'
                  : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
              }`}
            >
              LIVE 송출상품
              <span className="ml-1 text-[11px] font-bold opacity-70">{productGroup === 'live' ? productTotal : activeIds.length}개</span>
            </button>
            <button
              type="button"
              onClick={() => handleProductGroupChange('general')}
              className={`rounded-xl border px-3 py-3 text-sm font-extrabold transition-colors ${
                productGroup === 'general'
                  ? 'border-orange-400 bg-orange-50 text-orange-600'
                  : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
              }`}
            >
              일반상품
              <span className="ml-1 text-[11px] font-bold opacity-70">{productGroup === 'general' ? `${productTotal}개` : ''}</span>
            </button>
          </div>

          <form role="search" aria-label="상품 검색" onSubmit={event => { event.preventDefault(); setSearchQuery(searchInput.trim()) }} className="rounded-xl border border-gray-200 bg-white p-3">
            <label htmlFor="admin-product-search" className="mb-2 block text-sm font-bold text-gray-800">상품 검색</label>
            <div className="flex flex-wrap gap-2">
              <input id="admin-product-search" type="search" maxLength={200} value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="상품명 · 브랜드 · 카테고리 · 상품번호" className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-base" />
              <button type="submit" className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white">검색</button>
              <button type="button" onClick={() => { setSearchInput(''); setSearchQuery('') }} disabled={!searchInput && !searchQuery} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-bold disabled:opacity-40">초기화</button>
            </div>
            <p role="status" className="mt-2 text-xs text-gray-500">{searchQuery ? `검색 결과 ${productTotal}개 · ` : ''}{productGroupLabel} 전체 페이지 및 숨긴 상품 포함</p>
          </form>

          <div className="grid grid-cols-2 gap-2">
            <label className="sr-only" htmlFor="admin-brand-filter">브랜드</label>
            <select
              id="admin-brand-filter"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            >
              <option value="">전체 브랜드</option>
              {brands.map(brand => <option key={brand} value={brand}>{brand}</option>)}
            </select>
            <label htmlFor="admin-category-filter" className="sr-only">카테고리</label>
            <select
              id="admin-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            >
              <option value="">전체 카테고리</option>
              {categories.map(category => <option key={category} value={category}>{category}</option>)}
            </select>
          </div>

          {/* Live status banner */}
          <div className={`rounded-2xl border-2 p-4 transition-all ${activeIds.length > 0 ? 'bg-red-50 border-red-400' : 'bg-gray-100 border-gray-300'}`}>
            {activeIds.length > 0 ? (
              <>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="live-pulse inline-block w-2 h-2 bg-red-500 rounded-full" />
                    <span className="text-xs font-bold text-red-600">
                      {activeIds.length}개 송출 중
                    </span>
                  </div>
                  <button
                    onClick={handleStopAll}
                    className="text-xs bg-white border border-red-300 text-red-500 hover:bg-red-50 font-semibold px-3 py-1.5 rounded-lg transition-colors"
                  >
                    ■ 전체 중단
                  </button>
                </div>
                <div className="space-y-1">
                  {activeProducts.map(p => (
                    <div key={p.id} className="flex items-center gap-2 text-xs">
                      <span className="inline-block w-1.5 h-1.5 bg-red-400 rounded-full flex-shrink-0" />
                      <span className="font-semibold text-gray-800 truncate flex-1">{p.name}</span>
                      <span className="text-gray-400 flex-shrink-0">₩{p.livePrice.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm font-semibold text-gray-500">현재 송출 중인 상품 없음</p>
            )}
          </div>

          {/* Product cards */}
          {isLoadingProducts && products.length === 0 ? (
            <div className="flex items-center justify-center py-16">
              <div className="h-10 w-10 rounded-full border-4 border-orange-100 border-t-orange-500 animate-spin" />
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">
              {searchQuery || brandFilter || categoryFilter ? '검색 결과가 없습니다. 검색어나 브랜드·카테고리를 확인하거나 초기화해주세요.' : `${productGroupLabel}이 없습니다.`}
            </div>
          ) : managedProducts.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">
              검색어 또는 브랜드/카테고리 조건에 해당하는 {productGroupLabel}이 없습니다.
            </div>
          ) : managedProducts.map(product => {
            const currentPageIndex = products.findIndex(item => item.id === product.id)
            const listPosition = (product as ListedProduct).listPosition
            const orderPosition = searchQuery && listPosition ? listPosition : productCurrentOffset + currentPageIndex + 1
            const orderMoveInput = orderMoveInputs[product.id] ?? ''
            const isActive = activeIds.includes(product.id)
            const isEditing = product.id === editingId
            const isDragging = draggingId === product.id
            const isMovingOrder = movingOrderId === product.id
            const canMoveOrder = (!searchQuery || (!!listPosition && groupTotal > 0)) && !brandFilter && !categoryFilter && !isLoadingProducts && !isReordering
            const isDropTarget = dragOverId === product.id && draggingId !== product.id
            const isDropBefore = isDropTarget && dropPlacement === 'before'
            const isDropAfter = isDropTarget && dropPlacement === 'after'
            const discount = Math.round((1 - product.livePrice / product.originalPrice) * 100)
            return (
              <div
                key={product.id}
                onDragOver={(e) => handleProductDragOver(e, product.id)}
                onDragLeave={(e) => handleProductDragLeave(e, product.id)}
                onDrop={(e) => handleProductDrop(e, product.id)}
                className={`relative bg-white rounded-2xl border-2 transition-all duration-150 overflow-hidden shadow-sm ${
                  isEditing
                    ? 'border-blue-400 shadow-blue-100 shadow-md'
                    : isActive
                      ? 'border-red-400 shadow-red-100 shadow-md'
                      : 'border-gray-200 hover:border-orange-200'
                } ${isDragging ? 'opacity-50' : ''} ${isDropTarget ? 'ring-2 ring-orange-300' : ''}`}
              >
                {isDropBefore && <div className="pointer-events-none absolute left-3 right-3 top-0 z-10 h-1 rounded-full bg-orange-500" />}
                {isDropAfter && <div className="pointer-events-none absolute bottom-0 left-3 right-3 z-10 h-1 rounded-full bg-orange-500" />}
                <div className="flex items-stretch">
                  {/* Thumbnail */}
                  <div className="relative w-24 flex-shrink-0 bg-orange-50 flex items-center justify-center overflow-hidden">
                    <span className="text-4xl">🍳</span>
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.name} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none' }} className="absolute inset-0 w-full h-full object-contain bg-white" />
                    ) : (
                      <span className="text-4xl">🍳</span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 px-4 py-3 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[10px] bg-red-500 text-white font-bold px-2 py-0.5 rounded-full">
                          <span className="live-pulse inline-block w-1.5 h-1.5 bg-white rounded-full" />LIVE
                        </span>
                      )}
                      {isEditing && (
                        <span className="text-[10px] bg-blue-500 text-white font-bold px-2 py-0.5 rounded-full">수정 중</span>
                      )}
                      {product.isBest && <span className="text-xs font-bold text-orange-600">베스트</span>}
                      {!product.isVisible && (
                        <span className="text-[10px] bg-gray-500 text-white font-bold px-2 py-0.5 rounded-full">숨김</span>
                      )}
                    </div>
                    <h3 className="font-bold text-gray-900 text-sm leading-tight truncate">{product.name}</h3>
                    {(product.brand || product.category) && (
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-gray-500">
                        {product.brand && <span className="font-bold text-orange-600">{product.brand}</span>}
                        {product.brand && product.category && <span className="text-gray-300">/</span>}
                        {product.category && <span>{product.category}</span>}
                      </div>
                    )}
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-red-500 font-extrabold text-sm">₩{product.livePrice.toLocaleString()}</span>
                      <span className="text-gray-400 line-through text-xs">₩{product.originalPrice.toLocaleString()}</span>
                      <span className="text-[10px] bg-red-100 text-red-600 font-bold px-1.5 py-0.5 rounded">{discount}%</span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                      <span>📦 {product.quantity}개</span>
                      <span className="text-gray-300">|</span>
                      <span>{new Date(product.createdAt).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-8 items-center rounded-lg bg-gray-100 px-2 text-[11px] font-bold text-gray-500">
                        목록 {orderPosition.toLocaleString()}번째
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={searchQuery ? groupTotal : productTotal}
                        inputMode="numeric"
                        value={orderMoveInput}
                        onChange={(e) => setOrderMoveInputs(prev => ({ ...prev, [product.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            void handleMoveToOrder(product.id, currentPageIndex)
                          }
                        }}
                        disabled={!canMoveOrder}
                        placeholder="순번"
                        aria-label={`${product.name} 목록 순번 이동`}
                        className="h-8 w-20 rounded-lg border border-gray-200 bg-white px-2 text-xs font-bold text-gray-700 outline-none transition-colors placeholder:text-gray-300 focus:border-orange-300 disabled:bg-gray-50 disabled:text-gray-300"
                      />
                      <button
                        type="button"
                        onClick={() => handleMoveToOrder(product.id, currentPageIndex)}
                        disabled={!canMoveOrder || !orderMoveInput.trim()}
                        title={brandFilter || categoryFilter ? '브랜드/카테고리 필터 해제 후 이동 가능' : `${productGroupLabel} 전체 목록 기준 순번 이동`}
                        className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-xs font-bold text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isMovingOrder ? '이동 중' : '이동'}
                      </button>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col justify-center gap-1.5 px-3 py-3 border-l border-gray-100">
                    {isActive ? (
                      <button
                        onClick={() => handleStopLive(product.id)}
                        className="text-xs bg-gray-100 text-gray-600 hover:bg-gray-200 font-semibold px-3 py-2 rounded-xl transition-colors whitespace-nowrap"
                      >
                        ■ 중단
                      </button>
                    ) : (
                      <button
                        onClick={() => handleSetLive(product.id)}
                        disabled={livingId === product.id}
                        className="text-xs text-white font-bold px-3 py-2 rounded-xl transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        style={{ background: 'linear-gradient(135deg,#ff6a00,#e53935)' }}
                      >
                        {livingId === product.id ? '...' : '▶ LIVE'}
                      </button>
                    )}
                    <button
                      onClick={() => startEdit(product)}
                      disabled={Boolean(loadingDetail) || isSubmitting}
                      className={`text-xs font-semibold px-3 py-2 rounded-xl transition-colors whitespace-nowrap ${
                        isEditing
                          ? 'bg-blue-500 text-white'
                          : 'bg-white border border-blue-200 text-blue-500 hover:bg-blue-50'
                      }`}
                    >
                      ✏️ 수정
                    </button>
                    <button type="button" onClick={() => handleBestChange(product)} disabled={Boolean(bestSavingId)} aria-label={`${product.name} ${product.isBest ? '베스트 해제' : '베스트 등록'}`} aria-pressed={product.isBest === true} className={`text-xs font-bold px-3 py-2 rounded-xl border whitespace-nowrap disabled:opacity-40 ${product.isBest ? 'bg-amber-100 border-amber-300 text-amber-800' : 'border-amber-300 text-amber-700'}`}>
                      {bestSavingId === product.id ? '저장 중...' : product.isBest ? '★ 베스트 해제' : '☆ 베스트 등록'}
                    </button>
                    <button
                      onClick={() => handleVisibilityChange(product, !product.isVisible)}
                      className={`text-xs font-semibold px-3 py-2 rounded-xl transition-colors whitespace-nowrap ${
                        product.isVisible
                          ? 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'
                          : 'bg-emerald-500 text-white hover:bg-emerald-600'
                      }`}
                    >
                      {product.isVisible ? '숨김' : '노출'}
                    </button>
                    <button
                      onClick={() => handleDelete(product.id)}
                      disabled={deletingId === product.id}
                      className="text-xs bg-white border border-gray-200 text-gray-400 hover:text-red-500 hover:border-red-300 font-semibold px-3 py-2 rounded-xl transition-colors disabled:opacity-50"
                    >
                      삭제
                    </button>
                  </div>

                  {/* Drag handle */}
                  <div
                    draggable={canDragReorder}
                    onDragStart={(e) => handleProductDragStart(e, product.id)}
                    onDragEnd={resetProductDrag}
                    title={canDragReorder ? (searchQuery ? '검색 결과끼리 끌어서 전체 목록 순서 이동' : '현재 페이지 안에서 순서 이동') : '브랜드/카테고리 필터 해제 후 순서 이동 가능'}
                    aria-label={`${product.name} 순서 이동`}
                    className={`flex w-11 flex-shrink-0 items-center justify-center border-l border-gray-100 bg-gray-50 text-gray-400 transition-colors ${
                      canDragReorder
                        ? 'cursor-grab hover:bg-orange-50 hover:text-orange-500 active:cursor-grabbing'
                        : 'cursor-not-allowed opacity-40'
                    }`}
                  >
                    <span className="text-2xl font-black leading-none">≡</span>
                  </div>
                </div>

                {product.specs && (
                  <div className="px-4 pb-3 border-t border-gray-100">
                    <p className="text-xs text-gray-500 whitespace-pre-line leading-relaxed pt-2">{product.specs}</p>
                  </div>
                )}
              </div>
            )
          })}
          {productTotal > PRODUCT_PAGE_SIZE && (
            <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-3 py-3">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleProductPageChange(currentProductPage - 1)}
                  disabled={isLoadingProducts || currentProductPage <= 1}
                  className="h-9 min-w-9 rounded-lg border border-gray-200 px-2 text-sm font-bold text-gray-500 disabled:opacity-40"
                >
                  이전
                </button>
                {productPageButtons.map((page, index) => page === 'ellipsis' ? (
                  <span key={`ellipsis-${index}`} className="px-1 text-sm font-bold text-gray-300">...</span>
                ) : (
                  <button
                    key={page}
                    type="button"
                    onClick={() => handleProductPageChange(page)}
                    disabled={isLoadingProducts || page === currentProductPage}
                    className={`h-9 min-w-9 rounded-lg border px-3 text-sm font-bold transition-colors ${
                      page === currentProductPage
                        ? 'border-orange-400 bg-orange-50 text-orange-600'
                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                    } disabled:opacity-70`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleProductPageChange(currentProductPage + 1)}
                  disabled={isLoadingProducts || currentProductPage >= totalProductPages}
                  className="h-9 min-w-9 rounded-lg border border-gray-200 px-2 text-sm font-bold text-gray-500 disabled:opacity-40"
                >
                  다음
                </button>
              </div>
              <p className="text-center text-xs font-semibold text-gray-400">
                {currentProductPage} / {totalProductPages} 페이지 · 총 {productTotal.toLocaleString()}개
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ── Toast ── */}
      {toast && (
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 px-5 py-3 rounded-2xl text-white text-sm font-semibold shadow-xl z-50 ${toast.type === 'error' ? 'bg-red-500' : 'bg-gray-900'}`}>
          {toast.msg}
        </div>
      )}
    </div>
  )
}
