import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  BagIcon,
  CloseIcon,
  MapPinIcon,
  MicIcon,
  NangaiLogoMark,
  PhoneCallIcon,
  SearchIcon,
  SunMoonIcon,
} from './Icons'
import { useStore } from '../context/StoreContext'
import { translateTamilVoiceQuery } from '../lib/drugSafetyEngine'
import { formatPhoneTelHref, STORE_DEPARTMENT_SECTIONS } from '../lib/siteConfig'

const TRENDING_HEADER_CHIPS = [
  'Ponni Rice',
  'Tomatoes',
  'Gingelly Oil',
  'Aavin Milk',
  'Filter Coffee',
  'Surf Excel',
]

const SEARCH_TYPIST_WORDS: readonly string[] = ['Milk', 'Vegetables', 'Cooking Oil', 'Rice']

function useSearchTypistPlaceholder(enabled: boolean): string {
  const [wordIdx, setWordIdx] = useState<number>(0)
  const [charCount, setCharCount] = useState<number>(0)
  const [deleting, setDeleting] = useState<boolean>(false)

  useEffect(() => {
    if (!enabled) return
    const currentWord = SEARCH_TYPIST_WORDS[wordIdx] ?? SEARCH_TYPIST_WORDS[0]
    let delay = deleting ? 48 : 92

    if (!deleting && charCount >= currentWord.length) {
      delay = 1400
    } else if (deleting && charCount <= 0) {
      delay = 280
    }

    const timer = window.setTimeout(() => {
      if (!deleting) {
        if (charCount < currentWord.length) {
          setCharCount((c) => c + 1)
        } else {
          setDeleting(true)
        }
      } else if (charCount > 0) {
        setCharCount((c) => c - 1)
      } else {
        setDeleting(false)
        setWordIdx((idx) => (idx + 1) % SEARCH_TYPIST_WORDS.length)
      }
    }, delay)

    return () => window.clearTimeout(timer)
  }, [charCount, deleting, enabled, wordIdx])

  const word = SEARCH_TYPIST_WORDS[wordIdx] ?? SEARCH_TYPIST_WORDS[0]
  return word.slice(0, charCount)
}

