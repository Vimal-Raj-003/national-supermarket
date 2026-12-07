import React, { useEffect, useRef, useState } from 'react'
import { CheckShieldIcon, UploadTrayIcon } from './Icons'
import { useStore } from '../context/StoreContext'
import { apiRequest, formatRupees, getSuperAdminToken } from '../lib/api'
import {
  DEFAULT_GALLERY_SLIDES,
  DEFAULT_SITE_CONFIG,
  THEME_PRESETS,
} from '../lib/siteConfig'
import type { DoctorProfile, SiteConfig } from '../types'

type CmsSubTab = 'theme' | 'brand' | 'sections' | 'checkout' | 'doctors'

interface WebsiteThemeControlPanelProps {
  initialConfig?: SiteConfig
  initialDoctors?: DoctorProfile[]
  onSaved: () => Promise<void>
}

const EMPTY_DOCTOR_FORM = {
  id: 0,
  name: '',
  qualification: 'MBBS, MD',
  specialty: 'General Physician',
  experienceYears: '10',
  languages: 'Tamil, English',
  timings: 'Mon - Sat: 10:00 AM - 8:00 PM',
  fee: '250',
  mode: 'Phone / Video Consult & Rx',
  location: 'Store & Online Desk',
}

export function WebsiteThemeControlPanel({
  initialConfig,
  initialDoctors,
  onSaved,
}: WebsiteThemeControlPanelProps) {
  const { siteConfig, updateLocalSiteConfig, notify } = useStore()
  const [subTab, setSubTab] = useState<CmsSubTab>('theme')
  const [draft, setDraft] = useState<SiteConfig>(() => initialConfig || siteConfig || DEFAULT_SITE_CONFIG)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadingAsset, setUploadingAsset] = useState(false)
  const [slideCaption, setSlideCaption] = useState('')

  const [doctors, setDoctors] = useState<DoctorProfile[]>(initialDoctors || [])
  const [docForm, setDocForm] = useState(EMPTY_DOCTOR_FORM)
  const [savingDoc, setSavingDoc] = useState(false)

  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const heroInputRef = useRef<HTMLInputElement | null>(null)
  const slideInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (initialConfig && !dirty) {
      setDraft(initialConfig)
    }
  }, [initialConfig, dirty])

  useEffect(() => {
    if (initialDoctors) {
      setDoctors(initialDoctors)
    }
  }, [initialDoctors])

  const patchDraft = (partial: Partial<SiteConfig>, livePreview = true) => {
    const next = { ...draft, ...partial }
    setDraft(next)
    setDirty(true)
    if (livePreview) {
      updateLocalSiteConfig(next)
    }
  }

  const handleSelectPreset = (presetId: (typeof THEME_PRESETS)[number]['id']) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    patchDraft(
      {
        themePreset: preset.id,
        colorMode: preset.colorMode,
        primaryColor: preset.primaryColor,
        primaryHoverColor: preset.primaryHoverColor,
        accentColor: preset.accentColor,
        canvasColor: preset.canvasColor,
        surfaceColor: preset.surfaceColor,
        tintColor: preset.tintColor,
        ribbonBgColor: preset.ribbonBgColor,
        departmentBarBgColor: preset.departmentBarBgColor,
      },
      true,
    )
  }

  const handleCustomColor = (field: keyof SiteConfig, hexValue: string) => {
    patchDraft(
      {
        themePreset: 'custom',
        [field]: hexValue,
      } as Partial<SiteConfig>,
      true,
    )
  }

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setSaving(true)
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/site-config', {
        method: 'PUT',
        token: getSuperAdminToken(),
        body: draft,
      })
      setDraft(res.siteConfig)
      updateLocalSiteConfig(res.siteConfig)
      setDirty(false)
      notify('Website theme & frontend controls published live!', 'success')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save website settings.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/site-config/reset', {
        method: 'POST',
        token: getSuperAdminToken(),
      })
      setDraft(res.siteConfig)
      updateLocalSiteConfig(res.siteConfig)
      setDirty(false)
      notify('Reset to default National Supermarket theme & settings', 'info')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleUploadLogo = async (file: File | null) => {
    if (!file) return
    setUploadingAsset(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/site-config/logo', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: fd,
        isFormData: true,
      })
      setDraft(res.siteConfig)
      updateLocalSiteConfig(res.siteConfig)
      notify('Custom pharmacy logo uploaded!', 'success')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Logo upload failed.', 'error')
    } finally {
      setUploadingAsset(false)
      if (logoInputRef.current) logoInputRef.current.value = ''
    }
  }

  const handleClearLogo = async () => {
    setUploadingAsset(true)
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/site-config/logo', {
        method: 'DELETE',
        token: getSuperAdminToken(),
      })
      setDraft(res.siteConfig)
      updateLocalSiteConfig(res.siteConfig)
      notify('Restored default pharmacy logo', 'info')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to clear logo.', 'error')
    } finally {
      setUploadingAsset(false)
    }
  }

  const handleUploadHeroBanner = async (file: File | null) => {
    if (!file) return
    setUploadingAsset(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/hero-banner', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: fd,
        isFormData: true,
      })
      if (res.siteConfig) {
        setDraft(res.siteConfig)
        updateLocalSiteConfig(res.siteConfig)
      }
      notify('Hero banner updated live!', 'success')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Banner upload failed.', 'error')
    } finally {
      setUploadingAsset(false)
      if (heroInputRef.current) heroInputRef.current.value = ''
    }
  }

  const handleClearHeroBanner = async () => {
    setUploadingAsset(true)
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/admin/hero-banner', {
        method: 'DELETE',
        token: getSuperAdminToken(),
      })
      if (res.siteConfig) {
        setDraft(res.siteConfig)
        updateLocalSiteConfig(res.siteConfig)
      }
      notify('Hero banner removed', 'info')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to clear banner.', 'error')
    } finally {
      setUploadingAsset(false)
    }
  }

  const handleUploadGallerySlide = async (file: File | null) => {
    if (!file) return
    setUploadingAsset(true)
    try {
      const fd = new FormData()
      fd.append('image', file)
      fd.append('title', slideCaption.trim() || `${draft.pharmacyNameEn} Store Photo`)
      const res = await apiRequest<{ siteConfig: SiteConfig }>(
        '/api/admin/site-config/gallery-slide',
        {
          method: 'POST',
          token: getSuperAdminToken(),
          body: fd,
          isFormData: true,
        },
      )
      setDraft(res.siteConfig)
      updateLocalSiteConfig(res.siteConfig)
      setSlideCaption('')
      notify('Store photo added to carousel!', 'success')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Photo upload failed.', 'error')
    } finally {
      setUploadingAsset(false)
      if (slideInputRef.current) slideInputRef.current.value = ''
    }
  }

  const handleRemoveSlide = (slideId: string) => {
    const remaining = (draft.gallerySlides || []).filter((s) => s.id !== slideId)
    patchDraft(
      {
        gallerySlides: remaining.length > 0 ? remaining : DEFAULT_GALLERY_SLIDES,
      },
      true,
    )
  }

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingDoc(true)
    try {
      const res = await apiRequest<{ doctorsDirectory: DoctorProfile[] }>('/api/admin/doctors', {
        method: 'POST',
        token: getSuperAdminToken(),
        body: {
          id: docForm.id,
          name: docForm.name.trim(),
          qualification: docForm.qualification.trim(),
          specialty: docForm.specialty.trim(),
          experienceYears: Number(docForm.experienceYears || 10),
          languages: docForm.languages.trim(),
          timings: docForm.timings.trim(),
          fee: Number(docForm.fee || 250),
          mode: docForm.mode.trim(),
          location: docForm.location.trim(),
        },
      })
      setDoctors(res.doctorsDirectory)
      setDocForm(EMPTY_DOCTOR_FORM)
      notify(docForm.id > 0 ? 'Doctor profile updated!' : 'New doctor added to frontend!', 'success')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save doctor.', 'error')
    } finally {
      setSavingDoc(false)
    }
  }

  const handleDeleteDoctor = async (id: number) => {
    try {
      const res = await apiRequest<{ doctorsDirectory: DoctorProfile[] }>(
        `/api/admin/doctors/${id}`,
        {
          method: 'DELETE',
          token: getSuperAdminToken(),
        },
      )
      setDoctors(res.doctorsDirectory)
      notify('Doctor removed from directory', 'info')
      await onSaved()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to remove doctor.', 'error')
    }
  }

  return (
    <section className="sa-page-stack" aria-label="Website Theme and Full Frontend Control">
      {/* Live Storefront Miniature Preview */}
      <div className="cms-live-preview-card">
        {draft.showTopRibbon && (
          <div className="cms-preview-ribbon" style={{ background: draft.ribbonBgColor }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {draft.ribbonBadgeText && (
                <strong
                  style={{
                    background: draft.accentColor,
                    color: '#fff',
                    padding: '2px 7px',
                    borderRadius: 4,
                    fontSize: 10,
                  }}
                >
                  {draft.ribbonBadgeText}
                </strong>
              )}
              <span>{draft.storeHours}</span>
            </span>
            <strong
              style={{
                background: '#ffffff',
                color: draft.primaryColor,
                padding: '2px 10px',
                borderRadius: 999,
              }}
            >
              {draft.showPhoneInTopRibbon ? draft.phoneDisplay : draft.ribbonCallLabel}
            </strong>
          </div>
        )}

        <div
          className="cms-preview-header"
          style={{
            background: draft.surfaceColor,
            color: draft.colorMode === 'dark' ? '#f8fafc' : '#162235',
          }}
        >
          <div>
            <strong style={{ fontSize: 15 }}>{draft.pharmacyNameEn}</strong>
            {draft.pharmacyNameTa && (
              <span style={{ marginLeft: 8, fontSize: 12, color: draft.primaryColor }}>
                {draft.pharmacyNameTa}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius:
                  draft.buttonRadius === 'pill'
                    ? 999
                    : draft.buttonRadius === 'sharp'
                      ? 4
                      : 7,
                background: draft.primaryColor,
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {draft.cartButtonLabel || 'Cart'} 0
            </span>
          </div>
        </div>

        <div
          className="cms-preview-canvas"
          style={{
            background: draft.canvasColor,
            color: draft.colorMode === 'dark' ? '#cbd5e1' : '#526378',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                background: draft.surfaceColor,
                border: '1px solid rgba(148,163,184,0.35)',
                fontSize: 12,
              }}
            >
              {draft.searchPlaceholder || 'Search...'} ({draft.searchBarSize})
            </span>
            <span
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                background: draft.tintColor,
                color: draft.accentColor,
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {draft.prescriptionBadgeLabel || 'Prescription'}
            </span>
            <span style={{ fontSize: 12 }}>
              Cards: <strong>{draft.cardDensity}</strong> • Mode:{' '}
              <strong>{draft.colorMode.toUpperCase()}</strong> • Orders:{' '}
              <strong>{draft.acceptingOnlineOrders ? 'OPEN' : 'PAUSED'}</strong>
            </span>
          </div>

          <div className="button-pair">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline btn-sm"
            >
              Open Live Storefront
            </a>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleSaveAll()}
              disabled={saving}
            >
              {saving ? 'Publishing...' : 'Save & Publish Live'}
            </button>
          </div>
        </div>
      </div>

      {/* 5 Control Sub-Tabs */}
      <div className="cms-subtabs-bar" role="tablist" aria-label="Frontend control categories">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'theme'}
          className={`cms-subtab-btn ${subTab === 'theme' ? 'active' : ''}`}
          onClick={() => setSubTab('theme')}
        >
          1. Theme, Colors &amp; Sizing
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'brand'}
          className={`cms-subtab-btn ${subTab === 'brand' ? 'active' : ''}`}
          onClick={() => setSubTab('brand')}
        >
          2. Brand, Logo &amp; Header
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'sections'}
          className={`cms-subtab-btn ${subTab === 'sections' ? 'active' : ''}`}
          onClick={() => setSubTab('sections')}
        >
          3. Sections, Toggles &amp; Gallery
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'checkout'}
          className={`cms-subtab-btn ${subTab === 'checkout' ? 'active' : ''}`}
          onClick={() => setSubTab('checkout')}
        >
          4. Checkout, Delivery &amp; PINs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'doctors'}
          className={`cms-subtab-btn ${subTab === 'doctors' ? 'active' : ''}`}
          onClick={() => setSubTab('doctors')}
        >
          5. Doctors Directory ({doctors.length})
        </button>
      </div>

      {subTab === 'theme' && (
        <div className="admin-panel stacked-form">
          <div className="panel-header-inline">
            <div>
              <h2>Choose Website Theme Preset</h2>
              <p className="muted-copy">
                Click any theme to preview immediately across the site, then click Save &amp; Publish
                Live.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void handleResetDefaults()}
              disabled={saving}
            >
              Reset All to Default
            </button>
          </div>

          <div className="theme-presets-grid">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`theme-preset-card ${draft.themePreset === preset.id ? 'selected' : ''}`}
                onClick={() => handleSelectPreset(preset.id)}
              >
                <div className="theme-swatch-row">
                  <span
                    className="theme-swatch-dot"
                    style={{ background: preset.primaryColor }}
                    title="Primary"
                  />
                  <span
                    className="theme-swatch-dot"
                    style={{ background: preset.accentColor }}
                    title="Accent"
                  />
                  <span
                    className="theme-swatch-dot"
                    style={{ background: preset.canvasColor }}
                    title="Canvas"
                  />
                  <span
                    className="theme-swatch-dot"
                    style={{ background: preset.ribbonBgColor }}
                    title="Top Ribbon"
                  />
                </div>
                <strong>{preset.label}</strong>
                <span className="muted-copy" style={{ fontSize: 12 }}>
                  {preset.subtitle}
                </span>
              </button>
            ))}
          </div>

          <h3>Custom Brand Colors (Fine-Tune Any Color)</h3>
          <div className="color-picker-grid">
            <div className="color-field-box">
              <label htmlFor="clr-primary">Primary Button &amp; Brand</label>
              <div className="color-input-pair">
                <input
                  id="clr-primary"
                  type="color"
                  value={draft.primaryColor}
                  onChange={(e) => handleCustomColor('primaryColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.primaryColor}
                  onChange={(e) => handleCustomColor('primaryColor', e.target.value)}
                />
              </div>
            </div>

            <div className="color-field-box">
              <label htmlFor="clr-hover">Primary Hover Shade</label>
              <div className="color-input-pair">
                <input
                  id="clr-hover"
                  type="color"
                  value={draft.primaryHoverColor}
                  onChange={(e) => handleCustomColor('primaryHoverColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.primaryHoverColor}
                  onChange={(e) => handleCustomColor('primaryHoverColor', e.target.value)}
                />
              </div>
            </div>

            <div className="color-field-box">
              <label htmlFor="clr-accent">Rx Badge &amp; Offer Accent</label>
              <div className="color-input-pair">
                <input
                  id="clr-accent"
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) => handleCustomColor('accentColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.accentColor}
                  onChange={(e) => handleCustomColor('accentColor', e.target.value)}
                />
              </div>
            </div>

            <div className="color-field-box">
              <label htmlFor="clr-canvas">Page Canvas Background</label>
              <div className="color-input-pair">
                <input
                  id="clr-canvas"
                  type="color"
                  value={draft.canvasColor}
                  onChange={(e) => handleCustomColor('canvasColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.canvasColor}
                  onChange={(e) => handleCustomColor('canvasColor', e.target.value)}
                />
              </div>
            </div>

            <div className="color-field-box">
              <label htmlFor="clr-surface">Card &amp; Header Surface</label>
              <div className="color-input-pair">
                <input
                  id="clr-surface"
                  type="color"
                  value={draft.surfaceColor}
                  onChange={(e) => handleCustomColor('surfaceColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.surfaceColor}
                  onChange={(e) => handleCustomColor('surfaceColor', e.target.value)}
                />
              </div>
            </div>

            <div className="color-field-box">
              <label htmlFor="clr-ribbon">Top Ribbon Background</label>
              <div className="color-input-pair">
                <input
                  id="clr-ribbon"
                  type="color"
                  value={draft.ribbonBgColor}
                  onChange={(e) => handleCustomColor('ribbonBgColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.ribbonBgColor}
                  onChange={(e) => handleCustomColor('ribbonBgColor', e.target.value)}
                />
              </div>
            </div>

            <div className="color-field-box">
              <label htmlFor="clr-dept">Section Category Bar Background</label>
              <div className="color-input-pair">
                <input
                  id="clr-dept"
                  type="color"
                  value={draft.departmentBarBgColor || '#134e4a'}
                  onChange={(e) => handleCustomColor('departmentBarBgColor', e.target.value)}
                />
                <input
                  type="text"
                  value={draft.departmentBarBgColor || '#134e4a'}
                  onChange={(e) => handleCustomColor('departmentBarBgColor', e.target.value)}
                />
              </div>
            </div>
          </div>

          <h3>Layout Density, Button Shape &amp; Theme Access</h3>
          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="cfg-mode">Default Site Mode</label>
              <select
                id="cfg-mode"
                value={draft.colorMode}
                onChange={(e) =>
                  patchDraft({
                    colorMode: e.target.value === 'dark' ? 'dark' : 'light',
                    canvasColor: e.target.value === 'dark' ? '#0b111e' : '#f7f9fc',
                    surfaceColor: e.target.value === 'dark' ? '#131c2e' : '#ffffff',
                    tintColor: e.target.value === 'dark' ? '#1b2740' : '#eef4fb',
                  })
                }
              >
                <option value="light">Light Clinical Mode (Recommended)</option>
                <option value="dark">Dark Slate Mode</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="cfg-density">Product Shelf Card Size</label>
              <select
                id="cfg-density"
                value={draft.cardDensity}
                onChange={(e) =>
                  patchDraft({
                    cardDensity: e.target.value as SiteConfig['cardDensity'],
                  })
                }
              >
                <option value="compact">Compact (7 cards per row)</option>
                <option value="comfortable">Comfortable (5-6 cards per row)</option>
                <option value="spacious">Spacious (4-5 larger cards per row)</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="cfg-radius">Button &amp; Card Corner Style</label>
              <select
                id="cfg-radius"
                value={draft.buttonRadius}
                onChange={(e) =>
                  patchDraft({
                    buttonRadius: e.target.value as SiteConfig['buttonRadius'],
                  })
                }
              >
                <option value="rounded">Clean Rounded (7px)</option>
                <option value="sharp">Crisp Sharp (4px)</option>
                <option value="pill">Soft Pill Buttons</option>
              </select>
            </div>
          </div>

          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="cfg-search-w">Top Search Bar Width</label>
              <select
                id="cfg-search-w"
                value={draft.searchBarSize}
                onChange={(e) =>
                  patchDraft({
                    searchBarSize: e.target.value as SiteConfig['searchBarSize'],
                  })
                }
              >
                <option value="compact">Compact Short (215px)</option>
                <option value="medium">Medium Balanced (340px)</option>
                <option value="wide">Wide Search Bar (520px)</option>
              </select>
            </div>

            <label className="cms-toggle-card">
              <div>
                <strong>Allow Customers to Toggle Light / Dark Mode</strong>
                <span>
                  When off, visitors always see the exact theme you set above.
                </span>
              </div>
              <input
                type="checkbox"
                checked={draft.allowCustomerThemeToggle}
                onChange={(e) => patchDraft({ allowCustomerThemeToggle: e.target.checked })}
              />
            </label>
          </div>
        </div>
      )}

      {subTab === 'brand' && (
        <div className="admin-panel stacked-form">
          <h2>Brand Identity, Logo, Hero Banner &amp; Contact Info</h2>

          <div className="form-grid-two">
            <div className="color-field-box">
              <label>Pharmacy Logo (PNG / JPG)</label>
              <p className="muted-copy" style={{ margin: 0, fontSize: 12 }}>
                {draft.customLogoUrl
                  ? 'Custom logo active on Header & Footer'
                  : 'Using built-in National Supermarket emblem'}
              </p>
              <div className="button-pair" style={{ marginTop: 6 }}>
                <label htmlFor="cms-logo-upload" className="btn btn-outline btn-sm">
                  <UploadTrayIcon size={14} />
                  {uploadingAsset ? 'Uploading...' : 'Upload Logo'}
                </label>
                <input
                  ref={logoInputRef}
                  id="cms-logo-upload"
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only-input"
                  onChange={(e) => void handleUploadLogo(e.target.files?.[0] || null)}
                />
                {draft.customLogoUrl && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleClearLogo()}
                  >
                    Use Default Logo
                  </button>
                )}
              </div>
            </div>

            <div className="color-field-box">
              <label>Storefront Hero Banner Image (Optional)</label>
              <p className="muted-copy" style={{ margin: 0, fontSize: 12 }}>
                {draft.heroBannerUrl
                  ? 'Custom hero banner shown below search bar'
                  : 'No hero banner shown (clean compact top bar)'}
              </p>
              <div className="button-pair" style={{ marginTop: 6 }}>
                <label htmlFor="cms-hero-upload" className="btn btn-outline btn-sm">
                  <UploadTrayIcon size={14} />
                  {uploadingAsset ? 'Uploading...' : 'Upload Banner'}
                </label>
                <input
                  ref={heroInputRef}
                  id="cms-hero-upload"
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only-input"
                  onChange={(e) => void handleUploadHeroBanner(e.target.files?.[0] || null)}
                />
                {draft.heroBannerUrl && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleClearHeroBanner()}
                  >
                    Remove Banner
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="b-name-en">Pharmacy Name (English)</label>
              <input
                id="b-name-en"
                type="text"
                value={draft.pharmacyNameEn}
                onChange={(e) => patchDraft({ pharmacyNameEn: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-name-ta">Pharmacy Name (Tamil / Subtitle)</label>
              <input
                id="b-name-ta"
                type="text"
                value={draft.pharmacyNameTa}
                onChange={(e) => patchDraft({ pharmacyNameTa: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-tagline">Footer Tagline</label>
              <input
                id="b-tagline"
                type="text"
                value={draft.tagline}
                onChange={(e) => patchDraft({ tagline: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="b-phone">Phone Number Display</label>
              <input
                id="b-phone"
                type="text"
                value={draft.phoneDisplay}
                onChange={(e) => patchDraft({ phoneDisplay: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-wa">WhatsApp Number (with country code)</label>
              <input
                id="b-wa"
                type="text"
                placeholder="919943200746"
                value={draft.whatsappNumber}
                onChange={(e) => patchDraft({ whatsappNumber: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-hours">Store Timings</label>
              <input
                id="b-hours"
                type="text"
                value={draft.storeHours}
                onChange={(e) => patchDraft({ storeHours: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="b-addr-short">Top Ribbon Short Location</label>
              <input
                id="b-addr-short"
                type="text"
                value={draft.addressShort}
                onChange={(e) => patchDraft({ addressShort: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-addr-full">Full Store Address (Footer &amp; Pickup)</label>
              <input
                id="b-addr-full"
                type="text"
                value={draft.addressFull}
                onChange={(e) => patchDraft({ addressFull: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="b-gstin">GSTIN</label>
              <input
                id="b-gstin"
                type="text"
                value={draft.gstin}
                onChange={(e) => patchDraft({ gstin: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-dl">Drug License Label (Form 20 / 21)</label>
              <input
                id="b-dl"
                type="text"
                value={draft.drugLicenseNo}
                onChange={(e) => patchDraft({ drugLicenseNo: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-maps">Google Maps Directions Link</label>
              <input
                id="b-maps"
                type="url"
                value={draft.mapsUrl}
                onChange={(e) => patchDraft({ mapsUrl: e.target.value })}
              />
            </div>
          </div>

          <h3>Top Ribbon, Header Buttons &amp; Hero Text</h3>
          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="b-rib-badge">Top Ribbon Left Badge</label>
              <input
                id="b-rib-badge"
                type="text"
                value={draft.ribbonBadgeText}
                onChange={(e) => patchDraft({ ribbonBadgeText: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-call-lbl">Top Call Button Label</label>
              <input
                id="b-call-lbl"
                type="text"
                value={draft.ribbonCallLabel}
                onChange={(e) => patchDraft({ ribbonCallLabel: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-cart-lbl">Cart Button Label</label>
              <input
                id="b-cart-lbl"
                type="text"
                value={draft.cartButtonLabel}
                onChange={(e) => patchDraft({ cartButtonLabel: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="b-search-ph">Search Box Placeholder</label>
              <input
                id="b-search-ph"
                type="text"
                value={draft.searchPlaceholder}
                onChange={(e) => patchDraft({ searchPlaceholder: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-hero-h">Hero Promotional Headline (Optional)</label>
              <input
                id="b-hero-h"
                type="text"
                placeholder="Leave blank for ultra-clean search row"
                value={draft.heroHeadline}
                onChange={(e) => patchDraft({ heroHeadline: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-hero-sub">Hero Subtext (Optional)</label>
              <input
                id="b-hero-sub"
                type="text"
                placeholder="Optional offer or service note"
                value={draft.heroSubtext}
                onChange={(e) => patchDraft({ heroSubtext: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="b-announce">Storewide Notice Strip Below Header (Optional)</label>
              <input
                id="b-announce"
                type="text"
                placeholder="e.g., Sunday Open till 9 PM • Free BP Checkup Today"
                value={draft.announcementBarText}
                onChange={(e) => patchDraft({ announcementBarText: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="b-credit">Footer Credit Text</label>
              <input
                id="b-credit"
                type="text"
                value={draft.footerCredit}
                onChange={(e) => patchDraft({ footerCredit: e.target.value })}
              />
            </div>
          </div>
        </div>
      )}

      {subTab === 'sections' && (
        <div className="admin-panel stacked-form">
          <h2>Frontend Section Visibility &amp; Widget Access</h2>
          <p className="muted-copy">
            Turn any frontend feature, navigation link, card button, or floating widget on or off.
          </p>

          <div className="cms-toggle-grid">
            <label className="cms-toggle-card">
              <div>
                <strong>Top Announcement Ribbon</strong>
                <span>Show top dark bar with hours &amp; Call Now</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showTopRibbon}
                onChange={(e) => patchDraft({ showTopRibbon: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Department Section Bar</strong>
                <span>Show Baby Care, Women Care, Ayurveda &amp; 8 section tabs</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showDepartmentBar !== false}
                onChange={(e) => patchDraft({ showDepartmentBar: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Show Phone Number in Top Ribbon</strong>
                <span>Off = shows &ldquo;{draft.ribbonCallLabel}&rdquo; only</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showPhoneInTopRibbon}
                onChange={(e) => patchDraft({ showPhoneInTopRibbon: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Find Doctors &amp; Consult Module</strong>
                <span>Show /doctors page &amp; header buttons</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showDoctorsModule}
                onChange={(e) => patchDraft({ showDoctorsModule: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Upload Prescription Button in Hero</strong>
                <span>Quick upload button beside search bar</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showQuickRxHeroBtn}
                onChange={(e) => patchDraft({ showQuickRxHeroBtn: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Quick Pick Aisle Roll</strong>
                <span>Horizontal quick-add strip above categories</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showQuickPickRoll}
                onChange={(e) => patchDraft({ showQuickPickRoll: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Auto-Scroll Quick Pick Roll</strong>
                <span>Smooth automatic horizontal motion</span>
              </div>
              <input
                type="checkbox"
                checked={draft.autoScrollQuickPick}
                onChange={(e) => patchDraft({ autoScrollQuickPick: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Show Discount % OFF &amp; MRP</strong>
                <span>Display savings percentage on medicine cards</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showDiscountBadges}
                onChange={(e) => patchDraft({ showDiscountBadges: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Show &ldquo;Buy&rdquo; Button on Cards</strong>
                <span>Off = single clean &ldquo;+ Add&rdquo; button per card</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showBuyNowButton}
                onChange={(e) => patchDraft({ showBuyNowButton: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Floating Bottom Cart Bar</strong>
                <span>Appears on storefront when items are in Cart</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showFloatingCartDock}
                onChange={(e) => patchDraft({ showFloatingCartDock: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Chat Help Assistant Bot</strong>
                <span>Bottom-right medicine finder &amp; order tracker</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showChatbot}
                onChange={(e) => patchDraft({ showChatbot: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Store Photo Carousel &amp; Visit Strip</strong>
                <span>Showcase section above the footer</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showStoreShowcase}
                onChange={(e) => patchDraft({ showStoreShowcase: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Show &ldquo;Admin&rdquo; Link in Public Navbar</strong>
                <span>Turn off to access /super-admin via direct URL only</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showAdminNavLink}
                onChange={(e) => patchDraft({ showAdminNavLink: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Show Google Rating Badge</strong>
                <span>Display rating &amp; review count in store card</span>
              </div>
              <input
                type="checkbox"
                checked={draft.showGoogleRating}
                onChange={(e) => patchDraft({ showGoogleRating: e.target.checked })}
              />
            </label>
          </div>

          <div className="form-grid-three">
            <div className="form-field">
              <label htmlFor="s-roll-title">Quick Pick Roll Heading</label>
              <input
                id="s-roll-title"
                type="text"
                value={draft.quickPickTitle}
                onChange={(e) => patchDraft({ quickPickTitle: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="s-rx-lbl">Rx Medicine Badge Label</label>
              <input
                id="s-rx-lbl"
                type="text"
                value={draft.prescriptionBadgeLabel}
                onChange={(e) => patchDraft({ prescriptionBadgeLabel: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="s-slide-ms">Store Photo Slide Interval (ms, 0 = manual)</label>
              <input
                id="s-slide-ms"
                type="number"
                min={0}
                max={15000}
                step={100}
                value={draft.showcaseAutoSlideMs}
                onChange={(e) => patchDraft({ showcaseAutoSlideMs: Number(e.target.value || 0) })}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="s-bot-msg">Chat Help Bot Welcome Message</label>
            <input
              id="s-bot-msg"
              type="text"
              value={draft.chatbotWelcomeText}
              onChange={(e) => patchDraft({ chatbotWelcomeText: e.target.value })}
            />
          </div>

          <h3>Store Showcase Photos ({(draft.gallerySlides || []).length})</h3>
          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="slide-cap">New Photo Caption</label>
              <input
                id="slide-cap"
                type="text"
                placeholder="e.g., National Supermarket Produce Aisle"
                value={slideCaption}
                onChange={(e) => setSlideCaption(e.target.value)}
              />
            </div>
            <div className="form-field" style={{ justifyContent: 'flex-end' }}>
              <div className="button-pair">
                <label htmlFor="cms-slide-upload" className="btn btn-primary btn-sm">
                  <UploadTrayIcon size={14} />
                  {uploadingAsset ? 'Uploading...' : 'Add Store Photo'}
                </label>
                <input
                  ref={slideInputRef}
                  id="cms-slide-upload"
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only-input"
                  onChange={(e) => void handleUploadGallerySlide(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => patchDraft({ gallerySlides: DEFAULT_GALLERY_SLIDES }, true)}
                >
                  Restore Default Photos
                </button>
              </div>
            </div>
          </div>

          <div className="cms-gallery-grid">
            {(draft.gallerySlides || []).map((slide) => (
              <div key={slide.id} className="cms-slide-card">
                <img src={slide.src} alt={slide.title} />
                <div className="cms-slide-body">
                  <input
                    type="text"
                    value={slide.title}
                    aria-label="Slide caption"
                    onChange={(e) => {
                      const nextSlides = (draft.gallerySlides || []).map((s) =>
                        s.id === slide.id ? { ...s, title: e.target.value } : s,
                      )
                      patchDraft({ gallerySlides: nextSlides }, true)
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handleRemoveSlide(slide.id)}
                  >
                    Remove Slide
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'checkout' && (
        <div className="admin-panel stacked-form">
          <h2>Checkout, Order Status, Delivery Charges &amp; Local PIN Codes</h2>

          <div className="cms-toggle-grid">
            <label className="cms-toggle-card">
              <div>
                <strong>Accepting Online Orders (Master Switch)</strong>
                <span>Turn off during shop holidays or stock audits</span>
              </div>
              <input
                type="checkbox"
                checked={draft.acceptingOnlineOrders}
                onChange={(e) => patchDraft({ acceptingOnlineOrders: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Enable Home Delivery</strong>
                <span>Allow doorstep delivery option at Checkout</span>
              </div>
              <input
                type="checkbox"
                checked={draft.enableHomeDelivery}
                onChange={(e) => patchDraft({ enableHomeDelivery: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Enable 15-Min Store Pickup</strong>
                <span>Allow counter pickup option at Checkout</span>
              </div>
              <input
                type="checkbox"
                checked={draft.enableStorePickup}
                onChange={(e) => patchDraft({ enableStorePickup: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Enable Cash / UPI on Delivery</strong>
                <span>Allow pay-on-delivery orders</span>
              </div>
              <input
                type="checkbox"
                checked={draft.enableCodPayment}
                onChange={(e) => patchDraft({ enableCodPayment: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Enable Online UPI / Card Slot</strong>
                <span>Show online payment option at Checkout</span>
              </div>
              <input
                type="checkbox"
                checked={draft.enableOnlineSlot}
                onChange={(e) => patchDraft({ enableOnlineSlot: e.target.checked })}
              />
            </label>

            <label className="cms-toggle-card">
              <div>
                <strong>Mandatory Rx Verification at Checkout</strong>
                <span>Require prescription or callback for Schedule H/H1</span>
              </div>
              <input
                type="checkbox"
                checked={draft.enforceRxAtCheckout}
                onChange={(e) => patchDraft({ enforceRxAtCheckout: e.target.checked })}
              />
            </label>
          </div>

          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="c-min-free">Free Delivery Minimum Order (Rs. - 0 = Always Free)</label>
              <input
                id="c-min-free"
                type="number"
                min={0}
                step={10}
                value={draft.freeDeliveryMinAmount}
                onChange={(e) =>
                  patchDraft({ freeDeliveryMinAmount: Number(e.target.value || 0) })
                }
              />
            </div>
            <div className="form-field">
              <label htmlFor="c-del-fee">Delivery Charge Below Minimum (Rs.)</label>
              <input
                id="c-del-fee"
                type="number"
                min={0}
                step={5}
                value={draft.deliveryFeeAmount}
                onChange={(e) => patchDraft({ deliveryFeeAmount: Number(e.target.value || 0) })}
              />
            </div>
          </div>

          <div className="form-grid-two">
            <div className="form-field">
              <label htmlFor="c-upi-id">Shop UPI ID (for GPay / PhonePe / Paytm QR)</label>
              <input
                id="c-upi-id"
                type="text"
                placeholder="e.g. 9943200746@upi or shop@okicici"
                value={draft.upiId || '9943200746@upi'}
                onChange={(e) => patchDraft({ upiId: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="c-pins">Express Local Delivery PIN Codes (Comma-separated)</label>
              <input
                id="c-pins"
                type="text"
                value={draft.expressPincodesCsv}
                onChange={(e) => patchDraft({ expressPincodesCsv: e.target.value })}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="c-pause-msg">Message Shown When Online Orders Are Paused</label>
            <input
              id="c-pause-msg"
              type="text"
              value={draft.orderPausedMessage}
              onChange={(e) => patchDraft({ orderPausedMessage: e.target.value })}
            />
          </div>
        </div>
      )}

      {subTab === 'doctors' && (
        <div className="sa-page-stack">
          <form onSubmit={handleSaveDoctor} className="admin-panel stacked-form">
            <div className="panel-header-inline">
              <h2>
                {docForm.id > 0
                  ? `Edit Doctor / Desk (#${docForm.id})`
                  : 'Add Doctor / Consultation Desk to Frontend'}
              </h2>
              {docForm.id > 0 && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setDocForm(EMPTY_DOCTOR_FORM)}
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="form-grid-three">
              <div className="form-field">
                <label htmlFor="d-name">Doctor or Desk Name *</label>
                <input
                  id="d-name"
                  type="text"
                  required
                  placeholder="e.g., Dr. Karthik Rajan / Cardiac Desk"
                  value={docForm.name}
                  onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="d-qual">Qualification</label>
                <input
                  id="d-qual"
                  type="text"
                  value={docForm.qualification}
                  onChange={(e) => setDocForm({ ...docForm, qualification: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="d-spec">Specialty Filter</label>
                <input
                  id="d-spec"
                  type="text"
                  value={docForm.specialty}
                  onChange={(e) => setDocForm({ ...docForm, specialty: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid-three">
              <div className="form-field">
                <label htmlFor="d-fee">Consultation Fee (Rs.)</label>
                <input
                  id="d-fee"
                  type="number"
                  min={0}
                  value={docForm.fee}
                  onChange={(e) => setDocForm({ ...docForm, fee: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="d-exp">Experience (Years)</label>
                <input
                  id="d-exp"
                  type="number"
                  min={1}
                  value={docForm.experienceYears}
                  onChange={(e) => setDocForm({ ...docForm, experienceYears: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="d-lang">Languages</label>
                <input
                  id="d-lang"
                  type="text"
                  value={docForm.languages}
                  onChange={(e) => setDocForm({ ...docForm, languages: e.target.value })}
                />
              </div>
            </div>

            <div className="form-grid-three">
              <div className="form-field">
                <label htmlFor="d-time">Available Timings</label>
                <input
                  id="d-time"
                  type="text"
                  value={docForm.timings}
                  onChange={(e) => setDocForm({ ...docForm, timings: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="d-mode">Consult Mode</label>
                <input
                  id="d-mode"
                  type="text"
                  value={docForm.mode}
                  onChange={(e) => setDocForm({ ...docForm, mode: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label htmlFor="d-loc">Location</label>
                <input
                  id="d-loc"
                  type="text"
                  value={docForm.location}
                  onChange={(e) => setDocForm({ ...docForm, location: e.target.value })}
                />
              </div>
            </div>

            <div className="button-pair">
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingDoc}>
                {savingDoc
                  ? 'Saving...'
                  : docForm.id > 0
                    ? 'Update Doctor on Frontend'
                    : '+ Add Doctor to Frontend'}
              </button>
            </div>
          </form>

          <div className="admin-panel">
            <h2>Active Doctors on /doctors ({doctors.length})</h2>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Doctor / Desk</th>
                    <th>Specialty</th>
                    <th>Timings</th>
                    <th>Fee</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {doctors.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <strong>{doc.name}</strong>
                        <div className="muted-copy">
                          {doc.qualification} • {doc.experienceYears} yrs
                        </div>
                      </td>
                      <td>{doc.specialty}</td>
                      <td>{doc.timings}</td>
                      <td>
                        <strong>{formatRupees(doc.fee)}</strong>
                      </td>
                      <td>
                        <div className="button-pair">
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() =>
                              setDocForm({
                                id: doc.id,
                                name: doc.name,
                                qualification: doc.qualification,
                                specialty: doc.specialty,
                                experienceYears: String(doc.experienceYears),
                                languages: doc.languages,
                                timings: doc.timings,
                                fee: String(doc.fee),
                                mode: doc.mode,
                                location: doc.location,
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void handleDeleteDoctor(doc.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab !== 'doctors' && (
        <div className="cms-sticky-save-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckShieldIcon size={16} />
            <span>
              {dirty
                ? 'Unsaved preview active: Click Save & Publish Live to apply for all visitors.'
                : 'All frontend & theme settings are synced live.'}
            </span>
          </div>
          <div className="button-pair">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void handleResetDefaults()}
              disabled={saving}
            >
              Reset Defaults
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleSaveAll()}
              disabled={saving}
            >
              {saving ? 'Publishing...' : 'Save & Publish Live'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
