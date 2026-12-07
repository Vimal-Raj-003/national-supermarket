import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createContext } from 'react'
import { apiRequest, getCustomerToken, setCustomerToken } from '../lib/api'
import { applySiteConfigToDocument, DEFAULT_SITE_CONFIG } from '../lib/siteConfig'
import type { CartItem, CustomerUser, Product, SiteConfig } from '../types'

type ThemeMode = 'light' | 'dark'

interface ToastMessage {
  id: number
  text: string
  tone: 'success' | 'error' | 'info'
}

export interface FlyingBasketToken {
  id: number
  name: string
  imageUrl: string
  startX: number
  startY: number
  endX: number
  endY: number
}

interface StoreContextValue {
  sessionId: string
  customer: CustomerUser | null
  customerLoading: boolean
  loginCustomer: (token: string, user: CustomerUser) => void
  logoutCustomer: () => void
  refreshCustomer: () => Promise<void>
  cart: CartItem[]
  cartCount: number
  cartSubtotal: number
  isCartOpen: boolean
  openCart: () => void
  closeCart: () => void
  addToCart: (product: Product, qty?: number, sourceEl?: HTMLElement | null) => void
  setCartQuantity: (productId: number, quantity: number) => void
  removeFromCart: (productId: number) => void
  clearCart: () => void
  getQuantityInCart: (productId: number) => number
  flyingTokens: FlyingBasketToken[]
  basketPulse: number
  conveyorActive: boolean
  siteConfig: SiteConfig
  updateLocalSiteConfig: (next: SiteConfig) => void
  refreshSiteConfig: () => Promise<void>
  attachedPrescription: { fileUrl: string; fileName: string } | null
  setAttachedPrescription: (rx: { fileUrl: string; fileName: string } | null) => void
  theme: ThemeMode
  toggleTheme: () => void
  toasts: ToastMessage[]
  notify: (text: string, tone?: 'success' | 'error' | 'info') => void
  dismissToast: (id: number) => void
}

const CART_STORAGE_KEY = 'vimscare_cart_v1'
const THEME_STORAGE_KEY = 'vimscare_theme'
const SESSION_STORAGE_KEY = 'vimscare_session_id'

