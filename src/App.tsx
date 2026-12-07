import React, { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { CartDrawer } from './components/CartDrawer'
import { Footer } from './components/Footer'
import { CloseIcon } from './components/Icons'
import { Navbar } from './components/Navbar'
import { PharmacyChatbot } from './components/PharmacyChatbot'
import { SupermarketBasketDock } from './components/SupermarketBasketDock'
import { StoreProvider, useStore } from './context/StoreContext'
import { CheckoutPage } from './pages/CheckoutPage'
import { CustomerAuthPage } from './pages/CustomerAuthPage'
import { DoctorsPage } from './pages/DoctorsPage'
import { OrdersPage } from './pages/OrdersPage'
import { PublicBillGuidePage } from './pages/PublicBillGuidePage'
import { StorefrontPage } from './pages/StorefrontPage'
import { SuperAdminPage } from './pages/SuperAdminPage'

function ScrollAndHashManager() {
  const { pathname, hash } = useLocation()

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1))
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' })
        return
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname, hash])

  return null
}

function ToastViewport() {
  const { toasts, dismissToast } = useStore()
  if (toasts.length === 0) return null

  return (
    <div className="toast-viewport" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-card toast-${t.tone}`}>
          <span>{t.text}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}

function CustomerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <Navbar />
      <CartDrawer />
      {children}
      <SupermarketBasketDock />
      <PharmacyChatbot />
      <Footer />
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <StoreProvider>
        <ScrollAndHashManager />
        <ToastViewport />
        <Routes>
          <Route
            path="/"
            element={
              <CustomerLayout>
                <StorefrontPage />
              </CustomerLayout>
            }
          />
          <Route
            path="/doctors"
            element={
              <CustomerLayout>
                <DoctorsPage />
              </CustomerLayout>
            }
          />
          <Route
            path="/login"
            element={
              <CustomerLayout>
                <CustomerAuthPage mode="login" />
              </CustomerLayout>
            }
          />
          <Route
            path="/register"
            element={
              <CustomerLayout>
                <CustomerAuthPage mode="register" />
              </CustomerLayout>
            }
          />
          <Route
            path="/checkout"
            element={
              <CustomerLayout>
                <CheckoutPage />
              </CustomerLayout>
            }
          />
          <Route
            path="/orders"
            element={
              <CustomerLayout>
                <OrdersPage />
              </CustomerLayout>
            }
          />
          <Route
            path="/bill/:orderNumber"
            element={
              <CustomerLayout>
                <PublicBillGuidePage />
              </CustomerLayout>
            }
          />
          <Route path="/super-admin" element={<SuperAdminPage />} />
        </Routes>
      </StoreProvider>
    </BrowserRouter>
  )
}
