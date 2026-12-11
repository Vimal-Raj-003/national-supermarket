import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AiPrescriptionScannerModal } from '../components/AiPrescriptionScannerModal'
import { BagIcon, CloseIcon, HeartIcon, UploadTrayIcon } from '../components/Icons'
import { NangaiStoreShowcase } from '../components/NangaiStoreShowcase'
import { PharmacyHero } from '../components/PharmacyHero'
import { QuickPrescriptionModal } from '../components/QuickPrescriptionModal'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees } from '../lib/api'
import { buildTamilPillVoiceText, speakTamilText } from '../lib/drugSafetyEngine'
import { STORE_DEPARTMENT_SECTIONS } from '../lib/siteConfig'
import { NANGAI_BRAND } from '../lib/storeInfo'
import type { CategorySummary, Product } from '../types'

const GENERIC_STOP_WORDS = new Set([
  'tablet',
  'tablets',
  'capsule',
  'capsules',
  'strip',
  'bottle',
  'pack',
  'sachet',
  'solution',
  'hydrochloride',
  'sodium',
  'elemental',
  'oral',
  'salts',
  'with',
  'daily',
])

function extractActiveSaltTokens(p: Product): string[] {
  const raw = `${p.genericName || ''} ${p.name || ''}`
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5 && !GENERIC_STOP_WORDS.has(w))
  return Array.from(new Set(raw))
}

function findSameSaltSubstitutes(
  target: Product,
  catalog: Product[],
): Array<{ item: Product; exactSalt: boolean }> {
  const tokens = extractActiveSaltTokens(target)
  const available = catalog.filter(
    (p) => p.id !== target.id && p.stock > 0 && !p.isExpired,
  )

  const exactMatches = available.filter((cand) => {
    const candText = `${cand.genericName || ''} ${cand.name || ''}`.toLowerCase()
    return tokens.some((tok) => candText.includes(tok))
  })

  if (exactMatches.length > 0) {
    return exactMatches.slice(0, 3).map((item) => ({ item, exactSalt: true }))
  }

  if (target.stock === 0 || target.isExpired) {
    return available
      .filter((cand) => cand.category === target.category)
      .slice(0, 2)
      .map((item) => ({ item, exactSalt: false }))
  }

  return []
}

const AISLE_TILE_IMAGE_MAP: Record<string, string> = {
  'Fruits & Vegetables': '/images/products/prod-tomatoes.webp',
  'Rice, Atta & Grains': '/images/products/prod-ponni-rice.webp',
  'Cooking Oils & Masala': '/images/products/prod-sunflower-oil.webp',
  'Dairy, Bread & Eggs': '/images/products/prod-fresh-milk.webp',
  'Snacks & Beverages': '/images/products/prod-filter-coffee.webp',
  'Household & Cleaning': '/images/products/prod-detergent-liquid.webp',
  'Personal & Baby Care': '/images/products/prod-sandal-soap.webp',
  'Instant Food & Bakery': '/images/products/prod-masala-noodles.webp',
}

interface ShelfCardProps {
  product: Product
  index: number
  qtyInCart: number
  hasSubstitute: boolean
  hasPrescriptionUploaded: boolean
  showDiscountBadges: boolean
  showBuyNowButton: boolean
  prescriptionBadgeLabel: string
  liked?: boolean
  onToggleLike?: (p: Product) => void
  onAdd: (p: Product, el: HTMLElement | null) => void
  onBuyNow: (p: Product, el: HTMLElement | null) => void
  onChangeQty: (id: number, qty: number, p: Product, el: HTMLElement | null) => void
  onOpenDetails: (p: Product) => void
}

