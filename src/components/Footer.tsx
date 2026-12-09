import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckShieldIcon, CloseIcon, MapPinIcon, NangaiLogoMark, PhoneCallIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { formatPhoneTelHref } from '../lib/siteConfig'

export function Footer() {
  const { siteConfig } = useStore()
  const telHref = formatPhoneTelHref(siteConfig.phoneDisplay)
  const [privacyOpen, setPrivacyOpen] = useState(false)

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

      <div className="container footer-privacy-line">
        <button
          type="button"
          className="footer-privacy-trigger"
          onClick={() => setPrivacyOpen(true)}
        >
          Privacy Policy
        </button>
        <span aria-hidden="true">&bull;</span>
        <span>
          Your contact, delivery address &amp; order details are protected and used strictly for order fulfillment — never shared with third parties.
        </span>
      </div>

      {privacyOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-privacy-title"
          onClick={() => setPrivacyOpen(false)}
        >
          <div
            className="modal-card footer-privacy-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header-bar">
              <div className="button-pair">
                <CheckShieldIcon size={16} />
                <strong id="footer-privacy-title">Privacy Policy</strong>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setPrivacyOpen(false)}
                aria-label="Close privacy policy"
              >
                <CloseIcon size={17} />
              </button>
            </div>
            <div className="footer-privacy-body">
              <p>
                <strong>{siteConfig.pharmacyNameEn}</strong> respects your privacy and collects only
                the essential details needed to pack and deliver your groceries quickly.
              </p>
              <ul>
                <li>
                  <strong>Information Used:</strong> Name, phone number, delivery address, and your
                  cart or saved liked items.
                </li>
                <li>
                  <strong>Secure Payments:</strong> Online transactions are processed securely over
                  encrypted payment gateways without storing card details on our servers.
                </li>
                <li>
                  <strong>No Third-Party Selling:</strong> We never sell or share customer data with
                  external marketers or third parties.
                </li>
                <li>
                  <strong>Support:</strong> For data questions, call{' '}
                  <a href={telHref}>{siteConfig.phoneDisplay}</a>.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </footer>
  )
}
