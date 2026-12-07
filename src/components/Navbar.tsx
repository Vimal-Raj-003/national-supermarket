import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  BagIcon,
  CloseIcon,
  MapPinIcon,
  NangaiLogoMark,
  PhoneCallIcon,
  SunMoonIcon,
} from './Icons'
import { EmergencySosModal } from './EmergencySosModal'
import { useStore } from '../context/StoreContext'
import { formatPhoneTelHref, STORE_DEPARTMENT_SECTIONS } from '../lib/siteConfig'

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
  } = useStore()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [sosOpen, setSosOpen] = useState(false)
  const accountDropdownRef = useRef<HTMLDivElement | null>(null)
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const activeSection = location.pathname === '/' ? searchParams.get('section') || 'All' : ''
  const telHref = formatPhoneTelHref(siteConfig.phoneDisplay)
  const callText = siteConfig.showPhoneInTopRibbon
    ? siteConfig.phoneDisplay
    : siteConfig.ribbonCallLabel || 'Call Now'
  const firstWordBrand = (siteConfig.pharmacyNameEn || 'Nangai').trim().split(/\s+/)[0]

  useEffect(() => {
    setMobileMenuOpen(false)
    setAccountMenuOpen(false)
  }, [location.pathname, location.search, location.hash])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false)
        setAccountMenuOpen(false)
      }
    }
    const onDocClick = (e: MouseEvent) => {
      if (
        accountDropdownRef.current &&
        !accountDropdownRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onDocClick)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onDocClick)
    }
  }, [])

  return (
    <header className="site-header">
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
        <Link to="/" className="brand-mark nangai-brand-lockup">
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
          {siteConfig.showAdminNavLink && (
            <Link to="/super-admin" className="nav-link nav-link-subtle">
              Admin
            </Link>
          )}
        </nav>

        <div className="header-controls">
          <button
            type="button"
            className="btn-sos-header"
            onClick={() => setSosOpen(true)}
            title="15-Min Express Grocery Delivery"
          >
            <span className="sos-dot" aria-hidden="true" />
            Express 15m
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

      {siteConfig.showDepartmentBar !== false && (
        <div className="dept-category-strip">
          <nav className="container dept-category-inner" aria-label="Shop by supermarket aisle">
            <Link
              to="/"
              className={`dept-cat-link ${activeSection === 'All' ? 'active' : ''}`}
            >
              All Aisles
            </Link>
            {STORE_DEPARTMENT_SECTIONS.map((sec) => (
              <Link
                key={sec.key}
                to={`/?section=${encodeURIComponent(sec.key)}`}
                className={`dept-cat-link ${activeSection === sec.key ? 'active' : ''}`}
              >
                {sec.navLabel}
              </Link>
            ))}
          </nav>
        </div>
      )}

      {mobileMenuOpen && (
        <nav id="mobile-nav-panel" className="mobile-nav-panel" aria-label="Mobile navigation">
          <Link to="/" className="mobile-nav-item">
            All {firstWordBrand} Products
          </Link>
          {STORE_DEPARTMENT_SECTIONS.map((sec) => (
            <Link
              key={sec.key}
              to={`/?section=${encodeURIComponent(sec.key)}`}
              className="mobile-nav-item"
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
          {siteConfig.showAdminNavLink && (
            <Link to="/super-admin" className="mobile-nav-item">
              Admin
            </Link>
          )}
        </nav>
      )}

      <EmergencySosModal open={sosOpen} onClose={() => setSosOpen(false)} />
    </header>
  )
}