function getOrCreateSessionId(): string {
  const existing = localStorage.getItem(SESSION_STORAGE_KEY)
  if (existing) return existing
  const generated = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`
  localStorage.setItem(SESSION_STORAGE_KEY, generated)
  return generated
}

const StoreContext = createContext<StoreContextValue | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [sessionId] = useState<string>(() => getOrCreateSessionId())
  const [customer, setCustomer] = useState<CustomerUser | null>(null)
  const [customerLoading, setCustomerLoading] = useState<boolean>(true)
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [flyingTokens, setFlyingTokens] = useState<FlyingBasketToken[]>([])
  const [basketPulse, setBasketPulse] = useState<number>(0)
  const [conveyorActive, setConveyorActive] = useState<boolean>(false)
  const conveyorTimerRef = useRef<number | null>(null)

  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG)
  const [attachedPrescription, setAttachedPrescriptionState] = useState<{
    fileUrl: string
    fileName: string
  } | null>(() => {
    try {
      const raw = sessionStorage.getItem('nangai_attached_rx')
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })

  const setAttachedPrescription = useCallback(
    (rx: { fileUrl: string; fileName: string } | null) => {
      setAttachedPrescriptionState(rx)
      try {
        if (rx) sessionStorage.setItem('nangai_attached_rx', JSON.stringify(rx))
        else sessionStorage.removeItem('nangai_attached_rx')
      } catch {
        // Ignore storage errors
      }
    },
    [],
  )
  const [customerThemeOverride, setCustomerThemeOverride] = useState<ThemeMode | null>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'dark' || saved === 'light' ? saved : null
  })

  const theme: ThemeMode =
    siteConfig.allowCustomerThemeToggle && customerThemeOverride
      ? customerThemeOverride
      : siteConfig.colorMode

  const refreshSiteConfig = useCallback(async () => {
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/site-config')
      if (res.siteConfig) {
        setSiteConfig(res.siteConfig)
      }
    } catch {
      // Keep current config if offline
    }
  }, [])

  const updateLocalSiteConfig = useCallback((next: SiteConfig) => {
    setSiteConfig(next)
  }, [])

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    void refreshSiteConfig()
  }, [refreshSiteConfig])

  useEffect(() => {
    applySiteConfigToDocument(siteConfig, customerThemeOverride)
  }, [siteConfig, customerThemeOverride])

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart))
    } catch {
      // Ignore storage quota warnings
    }
  }, [cart])

  const notify = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setToasts((prev) => [...prev, { id, text, tone }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3200)
  }, [])

  // Keep localStorage cart items synced with live Excel / Admin stock & price updates
  const reconcileCartWithCatalog = useCallback(() => {
    void apiRequest<{ products: Product[] }>('/api/products')
      .then((data) => {
        const byId = new Map(data.products.map((p) => [p.id, p]))
        setCart((prev) => {
          if (prev.length === 0) return prev
          let changed = false
          const next: CartItem[] = []
          for (const entry of prev) {
            const fresh = byId.get(entry.product.id)
            if (!fresh || fresh.stock <= 0) {
              changed = true
              continue
            }
            const clampedQty = Math.min(entry.quantity, fresh.stock)
            if (
              clampedQty !== entry.quantity ||
              fresh.price !== entry.product.price ||
              fresh.stock !== entry.product.stock ||
              fresh.name !== entry.product.name ||
              fresh.imageUrl !== entry.product.imageUrl
            ) {
              changed = true
            }
            next.push({ product: fresh, quantity: clampedQty })
          }
          return changed ? next : prev
        })
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    reconcileCartWithCatalog()
    let es: EventSource | null = null
    try {
      es = new EventSource('/api/catalog/events')
      es.onmessage = () => {
        reconcileCartWithCatalog()
        void refreshSiteConfig()
      }
    } catch {
      // Handled by page pollers
    }
    return () => {
      if (es) es.close()
    }
  }, [reconcileCartWithCatalog, refreshSiteConfig])

  // Live Visitor Session Tracker: App Enter, 10s Active Time Spent Heartbeat, Icon/Button Clicks & Exit
  useEffect(() => {
    if (customerLoading) return
    if (window.location.pathname.startsWith('/super-admin')) return

    const sendSessionEvent = (
      eventType: string,
      opts: { deltaSeconds?: number; value?: string; summary?: string; beacon?: boolean } = {},
    ) => {
      const payload = JSON.stringify({
        sessionId,
        userId: customer?.id ?? null,
        actorName: customer?.name || 'Guest Visitor',
        actorEmail: customer?.email || '',
        actorPhone: customer?.phone || '',
        eventType,
        deltaSeconds: opts.deltaSeconds || 0,
        value: opts.value || '',
        summary: opts.summary || '',
      })
      if (opts.beacon && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' })
        navigator.sendBeacon('/api/activity/track', blob)
        return
      }
      void fetch('/api/activity/track', {
        method: 'POST',
        keepalive: Boolean(opts.beacon),
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }).catch(() => {})
    }

    sendSessionEvent('APP_ENTER', {
      summary: `${customer?.name || 'Guest Visitor'} entered the pharmacy app`,
    })

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendSessionEvent('HEARTBEAT', { deltaSeconds: 10 })
      }
    }, 10000)

    const onClickTrack = (ev: MouseEvent) => {
      const target = (ev.target as HTMLElement | null)?.closest('button, a') as HTMLElement | null
      if (!target) return
      const label = (
        target.getAttribute('aria-label') ||
        target.getAttribute('title') ||
        target.textContent ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 48)
      if (!label || label === '+' || label === '-') return
      sendSessionEvent('CLICK', {
        value: label,
        summary: `${customer?.name || 'Guest Visitor'} clicked "${label}"`,
      })
    }

    const onPageHide = () => {
      sendSessionEvent('APP_EXIT', {
        summary: `${customer?.name || 'Guest Visitor'} exited the app`,
        beacon: true,
      })
    }

    document.addEventListener('click', onClickTrack, { passive: true })
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.clearInterval(heartbeat)
      document.removeEventListener('click', onClickTrack)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [customer, customerLoading, sessionId])

  // Real-time cart sync to backend for Super Admin Add-to-Cart analytics
  useEffect(() => {
    if (customerLoading) return
    const timer = window.setTimeout(() => {
      void fetch('/api/cart/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          userId: customer?.id ?? null,
          customerName: customer?.name || 'Guest Shopper',
          customerEmail: customer?.email || '',
          items: cart.map((c) => ({
            id: c.product.id,
            name: c.product.name,
            quantity: c.quantity,
            price: c.product.price,
          })),
        }),
      }).catch(() => {})
    }, 180)
    return () => window.clearTimeout(timer)
  }, [cart, customer, customerLoading, sessionId])

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const refreshCustomer = useCallback(async () => {
    const token = getCustomerToken()
    if (!token) {
      setCustomer(null)
      setCustomerLoading(false)
      return
    }
    try {
      const data = await apiRequest<{ user: CustomerUser }>('/api/auth/me', { token })
      setCustomer(data.user)
    } catch {
      setCustomerToken(null)
      setCustomer(null)
    } finally {
      setCustomerLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshCustomer()
  }, [refreshCustomer])

  const loginCustomer = useCallback((token: string, user: CustomerUser) => {
    setCustomerToken(token)
    setCustomer(user)
  }, [])

  const logoutCustomer = useCallback(() => {
    const token = getCustomerToken()
    const snapshot = customer
    const payload = JSON.stringify({
      userId: snapshot?.id ?? null,
      name: snapshot?.name || 'Customer',
      email: snapshot?.email || '',
    })
    if (token || snapshot) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: payload,
      }).catch(() => {})
    }
    setCustomerToken(null)
    setCustomer(null)
    notify('Signed out', 'info')
  }, [customer, notify])

  const launchIntoBucket = useCallback((product: Product, sourceEl?: HTMLElement | null) => {
    const cardImg = sourceEl?.closest('.shelf-card, .roll-med-card')?.querySelector('img')
    const originNode = (cardImg as HTMLElement | null) || sourceEl
    const startRect = originNode?.getBoundingClientRect()

    const dockBucket = document.querySelector('[data-basket-target="dock"]')
    const headerBucket = document.querySelector('[data-basket-target="header"]')
    const targetNode = (dockBucket || headerBucket) as HTMLElement | null
    const endRect = targetNode?.getBoundingClientRect()

    const startX = startRect
      ? startRect.left + startRect.width / 2
      : Math.round(window.innerWidth * 0.45)
    const startY = startRect
      ? startRect.top + startRect.height / 2
      : Math.round(window.innerHeight * 0.45)
    const endX = endRect
      ? endRect.left + endRect.width / 2
      : Math.round(window.innerWidth * 0.5)
    const endY = endRect
      ? endRect.top + endRect.height / 2
      : Math.round(window.innerHeight - 48)

    const tokenId = Date.now() + Math.floor(Math.random() * 10000)
    setFlyingTokens((prev) => [
      ...prev,
      {
        id: tokenId,
        name: product.name,
        imageUrl: product.imageUrl,
        startX,
        startY,
        endX,
        endY,
      },
    ])

    setConveyorActive(true)
    if (conveyorTimerRef.current) window.clearTimeout(conveyorTimerRef.current)
    conveyorTimerRef.current = window.setTimeout(() => {
      setConveyorActive(false)
    }, 1500)

    window.setTimeout(() => {
      setFlyingTokens((prev) => prev.filter((t) => t.id !== tokenId))
      setBasketPulse((p) => p + 1)
    }, 620)
  }, [])

  const addToCart = useCallback(
    (product: Product, qty = 1, sourceEl?: HTMLElement | null) => {
      if (product.stock <= 0) {
        notify('Out of stock', 'error')
        return
      }
      let hasAttachedRx = Boolean(attachedPrescription)
      if (!hasAttachedRx) {
        try {
          hasAttachedRx = Boolean(sessionStorage.getItem('nangai_attached_rx'))
        } catch {
          hasAttachedRx = false
        }
      }
      if (
        (product.prescriptionRequired ||
          product.drugSchedule === 'H' ||
          product.drugSchedule === 'H1') &&
        !hasAttachedRx
      ) {
        notify('Upload doctor prescription first to buy this medicine', 'info')
        return
      }
      launchIntoBucket(product, sourceEl)
      void fetch('/api/activity/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          userId: customer?.id ?? null,
          actorName: customer?.name || 'Guest Visitor',
          actorEmail: customer?.email || '',
          actorPhone: customer?.phone || '',
          eventType: 'CART_ADD',
          value: `${product.name} x${qty}`,
          summary: `${customer?.name || 'Guest Visitor'} added "${product.name}" x${qty} to Cart`,
        }),
      }).catch(() => {})
      setCart((prev) => {
        const existing = prev.find((item) => item.product.id === product.id)
        const currentQty = existing ? existing.quantity : 0
        const nextQty = Math.min(product.stock, currentQty + qty)
        if (existing) {
          return prev.map((item) =>
            item.product.id === product.id ? { product, quantity: nextQty } : item,
          )
        }
        return [...prev, { product, quantity: nextQty }]
      })
    },
    [attachedPrescription, customer, launchIntoBucket, notify, sessionId],
  )

  const setCartQuantity = useCallback((productId: number, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((item) => item.product.id !== productId))
      return
    }
    setCart((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, quantity: Math.min(item.product.stock, quantity) }
          : item,
      ),
    )
  }, [])

  const removeFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId))
  }, [])

  const clearCart = useCallback(() => {
    setCart([])
  }, [])

  const getQuantityInCart = useCallback(
    (productId: number) => {
      const found = cart.find((item) => item.product.id === productId)
      return found ? found.quantity : 0
    },
    [cart],
  )

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  )

  const cartSubtotal = useMemo(
    () =>
      Math.round(
        cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0) * 100,
      ) / 100,
    [cart],
  )

  const toggleTheme = useCallback(() => {
    const nextMode: ThemeMode = theme === 'light' ? 'dark' : 'light'
    setCustomerThemeOverride(nextMode)
    localStorage.setItem(THEME_STORAGE_KEY, nextMode)
  }, [theme])

  const openCart = useCallback(() => setIsCartOpen(true), [])
  const closeCart = useCallback(() => setIsCartOpen(false), [])

  const value = useMemo<StoreContextValue>(
    () => ({
      sessionId,
      customer,
      customerLoading,
      loginCustomer,
      logoutCustomer,
      refreshCustomer,
      cart,
      cartCount,
      cartSubtotal,
      isCartOpen,
      openCart,
      closeCart,
      addToCart,
      setCartQuantity,
      removeFromCart,
      clearCart,
      getQuantityInCart,
      flyingTokens,
      basketPulse,
      conveyorActive,
      siteConfig,
      updateLocalSiteConfig,
      refreshSiteConfig,
      attachedPrescription,
      setAttachedPrescription,
      theme,
      toggleTheme,
      toasts,
      notify,
      dismissToast,
    }),
    [
      sessionId,
      customer,
      customerLoading,
      loginCustomer,
      logoutCustomer,
      refreshCustomer,
      cart,
      cartCount,
      cartSubtotal,
      isCartOpen,
      openCart,
      closeCart,
      addToCart,
      setCartQuantity,
      removeFromCart,
      clearCart,
      getQuantityInCart,
      flyingTokens,
      basketPulse,
      conveyorActive,
      siteConfig,
      updateLocalSiteConfig,
      refreshSiteConfig,
      attachedPrescription,
      setAttachedPrescription,
      theme,
      toggleTheme,
      toasts,
      notify,
      dismissToast,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside StoreProvider')
  return ctx
}
