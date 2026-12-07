import React, { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { formatRupees } from '../lib/api'
import {
  buildTamilPillVoiceText,
  buildWhatsAppBillShareUrl,
  speakTamilText,
} from '../lib/drugSafetyEngine'
import { DEFAULT_SITE_CONFIG } from '../lib/siteConfig'
import type { BillTemplateConfig, Order, SiteConfig } from '../types'

interface StoreBillReceiptProps {
  order: Order
  siteConfig: SiteConfig
  compactActions?: boolean
  autoSaveToServer?: boolean
}

function getEffectiveBillTemplate(siteConfig: SiteConfig): BillTemplateConfig {
  return {
    ...DEFAULT_SITE_CONFIG.billTemplate!,
    ...(siteConfig.billTemplate || {}),
  }
}

function formatBillDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return iso
  }
}

function loadImageOptional(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export async function renderStoreBillToPngDataUrl(
  order: Order,
  siteConfig: SiteConfig,
): Promise<string> {
  const bt = getEffectiveBillTemplate(siteConfig)
  const isThermal = bt.billStyle === 'THERMAL_RECEIPT'
  const scale = 2
  const width = isThermal ? 420 : 720
  const itemRowsCount = Math.max(1, order.items.length)
  const height = (isThermal ? 500 : 515) + itemRowsCount * 36

  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.scale(scale, scale)

  const bgMap = {
    white: '#ffffff',
    ivory: '#fdfbf3',
    pink_memo: '#fff5f7',
  }
  ctx.fillStyle = bgMap[bt.paperTint] || '#ffffff'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = isThermal ? 1 : 2
  ctx.strokeRect(14, 14, width - 28, height - 28)

  const padX = 28
  let y = 38

  ctx.fillStyle = '#0f172a'
  ctx.font = '700 11px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText((bt.headerTitle || 'CASH / GST BILL').toUpperCase(), width / 2, y)
  y += 22

  ctx.fillStyle = '#0f172a'
  ctx.font = isThermal ? '800 18px sans-serif' : '800 22px sans-serif'
  const titleLine = siteConfig.pharmacyNameTa
    ? `${siteConfig.pharmacyNameEn} (${siteConfig.pharmacyNameTa})`
    : siteConfig.pharmacyNameEn
  ctx.fillText(titleLine, width / 2, y)
  y += 18

  ctx.fillStyle = '#334155'
  ctx.font = '500 11px sans-serif'
  const addrShort = (siteConfig.addressFull || siteConfig.addressShort || '').slice(0, 78)
  if (addrShort) {
    ctx.fillText(addrShort, width / 2, y)
    y += 15
  }
  const metaTop = [
    siteConfig.phoneDisplay ? `Ph: ${siteConfig.phoneDisplay}` : '',
    siteConfig.gstin ? `GSTIN: ${siteConfig.gstin}` : '',
    siteConfig.drugLicenseNo ? `DL: ${siteConfig.drugLicenseNo.slice(0, 32)}` : '',
  ]
    .filter(Boolean)
    .join('  |  ')
  ctx.fillText(metaTop, width / 2, y)
  y += 14

  const drawRule = (yPos: number, dashed = false) => {
    ctx.save()
    ctx.beginPath()
    if (dashed) ctx.setLineDash([4, 3])
    ctx.strokeStyle = '#64748b'
    ctx.lineWidth = 1
    ctx.moveTo(14, yPos)
    ctx.lineTo(width - 14, yPos)
    ctx.stroke()
    ctx.restore()
  }

  drawRule(y, isThermal)
  y += 18

  ctx.textAlign = 'left'
  ctx.fillStyle = '#0f172a'
  ctx.font = '700 11.5px sans-serif'
  ctx.fillText(`Bill No: ${order.orderNumber}`, padX, y)
  ctx.textAlign = 'right'
  ctx.font = '600 11px sans-serif'
  ctx.fillText(`Date: ${formatBillDate(order.createdAt)}`, width - padX, y)
  y += 17

  ctx.textAlign = 'left'
  ctx.fillText(
    `Customer: ${order.customerName}${order.customerPhone ? ` (${order.customerPhone})` : ''}`,
    padX,
    y,
  )
  ctx.textAlign = 'right'
  const modeLabel =
    order.orderChannel === 'OFFLINE'
      ? 'Counter Sale'
      : order.deliveryMode === 'STORE_PICKUP'
        ? 'Store Pickup'
        : 'Home Delivery'
  ctx.fillText(`Mode: ${modeLabel}`, width - padX, y)
  y += 14

  if (bt.showDoctorLine && order.doctorName) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#475569'
    ctx.fillText(`Ref. Doctor: Dr. ${order.doctorName.replace(/^Dr\.?\s*/i, '')}`, padX, y + 3)
    y += 14
  }

  drawRule(y, isThermal)
  y += 18

  ctx.fillStyle = '#0f172a'
  ctx.font = '700 11px sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText('#  Item / Particulars', padX, y)
  if (!isThermal && bt.showBatchAndExpiry) {
    ctx.fillText('Batch / Exp', width * 0.52, y)
  }
  ctx.textAlign = 'right'
  ctx.fillText('Qty', width - 145, y)
  ctx.fillText('Rate', width - 85, y)
  ctx.fillText('Amount', width - padX, y)
  y += 9
  drawRule(y, isThermal)
  y += 18

  ctx.font = '500 11.5px sans-serif'
  order.items.forEach((it, idx) => {
    ctx.fillStyle = '#0f172a'
    ctx.textAlign = 'left'
    const itemLabel = `${idx + 1}. ${it.productName}`.slice(0, isThermal ? 26 : 36)
    ctx.fillText(itemLabel, padX, y)

    if (!isThermal && bt.showBatchAndExpiry) {
      ctx.fillStyle = '#475569'
      ctx.font = '500 10px sans-serif'
      const be = `${it.batchNumber || 'NP26'} ${it.expiryDate ? `/ ${it.expiryDate.slice(0, 7)}` : ''}`
      ctx.fillText(be, width * 0.52, y)
    }

    ctx.fillStyle = '#0f172a'
    ctx.font = '600 11px sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(String(it.quantity), width - 145, y)
    ctx.fillText(it.unitPrice.toFixed(2), width - 85, y)
    ctx.fillText(it.lineTotal.toFixed(2), width - padX, y)

    ctx.textAlign = 'left'
    ctx.fillStyle = '#64748b'
    ctx.font = '500 9.5px sans-serif'
    ctx.fillText(
      `    ${it.packSize}${bt.showGstBreakdown ? ` • GST ${it.gstPercent ?? 12}%` : ''}`,
      padX,
      y + 12,
    )
    y += 34
  })

  drawRule(y - 6, isThermal)
  y += 14

  const total = order.totalAmount
  const approxTax = Math.round((total - total / 1.12) * 100) / 100
  const halfTax = Math.round((approxTax / 2) * 100) / 100

  if (bt.showGstBreakdown) {
    ctx.fillStyle = '#475569'
    ctx.font = '500 11px sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText(
      `CGST: Rs.${halfTax.toFixed(2)}  |  SGST: Rs.${halfTax.toFixed(2)}`,
      width - padX,
      y,
    )
    y += 17
  }

  if (order.deliveryFee > 0) {
    ctx.fillStyle = '#334155'
    ctx.textAlign = 'right'
    ctx.fillText(`Delivery: Rs.${order.deliveryFee.toFixed(2)}`, width - padX, y)
    y += 17
  }

  ctx.fillStyle = '#0f172a'
  ctx.font = '800 14px sans-serif'
  ctx.textAlign = 'left'
  const canvasPayStatus =
    order.orderStatus === 'CANCELLED'
      ? 'Status: CANCELLED / REFUNDED'
      : order.paymentStatus === 'COD_PENDING'
        ? 'Payment: CASH ON DELIVERY (Due)'
        : `Status: PAID (${order.paymentMethod || 'CASH / UPI'})`
  ctx.fillText(canvasPayStatus, padX, y + 4)
  ctx.textAlign = 'right'
  ctx.fillText(`TOTAL: Rs. ${total.toFixed(2)}`, width - padX, y + 4)
  y += 22

  drawRule(y, isThermal)
  y += 16

  // QR Code for Tamil Audio Pill Guide & Live Delivery Status
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5175'
  const qrTargetUrl = `${origin}/bill/${order.orderNumber}`
  try {
    const qrUrl = await QRCode.toDataURL(qrTargetUrl, { width: 120, margin: 1 })
    const qrImg = await loadImageOptional(qrUrl)
    if (qrImg) {
      ctx.drawImage(qrImg, padX, y, 64, 64)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#0f172a'
      ctx.font = '700 10px sans-serif'
      ctx.fillText('Scan QR: தமிழ் மருந்து வழிகாட்டி', padX + 72, y + 18)
      ctx.fillStyle = '#475569'
      ctx.font = '500 9.5px sans-serif'
      ctx.fillText('& Live Delivery Status', padX + 72, y + 32)
      ctx.fillText((bt.footerNote || 'Thank you!').slice(0, 44), padX + 72, y + 48)
    }
  } catch {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#475569'
    ctx.font = '500 10.5px sans-serif'
    ctx.fillText((bt.footerNote || 'Thank you!').slice(0, 58), padX, y + 18)
  }

  const stampImg = await loadImageOptional(bt.stampImageUrl)
  if (stampImg) {
    ctx.drawImage(stampImg, width - padX - 86, y, 82, 42)
  }

  ctx.textAlign = 'right'
  ctx.fillStyle = '#0f172a'
  ctx.font = '700 10.5px sans-serif'
  ctx.fillText(bt.signatoryLabel || 'Authorized Signatory', width - padX, y + 56)

  return canvas.toDataURL('image/png')
}

