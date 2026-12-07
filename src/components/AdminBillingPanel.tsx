import React, { useMemo, useRef, useState } from 'react'
import { CloseIcon, SearchIcon, UploadTrayIcon } from './Icons'
import { StoreBillReceipt } from './StoreBillReceipt'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees, getSuperAdminToken } from '../lib/api'
import { DEFAULT_SITE_CONFIG } from '../lib/siteConfig'
import type {
  BillTemplateConfig,
  DoseScheduleEntry,
  Order,
  SiteConfig,
  StockLedgerItem,
  WhatsAppConfigView,
} from '../types'

type BillingSubTab = 'pos' | 'reminders' | 'template' | 'history'

interface AdminBillingPanelProps {
  products: StockLedgerItem[]
  orders: Order[]
  doseSchedules?: DoseScheduleEntry[]
  whatsappConfig?: WhatsAppConfigView
  onRefresh: () => Promise<void>
}

interface PosLineItem {
  product: StockLedgerItem
  quantity: number
  morning: boolean
  afternoon: boolean
  night: boolean
  durationDays: number
}

const SAMPLE_PREVIEW_ORDER: Order = {
  id: 999,
  orderNumber: 'NP-20261204-1001',
  userId: 1,
  customerName: 'Ramesh Kumar',
  customerEmail: 'ramesh@example.com',
  customerPhone: '9876543210',
  shippingAddress: 'Local Store',
  shippingCity: 'Chennai',
  shippingState: 'Tamil Nadu',
  shippingPincode: '602024',
  deliveryMode: 'COUNTER_POS',
  orderChannel: 'OFFLINE',
  prescriptionNote: '',
  doctorName: 'S. Natarajan',
  subtotal: 210,
  deliveryFee: 0,
  totalAmount: 210,
  paymentMethod: 'CASH',
  paymentStatus: 'PAID',
  orderStatus: 'DELIVERED',
  paymentRef: 'POS-CASH',
  emailSent: false,
  emailError: '',
  createdAt: new Date().toISOString(),
  items: [
    {
      id: 1,
      productId: 1,
      productName: 'Dolo-Care 650 Tablet',
      packSize: 'Strip of 15 Tablets',
      unitPrice: 32,
      quantity: 2,
      lineTotal: 64,
      batchNumber: 'NP26B101',
      expiryDate: '2027-11-30',
      gstPercent: 12,
      drugSchedule: 'OTC',
    },
    {
      id: 2,
      productId: 25,
      productName: 'Tedibar Baby Bathing Bar',
      packSize: '75 g Bar',
      unitPrice: 146,
      quantity: 1,
      lineTotal: 146,
      batchNumber: 'TB26B09',
      expiryDate: '2028-04-30',
      gstPercent: 12,
      drugSchedule: 'OTC',
    },
  ],
}

