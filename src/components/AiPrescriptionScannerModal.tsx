import React, { useState } from 'react'
import { CloseIcon, UploadTrayIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees } from '../lib/api'
import type { AiScanPrescriptionResponse, ScannedRxMatch } from '../types'

interface AiPrescriptionScannerModalProps {
  open: boolean
  onClose: () => void
}

interface SampleSlipSpec {
  id: string
  label: string
  doctorLine: string
  clinicLine: string
  rxLines: string[]
}

const SAMPLE_DOCTOR_SLIPS: SampleSlipSpec[] = [
  {
    id: 'monthly-ration',
    label: 'Sample 1: Monthly Rice & Dal List',
    doctorLine: 'Family Monthly Grocery List',
    clinicLine: 'National Supermarket — Kitchen Staples Slip',
    rxLines: [
      '1. India Gate Ponni Boiled Rice   5 kg Bag x 1',
      '2. Tata Sampann Toor Dal          1 kg Pack x 2',
      '3. Gold Winner Sunflower Oil      1 Litre x 2',
    ],
  },
  {
    id: 'breakfast-dairy',
    label: 'Sample 2: Morning Dairy & Breakfast',
    doctorLine: 'Morning Kitchen Checklist',
    clinicLine: 'Fresh Daily Delivery Slip',
    rxLines: [
      '1. Aavin Green Magic Milk         500 ml x 2',
      '2. iD Fresh Idly Dosa Batter      1 kg x 1',
      '3. Modern Whole Wheat Bread       400 g x 1',
    ],
  },
  {
    id: 'masala-snacks',
    label: 'Sample 3: Masala, Tea & Cleaning',
    doctorLine: 'Weekend Top-Up Slip',
    clinicLine: 'Home & Pantry Refill',
    rxLines: [
      '1. Aachi Sambar Powder            200 g x 1',
      '2. 3 Roses Natural Care Tea       500 g x 1',
      '3. Surf Excel Matic Liquid        2 Litre x 1',
    ],
  },
]

async function buildSamplePrescriptionFile(spec: SampleSlipSpec): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = 740
  canvas.height = 440
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#fffef9'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#1e3a8a'
  ctx.lineWidth = 3
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28)

  ctx.fillStyle = '#1e3a8a'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText(spec.doctorLine, 36, 58)

  ctx.fillStyle = '#475569'
  ctx.font = '16px sans-serif'
  ctx.fillText(spec.clinicLine, 36, 86)

  ctx.beginPath()
  ctx.moveTo(30, 104)
  ctx.lineTo(canvas.width - 30, 104)
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 1.5
  ctx.stroke()

  ctx.fillStyle = '#15803d'
  ctx.font = 'bold 28px serif'
  ctx.fillText('LIST', 36, 148)

  ctx.font = 'bold 22px monospace'
  let y = 194
  for (const line of spec.rxLines) {
    ctx.fillText(line, 48, y)
    y += 52
  }

  ctx.fillStyle = '#334155'
  ctx.font = '15px sans-serif'
  ctx.fillText('National Supermarket • Snap handwritten list to auto-fill basket', 36, 395)

  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b || new Blob()), 'image/png'),
  )
  return new File([blob], `rx-${spec.id}.png`, { type: 'image/png' })
}