export function StoreBillReceipt({
  order,
  siteConfig,
  compactActions,
  autoSaveToServer,
}: StoreBillReceiptProps) {
  const bt = getEffectiveBillTemplate(siteConfig)
  const [downloading, setDownloading] = useState(false)
  const [billImagePreview, setBillImagePreview] = useState<string>('')
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [savedBillUrl, setSavedBillUrl] = useState<string>('')
  const [speakingTamil, setSpeakingTamil] = useState<boolean>(false)

  const total = order.totalAmount
  const approxTax = Math.round((total - total / 1.12) * 100) / 100
  const halfTax = Math.round((approxTax / 2) * 100) / 100

  useEffect(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5175'
    const qrTarget = `${origin}/bill/${order.orderNumber}`
    void QRCode.toDataURL(qrTarget, { width: 140, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => {})
  }, [order.orderNumber])

  useEffect(() => {
    if (!autoSaveToServer || !order.orderNumber) return
    let cancelled = false
    void renderStoreBillToPngDataUrl(order, siteConfig).then((pngDataUrl) => {
      if (cancelled || !pngDataUrl) return
      void fetch('/api/bills/save-png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: order.orderNumber,
          pngDataUrl,
          customerPhone: order.customerPhone || '',
        }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (!cancelled && data?.billImageUrl) setSavedBillUrl(data.billImageUrl)
        })
        .catch(() => {})
    })
    return () => {
      cancelled = true
    }
  }, [autoSaveToServer, order, siteConfig])

  const ensureSavedPngBill = async (): Promise<{ dataUrl: string; serverUrl: string }> => {
    const dataUrl = await renderStoreBillToPngDataUrl(order, siteConfig)
    if (!dataUrl) return { dataUrl: '', serverUrl: savedBillUrl }
    if (savedBillUrl) return { dataUrl, serverUrl: savedBillUrl }
    try {
      const resp = await fetch('/api/bills/save-png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: order.orderNumber,
          pngDataUrl: dataUrl,
          customerPhone: order.customerPhone || '',
        }),
      })
      const json = await resp.json()
      const sUrl = json?.billImageUrl || ''
      if (sUrl) setSavedBillUrl(sUrl)
      return { dataUrl, serverUrl: sUrl }
    } catch {
      return { dataUrl, serverUrl: '' }
    }
  }

  const handleDownloadPng = async () => {
    setDownloading(true)
    try {
      const { dataUrl } = await ensureSavedPngBill()
      if (!dataUrl) return
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = `Bill-${order.orderNumber}.png`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } finally {
      setDownloading(false)
    }
  }

  const handleSendWhatsAppBill = async () => {
    setDownloading(true)
    try {
      const { serverUrl } = await ensureSavedPngBill()
      const waUrl = buildWhatsAppBillShareUrl(order, siteConfig, serverUrl)
      window.open(waUrl, '_blank', 'noopener,noreferrer')
    } finally {
      setDownloading(false)
    }
  }

  const handleSpeakTamilGuide = () => {
    if (speakingTamil) {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      setSpeakingTamil(false)
      return
    }
    const intro = `வணக்கம் ${order.customerName}. நங்கை மருந்தக பில் எண் ${order.orderNumber}. `
    const body = order.items
      .map((it) => buildTamilPillVoiceText(it.productName, '', it.packSize).tamilText)
      .join(' ')
    setSpeakingTamil(true)
    speakTamilText(`${intro}${body}`, () => setSpeakingTamil(false))
  }

  const handleViewAsImage = async () => {
    if (billImagePreview) {
      setBillImagePreview('')
      return
    }
    setDownloading(true)
    try {
      const { dataUrl } = await ensureSavedPngBill()
      setBillImagePreview(dataUrl)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="store-bill-wrapper">
      <div className="store-bill-actions no-print">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => void handleDownloadPng()}
          disabled={downloading}
        >
          {downloading ? 'Preparing...' : 'Download Bill PNG'}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm bill-wa-btn"
          onClick={() => void handleSendWhatsAppBill()}
          disabled={downloading}
        >
          WhatsApp Bill & Live Status
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={handleSpeakTamilGuide}
        >
          {speakingTamil ? 'Stop Audio' : '🔊 தமிழ் மருந்து வழிகாட்டி'}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => void handleViewAsImage()}
          disabled={downloading}
        >
          {billImagePreview ? 'Structured View' : 'View PNG'}
        </button>
        {!compactActions && (
          <a
            href={`/bill/${order.orderNumber}`}
            className="btn btn-outline btn-sm"
            target="_blank"
            rel="noreferrer"
          >
            Live Track & QR Guide
          </a>
        )}
      </div>

      {billImagePreview ? (
        <div className="bill-png-preview-frame">
          <img src={billImagePreview} alt={`Bill ${order.orderNumber}`} />
        </div>
      ) : (
        <div
          className={`structured-shop-bill style-${bt.billStyle.toLowerCase()} tint-${bt.paperTint}`}
        >
          <div className="shop-bill-top">
            <span className="shop-bill-doc-tag">{bt.headerTitle || 'CASH / GST BILL'}</span>
            <h3>
              {siteConfig.pharmacyNameEn}
              {siteConfig.pharmacyNameTa ? ` (${siteConfig.pharmacyNameTa})` : ''}
            </h3>
            {siteConfig.addressFull && <p>{siteConfig.addressFull}</p>}
            <p className="shop-bill-reg-line">
              <span>Ph: {siteConfig.phoneDisplay}</span>
              {siteConfig.gstin && <span> • GSTIN: {siteConfig.gstin}</span>}
              {siteConfig.drugLicenseNo && <span> • DL: {siteConfig.drugLicenseNo}</span>}
            </p>
          </div>

          <div className="shop-bill-meta-grid">
            <div>
              <span>
                <strong>Bill No:</strong> {order.orderNumber}
              </span>
              <span>
                <strong>Customer:</strong> {order.customerName}{' '}
                {order.customerPhone ? `(${order.customerPhone})` : ''}
              </span>
              {bt.showDoctorLine && order.doctorName && (
                <span>
                  <strong>Doctor:</strong> Dr. {order.doctorName.replace(/^Dr\.?\s*/i, '')}
                </span>
              )}
            </div>
            <div className="meta-right">
              <span>
                <strong>Date:</strong> {formatBillDate(order.createdAt)}
              </span>
              <span>
                <strong>Type:</strong>{' '}
                {order.orderChannel === 'OFFLINE'
                  ? 'Counter POS'
                  : order.deliveryMode === 'STORE_PICKUP'
                    ? 'Store Pickup'
                    : 'Home Delivery'}
              </span>
              <span>
                <strong>Payment:</strong>{' '}
                {order.orderStatus === 'CANCELLED'
                  ? 'CANCELLED'
                  : order.paymentStatus === 'COD_PENDING'
                    ? 'CASH ON DELIVERY (Pay on Delivery)'
                    : `PAID (${order.paymentMethod || 'CASH / UPI'})`}
              </span>
            </div>
          </div>

          <div className="shop-bill-table-wrap">
            <table className="shop-bill-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Particulars</th>
                  {bt.showBatchAndExpiry && bt.billStyle !== 'THERMAL_RECEIPT' && (
                    <th>Batch / Exp</th>
                  )}
                  <th>Qty</th>
                  <th>Rate</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((it, idx) => (
                  <tr key={it.id || idx}>
                    <td>{idx + 1}</td>
                    <td>
                      <strong>{it.productName}</strong>
                      <small>
                        {it.packSize}
                        {bt.showGstBreakdown ? ` • GST ${it.gstPercent ?? 12}%` : ''}
                      </small>
                    </td>
                    {bt.showBatchAndExpiry && bt.billStyle !== 'THERMAL_RECEIPT' && (
                      <td>
                        {it.batchNumber || 'NP26'}
                        {it.expiryDate ? ` / ${it.expiryDate.slice(0, 7)}` : ''}
                      </td>
                    )}
                    <td>{it.quantity}</td>
                    <td>{formatRupees(it.unitPrice)}</td>
                    <td>
                      <strong>{formatRupees(it.lineTotal)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="shop-bill-summary">
            <div className="bill-summary-left">
              <div className="bill-qr-guide-box">
                {qrDataUrl && (
                  <a href={`/bill/${order.orderNumber}`} title="Open Tamil Pill Guide & Live Track">
                    <img src={qrDataUrl} alt="QR Code for Tamil Pill Guide" className="bill-qr-img" />
                  </a>
                )}
                <div>
                  <strong style={{ fontSize: '0.76rem', display: 'block', color: '#0f172a' }}>
                    Scan QR: தமிழ் மருந்து வழிகாட்டி & Live Status
                  </strong>
                  {bt.showGstBreakdown && (
                    <span>
                      Incl. CGST {formatRupees(halfTax)} + SGST {formatRupees(halfTax)}
                    </span>
                  )}
                  <p className="bill-note-line">{bt.footerNote}</p>
                </div>
              </div>
            </div>

            <div className="bill-summary-right">
              {order.deliveryFee > 0 && (
                <div className="bill-sub-line">
                  <span>Delivery:</span>
                  <span>{formatRupees(order.deliveryFee)}</span>
                </div>
              )}
              <div className="bill-net-box">
                <span>NET TOTAL</span>
                <strong>{formatRupees(order.totalAmount)}</strong>
              </div>
              <div className="bill-sign-zone">
                {bt.stampImageUrl && (
                  <img src={bt.stampImageUrl} alt="Shop stamp" className="bill-stamp-img" />
                )}
                <span>{bt.signatoryLabel || 'Authorized Signatory'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
