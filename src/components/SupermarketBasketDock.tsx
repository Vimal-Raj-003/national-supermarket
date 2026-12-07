import React, { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BagIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import type { FlyingBasketToken } from '../context/StoreContext'
import { formatRupees } from '../lib/api'

function FlyingMedicineToken({ token }: { token: FlyingBasketToken }) {
  const elRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = elRef.current
    if (!el || typeof el.animate !== 'function') return

    const steps = 20
    const arcLift = Math.min(180, Math.max(80, Math.abs(token.endX - token.startX) * 0.25 + 70))
    const keyframes: Keyframe[] = []

    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps
      const x = token.startX + (token.endX - token.startX) * t
      const linearY = token.startY + (token.endY - token.startY) * t
      const arcY = linearY - Math.sin(t * Math.PI) * arcLift
      const scale = t < 0.25 ? 1 + t * 0.45 : Math.max(0.3, 1.1 - (t - 0.25) * 1.05)

      keyframes.push({
        transform: `translate3d(${x - 22}px, ${arcY - 22}px, 0) scale(${scale.toFixed(3)})`,
        opacity: t > 0.9 ? 0.35 : 1,
      })
    }

    el.animate(keyframes, {
      duration: 540,
      easing: 'cubic-bezier(0.22, 0.68, 0.36, 1)',
      fill: 'forwards',
    })
  }, [token])

  return (
    <div ref={elRef} className="flying-medicine-token" aria-hidden="true">
      <img src={token.imageUrl} alt="" />
    </div>
  )
}

export function SupermarketBasketDock() {
  const {
    cart,
    cartCount,
    cartSubtotal,
    openCart,
    setCartQuantity,
    flyingTokens,
    basketPulse,
    conveyorActive,
    attachedPrescription,
    siteConfig,
    notify,
  } = useStore()
  const location = useLocation()
  const navigate = useNavigate()

  const isStorefront = location.pathname === '/'
  const totalSavings = Math.max(
    0,
    Math.round(
      cart.reduce(
        (sum, c) =>
          sum + Math.max(c.product.mrp || c.product.price, c.product.price) * c.quantity,
        0,
      ) - cartSubtotal,
    ),
  )

  const handleCheckoutJump = () => {
    const needsRx = cart.some(
      (c) =>
        c.product.prescriptionRequired ||
        c.product.drugSchedule === 'H' ||
        c.product.drugSchedule === 'H1',
    )
    if (needsRx && !attachedPrescription) {
      openCart()
      notify('Upload doctor prescription in Cart to continue', 'info')
      return
    }
    navigate('/checkout')
  }

  return (
    <>
      {flyingTokens.length > 0 && (
        <div className="flying-tokens-layer" aria-hidden="true">
          {flyingTokens.map((t) => (
            <FlyingMedicineToken key={t.id} token={t} />
          ))}
        </div>
      )}

      {/* Only show compact Cart bar when enabled by Super Admin and items are in Cart */}
      {isStorefront && siteConfig.showFloatingCartDock && cartCount > 0 && (
        <div
          className={`supermarket-conveyor-dock has-items ${conveyorActive ? 'belt-rolling' : ''}`}
          role="region"
          aria-label="Shopping cart bar"
        >
          <div className="conveyor-belt-window">
            <div className="conveyor-rollers-track" aria-hidden="true" />
            <div className="conveyor-items-strip">
              {cart.map(({ product, quantity }) => (
                <div key={product.id} className="conveyor-pack-chip" title={product.name}>
                  <img src={product.imageUrl} alt={product.name} />
                  <span className="conveyor-pack-qty">x{quantity}</span>
                  <button
                    type="button"
                    className="conveyor-pack-minus"
                    onClick={() => setCartQuantity(product.id, quantity - 1)}
                    aria-label={`Remove one ${product.name}`}
                  >
                    -
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bucket-catcher-zone" data-basket-target="dock">
            <button
              type="button"
              className={`bucket-main-trigger ${basketPulse > 0 ? 'bucket-bounce' : ''}`}
              onClick={openCart}
              aria-label={`Open cart with ${cartCount} items`}
            >
              <BagIcon size={16} />
              <div className="bucket-meta-text">
                <strong>
                  {cartCount} in {siteConfig.cartButtonLabel || 'Basket'} • {formatRupees(cartSubtotal)}
                </strong>
                <span>
                  {totalSavings > 0 ? `Saving ₹${totalSavings} • Free Delivery` : 'Free Home Delivery'}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="btn-bucket-checkout"
              onClick={handleCheckoutJump}
            >
              Checkout
            </button>
          </div>
        </div>
      )}
    </>
  )
}