export function AiPrescriptionScannerModal({ open, onClose }: AiPrescriptionScannerModalProps) {
  const { addToCart, openCart, setAttachedPrescription, notify } = useStore()
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [scanResult, setScanResult] = useState<AiScanPrescriptionResponse | null>(null)
  const [items, setItems] = useState<ScannedRxMatch[]>([])
  const [uploadedName, setUploadedName] = useState('')

  if (!open) return null

  const runPrescriptionScan = async (file: File, manualHint = '') => {
    setScanning(true)
    setError('')
    setUploadedName(file.name)
    try {
      const fd = new FormData()
      fd.append('prescription', file)
      if (manualHint) fd.append('manualHint', manualHint)

      const res = await apiRequest<AiScanPrescriptionResponse>('/api/ai/scan-prescription', {
        method: 'POST',
        body: fd,
        isFormData: true,
      })
      setScanResult(res)
      setItems(res.matchedItems || [])
      if ((res.matchedItems || []).length === 0) {
        setError('Grocery slip uploaded, but no exact stock match was detected automatically. Try a clearer photo.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan grocery list image.')
    } finally {
      setScanning(false)
    }
  }

  const handleSampleClick = async (spec: SampleSlipSpec) => {
    const file = await buildSamplePrescriptionFile(spec)
    await runPrescriptionScan(file, `${spec.doctorLine}\n${spec.rxLines.join('\n')}`)
  }

  const updateItemQty = (productId: number, delta: number) => {
    setItems((prev) =>
      prev
        .map((m) =>
          m.product.id === productId
            ? { ...m, quantity: Math.max(0, Math.min(m.product.stock, m.quantity + delta)) }
            : m,
        )
        .filter((m) => m.quantity > 0),
    )
  }

  const totalEstimate = items.reduce((sum, m) => sum + m.product.price * m.quantity, 0)

  const handleAddAllToCart = () => {
    if (!scanResult || items.length === 0) return
    setAttachedPrescription({
      fileUrl: scanResult.fileUrl,
      fileName: uploadedName || 'Scanned-Prescription.png',
    })
    for (const m of items) {
      addToCart(m.product, m.quantity, null)
    }
    notify(`AI Scanner added ${items.length} grocery item(s) to your basket!`, 'success')
    onClose()
    openCart()
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-rx-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 640 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-bar">
          <div>
            <span className="clinical-tag tag-teal">AI OCR AUTO-BASKET</span>
            <h2 id="ai-rx-modal-title" style={{ margin: '4px 0 0', fontSize: '1.08rem' }}>
              AI மளிகை சீட்டு ஸ்கேனர் (Grocery List to Basket)
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close AI scanner"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="ai-rx-upload-zone">
          <label htmlFor="ai-rx-file-input" className="btn btn-primary btn-sm">
            <UploadTrayIcon size={14} />
            {scanning ? 'AI Reading Grocery List...' : 'Upload Grocery List Photo (JPG / PNG)'}
          </label>
          <input
            id="ai-rx-file-input"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="sr-only-input"
            disabled={scanning}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void runPrescriptionScan(f)
            }}
          />
          <span className="muted-inline">or test instantly with a sample grocery slip:</span>
        </div>

        <div className="ai-sample-slips-row">
          {SAMPLE_DOCTOR_SLIPS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              className="btn btn-outline btn-sm"
              disabled={scanning}
              onClick={() => void handleSampleClick(sp)}
            >
              {sp.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="alert-banner alert-error" style={{ marginTop: 10 }}>
            {error}
          </div>
        )}

        {scanResult && (
          <div className="ai-rx-results-box">
            <div className="ai-rx-detected-bar">
              {scanResult.fileUrl && !scanResult.fileUrl.endsWith('.pdf') && (
                <img src={scanResult.fileUrl} alt="Scanned Rx" className="rx-mini-thumb" />
              )}
              <div>
                <strong>Grocery List Scan Complete</strong>
                <span className="muted-copy" style={{ display: 'block', fontSize: '0.76rem' }}>
                  Engine: {scanResult.engine} • Matched {items.length} in-stock grocery item(s)
                </span>
              </div>
            </div>

            {items.length > 0 && (
              <>
                <div className="ai-rx-matched-list">
                  {items.map((m) => (
                    <div key={m.product.id} className="ai-rx-match-row">
                      <img
                        src={m.product.imageUrl}
                        alt={m.product.name}
                        className="substitute-thumb"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{m.product.name}</strong>
                        <span className="muted-copy" style={{ display: 'block', fontSize: '0.76rem' }}>
                          {m.dosageHint} • {m.product.packSize}
                        </span>
                      </div>
                      <div className="qty-stepper qty-sm">
                        <button
                          type="button"
                          onClick={() => updateItemQty(m.product.id, -1)}
                          aria-label={`Decrease ${m.product.name}`}
                        >
                          -
                        </button>
                        <span>{m.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateItemQty(m.product.id, 1)}
                          aria-label={`Increase ${m.product.name}`}
                        >
                          +
                        </button>
                      </div>
                      <strong>{formatRupees(m.product.price * m.quantity)}</strong>
                    </div>
                  ))}
                </div>

                <div className="ai-rx-total-footer">
                  <div>
                    <span className="muted-copy">Estimated Bill Total</span>
                    <strong style={{ display: 'block', fontSize: '1.12rem' }}>
                      {formatRupees(totalEstimate)}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleAddAllToCart}
                  >
                    Add All to Basket ({formatRupees(totalEstimate)})
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
