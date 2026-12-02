'use client'
import { matchesAdminProductSearch } from '@/lib/admin-product-search'

import { useState, useEffect, useCallback, useRef } from 'react'
import type { Product } from '@/lib/types'
import type { Supplier } from '@/lib/commerce/types'
import { commerceDraft, commercePayload, emptyCommerceDraft, numericField } from '@/lib/commerce/product-form'
import ProductCommerceFields from '@/app/components/commerce/ProductCommerceFields'

const EMPTY_FORM = {
  name: '',
  brand: '',
  category: '',
  imageUrl: '',
  originalPrice: '',
  livePrice: '',
  quantity: '',
  specs: '',
  description: '',
  isVisible: true,
}

const MAX_IMAGE_DATA_LENGTH = 400000

type OptimizedImage = {
  imageData: string
  detailImages: string[]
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
  const [products, setProducts] = useState<Product[]>([])
  const [activeIds, setActiveIds] = useState<string[]>([])
  const [isSuper, setIsSuper] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [commerce, setCommerce] = useState(emptyCommerceDraft)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [commerceState, setCommerceState] = useState<'loading' | 'ready' | 'disabled' | 'error'>('loading')
  const [loadError, setLoadError] = useState('')
  const [editingLoadingId, setEditingLoadingId] = useState<string | null>(null)
  const editRequest = useRef(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [livingId, setLivingId] = useState<string | null>(null)
  const [isReordering, setIsReordering] = useState(false)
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
  const [positionDrafts, setPositionDrafts] = useState<Record<string, string>>({})
  const [fileName, setFileName] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const descriptionImageInputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLDivElement>(null)

  // ── Image helpers ──────────────────────────────────────────────────────────

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    try {
      const optimized = await optimizeUploadedImage(file)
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
    }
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

  const fetchData = useCallback(async () => {
    const [prodRes, liveRes, metaRes] = await Promise.all([fetch('/api/products?includeHidden=true&listOnly=true', { cache: 'no-store' }), fetch('/api/live', { cache: 'no-store' }), fetch('/api/product-meta', { cache: 'no-store' })])
    if (!prodRes.ok || !liveRes.ok || !metaRes.ok) { setLoadError('상품 정보를 불러오지 못했습니다. 로그인 상태와 연결을 확인한 뒤 다시 시도해 주세요.'); return }
    const prods: Product[] = await prodRes.json()
    if (!Array.isArray(prods)) { setLoadError('상품 목록 형식을 확인하지 못했습니다.'); return }
    setLoadError('')
    const { products: liveProds } = await liveRes.json()
    const metaData: { meta?: Array<{ id: string; brand?: string; category?: string; isVisible?: boolean }>; brands?: string[]; categories?: string[] } = await metaRes.json()
    const metaById = new Map((metaData.meta ?? []).map(item => [item.id, item]))
    setProducts(prods.map(product => ({ ...product, ...(metaById.get(product.id) ?? {}) })))
    setActiveIds((liveProds ?? []).map((p: Product) => p.id))
    setBrands(metaData.brands ?? [])
    setCategories(metaData.categories ?? [])
  }, [])

  useEffect(() => {
    fetchData().catch(() => setLoadError('상품 정보를 불러오지 못했습니다. 다시 시도해 주세요.'))
    fetch('/api/admin/me').then(r => r.json()).then(d => { if (d.role === 'super') setIsSuper(true) }).catch(() => {})
  }, [fetchData])

  // ── Edit mode ──────────────────────────────────────────────────────────────

  const fetchSuppliers = useCallback(async () => {
    setCommerceState('loading')
    try {
      const response = await fetch('/api/suppliers', { cache: 'no-store' })
      const data = await response.json() as { suppliers?: Supplier[]; code?: string }
      if (data.code === 'COMMERCE_DISABLED') { setCommerceState('disabled'); return }
      if (!response.ok || !Array.isArray(data.suppliers) || data.suppliers.length === 0) throw new Error()
      setSuppliers(data.suppliers); setCommerceState('ready')
    } catch { setCommerceState('error') }
  }, [])
  useEffect(() => { fetchSuppliers() }, [fetchSuppliers])

  async function startEdit(product: Product) {
    if (isSubmitting) return
    const requestId = ++editRequest.current
    setEditingLoadingId(product.id)
    try {
      const response = await fetch('/api/products/' + product.id + '?includeHidden=true', { cache: 'no-store' })
      const detail = await response.json() as Product & { error?: string }
      if (!response.ok) throw new Error(detail.error ?? '상품 상세 정보를 불러오지 못했습니다.')
      if (requestId !== editRequest.current) return
      setEditingId(detail.id)
      setFileName(detail.imageUrl?.startsWith('data:') ? '(기존 이미지)' : '')
      setCommerce(commerceDraft(detail))
      setForm({ name: detail.name, brand: detail.brand, category: detail.category, imageUrl: detail.imageUrl, originalPrice: String(detail.originalPrice), livePrice: String(detail.livePrice), quantity: String(detail.quantity), specs: detail.specs, description: detail.description, isVisible: detail.isVisible })
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (error) { if (requestId === editRequest.current) showToast(error instanceof Error ? error.message : '상품을 불러오지 못했습니다.', 'error') }
    finally { if (requestId === editRequest.current) setEditingLoadingId(null) }
  }

  function cancelEdit() {
    editRequest.current++
    setEditingLoadingId(null)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setCommerce(emptyCommerceDraft())
    setFileName('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Derived ────────────────────────────────────────────────────────────────

  const discountPct =
    form.originalPrice && form.livePrice
      ? Math.round((1 - Number(form.livePrice) / Number(form.originalPrice)) * 100)
      : null

  const activeProducts = products.filter(p => activeIds.includes(p.id))
  const managedProducts = products.filter(product =>
    matchesAdminProductSearch(product, searchQuery) &&
    (!brandFilter || product.brand === brandFilter) &&
    (!categoryFilter || product.category === categoryFilter)
  )

  // ── CRUD handlers ──────────────────────────────────────────────────────────

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (editingLoadingId || commerceState === 'loading' || commerceState === 'error' || isSubmitting) return
    if (!form.name.trim() || !form.brand) { showToast('상품명과 브랜드를 입력해 주세요.', 'error'); return }
    setIsSubmitting(true)
    try {
      const extra = commerceState === 'ready' ? commercePayload(commerce) : {}
      const quantity = commerceState === 'ready' && commerce.options.length
        ? commerce.options.filter(o => o.is_active).reduce((sum, o) => sum + numericField(o.stock, '옵션 재고'), 0)
        : numericField(form.quantity, '판매 수량')
      const payload = { ...form, originalPrice: numericField(form.originalPrice, '정상가'), livePrice: numericField(form.livePrice, '라방특가'), quantity, ...extra }
      const res = await fetch(editingId ? '/api/products/' + editingId : '/api/products', {
        method: editingId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) throw new Error(data.error ?? '저장에 실패했습니다.')
      const wasEditing = !!editingId
      cancelEdit()
      await fetchData()
      showToast(wasEditing ? '상품이 수정되었습니다! ✅' : '상품이 등록되었습니다!')
    } catch (error) { showToast(error instanceof Error ? error.message : '저장에 실패했습니다. 입력한 내용은 유지됩니다.', 'error') }
    finally { setIsSubmitting(false) }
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
      setActiveIds(prev => [...prev, productId])
      showToast('🔴 LIVE 송출이 시작되었습니다!')
    } catch {
      showToast('송출 전환 실패.', 'error')
    } finally {
      setLivingId(null)
    }
  }

  async function handleStopLive(productId: string) {
    try {
      await fetch('/api/live', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId }),
      })
      setActiveIds(prev => prev.filter(id => id !== productId))
      showToast('송출이 중단되었습니다.')
    } catch {
      showToast('오류가 발생했습니다.', 'error')
    }
  }

  async function handleStopAll() {
    try {
      await fetch('/api/live', { method: 'DELETE' })
      setActiveIds([])
      showToast('전체 송출이 중단되었습니다.')
    } catch {
      showToast('오류가 발생했습니다.', 'error')
    }
  }

  async function saveProductMove(productId: string, targetIndex: number) {
    const res = await fetch('/api/products/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, targetIndex }),
    })
    if (!res.ok) throw new Error()
  }

  async function moveProduct(productId: string, dir: -1 | 1) {
    if (isReordering) return
    const index = products.findIndex(product => product.id === productId)
    const target = index + dir
    if (target < 0 || target >= products.length) return

    const next = [...products]
    ;[next[index], next[target]] = [next[target], next[index]]
    setProducts(next) // 낙관적 업데이트
    setIsReordering(true)
    try {
      await saveProductMove(productId, target)
      setProducts(next.map((product, index) => ({ ...product, sortOrder: index })))
    } catch {
      showToast('순서 저장 실패. 다시 시도해주세요.', 'error')
      await fetchData() // 서버 기준으로 되돌림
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
      await fetchData()
      showToast('상품이 삭제되었습니다.')
    } catch {
      showToast('삭제 실패.', 'error')
    } finally {
      setDeletingId(null)
    }
  }

  async function moveProductToPosition(productId: string, positionText: string) {
    if (isReordering) return
    const position = Number(positionText)
    if (!Number.isInteger(position) || position < 1 || position > products.length) {
      showToast(`순서는 1부터 ${products.length}까지 입력하세요.`, 'error')
      return
    }
    const fromIndex = products.findIndex(product => product.id === productId)
    const next = [...products]
    const [moved] = next.splice(fromIndex, 1)
    next.splice(position - 1, 0, moved)
    setProducts(next)
    setIsReordering(true)
    try {
      await saveProductMove(productId, position - 1)
      setProducts(next.map((product, index) => ({ ...product, sortOrder: index })))
      setPositionDrafts(prev => ({ ...prev, [productId]: String(position) }))
      showToast('상품 순서를 저장했습니다.')
    } catch {
      showToast('순서 저장 실패. 다시 시도해주세요.', 'error')
      await fetchData()
    } finally {
      setIsReordering(false)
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
      <nav className="bg-white border-b border-gray-200 px-4 py-3 flex flex-wrap gap-3 items-center justify-between sticky top-0 z-20 shadow-sm"><a href="/admin/design" className="text-sm font-bold text-amber-700">쇼핑몰 디자인 설정</a>
        <div className="flex items-center gap-3">
          <span className="text-xl font-black text-gray-900">🛠 관리자</span>
          <span className="text-gray-300">|</span>
          <span className="text-sm text-gray-600">상품 관리</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isSuper && (
            <a href="/admin/accounts" className="text-sm text-purple-500 hover:text-purple-400 font-semibold transition-colors">
              👑 계정 관리
            </a>
          )}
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

            {loadError && <div role="alert" className="m-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{loadError} <button type="button" onClick={() => fetchData().catch(() => setLoadError('다시 불러오지 못했습니다.'))} className="font-bold underline">다시 불러오기</button></div>}
            {editingLoadingId && <p role="status" className="px-5 pt-4 text-sm text-blue-600">상품 상세 정보를 불러오는 중입니다.</p>}
            <form onSubmit={handleSubmit} className="p-5">
              <fieldset disabled={isSubmitting || !!editingLoadingId} className="space-y-4">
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
                      type="url"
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

              {commerceState === 'ready' && <ProductCommerceFields value={commerce} onChange={setCommerce} suppliers={suppliers} />}
              {commerceState === 'loading' && <p role="status" className="rounded-xl bg-gray-50 p-3 text-xs text-gray-500">거래처 정보를 불러오는 중입니다.</p>}
              {commerceState === 'disabled' && <p className="rounded-xl bg-gray-50 p-3 text-xs leading-relaxed text-gray-500">거래처·옵션·추가상품 관리는 준비 중입니다. 기존 상품 정보는 수정할 수 있습니다.</p>}
              {commerceState === 'error' && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">거래처 정보를 불러오지 못해 저장을 잠시 중지했습니다. <button type="button" onClick={fetchSuppliers} className="font-bold underline">다시 시도</button></p>}
              {/* Quantity */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  판매 수량 <span className="text-red-400">*</span>
                </label>
                <input
                  type="number"
                  placeholder="15"
                  min={0}
                  readOnly={commerceState === 'ready' && commerce.options.length > 0}
                  value={commerceState === 'ready' && commerce.options.length > 0 ? commerce.options.filter(o => o.is_active).reduce((sum, o) => sum + (Number(o.stock) || 0), 0) : form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition"
                />
              </div>

              {commerceState === 'ready' && commerce.options.length > 0 && <p className="text-xs text-gray-500">판매 수량은 판매 중인 옵션 재고의 합계로 자동 계산됩니다.</p>}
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
                  disabled={isSubmitting || !!editingLoadingId || commerceState === 'loading' || commerceState === 'error'}
                  className={`font-bold py-3 rounded-xl hover:opacity-90 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed text-white ${editingId ? 'flex-1' : 'w-full'}`}
                  style={{ background: editingId ? 'linear-gradient(135deg,#3b82f6,#6366f1)' : 'linear-gradient(135deg,#ff6a00,#e53935)' }}
                >
                  {isSubmitting
                    ? (editingId ? '수정 중...' : '등록 중...')
                    : (editingId ? '✅ 수정 완료' : '+ 상품 등록')}
                </button>
              </div>
              </fieldset>
            </form>
          </div>
        </div>

        {/* ── RIGHT: Product List ── */}
        <div className="lg:col-span-3 space-y-4">

          <form role="search" aria-label="상품 검색" onSubmit={event => { event.preventDefault(); setSearchQuery(searchInput.trim()) }} className="rounded-xl border border-gray-200 bg-white p-3">
            <label htmlFor="admin-product-search" className="mb-2 block text-sm font-bold text-gray-800">상품 검색</label>
            <div className="flex flex-wrap gap-2">
              <input id="admin-product-search" type="search" maxLength={200} value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="상품명 · 브랜드 · 카테고리 · 상품번호" className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-base" />
              <button type="submit" className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white">검색</button>
              <button type="button" onClick={() => { setSearchInput(''); setSearchQuery('') }} disabled={!searchInput && !searchQuery} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-bold disabled:opacity-40">초기화</button>
            </div>
            <p role="status" className="mt-2 text-xs text-gray-500">검색 결과 {managedProducts.length}개 · 숨긴 상품 포함</p>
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
          {products.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">
              등록된 상품이 없습니다.<br />왼쪽 폼에서 첫 상품을 등록해보세요!
            </div>
          ) : managedProducts.length === 0 ? (<p className="py-10 text-center text-sm text-gray-500">검색 조건에 맞는 상품이 없습니다.</p>) : managedProducts.map((product, index) => {
            const isActive = activeIds.includes(product.id)
            const isEditing = product.id === editingId
            const discount = Math.round((1 - product.livePrice / product.originalPrice) * 100)
            return (
              <div
                key={product.id}
                className={`bg-white rounded-2xl border-2 transition-all duration-300 overflow-hidden shadow-sm ${
                  isEditing
                    ? 'border-blue-400 shadow-blue-100 shadow-md'
                    : isActive
                      ? 'border-red-400 shadow-red-100 shadow-md'
                      : 'border-gray-200 hover:border-orange-200'
                }`}
              >
                <div className="flex flex-wrap sm:flex-nowrap items-stretch">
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
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap sm:flex-col basis-full sm:basis-auto justify-center gap-1.5 px-3 py-3 border-t sm:border-t-0 sm:border-l border-gray-100">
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
                      className={`text-xs font-semibold px-3 py-2 rounded-xl transition-colors whitespace-nowrap ${
                        isEditing
                          ? 'bg-blue-500 text-white'
                          : 'bg-white border border-blue-200 text-blue-500 hover:bg-blue-50'
                      }`}
                    >
                      ✏️ 수정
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

                  {/* Reorder controls */}
                  <div className="flex sm:flex-col basis-full sm:basis-auto items-center justify-center gap-1 px-2 py-2 bg-gray-50 border-t sm:border-t-0 sm:border-l border-gray-100">
                    <button
                      onClick={() => moveProduct(product.id, -1)}
                      disabled={brandFilter !== '' || categoryFilter !== '' || index === 0 || isReordering}
                      title="위로"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-500 hover:bg-white hover:text-orange-500 border border-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      ▲
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={products.length}
                      value={positionDrafts[product.id] ?? String(index + 1)}
                      onChange={(e) => setPositionDrafts(prev => ({ ...prev, [product.id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') moveProductToPosition(product.id, e.currentTarget.value) }}
                      className="w-9 h-7 text-center text-[11px] font-bold text-gray-600 border border-gray-200 rounded-lg bg-white"
                      aria-label={`${product.name} 순서 번호`}
                    />
                    <button
                      type="button"
                      onClick={() => moveProductToPosition(product.id, positionDrafts[product.id] ?? String(index + 1))}
                      disabled={isReordering || brandFilter !== '' || categoryFilter !== ''}
                      className="text-[10px] text-orange-500 hover:text-orange-700 disabled:opacity-30"
                    >
                      적용
                    </button>
                    <button
                      onClick={() => moveProduct(product.id, 1)}
                      disabled={brandFilter !== '' || categoryFilter !== '' || index === managedProducts.length - 1 || isReordering}
                      title="아래로"
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-gray-500 hover:bg-white hover:text-orange-500 border border-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      ▼
                    </button>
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
