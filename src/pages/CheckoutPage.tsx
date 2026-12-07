import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { CheckShieldIcon, PhoneCallIcon, UploadTrayIcon } from '../components/Icons'
import { StoreBillReceipt } from '../components/StoreBillReceipt'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees, getCustomerToken } from '../lib/api'
import { analyzeCartDrugSafety } from '../lib/drugSafetyEngine'
import { formatPhoneTelHref } from '../lib/siteConfig'
import type { CustomerUser, Order } from '../types'

interface CheckoutDoseDraft {
  enabled: boolean
  morning: boolean
  afternoon: boolean
  night: boolean
  durationDays: number
}

export function CheckoutPage() {
  const {
    sessionId,
    customer,
    customerLoading,
    loginCustomer,
    cart,
    cartSubtotal,
    clearCart,
    refreshCustomer,
    siteConfig,
    attachedPrescription,
    setAttachedPrescription,
    notify,
  } = useStore()

  const [deliveryMode, setDeliveryMode] = useState<'HOME_DELIVERY' | 'STORE_PICKUP'>(
    siteConfig.enableHomeDelivery ? 'HOME_DELIVERY' : 'STORE_PICKUP',
  )
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'ONLINE_UPI'>(
    siteConfig.enableOnlineSlot ? 'ONLINE_UPI' : 'COD',
  )
  const [upiRef, setUpiRef] = useState('')
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('')
  const [shipping, setShipping] = useState({
    name: '',
    phone: '',
    addressLine: '',
    city: '',
    state: 'Tamil Nadu',
    pincode: '602024',
    doctorName: '',
    prescriptionNote: '',
  })

  const [rxMode, setRxMode] = useState<'UPLOAD' | 'CALLBACK'>('UPLOAD')
  const [prescriptionUrl, setPrescriptionUrl] = useState<string>(
    () => attachedPrescription?.fileUrl || '',
  )
  const [prescriptionFileName, setPrescriptionFileName] = useState<string>(
    () => attachedPrescription?.fileName || '',
  )
  const [uploadingRx, setUploadingRx] = useState(false)
  const [pinServiceNote, setPinServiceNote] = useState<string>('')

  const [placingOrder, setPlacingOrder] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null)
  const [enableDoseReminder, setEnableDoseReminder] = useState(false)
  const [doseDrafts, setDoseDrafts] = useState<Record<number, CheckoutDoseDraft>>({})

  const getItemDoseDraft = (productId: number): CheckoutDoseDraft =>
    doseDrafts[productId] || {
      enabled: true,
      morning: false,
      afternoon: true,
      night: false,
      durationDays: 5,
    }

  const updateItemDoseDraft = (productId: number, patch: Partial<CheckoutDoseDraft>) => {
    setDoseDrafts((prev) => ({
      ...prev,
      [productId]: { ...getItemDoseDraft(productId), ...patch },
    }))
  }

  useEffect(() => {
    if (customer) {
      setShipping((prev) => ({
        ...prev,
        name: prev.name || customer.name || '',
        phone: prev.phone || customer.phone || '',
        addressLine: prev.addressLine || customer.addressLine || '',
        city: prev.city || customer.city || '',
        state: prev.state || customer.state || 'Tamil Nadu',
        pincode: prev.pincode || customer.pincode || '602024',
      }))
    }
  }, [customer])

  useEffect(() => {
    const cleanPin = shipping.pincode.replace(/\D/g, '')
    if (deliveryMode !== 'HOME_DELIVERY' || cleanPin.length !== 6) {
      setPinServiceNote('')
      return
    }
    let cancelled = false
    void apiRequest<{ message: string }>(`/api/serviceability?pincode=${cleanPin}`)
      .then((res) => {
        if (!cancelled) setPinServiceNote(res.message)
      })
      .catch(() => {
        if (!cancelled) setPinServiceNote('')
      })
    return () => {
      cancelled = true
    }
  }, [shipping.pincode, deliveryMode])

  useEffect(() => {
    if (!siteConfig.enableHomeDelivery && deliveryMode === 'HOME_DELIVERY') {
      setDeliveryMode('STORE_PICKUP')
    } else if (!siteConfig.enableStorePickup && deliveryMode === 'STORE_PICKUP') {
      setDeliveryMode('HOME_DELIVERY')
    }
  }, [siteConfig.enableHomeDelivery, siteConfig.enableStorePickup, deliveryMode])

  useEffect(() => {
    if (!siteConfig.enableCodPayment && paymentMethod === 'COD') {
      setPaymentMethod('ONLINE_UPI')
    } else if (!siteConfig.enableOnlineSlot && paymentMethod === 'ONLINE_UPI') {
      setPaymentMethod('COD')
    }
  }, [siteConfig.enableCodPayment, siteConfig.enableOnlineSlot, paymentMethod])

  const rxItems = cart.filter(
    (c) =>
      c.product.prescriptionRequired ||
      c.product.drugSchedule === 'H' ||
      c.product.drugSchedule === 'H1',
  )
  const hasRxItems = rxItems.length > 0
  const deliveryFee =
    deliveryMode === 'STORE_PICKUP'
      ? 0
      : siteConfig.freeDeliveryMinAmount > 0 && cartSubtotal < siteConfig.freeDeliveryMinAmount
        ? siteConfig.deliveryFeeAmount
        : 0
  const grandTotal = Math.round((cartSubtotal + deliveryFee) * 100) / 100
  const shopUpiId = (siteConfig.upiId || '9943200746@upi').trim()
  const upiIntentHref = `upi://pay?pa=${encodeURIComponent(shopUpiId)}&pn=${encodeURIComponent(
    siteConfig.pharmacyNameEn || 'National Supermarket',
  )}&am=${grandTotal.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Pharmacy Medicine Order')}`

  useEffect(() => {
    if (paymentMethod !== 'ONLINE_UPI' || grandTotal <= 0) return
    void QRCode.toDataURL(upiIntentHref, { width: 176, margin: 1 })
      .then((url) => setUpiQrDataUrl(url))
      .catch(() => setUpiQrDataUrl(''))
  }, [paymentMethod, grandTotal, upiIntentHref])

  const handleRxFileChange = async (file: File | null) => {
    if (!file) return
    setUploadingRx(true)
    setCheckoutError('')
    try {
      const fd = new FormData()
      fd.append('prescription', file)
      const res = await apiRequest<{ fileUrl: string }>('/api/prescriptions/upload', {
        method: 'POST',
        body: fd,
        isFormData: true,
      })
      setPrescriptionUrl(res.fileUrl)
      setPrescriptionFileName(file.name)
      setAttachedPrescription({ fileUrl: res.fileUrl, fileName: file.name })
      notify('Prescription attached', 'success')
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Prescription upload failed.')
    } finally {
      setUploadingRx(false)
    }
  }

  if (customerLoading) {
    return (
      <div className="page-loading-shell" role="status">
        <div className="spinner" />
      </div>
    )
  }

  if (completedOrder) {
    return (
      <main className="container checkout-main">
        <section className="order-confirmed-card" aria-labelledby="order-success-title">
          <div className="payment-success-badge">
            <CheckShieldIcon size={18} />
            <span>
              {completedOrder.paymentStatus === 'COD_PENDING'
                ? `Order Confirmed • Cash on Delivery (Pay ${formatRupees(completedOrder.totalAmount)} on Delivery)`
                : 'UPI Payment Recorded • Order Confirmed'}
            </span>
          </div>
          <h1 id="order-success-title">Thank you, {completedOrder.customerName}!</h1>

          <StoreBillReceipt order={completedOrder} siteConfig={siteConfig} autoSaveToServer />

          <div className="button-pair no-print" style={{ marginTop: 14 }}>
            <Link to="/orders" className="btn btn-primary btn-sm">
              My Orders
            </Link>
            <Link to="/" className="btn btn-outline btn-sm">
              Continue Shopping
            </Link>
          </div>
        </section>
      </main>
    )
  }

  if (cart.length === 0) {
    return (
      <main className="container checkout-main">
        <section className="empty-state-box">
          <h1>Your cart is empty</h1>
          <Link to="/" className="btn btn-primary btn-sm">
            Browse Medicines
          </Link>
        </section>
      </main>
    )
  }

  if (!siteConfig.acceptingOnlineOrders) {
    return (
      <main className="container checkout-main">
        <section className="empty-state-box">
          <h1>Online Orders Paused</h1>
          <p className="muted-copy">{siteConfig.orderPausedMessage}</p>
          <div className="button-pair centered-pair">
            <a href={formatPhoneTelHref(siteConfig.phoneDisplay)} className="btn btn-primary btn-sm">
              <PhoneCallIcon size={14} /> Call {siteConfig.phoneDisplay}
            </a>
            <Link to="/" className="btn btn-outline btn-sm">
              Back to Storefront
            </Link>
          </div>
        </section>
      </main>
    )
  }

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    setCheckoutError('')

    if (hasRxItems && !prescriptionUrl) {
      setCheckoutError(
        'Doctor prescription upload is mandatory to purchase Prescription medicines.',
      )
      return
    }
    if (paymentMethod === 'ONLINE_UPI' && upiRef.trim().replace(/\D/g, '').length < 4) {
      setCheckoutError(
        'Scan the UPI QR or pay via GPay/PhonePe, then enter at least the last 4 digits of your UPI Transaction / UTR No.',
      )
      return
    }

    setPlacingOrder(true)
    try {
      const token = getCustomerToken()
      const doseSchedulesPayload = enableDoseReminder
        ? cart
            .map(({ product }) => {
              const d = getItemDoseDraft(product.id)
              if (!d.enabled || (!d.morning && !d.afternoon && !d.night)) return null
              return {
                medicineName: product.name,
                morning: d.morning,
                afternoon: d.afternoon,
                night: d.night,
                foodTiming: 'AFTER_FOOD',
                durationDays: d.durationDays,
              }
            })
            .filter(Boolean)
        : []

      const res = await apiRequest<{
        order: Order
        token?: string
        user?: CustomerUser
      }>('/api/checkout/place-order', {
        method: 'POST',
        token,
        body: {
          sessionId,
          deliveryMode,
          paymentMethod,
          upiRef: paymentMethod === 'ONLINE_UPI' ? upiRef.trim() : '',
          prescriptionUrl: hasRxItems ? prescriptionUrl : '',
          rxVerificationMode: hasRxItems ? 'UPLOAD' : 'NONE',
          items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
          doseSchedules: doseSchedulesPayload,
          shipping:
            deliveryMode === 'STORE_PICKUP'
              ? {
                  ...shipping,
                  addressLine: 'Store Pickup - National Supermarket',
                  city: 'Local Store',
                  pincode: '602024',
                }
              : shipping,
        },
      })
      clearCart()
      setAttachedPrescription(null)
      if (res.token && res.user) {
        loginCustomer(res.token, res.user)
      } else {
        await refreshCustomer()
      }
      setCompletedOrder(res.order)
      notify(`Order ${res.order.orderNumber} placed successfully!`, 'success')
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to place order.')
    } finally {
      setPlacingOrder(false)
    }
  }

  return (
    <main className="container checkout-main">
      <h1 className="page-main-title">Checkout</h1>

      {checkoutError && (
        <div className="alert-banner alert-error" role="alert">
          {checkoutError}
        </div>
      )}

      <div className="checkout-grid">
        <form
          id="checkout-shipping-form"
          onSubmit={handlePlaceOrder}
          className="admin-panel stacked-form"
        >
          <h2>1. Delivery or Store Pickup</h2>
          <div className="delivery-mode-switch" role="radiogroup" aria-label="Fulfillment method">
            {siteConfig.enableHomeDelivery && (
              <button
                type="button"
                className={`mode-switch-btn ${deliveryMode === 'HOME_DELIVERY' ? 'active' : ''}`}
                onClick={() => setDeliveryMode('HOME_DELIVERY')}
              >
                <strong>
                  {siteConfig.freeDeliveryMinAmount > 0
                    ? `Home Delivery (Free above ${formatRupees(siteConfig.freeDeliveryMinAmount)})`
                    : 'Free Home Delivery'}
                </strong>
                <span>Local express zone (30-60 mins)</span>
              </button>
            )}
            {siteConfig.enableStorePickup && (
              <button
                type="button"
                className={`mode-switch-btn ${deliveryMode === 'STORE_PICKUP' ? 'active' : ''}`}
                onClick={() => setDeliveryMode('STORE_PICKUP')}
              >
                <strong>Store Pickup</strong>
                <span>Ready in 15 mins at shop</span>
              </button>
            )}
          </div>

          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="ship-name">Full Name *</label>
              <input
                id="ship-name"
                type="text"
                required
                value={shipping.name}
                onChange={(e) => setShipping({ ...shipping, name: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="ship-phone">Mobile Number *</label>
              <input
                id="ship-phone"
                type="tel"
                required
                placeholder="10-digit mobile"
                value={shipping.phone}
                onChange={(e) => setShipping({ ...shipping, phone: e.target.value })}
              />
            </div>
          </div>

          {deliveryMode === 'STORE_PICKUP' ? (
            <div className="pickup-store-card">
              <strong>Pickup Counter: {siteConfig.pharmacyNameEn}</strong>
              <p className="muted-copy">{siteConfig.addressFull}</p>
            </div>
          ) : (
            <>
              <div className="form-field">
                <label htmlFor="ship-addr">Door No. &amp; Street *</label>
                <textarea
                  id="ship-addr"
                  rows={2}
                  required
                  placeholder="House no., street, landmark"
                  value={shipping.addressLine}
                  onChange={(e) => setShipping({ ...shipping, addressLine: e.target.value })}
                />
              </div>

              <div className="form-grid-three">
                <div className="form-field">
                  <label htmlFor="ship-city">City / Area *</label>
                  <input
                    id="ship-city"
                    type="text"
                    required
                    value={shipping.city}
                    onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="ship-state">State *</label>
                  <input
                    id="ship-state"
                    type="text"
                    required
                    value={shipping.state}
                    onChange={(e) => setShipping({ ...shipping, state: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="ship-pin">PIN Code *</label>
                  <input
                    id="ship-pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={shipping.pincode}
                    onChange={(e) => setShipping({ ...shipping, pincode: e.target.value })}
                  />
                </div>
              </div>
              {pinServiceNote && <div className="pin-service-note">{pinServiceNote}</div>}
            </>
          )}

          {hasRxItems && (
            <div className="rx-checkout-gate">
              <div className="rx-gate-header">
                <span className="clinical-tag tag-rx">Prescription Mandatory</span>
                <strong>Rx Medicines ({rxItems.length})</strong>
              </div>
              <p className="muted-copy">
                Prescription required for:{' '}
                <strong>{rxItems.map((i) => i.product.name).join(', ')}</strong>
              </p>

              <div className="rx-drop-box" style={{ marginTop: 8 }}>
                <label htmlFor="checkout-rx-file" className="btn btn-primary btn-sm">
                  <UploadTrayIcon size={14} />
                  {uploadingRx
                    ? 'Uploading...'
                    : prescriptionUrl
                      ? 'Change Prescription'
                      : 'Upload Prescription'}
                </label>
                <input
                  id="checkout-rx-file"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  className="sr-only-input"
                  onChange={(e) => void handleRxFileChange(e.target.files?.[0] || null)}
                />
                <span className="muted-inline">
                  {prescriptionUrl
                    ? `Uploaded: ${prescriptionFileName || 'Prescription ready'}`
                    : 'Upload JPG / PNG / PDF to unlock order'}
                </span>
              </div>
            </div>
          )}

          <div className="dose-reminder-checkout-box">
            <label className="dose-toggle-head">
              <input
                type="checkbox"
                checked={enableDoseReminder}
                onChange={(e) => setEnableDoseReminder(e.target.checked)}
              />
              <span>
                <strong>மாத்திரை நேர நினைவூட்டி (Morning / Afternoon / Night Reminder)</strong>
              </span>
            </label>
            {enableDoseReminder && (
              <div className="dose-checkout-list">
                {cart.map(({ product }) => {
                  const d = getItemDoseDraft(product.id)
                  return (
                    <div key={product.id} className="dose-checkout-row">
                      <span className="dose-med-label">{product.name}</span>
                      <div className="dose-slot-pills">
                        <label>
                          <input
                            type="checkbox"
                            checked={d.morning}
                            onChange={(e) =>
                              updateItemDoseDraft(product.id, { morning: e.target.checked })
                            }
                          />
                          காலை
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={d.afternoon}
                            onChange={(e) =>
                              updateItemDoseDraft(product.id, { afternoon: e.target.checked })
                            }
                          />
                          மதியம்
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={d.night}
                            onChange={(e) =>
                              updateItemDoseDraft(product.id, { night: e.target.checked })
                            }
                          />
                          இரவு
                        </label>
                      </div>
                      <label className="dose-days-inline">
                        Days:
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={d.durationDays}
                          onChange={(e) =>
                            updateItemDoseDraft(product.id, {
                              durationDays: Math.max(1, Number(e.target.value) || 5),
                            })
                          }
                        />
                      </label>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <h2>2. Select Payment Method (பேமெண்ட் முறை)</h2>
          <div className="ecom-payment-stack" role="radiogroup" aria-label="Payment method">
            {siteConfig.enableOnlineSlot && (
              <div
                role="radio"
                aria-checked={paymentMethod === 'ONLINE_UPI'}
                tabIndex={0}
                className={`ecom-pay-option-card ${paymentMethod === 'ONLINE_UPI' ? 'selected' : ''}`}
                onClick={() => setPaymentMethod('ONLINE_UPI')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setPaymentMethod('ONLINE_UPI')
                  }
                }}
              >
                <div className="ecom-pay-header">
                  <span className="ecom-radio-dot" aria-hidden="true" />
                  <div className="ecom-pay-title-wrap">
                    <div className="ecom-pay-title-row">
                      <strong>Pay Online via UPI</strong>{' '}
                      <span className="ecom-pay-badge">GPay • PhonePe • Paytm</span>
                    </div>
                    <span>Scan QR or pay directly via any UPI app (₹0 extra fee)</span>
                  </div>
                </div>

                {paymentMethod === 'ONLINE_UPI' && (
                  <div
                    className="ecom-upi-expand-box"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    {upiQrDataUrl && (
                      <img
                        src={upiQrDataUrl}
                        alt={`Scan to pay ${formatRupees(grandTotal)}`}
                        className="ecom-upi-qr-img"
                      />
                    )}
                    <div className="ecom-upi-right">
                      <strong>Pay Exact {formatRupees(grandTotal)}</strong>
                      <span className="muted-copy" style={{ display: 'block', fontSize: 12 }}>
                        UPI ID: <code>{shopUpiId}</code>
                      </span>
                      <div className="ecom-upi-apps-row">
                        <a href={upiIntentHref} className="btn btn-outline btn-sm">
                          Open UPI App (GPay / PhonePe / Paytm)
                        </a>
                      </div>
                      <div className="form-field" style={{ marginTop: 6 }}>
                        <label htmlFor="upi-utr-input">
                          Enter UPI Ref / UTR No. (Last 4 or 12 digits) *
                        </label>
                        <input
                          id="upi-utr-input"
                          type="text"
                          inputMode="numeric"
                          maxLength={16}
                          placeholder="e.g. 4329 or 432918273645"
                          value={upiRef}
                          onChange={(e) => setUpiRef(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {siteConfig.enableCodPayment && (
              <div
                role="radio"
                aria-checked={paymentMethod === 'COD'}
                tabIndex={0}
                className={`ecom-pay-option-card ${paymentMethod === 'COD' ? 'selected' : ''}`}
                onClick={() => setPaymentMethod('COD')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setPaymentMethod('COD')
                  }
                }}
              >
                <div className="ecom-pay-header">
                  <span className="ecom-radio-dot" aria-hidden="true" />
                  <div className="ecom-pay-title-wrap">
                    <div className="ecom-pay-title-row">
                      <strong>Cash on Delivery (COD)</strong>{' '}
                      <span className="ecom-cod-badge">Pay at Doorstep</span>
                    </div>
                    <span>
                      மருந்து கைக்கு வந்தவுடன் பணம் (Cash) அல்லது GPay செலுத்தலாம்
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </form>

        <aside className="admin-panel checkout-summary-panel" aria-label="Order summary">
          <h2>Cart Summary</h2>

          {analyzeCartDrugSafety(cart).map((al) => (
            <div
              key={al.id}
              className={`drug-safety-alert sev-${al.severity}`}
              style={{ marginBottom: 8 }}
            >
              <strong>⚠️ {al.titleTa}</strong>
              <p>{al.detailTa}</p>
            </div>
          ))}

          <div className="checkout-items-list">
            {cart.map(({ product, quantity }) => (
              <div key={product.id} className="checkout-item-row">
                <div>
                  <strong>{product.name}</strong>
                  <div className="muted-copy">
                    Qty: {quantity} • GST {product.gstPercent}%
                  </div>
                </div>
                <strong>{formatRupees(product.price * quantity)}</strong>
              </div>
            ))}
          </div>

          <div className="checkout-totals">
            <div className="bill-row">
              <span>Subtotal</span>
              <span>{formatRupees(cartSubtotal)}</span>
            </div>
            <div className="bill-row">
              <span>Delivery</span>
              <span className="text-ok">
                {deliveryFee > 0 ? formatRupees(deliveryFee) : 'Free'}
              </span>
            </div>
            <div className="bill-row bill-total">
              <span>Total</span>
              <strong>{formatRupees(grandTotal)}</strong>
            </div>
          </div>

          <button
            type="submit"
            form="checkout-shipping-form"
            className="btn btn-primary btn-block"
            disabled={placingOrder || uploadingRx || (hasRxItems && !prescriptionUrl)}
          >
            {placingOrder
              ? 'Confirming Order...'
              : hasRxItems && !prescriptionUrl
                ? 'Upload Prescription Above to Order'
                : paymentMethod === 'COD'
                  ? `Place COD Order • ${formatRupees(grandTotal)}`
                  : `Verify UPI & Place Order • ${formatRupees(grandTotal)}`}
          </button>

          <div className="razorpay-trust-note">
            <CheckShieldIcon size={14} />
            <span>Genuine Pharmacy Billing • Free Local Delivery</span>
          </div>
        </aside>
      </div>
    </main>
  )
}