function ShelfProductCard({
  product,
  index,
  qtyInCart,
  hasSubstitute,
  hasPrescriptionUploaded,
  showDiscountBadges,
  showBuyNowButton,
  prescriptionBadgeLabel,
  liked,
  onToggleLike,
  onAdd,
  onBuyNow,
  onChangeQty,
  onOpenDetails,
}: ShelfCardProps) {
  const unavailable = product.stock === 0 || Boolean(product.isExpired)
  const discountPct =
    showDiscountBadges && product.mrp > product.price
      ? Math.round(((product.mrp - product.price) / product.mrp) * 100)
      : 0

  return (
    <article
      className={`shelf-card sm-product-card ${unavailable ? 'card-out-of-stock' : ''}`}
      style={{ animationDelay: `${(index % 10) * 25}ms` }}
    >
      <div className="sm-card-media">
        {discountPct > 0 && !unavailable && (
          <span className="sm-discount-tag">{discountPct}% OFF</span>
        )}
        <button
          type="button"
          className="sm-card-img-btn"
          onClick={() => onOpenDetails(product)}
          aria-label={`View ${product.name}`}
        >
          <img
            src={product.imageUrl || '/images/placeholder-product.svg'}
            alt={product.name}
            className="sm-card-img"
            loading={index < 10 ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={index < 5 ? 'high' : 'auto'}
            onError={(e) => {
              if (!e.currentTarget.src.endsWith('/images/placeholder-product.svg')) {
                e.currentTarget.src = '/images/placeholder-product.svg'
              }
            }}
          />
        </button>

        <button
          type="button"
          className={`sm-card-heart-btn ${liked ? 'is-liked' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            onToggleLike?.(product)
          }}
          aria-label={liked ? `Remove ${product.name} from liked` : `Like ${product.name}`}
          aria-pressed={Boolean(liked)}
          title={liked ? 'Liked' : 'Like product'}
        >
          <HeartIcon size={13} filled={Boolean(liked)} />
        </button>

        {product.isExpired ? (
          <span className="shelf-rx-pill out-badge">Expired</span>
        ) : product.stock === 0 ? (
          <span className="shelf-rx-pill out-badge">Out of Stock</span>
        ) : (
          product.prescriptionRequired && (
            <button
              type="button"
              className="shelf-rx-pill shelf-rx-btn"
              onClick={() => onOpenDetails(product)}
              title="Click to inspect item"
            >
              {prescriptionBadgeLabel || 'Special'}
            </button>
          )
        )}
      </div>

      <div className="sm-card-body">
        <h3 className="sm-card-title">
          <button
            type="button"
            className="sm-card-title-btn"
            onClick={() => onOpenDetails(product)}
          >
            {product.name}
          </button>
        </h3>
        <span className="sm-card-weight">{product.packSize}</span>

        <div className="sm-card-footer">
          <div className="sm-card-pricing">
            <strong className="sm-card-price">{formatRupees(product.price)}</strong>
            {showDiscountBadges && product.mrp > product.price && (
              <span className="sm-card-mrp">{formatRupees(product.mrp)}</span>
            )}
          </div>

          <div className="sm-card-action">
            {unavailable ? (
              hasSubstitute ? (
                <button
                  type="button"
                  className="sm-add-btn"
                  onClick={() => onOpenDetails(product)}
                >
                  Similar
                </button>
              ) : (
                <button type="button" className="sm-add-btn disabled" disabled>
                  Sold Out
                </button>
              )
            ) : qtyInCart > 0 ? (
              <div className="sm-qty-stepper" aria-label={`Quantity for ${product.name}`}>
                <button
                  type="button"
                  onClick={(e) => onChangeQty(product.id, qtyInCart - 1, product, e.currentTarget)}
                  aria-label={`Decrease ${product.name}`}
                >
                  −
                </button>
                <span>{qtyInCart}</span>
                <button
                  type="button"
                  onClick={(e) => onChangeQty(product.id, qtyInCart + 1, product, e.currentTarget)}
                  disabled={qtyInCart >= product.stock}
                  aria-label={`Increase ${product.name}`}
                >
                  +
                </button>
              </div>
            ) : product.prescriptionRequired && !hasPrescriptionUploaded ? (
              <button
                type="button"
                className="sm-add-btn"
                onClick={() => onOpenDetails(product)}
              >
                Inspect
              </button>
            ) : (
              <button
                type="button"
                className="sm-add-btn"
                onClick={(e) => onAdd(product, e.currentTarget)}
              >
                <BagIcon size={13} />
                <span>Add</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

const CATALOG_SNAPSHOT_KEY = 'nsm_catalog_snapshot_v2'

function readCatalogSnapshot(): { products: Product[]; categories: CategorySummary[] } | null {
  try {
    const raw = sessionStorage.getItem(CATALOG_SNAPSHOT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { products?: Product[]; categories?: CategorySummary[] }
    if (!Array.isArray(parsed.products) || parsed.products.length === 0) return null
    return {
      products: parsed.products,
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    }
  } catch {
    return null
  }
}

export function StorefrontPage() {
  const {
    addToCart,
    getQuantityInCart,
    setCartQuantity,
    openCart,
    cartCount,
    customer,
    siteConfig,
    attachedPrescription,
    setAttachedPrescription,
    notify,
    globalSearch: search,
    setGlobalSearch: setSearch,
    aiScannerOpen: aiRxOpen,
    setAiScannerOpen: setAiRxOpen,
    offerSecondsLeft,
    likedIds,
    toggleLike,
  } = useStore()
  const offerHours = String(Math.floor(offerSecondsLeft / 3600)).padStart(2, '0')
  const offerMins = String(Math.floor((offerSecondsLeft % 3600) / 60)).padStart(2, '0')
  const offerSecs = String(offerSecondsLeft % 60).padStart(2, '0')
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const urlSection = searchParams.get('section') || 'All'

  const initialSnapshot = useMemo(() => readCatalogSnapshot(), [])
  const [products, setProducts] = useState<Product[]>(() => initialSnapshot?.products ?? [])
  const [allCatalog, setAllCatalog] = useState<Product[]>(() => initialSnapshot?.products ?? [])
  const [heroBannerUrl, setHeroBannerUrl] = useState<string>(NANGAI_BRAND.defaultHeroPhoto)
  const [categories, setCategories] = useState<CategorySummary[]>(
    () => initialSnapshot?.categories ?? [],
  )
  const [loading, setLoading] = useState<boolean>(() => !initialSnapshot)
  const [error, setError] = useState<string>('')

  const [selectedCategory, setSelectedCategory] = useState<string>(urlSection)

  const visibleProducts = useMemo(
    () =>
      selectedCategory === 'Liked'
        ? products.filter((p) => likedIds.includes(p.id))
        : products,
    [likedIds, products, selectedCategory],
  )
  const [sortBy, setSortBy] = useState<string>('featured')
  const dispensaryRef = useRef<HTMLElement | null>(null)
  const scrollRafRef = useRef<number>(0)

  const scrollToCatalog = useCallback((preferredBehavior?: ScrollBehavior) => {
    if (scrollRafRef.current) {
      window.cancelAnimationFrame(scrollRafRef.current)
    }
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = window.requestAnimationFrame(() => {
        const el = dispensaryRef.current || document.getElementById('dispensary')
        if (!el) return
        const headerEl = document.querySelector('.site-header')
        const headerH = headerEl ? headerEl.getBoundingClientRect().height : 108
        const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerH + 2)
        const behavior: ScrollBehavior =
          preferredBehavior ?? (window.scrollY < 180 ? 'smooth' : 'auto')
        window.scrollTo({ top: targetTop, behavior })
      })
    })
  }, [])

  useEffect(() => {
    setSelectedCategory(urlSection)
    if (urlSection !== 'All' || location.hash === '#dispensary') {
      scrollToCatalog()
    }
  }, [urlSection, location.hash, scrollToCatalog])

  useEffect(() => {
    const onJump = () => scrollToCatalog('smooth')
    window.addEventListener('sm-jump-catalog', onJump)
    return () => window.removeEventListener('sm-jump-catalog', onJump)
  }, [scrollToCatalog])

  // Track customer search queries in visitor session & activity stream
  useEffect(() => {
    const q = search.trim()
    if (q.length < 2) return
    const timer = window.setTimeout(() => {
      void fetch('/api/activity/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: localStorage.getItem('vimscare_session_id') || '',
          userId: customer?.id ?? null,
          actorName: customer?.name || 'Store Visitor',
          actorEmail: customer?.email || '',
          actorPhone: customer?.phone || '',
          eventType: 'SEARCH',
          value: q,
          summary: `${customer?.name || 'Store Visitor'} searched "${q}"`,
        }),
      }).catch(() => {})
    }, 700)
    return () => window.clearTimeout(timer)
  }, [search, customer])

  const handleSelectCategory = useCallback(
    (cat: string) => {
      const nextCat = !cat || cat === 'All' ? 'All' : cat
      const behavior: ScrollBehavior = window.scrollY < 180 ? 'smooth' : 'auto'
      setSelectedCategory(nextCat)
      if (nextCat === 'All') {
        navigate('/#dispensary', { replace: false })
      } else {
        navigate(`/?section=${encodeURIComponent(nextCat)}#dispensary`, { replace: false })
      }
      scrollToCatalog(behavior)
    },
    [navigate, scrollToCatalog],
  )
  const [activeProductModal, setActiveProductModal] = useState<Product | null>(null)
  const [uploadingModalRx, setUploadingModalRx] = useState<boolean>(false)
  const [quickRxOpen, setQuickRxOpen] = useState<boolean>(false)
  const [rollPaused, setRollPaused] = useState<boolean>(false)

  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const modalCardRef = useRef<HTMLDivElement | null>(null)
  const rollTrackRef = useRef<HTMLDivElement | null>(null)
  const catalogVersionRef = useRef<number>(0)
  const fetchAbortRef = useRef<AbortController | null>(null)
  const hasLoadedOnceRef = useRef<boolean>(Boolean(initialSnapshot))

  const fetchProducts = useCallback(
    async (silent = false, retryAttempt = 0) => {
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort()
      }
      const controller = new AbortController()
      fetchAbortRef.current = controller

      if (!silent && !hasLoadedOnceRef.current) {
        setLoading(true)
      }
      setError('')
      try {
        const params = new URLSearchParams()
        if (search.trim()) params.set('search', search.trim())
        if (
          selectedCategory !== 'All' &&
          selectedCategory !== 'Offers' &&
          selectedCategory !== 'Liked'
        ) {
          params.set('category', selectedCategory)
        }
        params.set('sort', sortBy)

        const data = await apiRequest<{
          products: Product[]
          categories: CategorySummary[]
          heroBannerUrl?: string
        }>(`/api/products?${params.toString()}`, {
          timeoutMs: 6500,
          signal: controller.signal,
        })

        if (controller.signal.aborted) return

        const nextProducts =
          selectedCategory === 'Offers'
            ? [...data.products]
                .filter((p) => p.stock > 0 && !p.isExpired && p.mrp > p.price)
                .sort((a, b) => (b.mrp - b.price) / b.mrp - (a.mrp - a.price) / a.mrp)
            : data.products

        hasLoadedOnceRef.current = true
        setProducts(nextProducts)
        if (
          !search.trim() &&
          (selectedCategory === 'All' ||
            selectedCategory === 'Offers' ||
            selectedCategory === 'Liked')
        ) {
          setAllCatalog(data.products)
          if (selectedCategory === 'All' && sortBy === 'featured' && data.products.length > 0) {
            try {
              sessionStorage.setItem(
                CATALOG_SNAPSHOT_KEY,
                JSON.stringify({ products: data.products, categories: data.categories }),
              )
            } catch {
              // ignore storage quota errors
            }
          }
        }
        setCategories(data.categories)
        setHeroBannerUrl(data.heroBannerUrl ?? '')
        setLoading(false)
      } catch (err) {
        if (controller.signal.aborted && err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        if (retryAttempt < 2) {
          window.setTimeout(() => {
            if (!controller.signal.aborted) {
              void fetchProducts(silent, retryAttempt + 1)
            }
          }, 700)
          return
        }
        if (!silent && !hasLoadedOnceRef.current) {
          setError(err instanceof Error ? err.message : 'Unable to load groceries.')
        }
        setLoading(false)
      } finally {
        if (fetchAbortRef.current === controller) {
          fetchAbortRef.current = null
        }
      }
    },
    [search, selectedCategory, sortBy],
  )

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchProducts(false)
    }, 30)
    return () => {
      window.clearTimeout(timer)
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort()
        fetchAbortRef.current = null
      }
    }
  }, [fetchProducts])

  // Real-time Live Trigger from Excel / Google Sheets via shared StoreContext SSE + lightweight 12s poll
  useEffect(() => {
    const onCatalogUpdated = (ev: Event) => {
      const payload = (ev as CustomEvent<{ version?: number; source?: string; message?: string }>)
        .detail
      const nextVer = Number(payload?.version || 0)
      if (nextVer > catalogVersionRef.current) {
        catalogVersionRef.current = nextVer
        void fetchProducts(true)
        if (payload?.source === 'excel' || payload?.source === 'google_sheet') {
          notify(payload.message || 'Supermarket catalog updated live from spreadsheet', 'info')
        }
      }
    }
    window.addEventListener('sm-catalog-updated', onCatalogUpdated)

    const pollTimer = window.setInterval(async () => {
      if (document.hidden) return
      try {
        const res = await apiRequest<{ version: number }>('/api/catalog/version', {
          timeoutMs: 4000,
        })
        if (catalogVersionRef.current === 0) {
          catalogVersionRef.current = res.version
        } else if (res.version > catalogVersionRef.current) {
          catalogVersionRef.current = res.version
          void fetchProducts(true)
        }
      } catch {
        // Ignore transient network errors
      }
    }, 12000)

    return () => {
      window.removeEventListener('sm-catalog-updated', onCatalogUpdated)
      window.clearInterval(pollTimer)
    }
  }, [fetchProducts, notify])

  // Smooth Supermarket Scrolling Roll motion (auto-glides unless hovered or turned off in Admin)
  useEffect(() => {
    const el = rollTrackRef.current
    if (!el || rollPaused || !siteConfig.showQuickPickRoll || !siteConfig.autoScrollQuickPick) return
    let rafId = 0
    let last = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (el.scrollWidth > el.clientWidth + 20) {
        el.scrollLeft += dt * 34
        if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 2) {
          el.scrollLeft = 0
        }
      }
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [rollPaused, products.length, siteConfig.showQuickPickRoll, siteConfig.autoScrollQuickPick])

  useEffect(() => {
    if (activeProductModal) {
      modalCardRef.current?.focus()
    }
  }, [activeProductModal])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeProductModal) {
        e.preventDefault()
        setActiveProductModal(null)
        return
      }
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [activeProductModal])

  const handleAddWithFlight = useCallback(
    (product: Product, sourceEl: HTMLElement | null) => {
      if (product.isExpired) {
        notify('This batch is expired and cannot be dispensed', 'error')
        return
      }
      if (product.prescriptionRequired && !attachedPrescription) {
        setActiveProductModal(product)
        notify('Upload doctor prescription first to add or buy this medicine', 'info')
        return
      }
      addToCart(product, 1, sourceEl)
    },
    [addToCart, attachedPrescription, notify],
  )

  const handleBuyWithFlight = useCallback(
    (product: Product, sourceEl: HTMLElement | null) => {
      if (product.isExpired) return
      if (product.prescriptionRequired && !attachedPrescription) {
        setActiveProductModal(product)
        notify('Upload doctor prescription first to buy this medicine', 'info')
        return
      }
      if (getQuantityInCart(product.id) === 0) {
        addToCart(product, 1, sourceEl)
      }
      navigate('/checkout')
    },
    [addToCart, attachedPrescription, getQuantityInCart, navigate, notify],
  )

  const handleStepperChange = useCallback(
    (productId: number, nextQty: number, product: Product, sourceEl: HTMLElement | null) => {
      const current = getQuantityInCart(productId)
      if (nextQty > current) {
        addToCart(product, nextQty - current, sourceEl)
      } else {
        setCartQuantity(productId, nextQty)
      }
    },
    [addToCart, getQuantityInCart, setCartQuantity],
  )

  const handleOpenProductDetails = useCallback(
    (p: Product) => {
      setActiveProductModal(p)
      void fetch('/api/activity/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType: 'PRODUCT_VIEW',
          userId: customer?.id ?? null,
          actorName: customer?.name || 'Store Visitor',
          actorEmail: customer?.email || '',
          summary: `${customer?.name || 'Store Visitor'} viewed medicine "${p.name}"`,
        }),
      }).catch(() => {})
    },
    [customer],
  )

  const catalogPool = allCatalog.length > 0 ? allCatalog : products
  const inStockProducts = useMemo(
    () => products.filter((p) => p.stock > 0 && !p.isExpired),
    [products],
  )
  const totalInStockPacks = useMemo(
    () =>
      products.reduce((sum, p) => sum + (p.isExpired ? 0 : Math.max(0, p.stock)), 0),
    [products],
  )
  const rollingShowcase = useMemo(() => inStockProducts.slice(0, 12), [inStockProducts])
  const flashDeals = useMemo(
    () =>
      [...catalogPool]
        .filter((p) => p.stock > 0 && !p.isExpired && p.mrp > p.price)
        .sort((a, b) => (b.mrp - b.price) / b.mrp - (a.mrp - a.price) / a.mrp),
    [catalogPool],
  )

  const sectionGroups = useMemo(() => {
    const byCat = new Map<string, Product[]>()
    for (const item of products) {
      const cat = item.category || 'Health Condition'
      const arr = byCat.get(cat) || []
      arr.push(item)
      byCat.set(cat, arr)
    }

    const ordered: Array<{ key: string; navLabel: string; subtitle: string; items: Product[] }> = []
    const used = new Set<string>()

    for (const def of STORE_DEPARTMENT_SECTIONS) {
      const items = byCat.get(def.key) || []
      if (items.length > 0) {
        ordered.push({
          key: def.key,
          navLabel: def.navLabel,
          subtitle: def.subtitle,
          items,
        })
        used.add(def.key)
      }
    }

    for (const [catName, items] of byCat.entries()) {
      if (!used.has(catName) && items.length > 0) {
        ordered.push({
          key: catName,
          navLabel: catName,
          subtitle: `${catName} pharmacy selection`,
          items,
        })
      }
    }

    return ordered
  }, [products])

  const modalSubstitutes = useMemo(
    () => (activeProductModal ? findSameSaltSubstitutes(activeProductModal, catalogPool) : []),
    [activeProductModal, catalogPool],
  )

  const nudgeRoll = (dir: number) => {
    const el = rollTrackRef.current
    if (!el) return
    el.scrollBy({ left: dir * 260, behavior: 'smooth' })
  }

  const handleModalRxFileChange = async (file: File | null) => {
    if (!file) return
    setUploadingModalRx(true)
    try {
      const fd = new FormData()
      fd.append('prescription', file)
      const res = await apiRequest<{ fileUrl: string }>('/api/prescriptions/upload', {
        method: 'POST',
        body: fd,
        isFormData: true,
      })
      setAttachedPrescription({ fileUrl: res.fileUrl, fileName: file.name })
      notify('Prescription image uploaded!', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to upload prescription.', 'error')
    } finally {
      setUploadingModalRx(false)
    }
  }

  return (
    <main className="store-canvas">
      <PharmacyHero
        bannerUrl={heroBannerUrl}
        search={search}
        onSearchChange={setSearch}
        searchInputRef={searchInputRef}
        totalMedicines={products.length}
        inStockCount={totalInStockPacks}
        onOpenQuickRx={() => setQuickRxOpen(true)}
        onOpenAiRxScanner={() => setAiRxOpen(true)}
        onSelectSection={handleSelectCategory}
      />

      <QuickPrescriptionModal open={quickRxOpen} onClose={() => setQuickRxOpen(false)} />
      <AiPrescriptionScannerModal open={aiRxOpen} onClose={() => setAiRxOpen(false)} />

      {!siteConfig.acceptingOnlineOrders && (
        <div className="container" style={{ marginTop: 12 }}>
          <div className="alert-banner alert-info" role="status">
            <strong>Notice:</strong>{' '}
            {siteConfig.orderPausedMessage ||
              'Online orders are temporarily paused. Call us for store pickup.'}
          </div>
        </div>
      )}

      {/* Visual Shop by Aisle Photo Tiles & Supermarket Spotlight Deals */}
      {!search.trim() && selectedCategory === 'All' && (
        <section className="sm-aisle-tiles-section" aria-label="Shop by supermarket aisle">
          <div className="container">
            <div className="sm-section-head">
              <div>
                <h2>Shop by Department</h2>
              </div>
            </div>

            <div className="sm-aisle-grid">
              {STORE_DEPARTMENT_SECTIONS.map((sec) => (
                <button
                  key={sec.key}
                  type="button"
                  className="sm-aisle-tile"
                  onClick={() => handleSelectCategory(sec.key)}
                >
                  <div className="sm-aisle-tile-img-wrap">
                    <img
                      src={AISLE_TILE_IMAGE_MAP[sec.key] || '/images/products/prod-tomatoes.webp'}
                      alt={sec.navLabel}
                      loading="eager"
                      decoding="async"
                    />
                  </div>
                  <strong className="sm-aisle-tile-title">{sec.navLabel}</strong>
                </button>
              ))}
            </div>

            <div className="sm-deals-trio" aria-label="Curated collections">
              <button
                type="button"
                className="sm-deal-card lux-editorial-light"
                onClick={() => handleSelectCategory('Fruits & Vegetables')}
              >
                <div className="sm-deal-copy">
                  <span className="sm-deal-tag">Farm Fresh · 0% GST</span>
                  <h3>Fruits &amp; Veg</h3>
                  <p>Country tomatoes, red onions, Ooty potatoes &amp; Shimla apples</p>
                  <span className="sm-deal-cta">Shop Fresh</span>
                </div>
                <img src="/images/products/prod-apples.webp" alt="Fresh Fruits" decoding="async" />
              </button>

              <button
                type="button"
                className="sm-deal-card lux-editorial-dark"
                onClick={() => handleSelectCategory('Rice, Atta & Grains')}
              >
                <div className="sm-deal-copy">
                  <span className="sm-deal-tag">Heritage Pantry</span>
                  <h3>Monthly Ration</h3>
                  <p>Aged Ponni rice, Basmati, Chakki Atta &amp; unpolished dals</p>
                  <span className="sm-deal-cta">Explore Staples</span>
                </div>
                <img src="/images/products/prod-ponni-rice.webp" alt="Monthly Rice and Dal" decoding="async" />
              </button>

              <button
                type="button"
                className="sm-deal-card lux-editorial-light"
                onClick={() => setAiRxOpen(true)}
              >
                <div className="sm-deal-copy">
                  <span className="sm-deal-tag">AI Smart Concierge</span>
                  <h3>Scan Your List</h3>
                  <p>Upload a handwritten grocery slip photo to fill your cart instantly</p>
                  <span className="sm-deal-cta">Open Scanner</span>
                </div>
                <img src="/images/products/prod-sunflower-oil.webp" alt="AI List Scanner" decoding="async" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Supermarket Scrolling Medicine Roll */}
      {siteConfig.showQuickPickRoll &&
        !search.trim() &&
        selectedCategory === 'All' &&
        rollingShowcase.length > 0 && (
          <section className="supermarket-roll-section" aria-label="Featured pharmacy aisle roll">
            <div className="container">
              <div className="roll-header-bar">
                <div className="roll-title-wrap">
                  <span className="roll-live-dot" aria-hidden="true" />
                  <h2>{siteConfig.quickPickTitle || 'Quick Pick Aisle Roll'}</h2>
                </div>
              <div className="roll-arrows">
                <button
                  type="button"
                  className="roll-arrow-btn"
                  onClick={() => nudgeRoll(-1)}
                  aria-label="Scroll aisle left"
                >
                  &#8249;
                </button>
                <button
                  type="button"
                  className="roll-arrow-btn"
                  onClick={() => nudgeRoll(1)}
                  aria-label="Scroll aisle right"
                >
                  &#8250;
                </button>
              </div>
            </div>

            <div
              ref={rollTrackRef}
              className="supermarket-roll-track"
              onMouseEnter={() => setRollPaused(true)}
              onMouseLeave={() => setRollPaused(false)}
              onTouchStart={() => setRollPaused(true)}
              onTouchEnd={() => setRollPaused(false)}
            >
              {rollingShowcase.map((item) => {
                const qty = getQuantityInCart(item.id)
                return (
                  <div key={item.id} className="roll-med-card">
                    <button
                      type="button"
                      className="roll-med-img-btn"
                      onClick={() => handleOpenProductDetails(item)}
                      aria-label={`Inspect ${item.name}`}
                    >
                      <img
                        src={item.imageUrl || '/images/placeholder-product.svg'}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith('/images/placeholder-product.svg')) {
                            e.currentTarget.src = '/images/placeholder-product.svg'
                          }
                        }}
                      />
                    </button>
                    <div className="roll-med-body">
                      <strong className="roll-med-name">{item.name}</strong>
                      <span className="roll-med-price">{formatRupees(item.price)}</span>
                      <button
                        type="button"
                        className="roll-drop-btn"
                        onClick={(e) => handleAddWithFlight(item, e.currentTarget)}
                      >
                        {item.prescriptionRequired && !attachedPrescription
                          ? 'Upload Rx'
                          : qty > 0
                            ? `In Cart (${qty}) +`
                            : '+ Add'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Daily Flash Deals Strip Matching Reference Timer Layout (Keeps Existing Store Theme) */}
      {!search.trim() && selectedCategory === 'All' && flashDeals.length > 0 && (
        <section className="sm-daily-flash-section" aria-label="Daily Flash Deals">
          <div className="container">
            <div className="sm-daily-flash-head">
              <div className="sm-daily-flash-title-wrap">
                <h2>
                  <span className="sm-flash-bolt" aria-hidden="true">⚡</span> Daily Flash Deals
                </h2>
                <div className="sm-flash-clock-boxes" aria-label="Offer countdown timer">
                  <div className="sm-flash-box">
                    <strong>{offerHours}</strong>
                    <span>Hours</span>
                  </div>
                  <span className="sm-flash-colon" aria-hidden="true">:</span>
                  <div className="sm-flash-box">
                    <strong>{offerMins}</strong>
                    <span>Mins</span>
                  </div>
                  <span className="sm-flash-colon" aria-hidden="true">:</span>
                  <div className="sm-flash-box">
                    <strong>{offerSecs}</strong>
                    <span>Secs</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="sm-flash-view-all"
                onClick={() => handleSelectCategory('Offers')}
              >
                View All
              </button>
            </div>

            <div className="shelf-grid">
              {flashDeals.slice(0, 5).map((product, idx) => (
                <ShelfProductCard
                  key={`flash-${product.id}`}
                  product={product}
                  index={idx}
                  qtyInCart={getQuantityInCart(product.id)}
                  hasSubstitute={findSameSaltSubstitutes(product, catalogPool).length > 0}
                  hasPrescriptionUploaded={Boolean(attachedPrescription)}
                  showDiscountBadges={siteConfig.showDiscountBadges}
                  showBuyNowButton={false}
                  prescriptionBadgeLabel={siteConfig.prescriptionBadgeLabel}
                  liked={likedIds.includes(product.id)}
                  onToggleLike={toggleLike}
                  onAdd={handleAddWithFlight}
                  onBuyNow={handleBuyWithFlight}
                  onChangeQty={handleStepperChange}
                  onOpenDetails={handleOpenProductDetails}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main Section-by-Section Pharmacy Dispensary */}
      <section id="dispensary" ref={dispensaryRef} className="catalog-section">
        <div className="container">
          {(selectedCategory !== 'All' || search.trim() !== '') && (
            <nav className="section-breadcrumb-bar" aria-label="Breadcrumb">
              <div className="breadcrumb-trail">
                <button
                  type="button"
                  className="breadcrumb-home-btn"
                  onClick={() => {
                    setSearch('')
                    handleSelectCategory('All')
                  }}
                >
                  Home
                </button>
                <span aria-hidden="true">&rsaquo;</span>
                <span className="breadcrumb-current">
                  {search.trim() ? `Search: "${search.trim()}"` : selectedCategory}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setSearch('')
                  handleSelectCategory('All')
                }}
              >
                View All Sections
              </button>
            </nav>
          )}

          <div className="shelf-toolbar">
            <div className="category-pills-scroll" role="tablist" aria-label="Categories">
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'All'}
                className={`cat-pill ${selectedCategory === 'All' ? 'active' : ''}`}
                onClick={() => handleSelectCategory('All')}
              >
                All Sections ({allCatalog.length || products.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'Offers'}
                className={`cat-pill ${selectedCategory === 'Offers' ? 'active' : ''}`}
                onClick={() => handleSelectCategory('Offers')}
              >
                Daily Flash Deals
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'Liked'}
                className={`cat-pill cat-pill-liked ${selectedCategory === 'Liked' ? 'active' : ''}`}
                onClick={() => handleSelectCategory('Liked')}
              >
                <HeartIcon size={13} filled={selectedCategory === 'Liked' || likedIds.length > 0} />
                <span>Liked{likedIds.length > 0 ? ` (${likedIds.length})` : ''}</span>
              </button>
              {STORE_DEPARTMENT_SECTIONS.map((sec) => {
                const countObj = categories.find((c) => c.name === sec.key)
                return (
                  <button
                    key={sec.key}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === sec.key}
                    className={`cat-pill ${selectedCategory === sec.key ? 'active' : ''}`}
                    onClick={() => handleSelectCategory(sec.key)}
                  >
                    {sec.navLabel}
                    {countObj ? ` (${countObj.count})` : ''}
                  </button>
                )
              })}
            </div>

            <div className="catalog-controls-right">
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="featured">Popular</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="name_asc">Name: A to Z</option>
              </select>
            </div>
          </div>

          {error ? (
            <div className="alert-banner alert-error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void fetchProducts(false)}
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="shelf-grid" aria-busy="true" aria-label="Loading medicines">
              {Array.from({ length: 7 }).map((_, idx) => (
                <div key={idx} className="shelf-card skeleton-card">
                  <div className="skeleton-img" />
                  <div className="skeleton-line w-90" />
                  <div className="skeleton-line w-40" />
                </div>
              ))}
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="empty-state-box">
              <h3>{selectedCategory === 'Liked' ? 'No liked products yet' : 'No matching products'}</h3>
              <div className="button-pair centered-pair">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setSearch('')
                    handleSelectCategory('All')
                  }}
                >
                  Show All Sections
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setQuickRxOpen(true)}
                >
                  <UploadTrayIcon size={14} /> Upload Grocery List
                </button>
              </div>
            </div>
          ) : selectedCategory === 'All' && !search.trim() ? (
            <div className="sections-master-stack">
              {sectionGroups.map((group) => (
                <section
                  key={group.key}
                  className="department-shelf-block"
                  aria-label={`${group.navLabel} section`}
                >
                  <div className="department-shelf-header">
                    <div className="department-title-group">
                      <div className="department-title-row">
                        <h2>{group.navLabel}</h2>
                        <span className="dept-count-chip">{group.items.length} items</span>
                      </div>
                      <p className="dept-sub-caption">{group.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleSelectCategory(group.key)}
                    >
                      View All ({group.items.length})
                    </button>
                  </div>

                  <div className="shelf-grid">
                    {group.items.map((product, idx) => (
                      <ShelfProductCard
                        key={product.id}
                        product={product}
                        index={idx}
                        qtyInCart={getQuantityInCart(product.id)}
                        hasSubstitute={findSameSaltSubstitutes(product, catalogPool).length > 0}
                        hasPrescriptionUploaded={Boolean(attachedPrescription)}
                        showDiscountBadges={siteConfig.showDiscountBadges}
                        showBuyNowButton={siteConfig.showBuyNowButton}
                        prescriptionBadgeLabel={siteConfig.prescriptionBadgeLabel}
                        liked={likedIds.includes(product.id)}
                        onToggleLike={toggleLike}
                        onAdd={handleAddWithFlight}
                        onBuyNow={handleBuyWithFlight}
                        onChangeQty={handleStepperChange}
                        onOpenDetails={handleOpenProductDetails}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <section className="department-shelf-block">
              <div className="department-shelf-header">
                <div className="department-title-group">
                  {selectedCategory === 'Offers' ? (
                    <div className="sm-daily-flash-title-wrap">
                      <h2 style={{ margin: 0 }}>
                        <span className="sm-flash-bolt" aria-hidden="true">⚡</span> Daily Flash Deals
                      </h2>
                      <div className="sm-flash-clock-boxes" aria-label="Offer countdown timer">
                        <div className="sm-flash-box">
                          <strong>{offerHours}</strong>
                          <span>Hours</span>
                        </div>
                        <span className="sm-flash-colon" aria-hidden="true">:</span>
                        <div className="sm-flash-box">
                          <strong>{offerMins}</strong>
                          <span>Mins</span>
                        </div>
                        <span className="sm-flash-colon" aria-hidden="true">:</span>
                        <div className="sm-flash-box">
                          <strong>{offerSecs}</strong>
                          <span>Secs</span>
                        </div>
                      </div>
                      <span className="dept-count-chip">{visibleProducts.length} items</span>
                    </div>
                  ) : (
                    <div className="department-title-row">
                      <h2>
                        {search.trim()
                          ? `Results for "${search.trim()}"`
                          : selectedCategory === 'Liked'
                            ? 'Liked Products'
                            : selectedCategory}
                      </h2>
                      <span className="dept-count-chip">{visibleProducts.length} items</span>
                    </div>
                  )}
                </div>
                {selectedCategory === 'Offers' && cartCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate('/checkout')}
                  >
                    Checkout ({cartCount}) &rarr;
                  </button>
                )}
              </div>

              <div className="shelf-grid">
                {visibleProducts.map((product, idx) => (
                  <ShelfProductCard
                    key={product.id}
                    product={product}
                    index={idx}
                    qtyInCart={getQuantityInCart(product.id)}
                    hasSubstitute={findSameSaltSubstitutes(product, catalogPool).length > 0}
                    hasPrescriptionUploaded={Boolean(attachedPrescription)}
                    showDiscountBadges={siteConfig.showDiscountBadges}
                    showBuyNowButton={siteConfig.showBuyNowButton}
                    prescriptionBadgeLabel={siteConfig.prescriptionBadgeLabel}
                    liked={likedIds.includes(product.id)}
                    onToggleLike={toggleLike}
                    onAdd={handleAddWithFlight}
                    onBuyNow={handleBuyWithFlight}
                    onChangeQty={handleStepperChange}
                    onOpenDetails={handleOpenProductDetails}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </section>

      {siteConfig.showStoreShowcase && <NangaiStoreShowcase />}

      {/* Medicine Details, Compliance, Safety Guide & Same-Salt Substitute Modal */}
      {activeProductModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          onClick={() => setActiveProductModal(null)}
        >
          <div
            ref={modalCardRef}
            tabIndex={-1}
            className="modal-card modal-product"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setActiveProductModal(null)
            }}
          >
            <div className="modal-header-bar">
              <div className="button-pair">
                <span className="clinical-tag tag-neutral">{activeProductModal.dosageForm}</span>
                <span className="clinical-tag tag-teal">Fresh Quality Checked • FSSAI</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setActiveProductModal(null)}
                aria-label="Close details"
              >
                <CloseIcon size={17} />
              </button>
            </div>

            <div className="modal-product-grid">
              <div className="modal-product-img-wrap">
                <img
                  src={activeProductModal.imageUrl || '/images/placeholder-product.svg'}
                  alt={activeProductModal.name}
                  decoding="async"
                  onError={(e) => {
                    if (!e.currentTarget.src.endsWith('/images/placeholder-product.svg')) {
                      e.currentTarget.src = '/images/placeholder-product.svg'
                    }
                  }}
                />
              </div>
              <div className="modal-product-details">
                <span className="med-category-caption">{activeProductModal.category}</span>
                <h2 id="product-modal-title">{activeProductModal.name}</h2>
                <p className="muted-copy">
                  {activeProductModal.packSize}
                  {activeProductModal.manufacturer ? ` • ${activeProductModal.manufacturer}` : ''}
                </p>

                {activeProductModal.genericName && (
                  <p className="med-generic-large">
                    <strong>Highlights / Variant:</strong> {activeProductModal.genericName}
                  </p>
                )}

                <div className="med-batch-strip">
                  <span>
                    <strong>Batch:</strong> {activeProductModal.batchNumber || 'Fresh Lot'}
                  </span>
                  <span>
                    <strong>Best Before:</strong> {activeProductModal.expiryDate || 'Fresh'}
                  </span>
                  <span>
                    <strong>GST:</strong> {activeProductModal.gstPercent}%
                  </span>
                </div>

                <div className="modal-price-band">
                  <strong>{formatRupees(activeProductModal.price)}</strong>
                  {activeProductModal.mrp > activeProductModal.price && (
                    <span className="price-mrp">MRP {formatRupees(activeProductModal.mrp)}</span>
                  )}
                  <span
                    className={
                      activeProductModal.stock > 0 && !activeProductModal.isExpired
                        ? 'stock-text-ok'
                        : 'clinical-tag tag-rx'
                    }
                  >
                    {activeProductModal.isExpired
                      ? 'Batch Expired'
                      : activeProductModal.stock > 0
                        ? `${activeProductModal.stock} packs in stock`
                        : 'Out of Stock'}
                  </span>
                </div>

                {activeProductModal.prescriptionRequired && (
                  <div className="rx-inline-upload-box">
                    <div className="rx-inline-top">
                      <div>
                        <strong>Prescription Required: Upload Doctor Prescription</strong>
                        <span>Attach JPG, PNG or PDF to order this medicine</span>
                      </div>
                      <label htmlFor="modal-rx-upload-input" className="btn btn-primary btn-sm">
                        <UploadTrayIcon size={14} />
                        {uploadingModalRx
                          ? 'Uploading...'
                          : attachedPrescription
                            ? 'Change Image'
                            : 'Upload Image'}
                      </label>
                      <input
                        id="modal-rx-upload-input"
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                        className="sr-only-input"
                        onChange={(e) => void handleModalRxFileChange(e.target.files?.[0] || null)}
                      />
                    </div>

                    {attachedPrescription && (
                      <div className="rx-attached-preview-row">
                        {!attachedPrescription.fileUrl.endsWith('.pdf') && (
                          <img
                            src={attachedPrescription.fileUrl}
                            alt="Uploaded prescription"
                            className="rx-mini-thumb"
                          />
                        )}
                        <div>
                          <strong className="text-ok">
                            Attached: {attachedPrescription.fileName}
                          </strong>
                          <span>Ready for Checkout</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setAttachedPrescription(null)}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeProductModal.description && (
                  <p className="modal-desc-text">{activeProductModal.description}</p>
                )}

                <div className="med-safety-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>Usage &amp; Safety Guide (பயன்பாட்டுக் குறிப்பு):</strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() =>
                        speakTamilText(
                          buildTamilPillVoiceText(
                            activeProductModal.name,
                            activeProductModal.genericName,
                            activeProductModal.packSize,
                            activeProductModal.usageNotes,
                          ).tamilText,
                        )
                      }
                    >
                      🔊 தமிழில் கேட்க
                    </button>
                  </div>
                  <p>
                    {activeProductModal.usageNotes ||
                      'Store in a cool, dry place. Freshness & quality guaranteed by National Supermarket.'}
                  </p>
                  <span>
                    100% Genuine Branded &amp; Farm-Direct Groceries. Store Helpline:{' '}
                    {NANGAI_BRAND.phoneDisplay}.
                  </span>
                </div>

                <div className="modal-actions">
                  {activeProductModal.stock > 0 && !activeProductModal.isExpired ? (
                    <div className="stacked-rx-actions">
                      {activeProductModal.prescriptionRequired && !attachedPrescription && (
                        <div className="rx-locked-hint">
                          Upload doctor prescription above to unlock Add to Cart &amp; Buy Now.
                        </div>
                      )}
                      <div className="button-pair">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={
                            activeProductModal.prescriptionRequired && !attachedPrescription
                          }
                          onClick={(e) => {
                            addToCart(activeProductModal, 1, e.currentTarget)
                            setActiveProductModal(null)
                          }}
                        >
                          + Add to Cart
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={
                            activeProductModal.prescriptionRequired && !attachedPrescription
                          }
                          onClick={(e) => {
                            if (getQuantityInCart(activeProductModal.id) === 0) {
                              addToCart(activeProductModal, 1, e.currentTarget)
                            }
                            setActiveProductModal(null)
                            navigate('/checkout')
                          }}
                        >
                          Buy Now
                        </button>
                        {activeProductModal.prescriptionRequired && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setActiveProductModal(null)
                              navigate('/doctors')
                            }}
                          >
                            Consult Doctor
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="btn btn-outline btn-sm" disabled>
                      {activeProductModal.isExpired ? 'Expired - Blocked' : 'Currently Out of Stock'}
                    </button>
                  )}
                </div>

                {modalSubstitutes.length > 0 && (
                  <div className="substitute-panel">
                    <div className="substitute-header">
                      <strong>
                        {modalSubstitutes[0].exactSalt
                          ? 'Similar Products & Brands (மாற்றுப் பொருட்கள்)'
                          : 'Available Alternatives in Stock'}
                      </strong>
                    </div>
                    <div className="substitute-list">
                      {modalSubstitutes.map(({ item, exactSalt }) => (
                        <div key={item.id} className="substitute-row">
                          <img src={item.imageUrl} alt={item.name} className="substitute-thumb" />
                          <div className="substitute-meta">
                            <strong>{item.name}</strong>
                            <span>
                              {exactSalt ? item.genericName : item.packSize} •{' '}
                              <strong>{formatRupees(item.price)}</strong>
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={(e) => {
                              addToCart(item, 1, e.currentTarget)
                              setActiveProductModal(null)
                            }}
                          >
                            + Add
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
