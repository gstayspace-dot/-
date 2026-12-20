'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type AddressResult = {
  roadAddress: string
  fullRoadAddress?: string
  extraAddress?: string
  jibunAddress: string
  zipNo?: string
  displayAddress: string
  buildingName?: string
}

type Props = {
  value: string
  onChange: (value: string) => void
  inputClassName?: string
  compact?: boolean
  defaultManual?: boolean
  preferSearch?: boolean
}

function formatAddress(baseAddress: string, detailAddress: string, zipNo = '') {
  const prefix = zipNo ? `[${zipNo}] ` : ''
  const detail = detailAddress.trim()
  return `${prefix}${baseAddress.trim()}${detail ? `, ${detail}` : ''}`.trim()
}

function parseSavedAddress(value: string) {
  const withoutPostcode = value.replace(/^\[\d{5}\]\s*/, '')
  const [base = '', ...detailParts] = withoutPostcode.split(', ')
  return {
    baseAddress: base,
    detailAddress: detailParts.join(', '),
  }
}

export default function AddressSearchInput({ value, onChange, inputClassName, compact = false, defaultManual = false, preferSearch = false }: Props) {
  const parsedValue = parseSavedAddress(value)
  const [baseAddress, setBaseAddress] = useState(preferSearch ? parsedValue.baseAddress : '')
  const [detailAddress, setDetailAddress] = useState(preferSearch ? parsedValue.detailAddress : '')
  const [manualAddress, setManualAddress] = useState(value)
  const [manualMode, setManualMode] = useState(!preferSearch && (defaultManual || Boolean(value)))
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState(parsedValue.baseAddress)
  const [searchResults, setSearchResults] = useState<AddressResult[]>([])
  const [selectedZipNo, setSelectedZipNo] = useState(value.match(/^\[(\d{5})\]/)?.[1] ?? '')
  const [hasSearched, setHasSearched] = useState(false)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const detailRef = useRef<HTMLInputElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchSeq = useRef(0)
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  function openSearch() {
    const parsed = parseSavedAddress(value)
    setSearchQuery(baseAddress || parsed.baseAddress)
    setError('')
    setSearchOpen(true)
    searchInputRef.current?.focus({ preventScroll: true })
  }

  // Popup: lock page scroll, close with Esc.
  useEffect(() => {
    if (!searchOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSearchOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey) }
  }, [searchOpen])

  // Search automatically while the customer types (after a short pause).
  useEffect(() => {
    if (!searchOpen) return
    const query = searchQuery.trim()
    if (query.length < 2) { setSearchResults([]); setHasSearched(false); return }
    const timer = window.setTimeout(() => { void searchAddress() }, 350)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, searchOpen])

  useEffect(() => {
    if (!value) {
      setBaseAddress('')
      setDetailAddress('')
      setManualAddress('')
      setSelectedZipNo('')
      return
    }

    if (!baseAddress && !manualMode) {
      const parsed = parseSavedAddress(value)
      setBaseAddress(parsed.baseAddress)
      setDetailAddress(parsed.detailAddress)
      setManualAddress(value)
      setSelectedZipNo(value.match(/^\[(\d{5})\]/)?.[1] ?? '')
      setSearchQuery(parsed.baseAddress)
      setManualMode(false)
    }
  }, [baseAddress, value, manualMode, defaultManual])

  useEffect(() => {
    // Closing hides the phone keyboard; opening focuses the search box (again, in case the tap could not).
    if (!searchOpen) { searchInputRef.current?.blur(); return }
    window.setTimeout(() => searchInputRef.current?.focus(), 80)
  }, [searchOpen])

  async function searchAddress(e?: FormEvent) {
    e?.preventDefault()

    const query = searchQuery.trim()
    if (query.length < 2) {
      setError('주소를 두 글자 이상 입력해 주세요.')
      return
    }

    const seq = ++searchSeq.current
    setSearching(true)
    setError('')

    try {
      const res = await fetch(`/api/address/search?q=${encodeURIComponent(query)}`)
      const body = await res.json() as { results?: AddressResult[]; message?: string }

      if (!res.ok) throw new Error(body.message ?? '주소 검색 중 오류가 발생했습니다.')

      if (seq !== searchSeq.current) return
      setSearchResults(body.results ?? [])
      setHasSearched(true)
    } catch (err) {
      if (seq !== searchSeq.current) return
      setSearchResults([])
      setHasSearched(true)
      setError(err instanceof Error ? err.message : '주소 검색 중 오류가 발생했습니다.')
    } finally {
      if (seq === searchSeq.current) setSearching(false)
    }
  }

  function selectAddress(result: AddressResult) {
    const nextBaseAddress = result.fullRoadAddress || result.displayAddress || result.roadAddress || result.jibunAddress
    const nextZipNo = result.zipNo ?? ''
    setBaseAddress(nextBaseAddress)
    setManualAddress('')
    setSelectedZipNo(nextZipNo)
    setManualMode(false)
    setSearchOpen(false)
    onChange(formatAddress(nextBaseAddress, detailAddress, nextZipNo))

    window.setTimeout(() => {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      detailRef.current?.focus()
    }, 120)
  }

  function updateDetail(nextDetail: string) {
    setDetailAddress(nextDetail)
    onChange(formatAddress(baseAddress, nextDetail, selectedZipNo))
  }

  function updateManual(nextAddress: string) {
    setManualAddress(nextAddress)
    onChange(nextAddress)
  }

  const fieldClassName = inputClassName ?? 'w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent transition'
  const smallTextClass = compact ? 'text-[11px]' : 'text-xs'

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (manualMode) {
              const parsed = parseSavedAddress(value)
              setBaseAddress(parsed.baseAddress)
              setDetailAddress(parsed.detailAddress)
              setManualMode(false)
            }
            openSearch()
          }}
          className="flex-1 text-white font-black py-3 rounded-xl text-sm active:scale-95 transition-all"
          style={{ background: 'linear-gradient(135deg,#ff6a00,#e53935)' }}
        >
          도로명주소 검색
        </button>
        <button
          type="button"
          onClick={() => {
            setSearchOpen(false)
            setManualMode(true)
            setManualAddress(value)
          }}
          className="px-4 py-3 rounded-xl text-sm font-bold border border-gray-200 text-gray-500 active:scale-95 transition-all"
        >
          직접 입력
        </button>
      </div>

      {mounted && !manualMode && createPortal(
        <div data-address-popup data-open={searchOpen ? 'true' : 'false'} aria-hidden={!searchOpen} className={`fixed inset-0 z-[1000] flex items-start sm:items-center justify-center bg-black/50 px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-4 transition-opacity ${searchOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={() => setSearchOpen(false)}>
        <div role="dialog" aria-modal="true" aria-label="주소 검색" onClick={e => e.stopPropagation()} className="w-full sm:max-w-lg max-h-[80vh] max-h-[80dvh] flex flex-col rounded-2xl bg-white p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between">
            <p className="text-base font-black text-gray-900">주소 검색</p>
            <button type="button" tabIndex={searchOpen ? 0 : -1} onClick={() => setSearchOpen(false)} aria-label="주소 검색 닫기" className="h-10 w-10 rounded-full text-2xl text-gray-400 hover:bg-gray-100">×</button>
          </div>
          <p className={`${smallTextClass} text-gray-500 -mt-1`}>도로명·건물명·지번을 입력하면 아래에 주소가 바로 나와요. 예: 판교역로 235, 래미안아파트</p>
          <div className="flex gap-2">
            <input
              ref={searchInputRef}
              tabIndex={searchOpen ? 0 : -1}
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing && !searching) void searchAddress() } }}
              placeholder="도로명, 건물명, 지번을 입력하세요"
              enterKeyHint="search"
              className="min-w-0 flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white"
            />
            <button
              type="button"
              onClick={() => { void searchAddress() }}
              disabled={searching}
              className="px-4 py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-50 active:scale-95 transition-all"
              style={{ background: 'linear-gradient(135deg,#ff6a00,#e53935)' }}
            >
              {searching ? '검색중' : '검색'}
            </button>
          </div>

          {error && <p className={`${smallTextClass} text-red-500`}>{error}</p>}

          {hasSearched && !error && searchResults.length === 0 && (
            <p className={`${smallTextClass} text-gray-500`}>검색 결과가 없습니다. 도로명이나 건물명을 조금 더 자세히 입력해 주세요.</p>
          )}

          {searchResults.length > 0 && (
            <div className="min-h-0 flex-1 overflow-y-auto space-y-2 pr-1">
              {searchResults.map((result, idx) => (
                <button
                  key={`${result.displayAddress}-${idx}`}
                  type="button"
                  onClick={() => selectAddress(result)}
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-left active:scale-[0.99] transition-all"
                >
                  <p className="text-sm font-bold text-gray-900 leading-snug">{result.displayAddress}</p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {result.zipNo && (
                      <span className="text-[10px] font-bold text-orange-500 bg-orange-50 border border-orange-100 rounded px-1.5 py-0.5">
                        우편번호 {result.zipNo}
                      </span>
                    )}
                    {result.extraAddress && (
                      <span className="text-[10px] font-bold text-gray-500 bg-gray-50 border border-gray-100 rounded px-1.5 py-0.5">
                        {result.extraAddress}
                      </span>
                    )}
                  </div>
                  {result.jibunAddress && result.jibunAddress !== result.displayAddress && (
                    <p className="text-[11px] text-gray-400 leading-snug mt-1">지번 {result.jibunAddress}</p>
                  )}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => { setSearchOpen(false); setManualMode(true); setManualAddress(value) }}
            className={`${smallTextClass} self-start font-bold text-gray-400 underline`}
          >
            주소가 검색되지 않으면 직접 입력하기
          </button>
        </div>
        </div>,
        document.body,
      )}

      {manualMode ? (
        <textarea
          rows={2}
          value={manualAddress}
          onChange={e => updateManual(e.target.value)}
          onFocus={e => setTimeout(() => e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300)}
          placeholder="배송 주소와 상세주소를 직접 입력하세요"
          aria-label="배송 주소 직접 입력"
          className={`${fieldClassName} resize-none`}
        />
      ) : (
        <div className="space-y-2">
          <input
            type="text"
            data-address-open
            readOnly
            value={baseAddress}
            onClick={openSearch}
            onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.nativeEvent.isComposing) { e.preventDefault(); openSearch() } }}
            autoComplete="off"
            placeholder="🔍 여기를 눌러 주소를 검색하세요"
            aria-label="배송 주소 (눌러서 주소 검색)"
            aria-haspopup="dialog"
            className={`${fieldClassName} cursor-pointer bg-white`}
          />
          <input
            ref={detailRef}
            type="text"
            value={detailAddress}
            onChange={e => updateDetail(e.target.value)}
            onFocus={e => setTimeout(() => e.target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300)}
            autoComplete="address-line2"
            placeholder="상세주소 입력 예: 101동 1203호"
            aria-label="상세주소"
            className={fieldClassName}
          />
        </div>
      )}

      <p className={`${smallTextClass} text-gray-400 leading-relaxed`}>
        주소칸을 누르면 주소 검색창이 열려요. 주소를 고른 뒤 상세주소(동·호수)를 입력해주세요.
      </p>
    </div>
  )
}