export function Navbar() {
  const {
    customer,
    logoutCustomer,
    cartCount,
    openCart,
    basketPulse,
    siteConfig,
    theme,
    toggleTheme,
    globalSearch,
    setGlobalSearch,
    setAiScannerOpen,
    offerSecondsLeft,
    notify,
  } = useStore()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [listening, setListening] = useState(false)

  const offerHrs = String(Math.floor(offerSecondsLeft / 3600)).padStart(2, '0')
  const offerMins = String(Math.floor((offerSecondsLeft % 3600) / 60)).padStart(2, '0')
  const offerSecs = String(offerSecondsLeft % 60).padStart(2, '0')
  const offerClock = `${offerHrs}:${offerMins}:${offerSecs}`

  const accountDropdownRef = useRef<HTMLDivElement | null>(null)
  const searchWrapRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const recognitionRef = useRef<{ stop: () => void } | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  const location = useLocation()
  const navigate = useNavigate()

  const isShoppingPage = location.pathname === '/'
  const typistTyped = useSearchTypistPlaceholder(isShoppingPage && !globalSearch)
  const telHref = formatPhoneTelHref(siteConfig.phoneDisplay)
  const callText = siteConfig.showPhoneInTopRibbon
    ? siteConfig.phoneDisplay
    : siteConfig.ribbonCallLabel || 'Call Now'
  const firstWordBrand = (siteConfig.pharmacyNameEn || 'National').trim().split(/\s+/)[0]

  useEffect(() => {
    setMobileMenuOpen(false)
    setAccountMenuOpen(false)
    setSearchFocused(false)
  }, [location.pathname, location.search, location.hash])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false)
        setAccountMenuOpen(false)
        setSearchFocused(false)
      }
      if (
        isShoppingPage &&
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    const onDocClick = (e: MouseEvent) => {
      if (
        accountDropdownRef.current &&
        !accountDropdownRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false)
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onDocClick)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onDocClick)
    }
  }, [isShoppingPage])

  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const syncHeaderHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height)
      if (h > 0) {
        document.documentElement.style.setProperty('--site-header-h', `${h}px`)
      }
    }
    syncHeaderHeight()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncHeaderHeight) : null
    ro?.observe(el)
    window.addEventListener('resize', syncHeaderHeight)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', syncHeaderHeight)
    }
  }, [siteConfig.showTopRibbon, siteConfig.announcementBarText, isShoppingPage])

  const jumpToCatalogWithQuery = (val: string, section?: string) => {
    if (section && section !== 'All') {
      setGlobalSearch('')
      navigate(`/?section=${encodeURIComponent(section)}#dispensary`)
    } else {
      setGlobalSearch(val)
      if (location.pathname !== '/') {
        navigate('/#dispensary')
      } else {
        window.dispatchEvent(new CustomEvent('sm-jump-catalog'))
      }
    }
  }

  const handleToggleVoiceSearch = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    if (!SpeechRec || typeof SpeechRec !== 'function') {
      notify('Voice input requires Chrome or Edge microphone support.', 'info')
      searchInputRef.current?.focus()
      return
    }
    try {
      const recognition = new (SpeechRec as new () => {
        lang: string
        interimResults: boolean
        maxAlternatives: number
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
        onerror: (() => void) | null
        onend: (() => void) | null
        start: () => void
        stop: () => void
      })()
      recognitionRef.current = recognition
      recognition.lang = 'ta-IN'
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      setListening(true)
      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript || ''
        if (spoken) {
          const mapped = translateTamilVoiceQuery(spoken)
          if (mapped.section) {
            jumpToCatalogWithQuery('', mapped.section)
          } else {
            jumpToCatalogWithQuery(mapped.query || spoken)
          }
        }
      }
      recognition.onerror = () => setListening(false)
      recognition.onend = () => setListening(false)
      recognition.start()
    } catch {
      setListening(false)
    }
  }

  return (
    <header ref={headerRef} className="site-header">
      {siteConfig.showTopRibbon && (
        <div className="nangai-top-ribbon">
          <div className="container nangai-ribbon-inner">
            <div className="ribbon-left">
              {siteConfig.ribbonBadgeText && (
                <span className="ribbon-delivery-pill">{siteConfig.ribbonBadgeText}</span>
              )}
              {siteConfig.storeHours && (
                <span className="ribbon-hours hide-mobile">{siteConfig.storeHours}</span>
              )}
              {siteConfig.addressShort && (
                <span className="ribbon-loc hide-mobile">
                  <MapPinIcon size={12} /> {siteConfig.addressShort}
                </span>
              )}
            </div>

            <div className="ribbon-right">
              <a
                href={telHref}
                className="ribbon-phone-pill"
                aria-label={`Call ${siteConfig.pharmacyNameEn} now`}
              >
                <PhoneCallIcon size={12} />
                <strong>{callText}</strong>
              </a>
            </div>
          </div>
        </div>
      )}

      {siteConfig.announcementBarText && (
        <div className="site-announcement-strip" role="status">
          <div className="container">{siteConfig.announcementBarText}</div>
        </div>
      )}

      <div className="container header-inner">
        <Link
          to="/"
          className="brand-mark nangai-brand-lockup"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <span className="nangai-logo-badge">
            {siteConfig.customLogoUrl ? (
              <img
                src={siteConfig.customLogoUrl}
                alt={siteConfig.pharmacyNameEn}
                className="custom-brand-logo-img"
              />
            ) : (
              <NangaiLogoMark size={32} />
            )}
          </span>
          <span className="nangai-brand-titles">
            <strong className="nangai-en-title">{siteConfig.pharmacyNameEn}</strong>
            {siteConfig.pharmacyNameTa && (
              <span className="nangai-ta-sub">{siteConfig.pharmacyNameTa}</span>
            )}
          </span>
        </Link>

        <nav className="desktop-nav" aria-label="Primary navigation">
          <Link
            to="/"
            className={location.pathname === '/' ? 'nav-link active' : 'nav-link'}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            Shop
          </Link>
          {siteConfig.showDoctorsModule && (
            <Link
              to="/doctors"
              className={location.pathname === '/doctors' ? 'nav-link active' : 'nav-link'}
            >
              Bulk &amp; Packs
            </Link>
          )}
          {siteConfig.showStoreGalleryNav && siteConfig.showStoreShowcase && (
            <a href="/#store-gallery" className="nav-link">
              Our Store
            </a>
          )}
        </nav>

        {/* Header Glass Pill Search Bar — Shown Only When Shopping Page Is Open */}
        {isShoppingPage && (
          <div className="sm-header-search-wrap" ref={searchWrapRef}>
            <div className={`sm-header-search-pill ${searchFocused ? 'is-focused' : ''}`} role="search">
              <span className="sm-header-search-icon" aria-hidden="true">
                <SearchIcon size={15} />
              </span>
              <div className="sm-header-search-input-wrap">
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Search groceries"
                  placeholder={searchFocused ? `Search ${typistTyped || 'Milk'}...` : ''}
                  value={globalSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    const val = e.target.value
                    setGlobalSearch(val)
                    if (val.trim().length >= 2 && window.scrollY < 160) {
                      window.dispatchEvent(new CustomEvent('sm-jump-catalog'))
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setSearchFocused(false)
                      window.dispatchEvent(new CustomEvent('sm-jump-catalog'))
                    }
                  }}
                />
                {!globalSearch && !searchFocused && (
                  <span className="sm-header-typist-overlay" aria-hidden="true">
                    <span className="sm-typist-prefix">Search</span>{' '}
                    <span className="sm-typist-word">{typistTyped}</span>
                    <span className="sm-typist-caret">|</span>
                  </span>
                )}
              </div>
              {globalSearch && (
                <button
                  type="button"
                  className="sm-header-mic-btn"
                  onClick={() => setGlobalSearch('')}
                  aria-label="Clear search"
                >
                  <CloseIcon size={12} />
                </button>
              )}
              <button
                type="button"
                className={`sm-header-mic-btn ${listening ? 'listening' : ''}`}
                onClick={handleToggleVoiceSearch}
                aria-label="Voice search in Tamil or English"
                title={listening ? 'Listening... Click to stop' : 'Speak in Tamil or English'}
              >
                <MicIcon size={14} />
              </button>
              <button
                type="button"
                className="sm-header-scan-chip"
                onClick={() => {
                  setSearchFocused(false)
                  setAiScannerOpen(true)
                }}
                title="AI Grocery List Photo Scanner"
              >
                AI Scan
              </button>
            </div>

            {searchFocused && (
              <div className="sm-header-trending-popover" aria-label="Trending grocery searches">
                <span className="sm-header-trending-label">Trending</span>
                {TRENDING_HEADER_CHIPS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className={`sm-header-trending-chip ${globalSearch.toLowerCase() === term.toLowerCase() ? 'active' : ''}`}
                    onClick={() => {
                      setGlobalSearch(term)
                      setSearchFocused(false)
                      window.dispatchEvent(new CustomEvent('sm-jump-catalog'))
                    }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="header-controls">
          <button
            type="button"
            className="btn-offer-blink"
            onClick={() => jumpToCatalogWithQuery('', 'Offers')}
            title="Flash Offer ending soon — click to shop discounted items"
            aria-label={`Offer ends in ${offerClock}. Click to shop offer deals.`}
          >
            <span className="offer-blink-dot" aria-hidden="true" />
            <span className="offer-blink-label">Offer Ends</span>
            <span className="offer-blink-timer">{offerClock}</span>
          </button>

          {siteConfig.allowCustomerThemeToggle && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title="Switch Light / Dark view"
            >
              <SunMoonIcon isDark={theme === 'dark'} />
            </button>
          )}

          {customer ? (
            <div className="single-account-menu-wrap hide-mobile" ref={accountDropdownRef}>
              <button
                type="button"
                className="account-chip account-dropdown-btn"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-expanded={accountMenuOpen}
                title={customer.name}
              >
                <span className="account-initial">{customer.name.slice(0, 1).toUpperCase()}</span>
                <span className="account-name-short">{customer.name.split(' ')[0]}</span>
                <span style={{ fontSize: 10, opacity: 0.7 }}>▾</span>
              </button>
              {accountMenuOpen && (
                <div className="account-mini-dropdown" role="menu">
                  <Link to="/orders" className="account-dropdown-item" role="menuitem">
                    My Orders &amp; Bills
                  </Link>
                  <button
                    type="button"
                    className="account-dropdown-item danger"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      logoutCustomer()
                    }}
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn btn-outline btn-sm hide-mobile">
              Sign In
            </Link>
          )}

          <button
            type="button"
            className={`btn btn-primary btn-sm cart-trigger-btn lux-cart-btn ${basketPulse > 0 ? 'header-bucket-pop' : ''}`}
            data-basket-target="header"
            onClick={openCart}
            aria-label={`Open cart with ${cartCount} items`}
          >
            <BagIcon size={15} />
            <span className="cart-btn-label">Cart</span>
            {cartCount > 0 && <span className="cart-count-badge">{cartCount}</span>}
          </button>

          <button
            type="button"
            className="btn btn-outline btn-icon mobile-menu-btn"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-panel"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? (
              <CloseIcon size={16} />
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 7h16M4 12h16M4 17h16"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav id="mobile-nav-panel" className="mobile-nav-panel" aria-label="Mobile navigation">
          <Link
            to="/?section=Offers#dispensary"
            className="mobile-nav-item"
            onClick={() => window.dispatchEvent(new CustomEvent('sm-jump-catalog'))}
          >
            Flash Offers Ending Soon ({offerClock})
          </Link>
          <Link
            to="/#dispensary"
            className="mobile-nav-item"
            onClick={() => window.dispatchEvent(new CustomEvent('sm-jump-catalog'))}
          >
            All {firstWordBrand} Products
          </Link>
          {STORE_DEPARTMENT_SECTIONS.map((sec) => (
            <Link
              key={sec.key}
              to={`/?section=${encodeURIComponent(sec.key)}#dispensary`}
              className="mobile-nav-item"
              onClick={() => window.dispatchEvent(new CustomEvent('sm-jump-catalog'))}
            >
              {sec.navLabel}
            </Link>
          ))}
          {siteConfig.showDoctorsModule && (
            <Link to="/doctors" className="mobile-nav-item">
              Bulk &amp; Packs
            </Link>
          )}
          <a href={telHref} className="mobile-nav-item">
            {siteConfig.ribbonCallLabel || 'Call Now'}
          </a>
          {customer ? (
            <>
              <Link to="/orders" className="mobile-nav-item">
                My Orders ({customer.name.split(' ')[0]})
              </Link>
              <button
                type="button"
                className="mobile-nav-item mobile-nav-button"
                onClick={() => {
                  logoutCustomer()
                  setMobileMenuOpen(false)
                }}
              >
                Sign Out
              </button>
            </>
          ) : (
            <Link to="/login" className="mobile-nav-item">
              Sign In
            </Link>
          )}
        </nav>
      )}

    </header>
  )
}
