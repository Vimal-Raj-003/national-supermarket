import React, { useEffect, useState } from 'react'
import { CloseIcon, PhoneCallIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest } from '../lib/api'
import { formatPhoneTelHref } from '../lib/siteConfig'
import type { SosRequestEntry } from '../types'

interface EmergencySosModalProps {
  open: boolean
  onClose: () => void
}

const EMERGENCY_TYPES = [
  { key: 'MORNING_MILK_BREAKFAST', label: 'காலை பால் / பிரெட் / மாவு (Morning Milk & Breakfast)' },
  { key: 'URGENT_COOKING', label: 'அவசர சமையல் பொருட்கள் (Urgent Oil / Masala / Veg)' },
  { key: 'GUEST_SNACKS', label: 'விருந்தினர் ஸ்நாக்ஸ் / காபி (Sudden Guests & Beverages)' },
  { key: 'BABY_HOUSEHOLD', label: 'குழந்தை / வீட்டு அத்தியாவசியம் (Diapers / Household)' },
]

export function EmergencySosModal({ open, onClose }: EmergencySosModalProps) {
  const { customer, siteConfig, notify } = useStore()
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [address, setAddress] = useState('')
  const [pincode, setPincode] = useState('602024')
  const [emergencyType, setEmergencyType] = useState(EMERGENCY_TYPES[0].key)
  const [medicinesNeeded, setMedicinesNeeded] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [createdSos, setCreatedSos] = useState<SosRequestEntry | null>(null)

  useEffect(() => {
    if (customer) {
      setCustomerName((prev) => prev || customer.name || '')
      setCustomerPhone((prev) => prev || customer.phone || '')
      setAddress((prev) => prev || customer.addressLine || '')
      setPincode((prev) => prev || customer.pincode || '602024')
    }
  }, [customer])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await apiRequest<{ sos: SosRequestEntry }>('/api/sos', {
        method: 'POST',
        body: {
          customerName,
          customerPhone,
          address,
          pincode,
          emergencyType,
          medicinesNeeded,
        },
      })
      setCreatedSos(res.sos)
      notify(`Express Dispatch ${res.sos.sosNumber} alerted Store Desk!`, 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send SOS alert.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-card sos-modal-card"
        style={{ maxWidth: 520 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-bar">
          <div>
            <span className="sos-live-pill">15-MIN EXPRESS DELIVERY</span>
            <h2 id="sos-modal-title" style={{ margin: '4px 0 0', fontSize: '1.08rem' }}>
              அவசர மளிகை டெலிவரி (15-Min Express Grocery Dispatch)
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close SOS modal"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {createdSos ? (
          <div className="sos-confirmed-box">
            <strong>Express Request Sent: {createdSos.sosNumber}</strong>
            <p className="muted-copy" style={{ margin: '6px 0 12px' }}>
              நங்கை சூப்பர் மார்க்கெட் அட்மின் திரையில் உடனடி தகவல் சென்றுவிட்டது. எங்கள் டெலிவரி குழு இப்போதே பொருட்களை பேக் செய்கிறது.
            </p>
            <div className="button-pair">
              <a
                href={formatPhoneTelHref(siteConfig.phoneDisplay)}
                className="btn btn-primary btn-sm"
              >
                <PhoneCallIcon size={13} /> Call {siteConfig.phoneDisplay}
              </a>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setCreatedSos(null)
                  onClose()
                }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="stacked-form" style={{ marginTop: 8 }}>
            {error && <div className="alert-banner alert-error">{error}</div>}

            <div className="form-field">
              <label htmlFor="sos-type">Express Category *</label>
              <select
                id="sos-type"
                value={emergencyType}
                onChange={(e) => setEmergencyType(e.target.value)}
              >
                {EMERGENCY_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-grid-two">
              <div className="form-field">
                <label htmlFor="sos-name">Customer Name *</label>
                <input
                  id="sos-name"
                  type="text"
                  required
                  placeholder="Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="sos-phone">10-Digit Mobile *</label>
                <input
                  id="sos-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="Mobile number"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="sos-meds">Urgent Grocery Items Needed</label>
              <input
                id="sos-meds"
                type="text"
                placeholder="e.g. Aavin Milk 2 packs, Curd, Tomatoes 1kg, Gold Winner Oil..."
                value={medicinesNeeded}
                onChange={(e) => setMedicinesNeeded(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="sos-addr">Delivery Address &amp; Landmark (Local Delivery Belt) *</label>
              <input
                id="sos-addr"
                type="text"
                required
                placeholder="Door no., street, near railway station..."
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-sos-submit btn-block" disabled={submitting}>
              {submitting ? 'Sending Express Request...' : 'Request 15-Min Express Delivery'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
