import React, { useRef, useState } from 'react'
import { CloseIcon, MicIcon, SearchIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { translateTamilVoiceQuery } from '../lib/drugSafetyEngine'

interface PharmacyHeroProps {
  bannerUrl: string
  search: string
  onSearchChange: (val: string) => void
  searchInputRef: React.RefObject<HTMLInputElement | null>
  totalMedicines: number
  inStockCount: number
  onOpenQuickRx?: () => void
  onOpenAiRxScanner?: () => void
  onSelectSection?: (section: string) => void
}

const POPULAR_SEARCHES = [
  'Ponni Rice',
  'Tomatoes',
  'Gingelly Oil',
  'Aavin Milk',
  'Filter Coffee',
  'Surf Excel',
]

export function PharmacyHero({
  bannerUrl,
  search,
  onSearchChange,
  searchInputRef,
  onOpenAiRxScanner,
  onSelectSection,
}: PharmacyHeroProps) {
  const { siteConfig, notify } = useStore()
  const cleanBanner = (siteConfig.heroBannerUrl || bannerUrl || '').trim()
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef<{ stop: () => void } | null>(null)

  const applySpokenPhrase = (rawPhrase: string) => {
    const mapped = translateTamilVoiceQuery(rawPhrase)
    if (mapped.section && onSelectSection) {
      onSearchChange('')
      onSelectSection(mapped.section)
    } else {
      if (onSelectSection) onSelectSection('All')
      onSearchChange(mapped.query || rawPhrase)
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
        if (spoken) applySpokenPhrase(spoken)
      }
      recognition.onerror = () => setListening(false)
      recognition.onend = () => setListening(false)
      recognition.start()
    } catch {
      setListening(false)
    }
  }

  const phone = siteConfig.phoneDisplay || '99432 00746'
  const hours = siteConfig.storeHours || 'Mon - Sun: 10:00 AM - 10:30 PM'
  const deliveryBadge = siteConfig.ribbonBadgeText || 'FREE HOME DELIVERY'

  const marqueeItems = [
    deliveryBadge,
    `OPEN DAILY · ${hours.toUpperCase()}`,
    `CALL OR WHATSAPP ${phone}`,
    'FARM-DIRECT MORNING HARVEST',
    '15–30 MIN EXPRESS DISPATCH',
    'CASH ON DELIVERY & INSTANT UPI',
  ]

  return (
    <>
      <section className="lux-hero-stage" aria-label="National Supermarket Editorial Hero">
        <div className="lux-hero-media" aria-hidden="true">
          <img
            src={cleanBanner || '/images/studio/ai-supermarket-produce.jpg'}
            alt=""
            className="lux-hero-bg-img"
            loading="eager"
            decoding="sync"
          />
          <div className="lux-hero-scrim" />
        </div>

        <div className="container lux-hero-inner">
          <div className="lux-hero-content">
            {siteConfig.heroHeadline ? (
              <h1 className="lux-hero-headline">{siteConfig.heroHeadline}</h1>
            ) : (
              <h1 className="lux-hero-headline">
                Everyday Provisions,
                <br />
                <em>Curated to Perfection.</em>
              </h1>
            )}

            <p className="lux-hero-subcopy">
              {siteConfig.heroSubtext ||
                'Handpicked morning produce, aged heritage staples, cold-pressed oils, and daily essentials from National Supermarket.'}
            </p>

            <div className="lux-hero-search-bar">
              <div className="lux-search-field" role="search">
                <span className="lux-search-icon" aria-hidden="true">
                  <SearchIcon size={18} />
                </span>
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Search groceries"
                  placeholder={
                    siteConfig.searchPlaceholder ||
                    'Search rice, organic produce, cold-pressed oils, dairy...'
                  }
                  value={search}
                  onChange={(e) => onSearchChange(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="lux-field-btn"
                    onClick={() => onSearchChange('')}
                    aria-label="Clear search"
                  >
                    <CloseIcon size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className={`lux-field-btn ${listening ? 'listening' : ''}`}
                  onClick={handleToggleVoiceSearch}
                  aria-label="Voice search in Tamil or English"
                  title={listening ? 'Listening... Click to stop' : 'Speak in Tamil or English'}
                >
                  <MicIcon size={16} />
                </button>
              </div>

              {onOpenAiRxScanner && (
                <button type="button" className="lux-scan-btn" onClick={onOpenAiRxScanner}>
                  AI Scan List
                </button>
              )}
            </div>

            <div className="lux-quick-links" aria-label="Quick grocery searches">
              <span className="lux-quick-label">Trending</span>
              {POPULAR_SEARCHES.map((term) => (
                <button
                  key={term}
                  type="button"
                  className={`lux-quick-chip ${search.toLowerCase() === term.toLowerCase() ? 'active' : ''}`}
                  onClick={() => {
                    if (onSelectSection) onSelectSection('All')
                    onSearchChange(term)
                  }}
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Smooth Continuous Sliding Store Information Marquee Below Hero */}
      <div className="lux-marquee-band" aria-label="Store hours, delivery and helpline">
        <div className="lux-marquee-track">
          {[0, 1, 2].map((dup) => (
            <div key={dup} className="lux-marquee-group" aria-hidden={dup > 0}>
              {marqueeItems.map((item, idx) => (
                <React.Fragment key={`${dup}-${idx}`}>
                  <span className="lux-marquee-item">{item}</span>
                  <span className="lux-marquee-sep" aria-hidden="true">
                    ◆
                  </span>
                </React.Fragment>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
