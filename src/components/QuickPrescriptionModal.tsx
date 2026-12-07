import React, { useEffect, useState } from 'react'
import { CheckShieldIcon, CloseIcon, UploadTrayIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest, getCustomerToken } from '../lib/api'
import { NANGAI_BRAND } from '../lib/storeInfo'
import type { PrescriptionEntry } from '../types'

interface QuickPrescriptionModalProps {
  open: boolean
  onClose: () => void
}

export function QuickPrescriptionModal({ open, onClose }: QuickPrescriptionModalProps) {
  const { customer, notify } = useStore()

  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<'HOME_DELIVERY' | 'STORE_PICKUP'>(
    'HOME_DELIVERY',
  )
  const [shippingPincode, setShippingPincode] = useState('602024')
  const [shippingAddress, setShippingAddress] = useState('')
  const [patientNotes, setPatientNotes] = useState('')
  const [rxFile, setRxFile] = useState<File | null>(null)
  const [pinStatus, setPinStatus] = useState<string>(
    'Free Home Delivery to your area in 25 - 40 mins.',
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submittedRx, setSubmittedRx] = useState<PrescriptionEntry | null>(null)

  useEffect(() => {
    if (customer) {
      setCustomerName((prev) => prev || customer.name || '')
      setCustomerPhone((prev) => prev || customer.phone || '')
      setShippingPincode((prev) => prev || customer.pincode || '602024')
      setShippingAddress((prev) => prev || customer.addressLine || '')
    }
  }, [customer, open])

  useEffect(() => {
    const cleanPin = shippingPincode.replace(/\D/g, '')
    if (cleanPin.length !== 6) {
      setPinStatus('')
      return
    }
    let cancelled = false
    void apiRequest<{ message: string }>(`/api/serviceability?pincode=${cleanPin}`)
      .then((res) => {
        if (!cancelled) setPinStatus(res.message)
      })
      .catch(() => {
        if (!cancelled) setPinStatus('')
      })
    return () => {
      cancelled = true
    }
  }, [shippingPincode])

  if (!open) return null

  const resetAndClose = () => {
    setSubmittedRx(null)
    setRxFile(null)
    setError('')
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!rxFile) {
      setError('Attach a clear photo (JPG/PNG) or PDF of your handwritten grocery list.')
      return
    }

    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('prescription', rxFile)
      fd.append('customerName', customerName.trim())
      fd.append('customerPhone', customerPhone.trim())
      fd.append('customerEmail', customer?.email || '')
      fd.append('deliveryMode', deliveryMode)
      fd.append('shippingPincode', shippingPincode.trim())
      fd.append(
        'shippingAddress',
        deliveryMode === 'STORE_PICKUP'
          ? 'Store Pickup - National Supermarket'
          : shippingAddress.trim(),
      )
      fd.append('patientNotes', patientNotes.trim())

      const res = await apiRequest<{ prescription: PrescriptionEntry }>(
        '/api/prescriptions/quick-order',
        {
          method: 'POST',
          body: fd,
          token: getCustomerToken(),
          isFormData: true,
        },
      )

      setSubmittedRx(res.prescription)
      notify(`Grocery List ${res.prescription.rxNumber} sent to Store Desk!`, 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload prescription.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-rx-modal-title"
      onClick={resetAndClose}
    >
      <div className="modal-card modal-rx-upload" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header-bar">
          <div>
            <span className="clinical-tag tag-teal">Quick Slip Order</span>
            <h2 id="quick-rx-modal-title" style={{ margin: '4px 0 0', fontSize: 18 }}>
              Order with Handwritten Grocery List
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={resetAndClose}
            aria-label="Close prescription upload"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {submittedRx ? (
          <div className="rx-success-view">
            <div className="payment-success-badge">
              <CheckShieldIcon size={18} />
              <span>Grocery List Received by Store Desk</span>
            </div>
            <p className="muted-copy">
              Our Packing Desk at <strong>{NANGAI_BRAND.nameEn}</strong> will pack your list and
              call/WhatsApp you with the bill &amp; dispatch time.
            </p>
            <div className="receipt-meta-grid">
              <div>
                <span>Slip Reference</span>
                <strong className="mono-sku">{submittedRx.rxNumber}</strong>
              </div>
              <div>
                <span>Fulfillment</span>
                <strong>
                  {submittedRx.deliveryMode === 'STORE_PICKUP'
                    ? 'Store Pickup (15 mins)'
                    : `Home Delivery (${submittedRx.shippingPincode})`}
                </strong>
              </div>
            </div>
            <div className="button-pair">
              <a
                href={`https://wa.me/919943200746?text=${encodeURIComponent(`Hello National Supermarket, I uploaded grocery list ${submittedRx.rxNumber} for ${submittedRx.customerName}.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
              >
                Notify on WhatsApp
              </a>
              <button type="button" className="btn btn-outline" onClick={resetAndClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="stacked-form">
            <p className="muted-copy" style={{ marginTop: -4 }}>
              Upload a photo or PDF of your monthly grocery list. No need to search each item manually.
            </p>

            {error && (
              <div className="alert-banner alert-error" role="alert">
                <span>{error}</span>
              </div>
            )}

            <div className="rx-drop-box">
              <label htmlFor="quick-rx-file-input" className="btn btn-primary btn-sm">
                <UploadTrayIcon size={15} />
                {rxFile ? 'Change File' : 'Choose Grocery List (JPG / PNG / PDF)'}
              </label>
              <input
                id="quick-rx-file-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                className="sr-only-input"
                onChange={(e) => setRxFile(e.target.files?.[0] || null)}
              />
              <span className="muted-inline">
                {rxFile ? `${rxFile.name} (${Math.ceil(rxFile.size / 1024)} KB)` : 'Max 10 MB'}
              </span>
            </div>

            <div className="delivery-mode-switch" role="radiogroup" aria-label="Delivery mode">
              <button
                type="button"
                className={`mode-switch-btn ${deliveryMode === 'HOME_DELIVERY' ? 'active' : ''}`}
                onClick={() => setDeliveryMode('HOME_DELIVERY')}
              >
                <strong>Free Home Delivery</strong>
                <span>30-60 mins local</span>
              </button>
              <button
                type="button"
                className={`mode-switch-btn ${deliveryMode === 'STORE_PICKUP' ? 'active' : ''}`}
                onClick={() => setDeliveryMode('STORE_PICKUP')}
              >
                <strong>Store Pickup</strong>
                <span>Ready in 15 mins</span>
              </button>
            </div>

            <div className="form-grid-two">
              <div className="form-field">
                <label htmlFor="rx-cust-name">Customer Name *</label>
                <input
                  id="rx-cust-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Full name"
                />
              </div>
              <div className="form-field">
                <label htmlFor="rx-cust-phone">Mobile Number *</label>
                <input
                  id="rx-cust-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit mobile"
                />
              </div>
            </div>

            {deliveryMode === 'HOME_DELIVERY' && (
              <div className="form-grid-two">
                <div className="form-field">
                  <label htmlFor="rx-pin">PIN Code *</label>
                  <input
                    id="rx-pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={shippingPincode}
                    onChange={(e) => setShippingPincode(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="rx-addr">Door No. &amp; Street *</label>
                  <input
                    id="rx-addr"
                    type="text"
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Door No., Street, Area"
                  />
                </div>
              </div>
            )}

            {pinStatus && deliveryMode === 'HOME_DELIVERY' && (
              <div className="pin-service-note">{pinStatus}</div>
            )}

            <div className="form-field">
              <label htmlFor="rx-notes">Medicine Days / Notes (Optional)</label>
              <input
                id="rx-notes"
                type="text"
                value={patientNotes}
                onChange={(e) => setPatientNotes(e.target.value)}
                placeholder="e.g., Give 15 days strip or call before packing"
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={resetAndClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Uploading...' : 'Submit Prescription'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
