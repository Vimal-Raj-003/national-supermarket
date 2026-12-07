import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckShieldIcon, CloseIcon, PhoneCallIcon, SearchIcon } from '../components/Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees } from '../lib/api'
import { formatPhoneTelHref } from '../lib/siteConfig'
import type { DoctorConsultationEntry, DoctorProfile } from '../types'

const BASE_SPECIALTIES = [
  'Monthly Grocery Pack',
  'Wedding & Bulk Orders',
  'Fresh Produce Box',
  'Corporate Pantry',
  'Senior Care Delivery',
  'Gift Hampers',
]

export function DoctorsPage() {
  const { customer, siteConfig, notify } = useStore()
  const [doctors, setDoctors] = useState<DoctorProfile[]>([])
  const [allDoctors, setAllDoctors] = useState<DoctorProfile[]>([])
  const [specialty, setSpecialty] = useState('All')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const telHref = formatPhoneTelHref(siteConfig.phoneDisplay)

  const [selectedDoctor, setSelectedDoctor] = useState<DoctorProfile | null>(null)
  const [patientName, setPatientName] = useState('')
  const [patientPhone, setPatientPhone] = useState('')
  const [patientAge, setPatientAge] = useState('')
  const [consultMode, setConsultMode] = useState<'ONLINE_CALL' | 'CLINIC_VISIT'>('ONLINE_CALL')
  const [preferredSlot, setPreferredSlot] = useState('Morning (10:00 AM - 1:00 PM)')
  const [symptoms, setSymptoms] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [booked, setBooked] = useState<DoctorConsultationEntry | null>(null)

  useEffect(() => {
    if (customer) {
      setPatientName((prev) => prev || customer.name || '')
      setPatientPhone((prev) => prev || customer.phone || '')
    }
  }, [customer])

  useEffect(() => {
    setLoading(true)
    const params = new URLSearchParams()
    if (specialty !== 'All') params.set('specialty', specialty)
    if (query.trim()) params.set('q', query.trim())
    void apiRequest<{ doctors: DoctorProfile[] }>(`/api/doctors?${params.toString()}`)
      .then((res) => {
        setDoctors(res.doctors)
        if (specialty === 'All' && !query.trim()) setAllDoctors(res.doctors)
      })
      .catch(() => setDoctors([]))
      .finally(() => setLoading(false))
  }, [specialty, query, siteConfig])

  const specialtyTabs = useMemo(() => {
    const set = new Set<string>(BASE_SPECIALTIES)
    for (const d of allDoctors) {
      if (d.specialty) set.add(d.specialty)
    }
    return ['All', ...Array.from(set)]
  }, [allDoctors])

  if (!siteConfig.showDoctorsModule) {
    return (
      <main className="container checkout-main">
        <section className="empty-state-box">
          <h1>Doctor Consultation Desk</h1>
          <p className="muted-copy">
            Online doctor booking is currently paused. Call {siteConfig.phoneDisplay} for direct
            pharmacy assistance.
          </p>
          <div className="button-pair centered-pair">
            <Link to="/" className="btn btn-primary btn-sm">
              Browse Medicines
            </Link>
            <a href={telHref} className="btn btn-outline btn-sm">
              <PhoneCallIcon size={13} /> Call Desk
            </a>
          </div>
        </section>
      </main>
    )
  }

  const handleBookConsult = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedDoctor) return
    setError('')
    setSubmitting(true)
    try {
      const res = await apiRequest<{ consultation: DoctorConsultationEntry }>(
        '/api/consultations',
        {
          method: 'POST',
          body: {
            doctorId: selectedDoctor.id,
            patientName: patientName.trim(),
            patientPhone: patientPhone.trim(),
            patientAge: patientAge.trim(),
            consultMode,
            preferredSlot,
            symptoms: symptoms.trim(),
          },
        },
      )
      setBooked(res.consultation)
      notify(`Consultation ${res.consultation.bookingNumber} booked!`, 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book consultation.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="container checkout-main">
      <div className="doctors-top-bar">
        <div>
          <h1 className="page-main-title">Bulk Orders, Monthly Packs &amp; Store Services</h1>
          <p className="muted-copy">
            Book curated monthly ration combos, wholesale wedding groceries, morning veggie boxes or
            corporate pantry supplies via {siteConfig.pharmacyNameEn}
          </p>
        </div>

        <div className="pure-hero-search-box" style={{ maxWidth: 230 }}>
          <span className="pure-search-icon">
            <SearchIcon size={15} />
          </span>
          <input
            type="search"
            placeholder="Search service or pack..."
            aria-label="Search store services"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="category-pills-scroll" style={{ marginBottom: 16 }}>
        {specialtyTabs.map((sp) => (
          <button
            key={sp}
            type="button"
            className={`cat-pill ${specialty === sp ? 'active' : ''}`}
            onClick={() => setSpecialty(sp)}
          >
            {sp}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="page-loading-shell">
          <div className="spinner" />
        </div>
      ) : (
        <div className="doctors-grid">
          {doctors.map((doc) => (
            <article key={doc.id} className="doctor-card">
              <div className="doctor-card-top">
                <div className="doctor-avatar">{doc.specialty.slice(0, 2).toUpperCase()}</div>
                <div>
                  <span className="clinical-tag tag-teal">{doc.specialty}</span>
                  <h3>{doc.name}</h3>
                  <p className="muted-copy">
                    {doc.qualification} • {doc.experienceYears}+ yrs exp
                  </p>
                </div>
              </div>

              <div className="doctor-meta-list">
                <span>
                  <strong>Mode:</strong> {doc.mode}
                </span>
                <span>
                  <strong>Timings:</strong> {doc.timings}
                </span>
                <span>
                  <strong>Languages:</strong> {doc.languages}
                </span>
              </div>

              <div className="doctor-card-footer">
                <div>
                  <span className="muted-copy">Booking Fee</span>
                  <strong className="doctor-fee">{doc.fee > 0 ? formatRupees(doc.fee) : 'FREE'}</strong>
                </div>
                <div className="button-pair">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setSelectedDoctor(doc)
                      setBooked(null)
                      setError('')
                    }}
                  >
                    Book Service
                  </button>
                  <a href={telHref} className="btn btn-outline btn-sm">
                    <PhoneCallIcon size={13} /> Call Desk
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedDoctor && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="consult-modal-title"
          onClick={() => setSelectedDoctor(null)}
        >
          <div className="modal-card modal-rx-upload" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <div>
                <span className="clinical-tag tag-teal">{selectedDoctor.specialty}</span>
                <h2 id="consult-modal-title" style={{ margin: '4px 0 0', fontSize: 17 }}>
                  {selectedDoctor.name}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setSelectedDoctor(null)}
                aria-label="Close consultation modal"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {booked ? (
              <div className="stacked-form">
                <div className="payment-success-badge">
                  <CheckShieldIcon size={17} />
                  <span>Service Request Confirmed</span>
                </div>
                <div className="receipt-meta-grid">
                  <div>
                    <span>Booking ID</span>
                    <strong className="mono-sku">{booked.bookingNumber}</strong>
                  </div>
                  <div>
                    <span>Preferred Slot</span>
                    <strong>{booked.preferredSlot}</strong>
                  </div>
                </div>
                <p className="muted-copy">
                  Our {siteConfig.pharmacyNameEn} Store Desk will contact {booked.patientName} (
                  {booked.patientPhone}) for your {booked.specialty} order and custom quotation.
                </p>
                <div className="button-pair">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setSelectedDoctor(null)}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleBookConsult} className="stacked-form">
                {error && <div className="alert-banner alert-error">{error}</div>}

                <div className="delivery-mode-switch">
                  <button
                    type="button"
                    className={`mode-switch-btn ${consultMode === 'ONLINE_CALL' ? 'active' : ''}`}
                    onClick={() => setConsultMode('ONLINE_CALL')}
                  >
                    <strong>Home Delivery Quote</strong>
                    <span>Callback on Phone / WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    className={`mode-switch-btn ${consultMode === 'CLINIC_VISIT' ? 'active' : ''}`}
                    onClick={() => setConsultMode('CLINIC_VISIT')}
                  >
                    <strong>In-Store Counter Visit</strong>
                    <span>Inspect bulk samples in person</span>
                  </button>
                </div>

                <div className="form-grid-three">
                  <div className="form-field">
                    <label htmlFor="c-name">Customer Name *</label>
                    <input
                      id="c-name"
                      type="text"
                      required
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="c-phone">Mobile *</label>
                    <input
                      id="c-phone"
                      type="tel"
                      required
                      placeholder="10-digit"
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="c-age">Family / Guests</label>
                    <input
                      id="c-age"
                      type="text"
                      placeholder="e.g., 4 members"
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="c-slot">Preferred Time Slot</label>
                  <select
                    id="c-slot"
                    value={preferredSlot}
                    onChange={(e) => setPreferredSlot(e.target.value)}
                  >
                    <option value="Morning (10:00 AM - 1:00 PM)">
                      Morning (10:00 AM - 1:00 PM)
                    </option>
                    <option value="Afternoon (2:00 PM - 5:00 PM)">
                      Afternoon (2:00 PM - 5:00 PM)
                    </option>
                    <option value="Evening (6:00 PM - 9:00 PM)">
                      Evening (6:00 PM - 9:00 PM)
                    </option>
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="c-sym">Grocery List / Bulk Requirement Details</label>
                  <input
                    id="c-sym"
                    type="text"
                    placeholder="e.g., 25kg Ponni rice, 5L Sunflower oil, Wedding spices..."
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                  />
                </div>

                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setSelectedDoctor(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                    {submitting
                      ? 'Submitting...'
                      : selectedDoctor.fee > 0
                        ? `Confirm Booking (${formatRupees(selectedDoctor.fee)})`
                        : 'Confirm Free Service Request'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
