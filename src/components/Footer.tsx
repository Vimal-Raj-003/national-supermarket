import React from 'react'
import { Link } from 'react-router-dom'
import { CheckShieldIcon, MapPinIcon, NangaiLogoMark, PhoneCallIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { formatPhoneTelHref } from '../lib/siteConfig'

export function Footer() {
  const { siteConfig } = useStore()
  const telHref = formatPhoneTelHref(siteConfig.phoneDisplay)

  return (
    <footer className="site-footer">
      <div className="container footer-nangai-grid">
        <div className="footer-col-brand">
          <Link to="/" className="brand-mark nangai-brand-lockup">
            <span className="nangai-logo-badge">
              {siteConfig.customLogoUrl ? (
                <img
                  src={siteConfig.customLogoUrl}
                  alt={siteConfig.pharmacyNameEn}
                  className="custom-brand-logo-img"
                />
              ) : (
                <NangaiLogoMark size={36} />
              )}
            </span>
            <span className="nangai-brand-titles">
              <strong className="nangai-en-title">{siteConfig.pharmacyNameEn}</strong>
              {siteConfig.pharmacyNameTa && (
                <span className="nangai-ta-sub">{siteConfig.pharmacyNameTa}</span>
              )}
            </span>
          </Link>
          {siteConfig.tagline && (
            <p className="footer-tagline">&ldquo;{siteConfig.tagline}&rdquo;</p>
          )}
          <div className="footer-assurance-line">
            <CheckShieldIcon size={15} />
            <span>
              {siteConfig.gstin ? `GSTIN: ${siteConfig.gstin} • ` : ''}Farm-Fresh Groceries &amp;
              FSSAI Verified Mart
            </span>
          </div>
        </div>

        <div className="footer-col-contact">
          <strong>Store &amp; Delivery Desk</strong>
          {siteConfig.addressFull && (
            <p className="footer-addr-line">
              <MapPinIcon size={15} />
              <span>{siteConfig.addressFull}</span>
            </p>
          )}
          <p className="footer-addr-line">
            <PhoneCallIcon size={15} />
            <a href={telHref}>
              <strong>{siteConfig.phoneDisplay}</strong>
            </a>
            {siteConfig.storeHours && <span>• {siteConfig.storeHours}</span>}
          </p>
        </div>

        <nav className="footer-inline-links" aria-label="Footer navigation">
          <a href="/#dispensary">Groceries</a>
          {siteConfig.showDoctorsModule && <Link to="/doctors">Bulk &amp; Packs</Link>}
          {siteConfig.showStoreGalleryNav && siteConfig.showStoreShowcase && (
            <a href="/#store-gallery">Store Photos</a>
          )}
          <Link to="/login">Sign In</Link>
          <Link to="/orders">My Orders</Link>
          {siteConfig.showAdminNavLink && <Link to="/super-admin">Super Admin</Link>}
        </nav>
      </div>

      <div className="container footer-credit-bar">
        <span>
          &copy; {new Date().getFullYear()} {siteConfig.pharmacyNameEn}
          {siteConfig.pharmacyNameTa ? ` (${siteConfig.pharmacyNameTa})` : ''}
        </span>
        {siteConfig.footerCredit && (
          <span className="agency-signature">{siteConfig.footerCredit}</span>
        )}
      </div>
    </footer>
  )
}