export function AdminBillingPanel({
  products,
  orders,
  doseSchedules = [],
  whatsappConfig,
  onRefresh,
}: AdminBillingPanelProps) {
  const { siteConfig, updateLocalSiteConfig, notify } = useStore()
  const [subTab, setSubTab] = useState<BillingSubTab>('pos')

  // POS Counter State
  const [posSearch, setPosSearch] = useState('')
  const [posLines, setPosLines] = useState<PosLineItem[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [doctorName, setDoctorName] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH')
  const [enablePosDoseReminder, setEnablePosDoseReminder] = useState(false)
  const [creatingBill, setCreatingBill] = useState(false)
  const [lastCreatedBill, setLastCreatedBill] = useState<Order | null>(null)

  // Manual Dose Reminder & WhatsApp API Config State
  const [remCustomerName, setRemCustomerName] = useState('')
  const [remCustomerPhone, setRemCustomerPhone] = useState('')
  const [remMedicine, setRemMedicine] = useState('')
  const [remMorning, setRemMorning] = useState(false)
  const [remAfternoon, setRemAfternoon] = useState(true)
  const [remNight, setRemNight] = useState(false)
  const [remFood, setRemFood] = useState<'AFTER_FOOD' | 'BEFORE_FOOD'>('AFTER_FOOD')
  const [remDays, setRemDays] = useState('5')
  const [savingRem, setSavingRem] = useState(false)

  const [startingQr, setStartingQr] = useState(false)
  const [testWaPhone, setTestWaPhone] = useState('')
  const [sendingTestWa, setSendingTestWa] = useState(false)
  const [sendingOrderId, setSendingOrderId] = useState<number | null>(null)
  const baileys = whatsappConfig?.baileys

  // Bill Format Template State
  const [btDraft, setBtDraft] = useState<BillTemplateConfig>(() => ({
    ...DEFAULT_SITE_CONFIG.billTemplate!,
    ...(siteConfig.billTemplate || {}),
  }))
  const [uploadingImg, setUploadingImg] = useState(false)
  const [savingBt, setSavingBt] = useState(false)
  const sampleInputRef = useRef<HTMLInputElement | null>(null)
  const stampInputRef = useRef<HTMLInputElement | null>(null)

  // History Filter & Modal
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL')
  const [viewingBill, setViewingBill] = useState<Order | null>(null)

  const filteredPosCatalog = useMemo(() => {
    const q = posSearch.trim().toLowerCase()
    const inStock = products.filter((p) => p.stock > 0 && !p.isExpired)
    if (!q) return inStock.slice(0, 14)
    return inStock
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      )
      .slice(0, 18)
  }, [products, posSearch])

  const posTotal = useMemo(
    () =>
      Math.round(
        posLines.reduce((sum, l) => sum + l.product.price * l.quantity, 0) * 100,
      ) / 100,
    [posLines],
  )

  const addPosItem = (product: StockLedgerItem) => {
    setPosLines((prev) => {
      const idx = prev.findIndex((x) => x.product.id === product.id)
      if (idx >= 0) {
        const nextQty = Math.min(product.stock, prev[idx].quantity + 1)
        return prev.map((x, i) => (i === idx ? { ...x, quantity: nextQty } : x))
      }
      return [
        ...prev,
        {
          product,
          quantity: 1,
          morning: false,
          afternoon: true,
          night: false,
          durationDays: 5,
        },
      ]
    })
  }

  const updatePosQty = (productId: number, qty: number) => {
    if (qty <= 0) {
      setPosLines((prev) => prev.filter((x) => x.product.id !== productId))
      return
    }
    setPosLines((prev) =>
      prev.map((x) =>
        x.product.id === productId
          ? { ...x, quantity: Math.min(x.product.stock, qty) }
          : x,
      ),
    )
  }

  const patchPosLineDose = (productId: number, patch: Partial<PosLineItem>) => {
    setPosLines((prev) =>
      prev.map((x) => (x.product.id === productId ? { ...x, ...patch } : x)),
    )
  }

  const handleCreatePosBill = async (e: React.FormEvent) => {
    e.preventDefault()
    if (posLines.length === 0) {
      notify('Select at least one product', 'info')
      return
    }
    setCreatingBill(true)
    try {
      const doseSchedulesPayload =
        enablePosDoseReminder && customerPhone.replace(/\D/g, '').length >= 10
          ? posLines
              .filter((l) => l.morning || l.afternoon || l.night)
              .map((l) => ({
                medicineName: l.product.name,
                morning: l.morning,
                afternoon: l.afternoon,
                night: l.night,
                foodTiming: 'AFTER_FOOD',
                durationDays: l.durationDays,
              }))
          : []

      const res = await apiRequest<{ order: Order }>('/api/admin/billing/pos-order', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: {
          customerName: customerName.trim() || 'Walk-In Customer',
          customerPhone: customerPhone.trim(),
          doctorName: doctorName.trim(),
          paymentMethod,
          doseSchedules: doseSchedulesPayload,
          items: posLines.map((l) => ({
            productId: l.product.id,
            quantity: l.quantity,
          })),
        },
      })
      setLastCreatedBill(res.order)
      setPosLines([])
      setCustomerName('')
      setCustomerPhone('')
      setDoctorName('')
      notify(`Bill ${res.order.orderNumber} created & stock reduced immediately!`, 'success')
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create bill.', 'error')
    } finally {
      setCreatingBill(false)
    }
  }

  const handleAddManualReminder = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingRem(true)
    try {
      await apiRequest('/api/admin/dose-schedules', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: {
          customerName: remCustomerName.trim() || 'Customer',
          customerPhone: remCustomerPhone.trim(),
          medicineName: remMedicine.trim(),
          morning: remMorning,
          afternoon: remAfternoon,
          night: remNight,
          foodTiming: remFood,
          durationDays: Math.max(1, Number(remDays) || 5),
        },
      })
      setRemMedicine('')
      notify(`Saved ${remDays}-day tablet reminder!`, 'success')
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save reminder.', 'error')
    } finally {
      setSavingRem(false)
    }
  }

  const handleTriggerReminderNow = async (scheduleId: number) => {
    try {
      const res = await apiRequest<{
        sent: boolean
        channel: string
        waLink: string
      }>(`/api/admin/dose-schedules/${scheduleId}/send-now`, {
        method: 'POST',
        token: getSuperAdminToken(),
      })
      if (res.sent) {
        notify(`Auto-sent via ${res.channel}!`, 'success')
      } else if (res.waLink) {
        window.open(res.waLink, '_blank', 'noopener,noreferrer')
        notify('Opened WhatsApp reminder message for customer!', 'info')
      }
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reminder failed.', 'error')
    }
  }

  const handleStopSchedule = async (scheduleId: number) => {
    try {
      await apiRequest(`/api/admin/dose-schedules/${scheduleId}`, {
        method: 'DELETE',
        token: getSuperAdminToken(),
      })
      notify('Dose reminder stopped', 'info')
      await onRefresh()
    } catch {
      notify('Unable to stop schedule', 'error')
    }
  }

  const handleStartWhatsAppQr = async () => {
    setSubTab('reminders')
    setStartingQr(true)
    try {
      await apiRequest('/api/admin/whatsapp/connect-qr', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: { fresh: true },
      })
      notify('Generating WhatsApp QR code... Scan from Linked Devices!', 'info')
      window.setTimeout(() => {
        void onRefresh()
      }, 1600)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to start WhatsApp QR.', 'error')
    } finally {
      setStartingQr(false)
    }
  }

  const handleDisconnectWhatsAppQr = async () => {
    setStartingQr(true)
    try {
      await apiRequest('/api/admin/whatsapp/disconnect', {
        method: 'POST',
        token: getSuperAdminToken(),
      })
      notify('Shop WhatsApp disconnected', 'info')
      await onRefresh()
    } finally {
      setStartingQr(false)
    }
  }

  const handleSendTestWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault()
    setSendingTestWa(true)
    try {
      const res = await apiRequest<{ sent: boolean; channel: string; waLink?: string }>(
        '/api/admin/whatsapp/test-send',
        {
          method: 'POST',
          token: getSuperAdminToken(),
          body: { phone: testWaPhone },
        },
      )
      if (res.sent) {
        notify(`Test message auto-sent via ${res.channel}!`, 'success')
      } else if (res.waLink) {
        window.open(res.waLink, '_blank', 'noopener,noreferrer')
        notify('Scan QR first for hands-free sending (opened WhatsApp link).', 'info')
      }
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Test send failed.', 'error')
    } finally {
      setSendingTestWa(false)
    }
  }

  const handleManualSendOrderReceipt = async (orderId: number) => {
    setSendingOrderId(orderId)
    try {
      const res = await apiRequest<{ sent: boolean; channel: string; waLink?: string }>(
        `/api/admin/orders/${orderId}/send-whatsapp-receipt`,
        {
          method: 'POST',
          token: getSuperAdminToken(),
        },
      )
      if (res.sent) {
        notify('Receipt PNG auto-sent to customer WhatsApp!', 'success')
      } else if (res.waLink) {
        window.open(res.waLink, '_blank', 'noopener,noreferrer')
        notify('Opened WhatsApp receipt (Link Shop QR for 100% automatic send).', 'info')
      }
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Send failed.', 'error')
    } finally {
      setSendingOrderId(null)
    }
  }

  const patchBt = (partial: Partial<BillTemplateConfig>) => {
    const nextBt = { ...btDraft, ...partial }
    setBtDraft(nextBt)
    updateLocalSiteConfig({ ...siteConfig, billTemplate: nextBt })
  }

  const handleUploadSampleBill = async (file: File | null) => {
    if (!file) return
    setUploadingImg(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      const res = await apiRequest<{
        siteConfig: SiteConfig
        detectedStyle: BillTemplateConfig['billStyle']
      }>('/api/admin/billing/sample-bill', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: fd,
        isFormData: true,
      })
      if (res.siteConfig.billTemplate) {
        setBtDraft(res.siteConfig.billTemplate)
      }
      updateLocalSiteConfig(res.siteConfig)
      notify(`Shop bill uploaded (${res.detectedStyle.replace(/_/g, ' ')})!`, 'success')
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'error')
    } finally {
      setUploadingImg(false)
      if (sampleInputRef.current) sampleInputRef.current.value = ''
    }
  }

  const handleClearSampleBill = async () => {
    setUploadingImg(true)
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>(
        '/api/admin/billing/sample-bill',
        {
          method: 'DELETE',
          token: getSuperAdminToken(),
        },
      )
      if (res.siteConfig.billTemplate) setBtDraft(res.siteConfig.billTemplate)
      updateLocalSiteConfig(res.siteConfig)
      await onRefresh()
    } finally {
      setUploadingImg(false)
    }
  }

  const handleUploadStamp = async (file: File | null) => {
    if (!file) return
    setUploadingImg(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/billing/stamp', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: fd,
        isFormData: true,
      })
      if (res.siteConfig.billTemplate) setBtDraft(res.siteConfig.billTemplate)
      updateLocalSiteConfig(res.siteConfig)
      notify('Stamp uploaded!', 'success')
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stamp upload failed.', 'error')
    } finally {
      setUploadingImg(false)
      if (stampInputRef.current) stampInputRef.current.value = ''
    }
  }

  const handleSaveBillTemplate = async () => {
    setSavingBt(true)
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/site-config', {
        method: 'PUT',
        token: getSuperAdminToken(),
        body: { billTemplate: btDraft },
      })
      updateLocalSiteConfig(res.siteConfig)
      notify('Bill format saved!', 'success')
      await onRefresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error')
    } finally {
      setSavingBt(false)
    }
  }

  const paidOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (!['PAID', 'COD_PENDING', 'REFUNDED', 'CANCELLED'].includes(o.paymentStatus)) {
          return false
        }
        const ch = (o.orderChannel || 'ONLINE').toUpperCase()
        if (channelFilter === 'OFFLINE') return ch === 'OFFLINE'
        if (channelFilter === 'ONLINE') return ch !== 'OFFLINE'
        return true
      }),
    [orders, channelFilter],
  )

  return (
    <div className="sa-page-stack">
      <div className="cms-subtabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'pos'}
          className={`cms-subtab-btn ${subTab === 'pos' ? 'active' : ''}`}
          onClick={() => setSubTab('pos')}
        >
          Counter Bill (Offline POS)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'reminders'}
          className={`cms-subtab-btn ${subTab === 'reminders' ? 'active' : ''}`}
          onClick={() => setSubTab('reminders')}
        >
          Dose Reminders &amp; WhatsApp ({doseSchedules.filter((d) => d.active).length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'template'}
          className={`cms-subtab-btn ${subTab === 'template' ? 'active' : ''}`}
          onClick={() => setSubTab('template')}
        >
          Shop Bill Format
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'history'}
          className={`cms-subtab-btn ${subTab === 'history' ? 'active' : ''}`}
          onClick={() => setSubTab('history')}
        >
          All Bills ({orders.filter((o) => o.paymentStatus === 'PAID').length})
        </button>
      </div>

      {/* Compact Live Shop WhatsApp Auto-Receipt Status Strip */}
      <div className="wa-status-strip">
        <div>
          {baileys?.status === 'CONNECTED' ? (
            <span>
              <strong>🟢 WhatsApp Linked ({baileys.connectedPhone || baileys.connectedName})</strong>{' '}
              • Auto-Receipt Trigger ON ({baileys.messagesSentCount} sent)
            </span>
          ) : baileys?.status === 'QR_READY' ? (
            <span>
              <strong>📲 WhatsApp QR Ready</strong> • Scan with Phone WhatsApp &rarr; Linked Devices
            </span>
          ) : baileys?.status === 'CONNECTING' ? (
            <span>
              <strong>⏳ Connecting to WhatsApp...</strong>
            </span>
          ) : (
            <span>
              <strong>⚪ Shop WhatsApp Not Linked</strong> • Link once via QR so stored receipts auto-send to patient WhatsApp
            </span>
          )}
        </div>
        <div className="button-pair">
          {baileys?.status === 'CONNECTED' ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={startingQr}
              onClick={() => void handleDisconnectWhatsAppQr()}
            >
              Disconnect WhatsApp
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={startingQr}
              onClick={() => void handleStartWhatsAppQr()}
            >
              {baileys?.status === 'QR_READY' ? 'View QR Code' : 'Connect Free WhatsApp QR'}
            </button>
          )}
        </div>
      </div>

      {subTab === 'pos' && (
        <div className="pos-billing-grid">
          <div className="admin-panel stacked-form">
            <div className="search-field-inline" style={{ width: '100%', maxWidth: '100%' }}>
              <SearchIcon size={15} />
              <input
                type="search"
                placeholder="Search medicine for counter bill..."
                value={posSearch}
                onChange={(e) => setPosSearch(e.target.value)}
              />
            </div>

            <div className="pos-quick-items-grid">
              {filteredPosCatalog.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="pos-med-pick-btn"
                  onClick={() => addPosItem(item)}
                >
                  <img src={item.imageUrl} alt={item.name} />
                  <div>
                    <strong>{item.name}</strong>
                    <span>
                      {formatRupees(item.price)} • Stock: {item.stock}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleCreatePosBill} className="admin-panel stacked-form">
            <div className="panel-header-inline">
              <h2>Counter Bill</h2>
              {posLines.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setPosLines([])}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="form-grid-three">
              <div className="form-field">
                <label htmlFor="pos-cust">Customer Name</label>
                <input
                  id="pos-cust"
                  type="text"
                  placeholder="Walk-In Customer"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pos-phone">Mobile (WhatsApp)</label>
                <input
                  id="pos-phone"
                  type="tel"
                  placeholder="10-digit mobile"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pos-pay">Payment</label>
                <select
                  id="pos-pay"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'CASH' | 'UPI' | 'CARD')}
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
            </div>

            {posLines.length === 0 ? (
              <div className="empty-state-box compact-empty">
                <p>Click medicines on the left to add to counter bill.</p>
              </div>
            ) : (
              <>
                <div className="pos-cart-lines">
                  {posLines.map((line) => (
                    <div key={line.product.id} className="pos-line-card">
                      <div className="pos-line-row">
                        <div>
                          <strong>{line.product.name}</strong>
                          <small>
                            {formatRupees(line.product.price)} each • Stock: {line.product.stock}
                          </small>
                        </div>
                        <div className="qty-stepper qty-sm">
                          <button
                            type="button"
                            onClick={() => updatePosQty(line.product.id, line.quantity - 1)}
                          >
                            -
                          </button>
                          <span>{line.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updatePosQty(line.product.id, line.quantity + 1)}
                            disabled={line.quantity >= line.product.stock}
                          >
                            +
                          </button>
                        </div>
                        <strong>{formatRupees(line.product.price * line.quantity)}</strong>
                      </div>

                      {enablePosDoseReminder && (
                        <div className="pos-dose-mini-bar">
                          <label>
                            <input
                              type="checkbox"
                              checked={line.morning}
                              onChange={(e) =>
                                patchPosLineDose(line.product.id, { morning: e.target.checked })
                              }
                            />
                            காலை
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={line.afternoon}
                              onChange={(e) =>
                                patchPosLineDose(line.product.id, { afternoon: e.target.checked })
                              }
                            />
                            மதியம்
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={line.night}
                              onChange={(e) =>
                                patchPosLineDose(line.product.id, { night: e.target.checked })
                              }
                            />
                            இரவு
                          </label>
                          <label className="dose-days-inline">
                            Days:
                            <input
                              type="number"
                              min={1}
                              max={90}
                              value={line.durationDays}
                              onChange={(e) =>
                                patchPosLineDose(line.product.id, {
                                  durationDays: Math.max(1, Number(e.target.value) || 5),
                                })
                              }
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <label className="dose-toggle-head" style={{ fontSize: '12px' }}>
                  <input
                    type="checkbox"
                    checked={enablePosDoseReminder}
                    onChange={(e) => setEnablePosDoseReminder(e.target.checked)}
                  />
                  <span>
                    Set காலை / மதியம் / இரவு WhatsApp Reminder (for exact Days, e.g. 5 Days)
                  </span>
                </label>
              </>
            )}

            <div className="pos-total-bar">
              <span>Total</span>
              <strong>{formatRupees(posTotal)}</strong>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={creatingBill || posLines.length === 0}
            >
              {creatingBill
                ? 'Creating Bill...'
                : `Create Counter Bill • ${formatRupees(posTotal)}`}
            </button>

            {lastCreatedBill && (
              <div style={{ marginTop: 12 }}>
                <StoreBillReceipt
                  order={lastCreatedBill}
                  siteConfig={{ ...siteConfig, billTemplate: btDraft }}
                  autoSaveToServer
                />
              </div>
            )}
          </form>
        </div>
      )}

      {subTab === 'reminders' && (
        <div className="pos-billing-grid">
          <div className="sa-page-stack">
            <div className="admin-panel stacked-form">
              <div className="panel-header-inline">
                <h2>Shop WhatsApp QR Connect (100% Free Auto-Receipt)</h2>
                <span
                  className={`clinical-tag ${baileys?.status === 'CONNECTED' ? 'tag-teal' : 'tag-neutral'}`}
                >
                  {baileys?.status || 'DISCONNECTED'}
                </span>
              </div>

              {baileys?.status === 'CONNECTED' ? (
                <div className="wa-qr-connected-box">
                  <div>
                    <strong>
                      🟢 Connected: {baileys.connectedPhone || baileys.connectedName}
                    </strong>
                    <p className="muted-copy" style={{ margin: '4px 0 10px' }}>
                      Every new Online or Counter Receipt stored in All Bills now auto-triggers and sends the Bill PNG + Tamil Audio Guide link straight to the patient&apos;s WhatsApp!
                    </p>
                  </div>
                  <form onSubmit={handleSendTestWhatsApp} className="inline-input-action">
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="Test 10-digit WhatsApp no..."
                      value={testWaPhone}
                      onChange={(e) => setTestWaPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={sendingTestWa}>
                      {sendingTestWa ? 'Sending...' : 'Send Test'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void handleDisconnectWhatsAppQr()}
                    >
                      Disconnect
                    </button>
                  </form>
                </div>
              ) : baileys?.status === 'QR_READY' && baileys.qrDataUrl ? (
                <div className="wa-qr-scan-stage">
                  <img
                    src={baileys.qrDataUrl}
                    alt="Scan WhatsApp Linked Devices QR"
                    className="wa-live-qr-img"
                  />
                  <div className="wa-qr-instructions">
                    <strong>Scan Once from Shop Phone:</strong>
                    <ol>
                      <li>Open WhatsApp on your phone</li>
                      <li>Tap Menu (⋮) &rarr; Linked Devices &rarr; Link a Device</li>
                      <li>Point camera at this QR code</li>
                    </ol>
                    <div className="button-pair" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void handleStartWhatsAppQr()}
                      >
                        Refresh QR
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleDisconnectWhatsAppQr()}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="muted-copy" style={{ margin: '0 0 10px' }}>
                    Link your shop WhatsApp number once via QR scan (zero API fees). Stored receipts &amp; 5-day dose reminders will dispatch automatically to any customer number.
                  </p>
                  {baileys?.lastError && (
                    <div className="alert-banner alert-error" style={{ marginBottom: 8 }}>
                      {baileys.lastError}
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={startingQr || baileys?.status === 'CONNECTING'}
                    onClick={() => void handleStartWhatsAppQr()}
                  >
                    {startingQr || baileys?.status === 'CONNECTING'
                      ? 'Generating QR Code...'
                      : 'Generate WhatsApp QR Code'}
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handleAddManualReminder} className="admin-panel stacked-form">
              <h2>Set Tablet Dose Reminder (காலை / மதியம் / இரவு × Days)</h2>
              <div className="form-grid-two">
                <div className="form-field">
                  <label htmlFor="rem-name">Customer Name</label>
                  <input
                    id="rem-name"
                    type="text"
                    placeholder="e.g. Murugan"
                    value={remCustomerName}
                    onChange={(e) => setRemCustomerName(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="rem-phone">10-Digit WhatsApp Mobile *</label>
                  <input
                    id="rem-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    placeholder="9840012345"
                    value={remCustomerPhone}
                    onChange={(e) =>
                      setRemCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                  />
                </div>
              </div>

              <div className="form-grid-three">
                <div className="form-field" style={{ gridColumn: 'span 2' }}>
                  <label htmlFor="rem-med">Tablet / Medicine Name *</label>
                  <input
                    id="rem-med"
                    type="text"
                    required
                    list="rem-med-datalist"
                    placeholder="e.g. Paracetomal / Dolo 650"
                    value={remMedicine}
                    onChange={(e) => setRemMedicine(e.target.value)}
                  />
                  <datalist id="rem-med-datalist">
                    {products.slice(0, 40).map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>

                <div className="form-field">
                  <label htmlFor="rem-days">Days (e.g. 5 Days) *</label>
                  <input
                    id="rem-days"
                    type="number"
                    min={1}
                    max={90}
                    required
                    value={remDays}
                    onChange={(e) => setRemDays(e.target.value)}
                  />
                </div>
              </div>

              <div className="pos-dose-mini-bar" style={{ padding: '8px 10px' }}>
                <label>
                  <input
                    type="checkbox"
                    checked={remMorning}
                    onChange={(e) => setRemMorning(e.target.checked)}
                  />
                  காலை (8:30 AM)
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={remAfternoon}
                    onChange={(e) => setRemAfternoon(e.target.checked)}
                  />
                  மதியம் (1:30 PM)
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={remNight}
                    onChange={(e) => setRemNight(e.target.checked)}
                  />
                  இரவு (8:30 PM)
                </label>
                <select
                  value={remFood}
                  onChange={(e) => setRemFood(e.target.value as 'AFTER_FOOD' | 'BEFORE_FOOD')}
                  aria-label="Food timing"
                  style={{ height: 28, fontSize: 12 }}
                >
                  <option value="AFTER_FOOD">உணவுக்குப் பின்</option>
                  <option value="BEFORE_FOOD">உணவுக்கு முன்</option>
                </select>
              </div>

              <button type="submit" className="btn btn-primary btn-sm" disabled={savingRem}>
                {savingRem ? 'Saving...' : `Activate ${remDays || 5}-Day Reminder`}
              </button>
            </form>
          </div>

          <div className="admin-panel">
            <h2>Active N-Day Dose Schedules ({doseSchedules.length})</h2>
            {doseSchedules.length === 0 ? (
              <div className="empty-state-box compact-empty">
                <p>No tablet reminders scheduled yet.</p>
              </div>
            ) : (
              <div className="admin-product-list">
                {doseSchedules.map((ds) => {
                  const slots = [
                    ds.morning ? 'காலை' : '',
                    ds.afternoon ? 'மதியம்' : '',
                    ds.night ? 'இரவு' : '',
                  ]
                    .filter(Boolean)
                    .join(' • ')
                  return (
                    <article key={ds.id} className="order-admin-card">
                      <div className="order-admin-header">
                        <div>
                          <strong>
                            {ds.customerName} ({ds.customerPhone})
                          </strong>
                          <div className="muted-copy">
                            <strong>{ds.medicineName}</strong> • {slots} •{' '}
                            <strong>{ds.durationDays} Days</strong> ({ds.startDate} to {ds.endDate})
                          </div>
                        </div>
                        <span className={`clinical-tag ${ds.active ? 'tag-teal' : 'tag-neutral'}`}>
                          {ds.active ? `${ds.durationDays}d Active` : 'Stopped'}
                        </span>
                      </div>
                      {ds.active && (
                        <div className="button-pair" style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleTriggerReminderNow(ds.id)}
                          >
                            Send WhatsApp Reminder Now
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void handleStopSchedule(ds.id)}
                          >
                            Stop
                          </button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'template' && (
        <div className="pos-billing-grid">
          <div className="admin-panel stacked-form">
            <h2>Shop Bill Structure</h2>

            <div className="form-grid-two">
              <div className="color-field-box">
                <label>1. Upload Offline Shop Bill Sample</label>
                <div className="button-pair" style={{ marginTop: 4 }}>
                  <label htmlFor="sample-bill-input" className="btn btn-primary btn-sm">
                    <UploadTrayIcon size={14} />
                    {uploadingImg ? 'Uploading...' : 'Upload Bill Image'}
                  </label>
                  <input
                    ref={sampleInputRef}
                    id="sample-bill-input"
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only-input"
                    onChange={(e) => void handleUploadSampleBill(e.target.files?.[0] || null)}
                  />
                  {btDraft.sampleBillImageUrl && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void handleClearSampleBill()}
                    >
                      Clear
                    </button>
                  )}
                </div>
                {btDraft.sampleBillImageUrl && (
                  <img
                    src={btDraft.sampleBillImageUrl}
                    alt="Uploaded shop bill sample"
                    className="uploaded-bill-sample-thumb"
                  />
                )}
              </div>

              <div className="color-field-box">
                <label>2. Shop Stamp / Signature (Optional)</label>
                <div className="button-pair" style={{ marginTop: 4 }}>
                  <label htmlFor="stamp-bill-input" className="btn btn-outline btn-sm">
                    <UploadTrayIcon size={14} /> Upload Stamp
                  </label>
                  <input
                    ref={stampInputRef}
                    id="stamp-bill-input"
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only-input"
                    onChange={(e) => void handleUploadStamp(e.target.files?.[0] || null)}
                  />
                </div>
                {btDraft.stampImageUrl && (
                  <img
                    src={btDraft.stampImageUrl}
                    alt="Stamp preview"
                    style={{ maxHeight: 54, objectFit: 'contain', marginTop: 6 }}
                  />
                )}
              </div>
            </div>

            <div className="form-grid-three">
              <div className="form-field">
                <label htmlFor="bt-style">Bill Layout</label>
                <select
                  id="bt-style"
                  value={btDraft.billStyle}
                  onChange={(e) =>
                    patchBt({
                      billStyle: e.target.value as BillTemplateConfig['billStyle'],
                    })
                  }
                >
                  <option value="CASH_MEMO_RULED">Ruled Shop Cash Memo</option>
                  <option value="THERMAL_RECEIPT">80mm Thermal Slip</option>
                  <option value="GST_TAX_INVOICE">Full GST Tax Invoice</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="bt-tint">Paper Color</label>
                <select
                  id="bt-tint"
                  value={btDraft.paperTint}
                  onChange={(e) =>
                    patchBt({
                      paperTint: e.target.value as BillTemplateConfig['paperTint'],
                    })
                  }
                >
                  <option value="white">Crisp White</option>
                  <option value="ivory">Cash Memo Ivory</option>
                  <option value="pink_memo">Classic Pink Memo</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="bt-head">Top Bill Heading</label>
                <input
                  id="bt-head"
                  type="text"
                  value={btDraft.headerTitle}
                  onChange={(e) => patchBt({ headerTitle: e.target.value })}
                />
              </div>
            </div>

            <div className="cms-toggle-grid">
              <label className="cms-toggle-card">
                <div>
                  <strong>Batch &amp; Expiry Columns</strong>
                </div>
                <input
                  type="checkbox"
                  checked={btDraft.showBatchAndExpiry}
                  onChange={(e) => patchBt({ showBatchAndExpiry: e.target.checked })}
                />
              </label>

              <label className="cms-toggle-card">
                <div>
                  <strong>CGST + SGST Split</strong>
                </div>
                <input
                  type="checkbox"
                  checked={btDraft.showGstBreakdown}
                  onChange={(e) => patchBt({ showGstBreakdown: e.target.checked })}
                />
              </label>

              <label className="cms-toggle-card">
                <div>
                  <strong>Doctor Reference Line</strong>
                </div>
                <input
                  type="checkbox"
                  checked={btDraft.showDoctorLine}
                  onChange={(e) => patchBt({ showDoctorLine: e.target.checked })}
                />
              </label>
            </div>

            <div className="form-grid-two">
              <div className="form-field">
                <label htmlFor="bt-foot">Bill Footer Note</label>
                <input
                  id="bt-foot"
                  type="text"
                  value={btDraft.footerNote}
                  onChange={(e) => patchBt({ footerNote: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bt-sign">Signatory Label</label>
                <input
                  id="bt-sign"
                  type="text"
                  value={btDraft.signatoryLabel}
                  onChange={(e) => patchBt({ signatoryLabel: e.target.value })}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleSaveBillTemplate()}
              disabled={savingBt}
            >
              {savingBt ? 'Saving...' : 'Save Bill Format'}
            </button>
          </div>

          <div className="admin-panel">
            <h2 style={{ marginBottom: 10 }}>Live Customer Bill Preview</h2>
            <StoreBillReceipt
              order={SAMPLE_PREVIEW_ORDER}
              siteConfig={{ ...siteConfig, billTemplate: btDraft }}
              compactActions
            />
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="admin-panel">
          <div className="panel-header-inline" style={{ marginBottom: 12 }}>
            <h2>Online &amp; Offline Bills Register</h2>
            <div className="button-pair">
              {(['ALL', 'ONLINE', 'OFFLINE'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`btn btn-sm ${channelFilter === ch ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setChannelFilter(ch)}
                >
                  {ch === 'ALL' ? 'All' : ch === 'ONLINE' ? 'Online' : 'Offline Counter'}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Bill No</th>
                  <th>Channel</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>WhatsApp Auto-Receipt</th>
                  <th>Bill</th>
                </tr>
              </thead>
              <tbody>
                {paidOrders.map((o) => {
                  const isOffline = (o.orderChannel || 'ONLINE').toUpperCase() === 'OFFLINE'
                  return (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.orderNumber}</strong>
                      </td>
                      <td>
                        <span className={`clinical-tag ${isOffline ? 'tag-neutral' : 'tag-teal'}`}>
                          {isOffline ? 'Offline' : 'Online'}
                        </span>
                      </td>
                      <td>
                        <strong>{o.customerName}</strong>
                        {o.customerPhone ? ` (${o.customerPhone})` : ''}
                      </td>
                      <td>{o.items.reduce((s, i) => s + i.quantity, 0)}</td>
                      <td>
                        <strong>{formatRupees(o.totalAmount)}</strong>
                      </td>
                      <td>
                        <div className="button-pair">
                          {o.whatsappBillSent ? (
                            <span className="clinical-tag tag-teal">🟢 Auto-Sent</span>
                          ) : (
                            <span className="clinical-tag tag-neutral">Queued</span>
                          )}
                          {o.customerPhone && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={sendingOrderId === o.id}
                              onClick={() => void handleManualSendOrderReceipt(o.id)}
                            >
                              {sendingOrderId === o.id
                                ? 'Sending...'
                                : o.whatsappBillSent
                                  ? 'Resend'
                                  : 'Send WA'}
                            </button>
                          )}
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setViewingBill(o)}
                        >
                          View / Download
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewingBill && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewingBill(null)}
        >
          <div className="modal-card modal-invoice" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar no-print">
              <strong>Bill #{viewingBill.orderNumber}</strong>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setViewingBill(null)}
                aria-label="Close bill"
              >
                <CloseIcon size={17} />
              </button>
            </div>
            <StoreBillReceipt order={viewingBill} siteConfig={siteConfig} />
          </div>
        </div>
      )}
    </div>
  )
}
