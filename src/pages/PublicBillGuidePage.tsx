import React, { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { StoreBillReceipt } from '../components/StoreBillReceipt'
import { apiRequest } from '../lib/api'
import {
  buildTamilPillVoiceText,
  buildWhatsAppBillShareUrl,
  speakTamilText,
} from '../lib/drugSafetyEngine'
import { DEFAULT_SITE_CONFIG } from '../lib/siteConfig'
import type { DoseScheduleEntry, Order, OrderItem, SiteConfig } from '../types'

interface EnrichedItemGuide extends OrderItem {
  genericName?: string
  usageNotes?: string
  category?: string
  dosageForm?: string
}

interface PublicBillPayload {
  order: Order
  itemGuides: EnrichedItemGuide[]
  doseSchedules?: DoseScheduleEntry[]
  billImageUrl: string
  siteConfig: SiteConfig
}

const DELIVERY_STEPS = [
  { key: 'CONFIRMED', labelEn: 'Order Confirmed', labelTa: 'ஆர்டர் உறுதியானது' },
  { key: 'PACKED', labelEn: 'Packed at Shop', labelTa: 'மருந்துகள் தயார்' },
  { key: 'OUT_FOR_DELIVERY', labelEn: 'Out for Delivery', labelTa: 'வழியில் உள்ளது' },
  { key: 'DELIVERED', labelEn: 'Delivered', labelTa: 'வழங்கப்பட்டது' },
]

export function PublicBillGuidePage() {
  const { orderNumber } = useParams<{ orderNumber: string }>()
  const [data, setData] = useState<PublicBillPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeAudioKey, setActiveAudioKey] = useState<string>('')

  const loadBill = useCallback(async () => {
    if (!orderNumber) return
    try {
      const res = await apiRequest<PublicBillPayload>(
        `/api/bills/public/${encodeURIComponent(orderNumber)}`,
      )
      setData(res)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load bill.')
    } finally {
      setLoading(false)
    }
  }, [orderNumber])

  useEffect(() => {
    void loadBill()
    let es: EventSource | null = null
    try {
      es = new EventSource('/api/catalog/events')
      es.onmessage = () => {
        void loadBill()
      }
    } catch {
      // Fallback interval
    }
    const timer = window.setInterval(() => {
      void loadBill()
    }, 10000)
    return () => {
      if (es) es.close()
      window.clearInterval(timer)
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [loadBill])

  if (loading) {
    return (
      <main className="container page-block">
        <div className="empty-panel">
          <h3>Loading Digital Bill & Tamil Pill Guide...</h3>
        </div>
      </main>
    )
  }

  if (error || !data) {
    return (
      <main className="container page-block">
        <div className="empty-panel">
          <h3>Bill Not Found</h3>
          <p>{error || 'Check your bill number and try again.'}</p>
          <Link to="/" className="btn btn-primary btn-sm">
            Back to Pharmacy
          </Link>
        </div>
      </main>
    )
  }

  const { order, itemGuides, doseSchedules = [], billImageUrl, siteConfig = DEFAULT_SITE_CONFIG } = data
  const currentStepIdx = Math.max(
    0,
    DELIVERY_STEPS.findIndex((s) => s.key === order.orderStatus),
  )

  const handlePlayItem = (key: string, text: string) => {
    if (activeAudioKey === key) {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      setActiveAudioKey('')
      return
    }
    setActiveAudioKey(key)
    speakTamilText(text, () => setActiveAudioKey(''))
  }

  const handlePlayAll = () => {
    if (activeAudioKey === 'ALL') {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      setActiveAudioKey('')
      return
    }
    const fullSpeech = [
      `வணக்கம் ${order.customerName}. நங்கை மருந்தக மருந்து வழிகாட்டி.`,
      ...itemGuides.map(
        (it) =>
          buildTamilPillVoiceText(it.productName, it.genericName, it.packSize, it.usageNotes)
            .tamilText,
      ),
    ].join(' ')
    setActiveAudioKey('ALL')
    speakTamilText(fullSpeech, () => setActiveAudioKey(''))
  }

  return (
    <main className="container page-block" style={{ maxWidth: 880 }}>
      <div className="public-bill-hero-card">
        <div className="public-bill-hero-top">
          <div>
            <span className="status-pill status-paid">LIVE DIGITAL BILL & TAMIL AUDIO GUIDE</span>
            <h2 style={{ margin: '6px 0 2px' }}>
              Bill #{order.orderNumber} • {order.customerName}
            </h2>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              {siteConfig.pharmacyNameEn} ({siteConfig.pharmacyNameTa}) • Ph: {siteConfig.phoneDisplay}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={handlePlayAll}>
              {activeAudioKey === 'ALL' ? '⏹ நிறுத்து' : '🔊 அனைத்து மருந்துகளையும் தமிழில் கேட்க'}
            </button>
            <a
              href={buildWhatsAppBillShareUrl(order, siteConfig, billImageUrl)}
              target="_blank"
              rel="noreferrer"
              className="btn btn-outline btn-sm"
            >
              WhatsApp Share
            </a>
          </div>
        </div>

        <div className="live-delivery-stepper" aria-label="Live Delivery Status">
          {DELIVERY_STEPS.map((st, idx) => {
            const done = idx <= currentStepIdx
            return (
              <div key={st.key} className={`delivery-step-node ${done ? 'done' : ''}`}>
                <span className="step-dot">{done ? '✓' : idx + 1}</span>
                <strong>{st.labelTa}</strong>
                <small>{st.labelEn}</small>
              </div>
            )
          })}
        </div>
      </div>

      {doseSchedules.length > 0 && (
        <section className="tamil-pill-guide-card">
          <div className="tamil-pill-guide-head">
            <h3>மாத்திரை நேர அட்டவணை (காலை / மதியம் / இரவு நினைவூட்டி)</h3>
            <span>குறிப்பிட்ட நாட்களுக்கு மட்டும் ஆட்டோ நினைவூட்டல்</span>
          </div>
          <div className="tamil-pill-guide-list">
            {doseSchedules.map((ds) => {
              const slots = [
                ds.morning ? 'காலை (Morning)' : '',
                ds.afternoon ? 'மதியம் (Afternoon)' : '',
                ds.night ? 'இரவு (Night)' : '',
              ]
                .filter(Boolean)
                .join(' • ')
              return (
                <div key={ds.id} className="tamil-pill-guide-row">
                  <div>
                    <strong>{ds.medicineName}</strong>
                    <p className="tamil-guide-line">
                      {slots} • <strong>{ds.durationDays} நாட்கள்</strong> ({ds.startDate} முதல்{' '}
                      {ds.endDate} வரை)
                    </p>
                  </div>
                  <span className="clinical-tag tag-teal">
                    {ds.active ? `${ds.durationDays}-Day Active` : 'Completed'}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="tamil-pill-guide-card">
        <div className="tamil-pill-guide-head">
          <h3>தமிழ் ஆடியோ மருந்து வழிகாட்டி (How to Take Your Medicines)</h3>
          <span>மருந்தின் அருகே உள்ள பட்டனை அழுத்திக் கேட்கவும்</span>
        </div>
        <div className="tamil-pill-guide-list">
          {itemGuides.map((it, idx) => {
            const guide = buildTamilPillVoiceText(
              it.productName,
              it.genericName,
              it.packSize,
              it.usageNotes,
            )
            const key = `item-${it.id || idx}`
            return (
              <div key={key} className="tamil-pill-guide-row">
                <div>
                  <strong>
                    {idx + 1}. {it.productName} <small>({it.packSize} x{it.quantity})</small>
                  </strong>
                  <p className="tamil-guide-line">{guide.tamilText}</p>
                  <small style={{ color: 'var(--text-muted)' }}>{guide.englishHint}</small>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => handlePlayItem(key, guide.tamilText)}
                >
                  {activeAudioKey === key ? '⏹ Stop' : '🔊 தமிழில் கேட்க'}
                </button>
              </div>
            )
          })}
        </div>
      </section>

      <StoreBillReceipt order={order} siteConfig={siteConfig} compactActions autoSaveToServer />
    </main>
  )
}
