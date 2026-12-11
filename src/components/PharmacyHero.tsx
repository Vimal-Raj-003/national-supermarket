import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BagIcon } from './Icons'
import { useStore } from '../context/StoreContext'

interface PharmacyHeroProps {
  bannerUrl?: string
  search?: string
  onSearchChange?: (val: string) => void
  searchInputRef?: React.RefObject<HTMLInputElement | null>
  totalMedicines?: number
  inStockCount?: number
  onOpenQuickRx?: () => void
  onOpenAiRxScanner?: () => void
  onSelectSection?: (section: string) => void
}

const SLIDE_COUNT = 3
const AUTO_SLIDE_MS = 3800

export function PharmacyHero({ onSelectSection }: PharmacyHeroProps) {
  const { siteConfig } = useStore()
  // Reverse flex order [AkkaClone(0), Vegetables(1), Anna(2), Akka(3)] so decrementing trackIndex 3->2->1->0->(snap 3)
  // plays Akka -> Anna -> Vegetables -> Akka endlessly moving monotonically rightward without left-right rewinding.
  const [trackIndex, setTrackIndex] = useState<number>(SLIDE_COUNT)
  const [transitionEnabled, setTransitionEnabled] = useState<boolean>(true)
  const snapTimerRef = useRef<number | null>(null)
  const activeLogicalSlide = trackIndex === 0 ? 0 : (SLIDE_COUNT - trackIndex) % SLIDE_COUNT

  const phone = siteConfig.phoneDisplay || '99432 00746'
  const hours = siteConfig.storeHours || 'Mon - Sun: 10:00 AM - 10:30 PM'
  const deliveryBadge = siteConfig.ribbonBadgeText || 'Free Home Delivery'

  const whisperItems = useMemo(
    () => [
      deliveryBadge,
      '15–30 Min Express Dispatch',
      'Cash on Delivery & Instant UPI',
      `Open Daily · ${hours}`,
      `WhatsApp Order · ${phone}`,
    ],
    [deliveryBadge, hours, phone],
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return
      setTransitionEnabled(true)
      setTrackIndex((prev) => (prev <= 0 ? SLIDE_COUNT - 1 : prev - 1))
    }, AUTO_SLIDE_MS)
    return () => window.clearInterval(id)
  }, [])

  const snapFromCloneToRealStart = useCallback(() => {
    if (trackIndex !== 0) return
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current)
      snapTimerRef.current = null
    }
    setTransitionEnabled(false)
    setTrackIndex(SLIDE_COUNT)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setTransitionEnabled(true)
      })
    })
  }, [trackIndex])

  useEffect(() => {
    if (trackIndex !== 0) return
    snapTimerRef.current = window.setTimeout(snapFromCloneToRealStart, 780)
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current)
        snapTimerRef.current = null
      }
    }
  }, [snapFromCloneToRealStart, trackIndex])

  const handleShopNow = useCallback(
    (section = 'All') => {
      if (onSelectSection) {
        onSelectSection(section)
      } else {
        window.dispatchEvent(new CustomEvent('sm-jump-catalog'))
      }
    },
    [onSelectSection],
  )

  const [isScrolling, setIsScrolling] = useState(false)
  const [pulseOn, setPulseOn] = useState(false)
  const [whisperIdx, setWhisperIdx] = useState(0)
  const scrollStopTimerRef = useRef<number | null>(null)
  const wasScrollingRef = useRef(false)

  useEffect(() => {
    const onScroll = () => {
      if (!wasScrollingRef.current) {
        wasScrollingRef.current = true
        setIsScrolling(true)
        setPulseOn(true)
      }
      if (scrollStopTimerRef.current !== null) {
        window.clearTimeout(scrollStopTimerRef.current)
      }
      scrollStopTimerRef.current = window.setTimeout(() => {
        wasScrollingRef.current = false
        setIsScrolling(false)
        setPulseOn(false)
        setWhisperIdx((prev) => (prev + 1) % whisperItems.length)
      }, 1350)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (scrollStopTimerRef.current !== null) {
        window.clearTimeout(scrollStopTimerRef.current)
      }
    }
  }, [whisperItems.length])

  useEffect(() => {
    if (!isScrolling) return
    let timeoutId = 0
    let active = true

    const runCycle = (currentlyVisible: boolean) => {
      timeoutId = window.setTimeout(
        () => {
          if (!active) return
          if (currentlyVisible) {
            setPulseOn(false)
            runCycle(false)
          } else {
            setWhisperIdx((prev) => (prev + 1) % whisperItems.length)
            setPulseOn(true)
            runCycle(true)
          }
        },
        currentlyVisible ? 1250 : 750,
      )
    }

    runCycle(true)
    return () => {
      active = false
      window.clearTimeout(timeoutId)
    }
  }, [isScrolling, whisperItems.length])

  const showWhisper = isScrolling && pulseOn

  const renderForestSlide = (slotIndex: number, isClone: boolean) => (
    <article
      key={isClone ? 'slide-forest-clone' : 'slide-forest'}
      className={`sm-hc-slide sm-hc-slide-forest ${trackIndex === slotIndex ? 'is-active' : ''}`}
      aria-hidden={trackIndex !== slotIndex || isClone}
    >
      <svg
        className="sm-hc-left-doodles"
        viewBox="0 0 500 500"
        fill="none"
        aria-hidden="true"
      >
        <g stroke="rgba(167, 243, 208, 0.14)" strokeWidth="1.7" strokeLinecap="round">
          <circle cx="110" cy="105" r="44" />
          <path d="M110 61V40m-14 10 14 11 14-11" />
          <path d="M310 92c18-32 54-36 74-10 20 26 4 74-34 74-38 0-58-32-40-64Z" />
          <ellipse cx="82" cy="370" rx="34" ry="64" transform="rotate(-16 82 370)" />
          <path d="M68 318c14 22 26 58 30 98M54 352l42-14M60 384l42-14" />
          <path d="M270 390c22-52 62-92 102-100-10 42-48 86-102 100Z" />
        </g>
      </svg>

      <div className="sm-hc-split-grid">
        <div className="sm-hc-copy-col">
          {isClone ? (
            <h2 className="sm-hc-title">
              Your Trusted Source
              <br />
              for <span className="sm-hc-lime">Fresh &amp; Healthy</span>
              <br />
              Foods
            </h2>
          ) : (
            <h1 className="sm-hc-title">
              Your Trusted Source
              <br />
              for <span className="sm-hc-lime">Fresh &amp; Healthy</span>
              <br />
              Foods
            </h1>
          )}
          <p className="sm-hc-desc">
            Experience hassle-free grocery shopping with quick doorstep delivery for all
            your daily essentials.
          </p>
          <div className="sm-hc-actions">
            <button
              type="button"
              className="sm-hc-btn-lime"
              onClick={() => handleShopNow('All')}
            >
              Shop Now
            </button>
            <button
              type="button"
              className="sm-hc-btn-outline-light"
              onClick={() => handleShopNow('Fruits & Vegetables')}
            >
              Explore Offers
            </button>
          </div>
        </div>

        <div className="sm-hc-media-col">
          <img
            src="/images/studio/hero-sub-1-4k.webp"
            alt="Smiling shopper holding fresh vegetables paper grocery bag"
            className="sm-hc-subject-img"
            loading="eager"
            decoding="sync"
            fetchPriority={isClone ? 'auto' : 'high'}
          />
        </div>
      </div>
    </article>
  )

  return (
    <>
      <div className="sm-hero-box-outer">
        <section
          className="sm-hero-carousel"
          aria-roledescription="carousel"
          aria-label="National Supermarket Featured Highlights"
          data-active-slide={activeLogicalSlide}
        >
          <div
            className="sm-hc-track"
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget) {
                snapFromCloneToRealStart()
              }
            }}
            style={{
              transform: `translate3d(-${trackIndex * 100}%, 0, 0)`,
              transition: transitionEnabled ? undefined : 'none',
            }}
          >
            {/* Slot 0: Seamless Clone of Slide 1 (Akka) */}
            {renderForestSlide(0, true)}

            {/* Slot 1 (3rd shown): Vegetables Bag */}
            <article
              className={`sm-hc-slide sm-hc-slide-teal ${trackIndex === 1 ? 'is-active' : ''}`}
              aria-hidden={trackIndex !== 1}
            >
              <div className="sm-hc-split-grid">
                <div className="sm-hc-copy-col">
                  <h2 className="sm-hc-title">
                    Freshness at
                    <br />
                    your doorstep
                  </h2>
                  <p className="sm-hc-desc">
                    From farm to your kitchen, discover the freshest and finest groceries delivered
                    quickly and conveniently.
                  </p>
                  <div className="sm-hc-actions">
                    <button
                      type="button"
                      className="sm-hc-btn-mint-bag"
                      onClick={() => handleShopNow('Fruits & Vegetables')}
                    >
                      <span>Shop Now</span>
                      <span className="sm-hc-bag-circle" aria-hidden="true">
                        <BagIcon size={15} />
                      </span>
                    </button>
                  </div>
                </div>

                <div className="sm-hc-media-col">
                  <img
                    src="/images/studio/hero-sub-3-4k.webp"
                    alt="Fresh fruits and vegetables rising from grocery paper bag"
                    className="sm-hc-subject-img"
                    loading="eager"
                    decoding="async"
                  />
                </div>
              </div>
            </article>

            {/* Slot 2 (2nd shown): Delivery Specialist (Anna) */}
            <article
              className={`sm-hc-slide sm-hc-slide-delivery ${trackIndex === 2 ? 'is-active' : ''}`}
              aria-hidden={trackIndex !== 2}
            >
              <div className="sm-hc-split-grid">
                <div className="sm-hc-copy-col sm-hc-copy-dark">
                  <span className="sm-hc-warm-pill">
                    <span aria-hidden="true">🛒</span> Fast Grocery Delivery Service
                  </span>
                  <h2 className="sm-hc-title sm-hc-title-dark">
                    <span className="sm-hc-emerald">Fresh Groceries,</span>
                    <br />
                    Delivered Fast to
                    <br />
                    Your Door.
                  </h2>
                  <div className="sm-hc-actions">
                    <button
                      type="button"
                      className="sm-hc-btn-amber"
                      onClick={() => handleShopNow('All')}
                    >
                      Shop Now <span aria-hidden="true">&rarr;</span>
                    </button>
                    <button
                      type="button"
                      className="sm-hc-btn-outline-dark"
                      onClick={() => handleShopNow('All')}
                    >
                      View All Products <span aria-hidden="true">&rarr;</span>
                    </button>
                  </div>

                  <div className="sm-hc-trust-row">
                    <div className="sm-hc-trust-item">
                      <span className="sm-hc-trust-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M3 7h11v8H3V7Zm11 3h3.6l2.4 2.8V15h-6v-5Z"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinejoin="round"
                          />
                          <circle cx="7" cy="17" r="2" stroke="currentColor" strokeWidth="1.8" />
                          <circle cx="17" cy="17" r="2" stroke="currentColor" strokeWidth="1.8" />
                        </svg>
                      </span>
                      <div>
                        <strong>Fastest Service</strong>
                        <span>Free home delivery</span>
                      </div>
                    </div>

                    <div className="sm-hc-trust-item">
                      <span className="sm-hc-trust-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                          <circle
                            cx="12"
                            cy="12"
                            r="8.5"
                            stroke="currentColor"
                            strokeWidth="1.9"
                          />
                          <path
                            d="m8.8 12.2 2.2 2.2 4.4-4.5"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                      <div>
                        <strong>100% Fresh &amp; Pure</strong>
                        <span>Maintains top quality</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="sm-hc-media-col">
                  <img
                    src="/images/studio/hero-sub-2-4k.webp"
                    alt="Delivery specialist holding fresh groceries box"
                    className="sm-hc-subject-img"
                    loading="eager"
                    decoding="async"
                  />
                </div>
              </div>
            </article>

            {/* Slot 3 (1st shown): Shopper (Akka) */}
            {renderForestSlide(3, false)}
          </div>
        </section>
      </div>

      {/* Weightless Scroll-Only Intermittent Whisper Micro-Line */}
      <div
        className={`sm-scroll-whisper ${showWhisper ? 'is-visible' : ''}`}
        aria-live="off"
        aria-hidden={!showWhisper}
      >
        <span className="sm-scroll-whisper-dot" aria-hidden="true" />
        <span className="sm-scroll-whisper-text">{whisperItems[whisperIdx]}</span>
      </div>
    </>
  )
}
