import React, { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { BagIcon, CloseIcon, UploadTrayIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees } from '../lib/api'
import { analyzeCartDrugSafety } from '../lib/drugSafetyEngine'

export function CartDrawer() {
  const {
    cart,
    cartCount,
    cartSubtotal,
    isCartOpen,
    closeCart,
    setCartQuantity,
    removeFromCart,
    clearCart,
    customer,
    attachedPrescription,
    setAttachedPrescription,
    notify,
  } = useStore()
  const navigate = useNavigate()
  const hasRxInCart = cart.some(
    (c) =>
      c.product.prescriptionRequired ||
      c.product.drugSchedule === 'H' ||
      c.product.drugSchedule === 'H1',
  )
  const rxMissing = hasRxInCart && !attachedPrescription
  const safetyAlerts = analyzeCartDrugSafety(cart)
  const totalMrp = cart.reduce(
    (sum, item) => sum + Math.max(item.product.mrp || item.product.price, item.product.price) * item.quantity,
    0,
  )
  const totalSavings = Math.max(0, Math.round(totalMrp - cartSubtotal))

  const handleDrawerRxUpload = async (file: File | null) => {
    if (!file) return
    try {
      const fd = new FormData()
      fd.append('prescription', file)
      const res = await apiRequest<{ fileUrl: string }>('/api/prescriptions/upload', {
        method: 'POST',
        body: fd,
        isFormData: true,
      })
      setAttachedPrescription({ fileUrl: res.fileUrl, fileName: file.name })
      notify('Prescription attached!', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'error')
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCartOpen) closeCart()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isCartOpen, closeCart])

  if (!isCartOpen) return null

  const handleProceed = () => {
    closeCart()
    navigate('/checkout')
  }

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={closeCart}
    >
      <aside className="cart-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title-group">
            <BagIcon size={20} />
            <h2 id="cart-drawer-title">Your Cart{cartCount > 0 ? ` (${cartCount})` : ''}</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={closeCart}
            aria-label="Close cart"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {cart.length === 0 ? (
          <div className="drawer-empty">
            <h3>Your cart is empty</h3>
            <p className="muted-copy">
              Add farm-fresh produce, rice, oils, dairy &amp; daily essentials to begin.
            </p>
            <button type="button" className="btn btn-primary" onClick={closeCart}>
              Continue Shopping
            </button>
          </div>
        ) : (
          <>
            <div className="drawer-items">
              {cart.map(({ product, quantity }) => (
                <div key={product.id} className="drawer-item-card">
                  <img src={product.imageUrl} alt={product.name} className="drawer-item-thumb" />
                  <div className="drawer-item-body">
                    <div className="drawer-item-top">
                      <strong>{product.name}</strong>
                    </div>
                    <span className="drawer-item-sub">{product.packSize}</span>
                    <div className="drawer-item-bottom">
                      <div className="qty-stepper qty-sm" aria-label={`Quantity for ${product.name}`}>
                        <button
                          type="button"
                          onClick={() => setCartQuantity(product.id, quantity - 1)}
                          aria-label={`Decrease ${product.name}`}
                        >
                          -
                        </button>
                        <span>{quantity}</span>
                        <button
                          type="button"
                          onClick={() => setCartQuantity(product.id, quantity + 1)}
                          disabled={quantity >= product.stock}
                          aria-label={`Increase ${product.name}`}
                        >
                          +
                        </button>
                      </div>
                      <div className="drawer-price-group">
                        <strong>{formatRupees(product.price * quantity)}</strong>
                        <button
                          type="button"
                          className="text-remove-btn"
                          onClick={() => removeFromCart(product.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="drawer-footer">
              {safetyAlerts.length > 0 && (
                <div className="drug-safety-stack" role="region" aria-label="Drug safety alerts">
                  {safetyAlerts.map((al) => (
                    <div key={al.id} className={`drug-safety-alert sev-${al.severity}`}>
                      <strong>⚠️ {al.titleTa}</strong>
                      <p>{al.detailTa}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="sm-free-delivery-banner">
                <strong>Complimentary Home Delivery</strong>
                {totalSavings > 0 && (
                  <span>You save ₹{totalSavings} on MRP with this order</span>
                )}
              </div>

              <div className="bill-row">
                <span>Delivery</span>
                <span className="text-ok">Free</span>
              </div>
              {totalSavings > 0 && (
                <div className="bill-row">
                  <span>Your Total Savings</span>
                  <strong style={{ color: 'var(--accent-rx)' }}>- {formatRupees(totalSavings)}</strong>
                </div>
              )}
              <div className="bill-row bill-total">
                <span>Total</span>
                <strong>{formatRupees(cartSubtotal)}</strong>
              </div>

              {rxMissing && (
                <div className="rx-inline-upload-box" style={{ margin: '4px 0 8px' }}>
                  <div className="rx-inline-top">
                    <strong>Prescription required for Rx items</strong>
                    <label htmlFor="drawer-rx-file" className="btn btn-primary btn-sm">
                      <UploadTrayIcon size={13} /> Upload Rx
                    </label>
                    <input
                      id="drawer-rx-file"
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                      className="sr-only-input"
                      onChange={(e) => void handleDrawerRxUpload(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={rxMissing}
                onClick={handleProceed}
              >
                {rxMissing
                  ? 'Upload Prescription Above'
                  : `Checkout • ${formatRupees(cartSubtotal)}`}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm btn-block"
                onClick={clearCart}
              >
                Clear Cart
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
