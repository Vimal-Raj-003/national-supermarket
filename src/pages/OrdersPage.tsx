import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CloseIcon } from '../components/Icons'
import { StoreBillReceipt } from '../components/StoreBillReceipt'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees, getCustomerToken } from '../lib/api'
import { NANGAI_BRAND } from '../lib/storeInfo'
import type { Order, PrescriptionEntry, Product } from '../types'

const ORDER_STEPS = [
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'PACKED', label: 'Packed' },
  { key: 'OUT_FOR_DELIVERY', label: 'Ready / Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
]

function getStepIndex(status: string): number {
  if (status === 'DELIVERED') return 3
  if (status === 'OUT_FOR_DELIVERY') return 2
  if (status === 'PACKED') return 1
  return 0
}

export function OrdersPage() {
  const {
    customer,
    customerLoading,
    addToCart,
    openCart,
    siteConfig,
    setAttachedPrescription,
    notify,
  } = useStore()
  const [orders, setOrders] = useState<Order[]>([])
  const [prescriptions, setPrescriptions] = useState<PrescriptionEntry[]>([])
  const [drugLicenseNo, setDrugLicenseNo] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [reorderingId, setReorderingId] = useState<number | null>(null)
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null)
  const [error, setError] = useState('')

  const fetchMyOrders = useCallback(async () => {
    const token = getCustomerToken()
    if (!token) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await apiRequest<{
        orders: Order[]
        prescriptions?: PrescriptionEntry[]
        drugLicenseNo?: string
      }>('/api/orders/my', { token })
      setOrders(data.orders)
      setPrescriptions(data.prescriptions || [])
      setDrugLicenseNo(data.drugLicenseNo || '')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!customerLoading && customer) {
      void fetchMyOrders()
    } else if (!customerLoading) {
      setLoading(false)
    }
  }, [customer, customerLoading, fetchMyOrders])

  const handleRepeatMonthlyRefill = async (order: Order) => {
    setReorderingId(order.id)
    try {
      if (order.prescriptionUrl) {
        setAttachedPrescription({
          fileUrl: order.prescriptionUrl,
          fileName: `Rx-${order.orderNumber}`,
        })
      }
      const catalog = await apiRequest<{ products: Product[] }>('/api/products')
      const mapById = new Map(catalog.products.map((p) => [p.id, p]))
      let addedCount = 0

      for (const item of order.items) {
        const found = mapById.get(item.productId)
        if (found && found.stock > 0 && !found.isExpired) {
          addToCart(found, Math.min(found.stock, item.quantity), null)
          addedCount += 1
        }
      }

      if (addedCount > 0) {
        notify(`Added ${addedCount} medicine(s) from ${order.orderNumber} for monthly refill`, 'success')
        openCart()
      } else {
        notify('Items from this order are currently out of stock', 'error')
      }
    } catch {
      notify('Unable to load catalog for reorder', 'error')
    } finally {
      setReorderingId(null)
    }
  }

  if (customerLoading || loading) {
    return (
      <div className="page-loading-shell" role="status">
        <div className="spinner" />
      </div>
    )
  }

  if (!customer) {
    return (
      <main className="container checkout-main">
        <section className="empty-state-box">
          <h1>Sign in to view orders &amp; prescriptions</h1>
          <Link to="/login?redirect=/orders" className="btn btn-primary">
            Sign In
          </Link>
        </section>
      </main>
    )
  }

  return (
    <main className="container checkout-main">
      <div className="section-heading-bar">
        <div>
          <h1 className="page-main-title">My Orders &amp; Prescriptions</h1>
          <p className="muted-copy">
            Live delivery status, 1-click monthly medicine refills &amp; GST tax invoices
          </p>
        </div>
        <Link to="/" className="btn btn-outline btn-sm">
          Shop Medicines
        </Link>
      </div>

      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={fetchMyOrders}>
            Retry
          </button>
        </div>
      )}

      {orders.some((o) => o.paymentStatus === 'PAID') && (() => {
        const latestPaid = orders.find((o) => o.paymentStatus === 'PAID')!
        const daysUsed = Math.min(
          30,
          Math.max(1, Math.floor((Date.now() - Date.parse(latestPaid.createdAt)) / 86400000) + 1),
        )
        const daysLeft = Math.max(0, 30 - daysUsed)
        const pct = Math.min(100, Math.round((daysUsed / 30) * 100))
        const isDueSoon = daysUsed >= 27
        return (
          <section className="smart-pill-tracker-card" aria-label="Smart 27-Day Pill Tracker">
            <div className="pill-tracker-top">
              <div>
                <span className={`clinical-tag ${isDueSoon ? 'tag-rx' : 'tag-teal'}`}>
                  SMART 27-DAY PILL TRACKER • DAY {daysUsed} OF 30
                </span>
                <h3>
                  {isDueSoon
                    ? `உங்கள் மாத்திரை இன்னும் ${daysLeft} நாளில் தீரப்போகிறது! மீண்டும் அனுப்பவா?`
                    : `30-நாள் மாத்திரை சுழற்சி (${latestPaid.orderNumber}) • 27-வது நாளில் ஆட்டோ நினைவூட்டல்`}
                </h3>
                <p className="muted-copy">
                  {latestPaid.items.map((i) => `${i.productName} x${i.quantity}`).join(', ')}
                </p>
              </div>
              <div className="button-pair">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={reorderingId === latestPaid.id}
                  onClick={() => void handleRepeatMonthlyRefill(latestPaid)}
                >
                  {reorderingId === latestPaid.id ? 'Adding...' : '1-Click Refill Order'}
                </button>
                <Link to={`/bill/${latestPaid.orderNumber}`} className="btn btn-outline btn-sm">
                  🔊 தமிழ் வழிகாட்டி &amp; Live Bill
                </Link>
              </div>
            </div>
            <div className="pill-tracker-progress-track">
              <div className="pill-tracker-progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </section>
        )
      })()}

      {/* Uploaded Quick Prescriptions Tracking */}
      {prescriptions.length > 0 && (
        <section className="admin-panel" style={{ marginBottom: 18 }}>
          <h2>Uploaded Doctor Prescriptions ({prescriptions.length})</h2>
          <div className="orders-stack">
            {prescriptions.map((rx) => {
              const tone =
                rx.status === 'APPROVED'
                  ? 'tag-teal'
                  : rx.status === 'REJECTED'
                    ? 'tag-rx'
                    : 'tag-neutral'
              return (
                <div key={rx.id} className="order-admin-card">
                  <div className="order-admin-header">
                    <div>
                      <span className="mono-pill">{rx.rxNumber}</span>
                      <strong>
                        {rx.deliveryMode === 'STORE_PICKUP' ? 'Store Pickup' : 'Home Delivery'}
                      </strong>
                      <span className="muted-inline">
                        {new Date(rx.createdAt).toLocaleDateString('en-IN')}
                      </span>
                    </div>
                    <div className="button-pair">
                      <span className={`clinical-tag ${tone}`}>{rx.status}</span>
                      {rx.fileUrl && (
                        <a
                          href={rx.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-outline btn-sm"
                        >
                          View Rx
                        </a>
                      )}
                    </div>
                  </div>
                  {(rx.doctorName || rx.pharmacistNotes || rx.patientNotes) && (
                    <div className="order-admin-meta">
                      {rx.doctorName && (
                        <span>
                          <strong>Doctor:</strong> {rx.doctorName}
                        </span>
                      )}
                      {rx.pharmacistNotes && (
                        <span>
                          <strong>Pharmacist Note:</strong> {rx.pharmacistNotes}
                        </span>
                      )}
                      {rx.patientNotes && (
                        <span>
                          <strong>Your Note:</strong> {rx.patientNotes}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {orders.length === 0 ? (
        <div className="empty-state-box">
          <h3>No orders placed yet</h3>
          <Link to="/" className="btn btn-primary">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="orders-stack">
          {orders.map((order) => {
            const isFailed = order.paymentStatus === 'FAILED'
            const isCancelled = order.orderStatus === 'CANCELLED'
            const activeStep = getStepIndex(order.orderStatus)

            return (
              <article key={order.id} className="order-admin-card">
                <div className="order-admin-header">
                  <div>
                    <span className="mono-pill">{order.orderNumber}</span>
                    <strong>{new Date(order.createdAt).toLocaleDateString('en-IN')}</strong>
                    <span className="clinical-tag tag-neutral">
                      {order.deliveryMode === 'STORE_PICKUP' ? 'Store Pickup' : 'Home Delivery'}
                    </span>
                    {order.prescriptionStatus && order.prescriptionStatus !== 'NOT_REQUIRED' && (
                      <span
                        className={`clinical-tag ${order.prescriptionStatus === 'APPROVED' ? 'tag-teal' : 'tag-rx'}`}
                      >
                        Rx: {order.prescriptionStatus}
                      </span>
                    )}
                  </div>
                  <div className="button-pair">
                    <span className={`clinical-tag ${isFailed || isCancelled ? 'tag-rx' : 'tag-teal'}`}>
                      {isFailed ? 'PAYMENT FAILED' : order.orderStatus}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={reorderingId === order.id}
                      onClick={() => void handleRepeatMonthlyRefill(order)}
                    >
                      {reorderingId === order.id ? 'Adding...' : 'Monthly Refill'}
                    </button>
                    {!isFailed && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setInvoiceOrder(order)}
                      >
                        GST Invoice
                      </button>
                    )}
                  </div>
                </div>

                {/* Live 4-Step Order Tracking Bar */}
                {!isFailed && !isCancelled && (
                  <div className="order-tracker-bar" aria-label="Order fulfillment progress">
                    {ORDER_STEPS.map((st, idx) => {
                      const done = idx <= activeStep
                      const label =
                        idx === 2 && order.deliveryMode === 'STORE_PICKUP'
                          ? 'Ready for Store Pickup'
                          : st.label
                      return (
                        <div key={st.key} className={`tracker-step ${done ? 'done' : ''}`}>
                          <span className="tracker-dot">{idx + 1}</span>
                          <span className="tracker-label">{label}</span>
                        </div>
                      )
                    })}
                  </div>
                )}

                {isFailed && order.failureReason && (
                  <div className="alert-banner alert-error">
                    <span>{order.failureReason}</span>
                  </div>
                )}

                <div className="order-admin-meta">
                  <span>
                    <strong>Amount:</strong> {formatRupees(order.totalAmount)}
                  </span>
                  <span>
                    <strong>Ref:</strong> <code>{order.paymentRef || '-'}</code>
                  </span>
                  <span>
                    <strong>Destination:</strong> {order.shippingCity} - {order.shippingPincode}
                  </span>
                </div>

                <div className="order-items-mini">
                  {order.items.map((item) => (
                    <div key={item.id} className="order-item-line">
                      <span>
                        {item.productName} x {item.quantity}
                        {item.batchNumber ? ` • Batch ${item.batchNumber}` : ''}
                        {item.expiryDate ? ` • Exp ${item.expiryDate}` : ''}
                      </span>
                      <strong>{formatRupees(item.lineTotal)}</strong>
                    </div>
                  ))}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Store Bill View & PNG Download Modal */}
      {invoiceOrder && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tax-invoice-title"
          onClick={() => setInvoiceOrder(null)}
        >
          <div className="modal-card modal-invoice" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar no-print">
              <strong id="tax-invoice-title">Bill #{invoiceOrder.orderNumber}</strong>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setInvoiceOrder(null)}
                aria-label="Close bill"
              >
                <CloseIcon size={17} />
              </button>
            </div>

            <StoreBillReceipt order={invoiceOrder} siteConfig={siteConfig} />
          </div>
        </div>
      )}
    </main>
  )
}
