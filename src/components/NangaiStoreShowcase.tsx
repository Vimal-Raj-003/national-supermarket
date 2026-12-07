import React, { useEffect, useState } from 'react'
import {
  CheckShieldIcon,
  ChevronIcon,
  MapPinIcon,
  NangaiLogoMark,
  PhoneCallIcon,
} from './Icons'
import { useStore } from '../context/StoreContext'
import { DEFAULT_GALLERY_SLIDES, formatPhoneTelHref, formatWhatsAppHref } from '../lib/siteConfig'

function StarSvg() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="#F59E0B" aria-hidden="true">
      <path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5-4.8-4.6 6.6-.9L12 2.5Z" />
    </svg>
  )
}

export function NangaiStoreShowcase() {
  const { siteConfig } = useStore()
  const slides =
    Array.isArray(siteConfig.gallerySlides) && siteConfig.gallerySlides.length > 0
      ? siteConfig.gallerySlides
      : DEFAULT_GALLERY_SLIDES
  const total = slides.length
  const [activeIndex, setActiveIndex] = useState<number>(0)

  const safeIdx = total > 0 ? activeIndex % total : 0
  const telHref = formatPhoneTelHref(siteConfig.phoneDisplay)
  const waHref = formatWhatsAppHref(siteConfig.whatsappNumber, siteConfig.pharmacyNameEn)

  useEffect(() => {
    const ms = Number(siteConfig.showcaseAutoSlideMs || 0)
    if (total <= 1 || ms <= 0) return
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total)
    }, Math.max(800, ms))
    return () => window.clearInterval(timer)
  }, [total, siteConfig.showcaseAutoSlideMs])

  const prevIdx = (safeIdx - 1 + total) % total
  const nextIdx = (safeIdx + 1) % total

  return (
    <section
      id="store-gallery"
      className="nangai-showcase-section"
      aria-labelledby="store-visit-heading"
    >
      <div className="container">
        <div className="panoramic-gallery-stage footer-showcase-stage">
          {total > 1 && (
            <button
              type="button"
              className="hero-Floating-nav nav-prev"
              onClick={() => setActiveIndex((prev) => (prev - 1 + total) % total)}
              aria-label="Previous showcase visual"
            >
              <ChevronIcon dir="left" size={20} />
            </button>
          )}

          <div className="panoramic-triptych">
            {slides.map((slide, idx) => {
              let slotClass = 'slot-hidden'
              if (idx === safeIdx) slotClass = 'slot-center'
              else if (total > 1 && idx === prevIdx) slotClass = 'slot-left'
              else if (total > 2 && idx === nextIdx) slotClass = 'slot-right'

              return (
                <figure
                  key={slide.id}
                  className={`panoramic-frame ${slotClass}`}
                  onClick={() => setActiveIndex(idx)}
                >
                  <img
                    src={slide.src}
                    alt={slide.title}
                    style={{ objectPosition: slide.focusPos || 'center center' }}
                    loading="lazy"
                  />
                </figure>
              )
            })}
          </div>

          {total > 1 && (
            <button
              type="button"
              className="hero-Floating-nav nav-next"
              onClick={() => setActiveIndex((prev) => (prev + 1) % total)}
              aria-label="Next showcase visual"
            >
              <ChevronIcon dir="right" size={20} />
            </button>
          )}
        </div>

        {total > 1 && (
          <div
            className="hero-motion-dots showcase-dots"
            role="tablist"
            aria-label="Showcase slides"
          >
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === safeIdx}
                aria-label={`Slide ${idx + 1} of ${total}`}
                className={`motion-dot ${idx === safeIdx ? 'active' : ''}`}
                onClick={() => setActiveIndex(idx)}
              />
            ))}
          </div>
        )}

        <div className="nangai-visit-strip-card">
          <div className="visit-strip-main">
            <div className="visit-brand-row">
              {siteConfig.customLogoUrl ? (
                <img
                  src={siteConfig.customLogoUrl}
                  alt={siteConfig.pharmacyNameEn}
                  className="custom-brand-logo-img"
                  style={{ width: 42, height: 42 }}
                />
              ) : (
                <NangaiLogoMark size={42} />
              )}
              <div>
                <h2 id="store-visit-heading">
                  {siteConfig.pharmacyNameEn}
                  {siteConfig.pharmacyNameTa ? ` (${siteConfig.pharmacyNameTa})` : ''}
                </h2>
                <p className="visit-tagline">
                  {[siteConfig.addressFull, siteConfig.storeHours].filter(Boolean).join(' • ')}
                </p>
              </div>
            </div>

            <div className="rating-inline-row">
              {siteConfig.showGoogleRating && (
                <>
                  <StarSvg />
                  <strong>
                    {siteConfig.googleRating} Google Rating ({siteConfig.googleReviewCount} Reviews)
                  </strong>
                  <span>•</span>
                </>
              )}
              {siteConfig.gstin && <span>GSTIN: {siteConfig.gstin} •</span>}
              <span>{siteConfig.ribbonBadgeText || 'Home Delivery & Store Pickup'}</span>
            </div>
          </div>

          <div className="button-pair">
            <a href={telHref} className="btn btn-primary">
              <PhoneCallIcon size={16} />
              Call {siteConfig.phoneDisplay}
            </a>
            {siteConfig.whatsappNumber && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline"
              >
                WhatsApp Order
              </a>
            )}
            {siteConfig.mapsUrl && (
              <a
                href={siteConfig.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline"
              >
                <MapPinIcon size={16} />
                Directions
              </a>
            )}
          </div>
        </div>

        <div className="nangai-trust-strip">
          <span>
            <CheckShieldIcon size={16} /> FSSAI Certified Supermarket
            {siteConfig.gstin ? ` (${siteConfig.gstin})` : ''}
          </span>
          <span>•</span>
          <span>{siteConfig.drugLicenseNo || 'Farm-Fresh Quality Checked Daily'}</span>
          <span>•</span>
          <span>Express Home Delivery &amp; 15-Min Counter Pickup</span>
        </div>
      </div>
    </section>
  )
}
