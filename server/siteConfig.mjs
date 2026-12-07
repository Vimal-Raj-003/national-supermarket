import { db } from './db.mjs'

export const DEFAULT_GALLERY_SLIDES = [
  {
    id: 'ai-produce',
    src: '/images/studio/ai-supermarket-produce.jpg',
    title: 'Farm-Fresh Fruits, Vegetables & Daily Greens Aisle',
    focusPos: 'center center',
  },
  {
    id: 'ai-aisle',
    src: '/images/studio/ai-supermarket-aisle.jpg',
    title: 'Organized Rice, Pulses, Cooking Oils & Masala Aisle',
    focusPos: 'center center',
  },
  {
    id: 'ai-dairy',
    src: '/images/studio/ai-supermarket-dairy.jpg',
    title: 'Chilled Dairy, Fresh Bakery & Beverages Counter',
    focusPos: 'center center',
  },
  {
    id: 'ai-checkout',
    src: '/images/studio/ai-supermarket-checkout.jpg',
    title: 'Express POS Billing Counter & Same-Day Home Delivery',
    focusPos: 'center center',
  },
]

export const DEFAULT_DOCTORS_DIRECTORY = [
  {
    id: 1,
    name: 'Monthly Family Ration Pack Desk',
    qualification: 'Curated 25kg Rice, Dal, Oil & Spice Combos',
    specialty: 'Monthly Grocery Pack',
    experienceYears: 10,
    languages: 'Tamil, English',
    timings: 'Mon - Sun: 10:00 AM - 10:30 PM',
    fee: 0,
    mode: 'Free Home Delivery & Monthly Auto-Refill',
    location: 'Local & Surrounding Areas',
  },
  {
    id: 2,
    name: 'Wedding, Catering & Function Bulk Orders',
    qualification: 'Wholesale Rates on Ponni Rice, Oil Tins & Spices',
    specialty: 'Wedding & Bulk Orders',
    experienceYears: 12,
    languages: 'Tamil, English',
    timings: 'Mon - Sun: 10:00 AM - 10:00 PM',
    fee: 0,
    mode: 'Custom Quote + Direct Van Dispatch',
    location: 'Citywide Delivery',
  },
  {
    id: 3,
    name: 'Daily Farm-Fresh Vegetable & Fruit Box',
    qualification: 'Handpicked Morning Harvest Produce Basket',
    specialty: 'Fresh Produce Box',
    experienceYears: 8,
    languages: 'Tamil, English',
    timings: 'Daily: 10:00 AM - 10:30 PM',
    fee: 0,
    mode: 'Daily / Alternate-Day Fresh Drop',
    location: 'Direct Home Delivery',
  },
  {
    id: 4,
    name: 'Office, Hostel & Hotel Pantry Supply',
    qualification: 'GST B2B Invoicing on Tea, Coffee, Milk & Cleaning',
    specialty: 'Corporate Pantry',
    experienceYears: 9,
    languages: 'Tamil, English',
    timings: 'Mon - Sat: 10:00 AM - 8:00 PM',
    fee: 0,
    mode: 'Weekly Restock + GST Credit Billing',
    location: 'Office & Commercial Zones',
  },
  {
    id: 5,
    name: 'Senior Citizen Phone & WhatsApp Order Desk',
    qualification: 'Dedicated Tamil/English Personal Shopper Support',
    specialty: 'Senior Care Delivery',
    experienceYears: 10,
    languages: 'Tamil, English',
    timings: 'Mon - Sun: 10:00 AM - 10:00 PM',
    fee: 0,
    mode: 'Phone Call / WhatsApp Slip + Doorstep COD',
    location: 'Priority Local Delivery',
  },
  {
    id: 6,
    name: 'Festival Gift Hampers & Dry Fruit Combos',
    qualification: 'Diwali, Pongal & Corporate Gift Packs',
    specialty: 'Gift Hampers',
    experienceYears: 7,
    languages: 'Tamil, English',
    timings: 'Mon - Sun: 9:00 AM - 9:00 PM',
    fee: 0,
    mode: 'Custom Branding & Bulk Packaging',
    location: 'In-Store & Home Delivery',
  },
]

export const DEFAULT_BILL_TEMPLATE = {
  sampleBillImageUrl: '',
  stampImageUrl: '',
  billStyle: 'CASH_MEMO_RULED',
  paperTint: 'white',
  headerTitle: 'TAX INVOICE / CASH BILL',
  showBatchAndExpiry: true,
  showGstBreakdown: true,
  showMrpSavings: true,
  showDoctorLine: false,
  footerNote: 'Thank you for shopping at National Supermarket! Freshness guaranteed.',
  signatoryLabel: 'Store Manager / Authorized Signatory',
}

export const DEFAULT_SITE_CONFIG = {
  // 1. Theme & Layout Engine
  themePreset: 'royal_indigo',
  colorMode: 'light',
  primaryColor: '#0a0a0a',
  primaryHoverColor: '#262626',
  accentColor: '#b89352',
  canvasColor: '#f8f7f4',
  surfaceColor: '#ffffff',
  tintColor: '#f2f0ec',
  ribbonBgColor: '#0a0a0a',
  departmentBarBgColor: '#ffffff',
  showDepartmentBar: true,
  allowCustomerThemeToggle: true,
  cardDensity: 'comfortable',
  buttonRadius: 'rounded',
  searchBarSize: 'wide',

  // 2. Brand Identity & Contact
  pharmacyNameEn: 'National Supermarket',
  pharmacyNameTa: 'நேஷனல் சூப்பர் மார்க்கெட்',
  tagline: 'Farm-fresh groceries & daily essentials delivered home',
  customLogoUrl: '',
  phoneDisplay: '99432 00746',
  whatsappNumber: '919943200746',
  upiId: '9943200746@upi',
  addressShort: '',
  addressFull: '',
  storeHours: 'Mon - Sun: 10:00 AM - 10:30 PM',
  gstin: '',
  drugLicenseNo: 'FSSAI Certified Retail Supermarket',
  mapsUrl: '',
  googleRating: '5.0',
  googleReviewCount: 48,
  showGoogleRating: false,
  footerCredit: 'National Supermarket — Quality Groceries & Daily Essentials',

  // 3. Top Ribbon, Navbar & Hero Access
  showTopRibbon: false,
  ribbonBadgeText: 'FREE HOME DELIVERY',
  ribbonCallLabel: '99432 00746',
  showPhoneInTopRibbon: true,
  announcementBarText: '',
  cartButtonLabel: 'Cart',
  searchPlaceholder: 'Search rice, organic produce, cold-pressed oils, dairy...',
  heroHeadline: '',
  heroSubtext: '',
  heroBannerUrl: '',
  showDoctorsModule: false,
  showQuickRxHeroBtn: false,
  showStoreGalleryNav: true,
  showAdminNavLink: true,

  // 4. Storefront Sections, Product Cards & Widgets Access
  showQuickPickRoll: false,
  quickPickTitle: 'Fresh Deals & Quick Pick Aisle',
  autoScrollQuickPick: false,
  showDiscountBadges: true,
  showBuyNowButton: false,
  prescriptionBadgeLabel: 'Fresh Pick',
  showStoreShowcase: true,
  showcaseAutoSlideMs: 2600,
  gallerySlides: DEFAULT_GALLERY_SLIDES,
  showFloatingCartDock: false,
  showChatbot: true,
  chatbotWelcomeText:
    'வணக்கம்! அரிசி, எண்ணெய், காய்கறி, பால் அல்லது உங்கள் Order ID பற்றி தமிழிலோ ஆங்கிலத்திலோ கேளுங்கள்.',

  // 5. Checkout, Delivery & Store Status Access
  acceptingOnlineOrders: true,
  orderPausedMessage:
    'Online orders are temporarily paused. Please call us directly for immediate store pickup.',
  enableStorePickup: true,
  enableHomeDelivery: true,
  enableCodPayment: true,
  enableOnlineSlot: true,
  freeDeliveryMinAmount: 0,
  deliveryFeeAmount: 0,
  expressPincodesCsv: '602024, 602025, 602001, 600072, 600054, 600109',
  enforceRxAtCheckout: false,
  billTemplate: DEFAULT_BILL_TEMPLATE,
}

function readRawSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? row.value : fallback
}

function writeRawSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value ?? ''))
}

function normalizeHex(val, fallback) {
  const s = String(val || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase()
  return fallback
}

function normalizeStr(val, fallback, maxLen = 400) {
  if (val === undefined || val === null) return fallback
  return String(val).trim().slice(0, maxLen)
}

function normalizeBool(val, fallback) {
  if (typeof val === 'boolean') return val
  if (val === 'true' || val === '1' || val === 1) return true
  if (val === 'false' || val === '0' || val === 0) return false
  return fallback
}

function normalizeNum(val, fallback, min = 0, max = 100000) {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function getSiteConfig() {
  let stored = {}
  const rawJson = readRawSetting('site_config_json', '')
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson)
      if (parsed && typeof parsed === 'object') stored = parsed
    } catch {
      stored = {}
    }
  }

  const legacyHeroBanner = readRawSetting('hero_banner_url', '')
  const legacyLicense = readRawSetting('drug_license_no', '')

  const merged = {
    ...DEFAULT_SITE_CONFIG,
    ...stored,
  }

  if (!stored.heroBannerUrl && legacyHeroBanner) {
    merged.heroBannerUrl = legacyHeroBanner
  }
  if (legacyLicense) {
    merged.drugLicenseNo = legacyLicense
  }

  if (!Array.isArray(merged.gallerySlides) || merged.gallerySlides.length === 0) {
    merged.gallerySlides = DEFAULT_GALLERY_SLIDES
  }
  merged.billTemplate = {
    ...DEFAULT_BILL_TEMPLATE,
    ...(merged.billTemplate && typeof merged.billTemplate === 'object' ? merged.billTemplate : {}),
  }

  return merged
}

export function saveSiteConfig(partial = {}) {
  const current = getSiteConfig()
  const validPresets = new Set([
    'clinical_navy',
    'medical_teal',
    'royal_indigo',
    'warm_burgundy',
    'ayurveda_sage',
    'midnight_slate',
    'custom',
  ])

  const next = {
    themePreset: validPresets.has(partial.themePreset)
      ? partial.themePreset
      : current.themePreset,
    colorMode:
      partial.colorMode === 'dark' || partial.colorMode === 'light'
        ? partial.colorMode
        : current.colorMode,
    primaryColor: normalizeHex(partial.primaryColor, current.primaryColor),
    primaryHoverColor: normalizeHex(partial.primaryHoverColor, current.primaryHoverColor),
    accentColor: normalizeHex(partial.accentColor, current.accentColor),
    canvasColor: normalizeHex(partial.canvasColor, current.canvasColor),
    surfaceColor: normalizeHex(partial.surfaceColor, current.surfaceColor),
    tintColor: normalizeHex(partial.tintColor, current.tintColor),
    ribbonBgColor: normalizeHex(partial.ribbonBgColor, current.ribbonBgColor),
    departmentBarBgColor: normalizeHex(
      partial.departmentBarBgColor,
      current.departmentBarBgColor || '#134e4a',
    ),
    showDepartmentBar: normalizeBool(partial.showDepartmentBar, current.showDepartmentBar ?? true),
    allowCustomerThemeToggle: normalizeBool(
      partial.allowCustomerThemeToggle,
      current.allowCustomerThemeToggle,
    ),
    cardDensity: ['compact', 'comfortable', 'spacious'].includes(partial.cardDensity)
      ? partial.cardDensity
      : current.cardDensity,
    buttonRadius: ['sharp', 'rounded', 'pill'].includes(partial.buttonRadius)
      ? partial.buttonRadius
      : current.buttonRadius,
    searchBarSize: ['compact', 'medium', 'wide'].includes(partial.searchBarSize)
      ? partial.searchBarSize
      : current.searchBarSize,

    pharmacyNameEn:
      normalizeStr(partial.pharmacyNameEn, current.pharmacyNameEn, 80) || 'National Supermarket',
    pharmacyNameTa: normalizeStr(partial.pharmacyNameTa, current.pharmacyNameTa, 80),
    tagline: normalizeStr(partial.tagline, current.tagline, 140),
    customLogoUrl: normalizeStr(partial.customLogoUrl, current.customLogoUrl, 300),
    phoneDisplay: normalizeStr(partial.phoneDisplay, current.phoneDisplay, 30) || '99432 00746',
    whatsappNumber: normalizeStr(partial.whatsappNumber, current.whatsappNumber, 24).replace(
      /[^\d]/g,
      '',
    ),
    upiId: normalizeStr(partial.upiId, current.upiId || '9943200746@upi', 120) || '9943200746@upi',
    addressShort: normalizeStr(partial.addressShort, current.addressShort, 120),
    addressFull: normalizeStr(partial.addressFull, current.addressFull, 260),
    storeHours: normalizeStr(partial.storeHours, current.storeHours, 90),
    gstin: normalizeStr(partial.gstin, current.gstin, 30),
    drugLicenseNo: normalizeStr(partial.drugLicenseNo, current.drugLicenseNo, 120),
    mapsUrl: normalizeStr(partial.mapsUrl, current.mapsUrl, 500),
    googleRating: normalizeStr(partial.googleRating, current.googleRating, 10) || '5.0',
    googleReviewCount: Math.round(
      normalizeNum(partial.googleReviewCount, current.googleReviewCount, 0, 99999),
    ),
    showGoogleRating: normalizeBool(partial.showGoogleRating, current.showGoogleRating),
    footerCredit: normalizeStr(partial.footerCredit, current.footerCredit, 140),

    showTopRibbon: normalizeBool(partial.showTopRibbon, current.showTopRibbon),
    ribbonBadgeText: normalizeStr(partial.ribbonBadgeText, current.ribbonBadgeText, 40),
    ribbonCallLabel:
      normalizeStr(partial.ribbonCallLabel, current.ribbonCallLabel, 30) || 'Call Now',
    showPhoneInTopRibbon: normalizeBool(
      partial.showPhoneInTopRibbon,
      current.showPhoneInTopRibbon,
    ),
    announcementBarText: normalizeStr(
      partial.announcementBarText,
      current.announcementBarText,
      220,
    ),
    cartButtonLabel:
      normalizeStr(partial.cartButtonLabel, current.cartButtonLabel, 24) || 'Cart',
    searchPlaceholder:
      normalizeStr(partial.searchPlaceholder, current.searchPlaceholder, 60) || 'Search...',
    heroHeadline: normalizeStr(partial.heroHeadline, current.heroHeadline, 140),
    heroSubtext: normalizeStr(partial.heroSubtext, current.heroSubtext, 220),
    heroBannerUrl: normalizeStr(partial.heroBannerUrl, current.heroBannerUrl, 300),
    showDoctorsModule: normalizeBool(partial.showDoctorsModule, current.showDoctorsModule),
    showQuickRxHeroBtn: normalizeBool(partial.showQuickRxHeroBtn, current.showQuickRxHeroBtn),
    showStoreGalleryNav: normalizeBool(partial.showStoreGalleryNav, current.showStoreGalleryNav),
    showAdminNavLink: normalizeBool(partial.showAdminNavLink, current.showAdminNavLink),

    showQuickPickRoll: normalizeBool(partial.showQuickPickRoll, current.showQuickPickRoll),
    quickPickTitle:
      normalizeStr(partial.quickPickTitle, current.quickPickTitle, 60) || 'Quick Pick Aisle Roll',
    autoScrollQuickPick: normalizeBool(partial.autoScrollQuickPick, current.autoScrollQuickPick),
    showDiscountBadges: normalizeBool(partial.showDiscountBadges, current.showDiscountBadges),
    showBuyNowButton: normalizeBool(partial.showBuyNowButton, current.showBuyNowButton),
    prescriptionBadgeLabel:
      normalizeStr(partial.prescriptionBadgeLabel, current.prescriptionBadgeLabel, 24) ||
      'Prescription',
    showStoreShowcase: normalizeBool(partial.showStoreShowcase, current.showStoreShowcase),
    showcaseAutoSlideMs: Math.round(
      normalizeNum(partial.showcaseAutoSlideMs, current.showcaseAutoSlideMs, 0, 15000),
    ),
    gallerySlides: Array.isArray(partial.gallerySlides)
      ? partial.gallerySlides
          .filter((s) => s && typeof s.src === 'string' && s.src.trim() !== '')
          .slice(0, 12)
          .map((s, i) => ({
            id: String(s.id || `slide-${Date.now()}-${i}`),
            src: String(s.src).trim(),
            title: normalizeStr(s.title, 'Pharmacy Storefront View', 120),
            focusPos: normalizeStr(s.focusPos, 'center center', 40) || 'center center',
          }))
      : current.gallerySlides,
    showFloatingCartDock: normalizeBool(
      partial.showFloatingCartDock,
      current.showFloatingCartDock,
    ),
    showChatbot: normalizeBool(partial.showChatbot, current.showChatbot),
    chatbotWelcomeText:
      normalizeStr(partial.chatbotWelcomeText, current.chatbotWelcomeText, 220) ||
      DEFAULT_SITE_CONFIG.chatbotWelcomeText,

    acceptingOnlineOrders: normalizeBool(
      partial.acceptingOnlineOrders,
      current.acceptingOnlineOrders,
    ),
    orderPausedMessage:
      normalizeStr(partial.orderPausedMessage, current.orderPausedMessage, 240) ||
      DEFAULT_SITE_CONFIG.orderPausedMessage,
    enableStorePickup: normalizeBool(partial.enableStorePickup, current.enableStorePickup),
    enableHomeDelivery: normalizeBool(partial.enableHomeDelivery, current.enableHomeDelivery),
    enableCodPayment: normalizeBool(partial.enableCodPayment, current.enableCodPayment),
    enableOnlineSlot: normalizeBool(partial.enableOnlineSlot, current.enableOnlineSlot),
    freeDeliveryMinAmount: normalizeNum(
      partial.freeDeliveryMinAmount,
      current.freeDeliveryMinAmount,
      0,
      50000,
    ),
    deliveryFeeAmount: normalizeNum(
      partial.deliveryFeeAmount,
      current.deliveryFeeAmount,
      0,
      2000,
    ),
    expressPincodesCsv:
      normalizeStr(partial.expressPincodesCsv, current.expressPincodesCsv, 300) || '602024',
    enforceRxAtCheckout: normalizeBool(partial.enforceRxAtCheckout, current.enforceRxAtCheckout),
    billTemplate: (() => {
      const curBt = current.billTemplate || DEFAULT_BILL_TEMPLATE
      const pBt =
        partial.billTemplate && typeof partial.billTemplate === 'object' ? partial.billTemplate : {}
      const validStyles = new Set(['CASH_MEMO_RULED', 'THERMAL_RECEIPT', 'GST_TAX_INVOICE'])
      const validTints = new Set(['white', 'ivory', 'pink_memo'])
      return {
        sampleBillImageUrl: normalizeStr(pBt.sampleBillImageUrl, curBt.sampleBillImageUrl, 300),
        stampImageUrl: normalizeStr(pBt.stampImageUrl, curBt.stampImageUrl, 300),
        billStyle: validStyles.has(pBt.billStyle) ? pBt.billStyle : curBt.billStyle,
        paperTint: validTints.has(pBt.paperTint) ? pBt.paperTint : curBt.paperTint,
        headerTitle:
          normalizeStr(pBt.headerTitle, curBt.headerTitle, 60) || 'CASH / GST BILL',
        showBatchAndExpiry: normalizeBool(pBt.showBatchAndExpiry, curBt.showBatchAndExpiry),
        showGstBreakdown: normalizeBool(pBt.showGstBreakdown, curBt.showGstBreakdown),
        showMrpSavings: normalizeBool(pBt.showMrpSavings, curBt.showMrpSavings),
        showDoctorLine: normalizeBool(pBt.showDoctorLine, curBt.showDoctorLine),
        footerNote: normalizeStr(pBt.footerNote, curBt.footerNote, 180),
        signatoryLabel:
          normalizeStr(pBt.signatoryLabel, curBt.signatoryLabel, 60) || 'Authorized Signatory',
      }
    })(),
  }

  // Ensure at least one fulfillment and payment option remains active
  if (!next.enableHomeDelivery && !next.enableStorePickup) {
    next.enableStorePickup = true
  }
  if (!next.enableCodPayment && !next.enableOnlineSlot) {
    next.enableCodPayment = true
  }
  if (!Array.isArray(next.gallerySlides) || next.gallerySlides.length === 0) {
    next.gallerySlides = DEFAULT_GALLERY_SLIDES
  }

  writeRawSetting('site_config_json', JSON.stringify(next))
  writeRawSetting('hero_banner_url', next.heroBannerUrl)
  writeRawSetting('drug_license_no', next.drugLicenseNo)
  return next
}

export function resetSiteConfig() {
  writeRawSetting('site_config_json', JSON.stringify(DEFAULT_SITE_CONFIG))
  writeRawSetting('hero_banner_url', '')
  writeRawSetting('drug_license_no', DEFAULT_SITE_CONFIG.drugLicenseNo)
  return { ...DEFAULT_SITE_CONFIG }
}

export function getDoctorsDirectory() {
  const raw = readRawSetting('doctors_directory_json', '')
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
      }
    } catch {
      // Fall back to default directory
    }
  }
  return DEFAULT_DOCTORS_DIRECTORY
}

export function saveDoctorEntry(payload = {}) {
  const list = [...getDoctorsDirectory()]
  const id = payload.id ? Number(payload.id) : 0
  const name = normalizeStr(payload.name, '', 100)
  if (!name) throw new Error('Doctor or Consultation Desk name is required.')

  const entry = {
    id: id > 0 ? id : list.reduce((m, d) => Math.max(m, Number(d.id || 0)), 0) + 1,
    name,
    qualification: normalizeStr(payload.qualification, 'MBBS', 100) || 'MBBS',
    specialty: normalizeStr(payload.specialty, 'General Physician', 60) || 'General Physician',
    experienceYears: Math.round(normalizeNum(payload.experienceYears, 8, 1, 60)),
    languages: normalizeStr(payload.languages, 'Tamil, English', 80) || 'Tamil, English',
    timings:
      normalizeStr(payload.timings, 'Mon - Sat: 10:00 AM - 8:00 PM', 100) ||
      'Mon - Sat: 10:00 AM - 8:00 PM',
    fee: Math.round(normalizeNum(payload.fee, 250, 0, 10000)),
    mode: normalizeStr(payload.mode, 'Phone / Video Consult & Rx', 100) || 'Online & Clinic Consult',
    location: normalizeStr(payload.location, 'Store & Online Delivery', 100) || 'Online Desk',
  }

  const idx = list.findIndex((d) => Number(d.id) === entry.id)
  if (idx >= 0) {
    list[idx] = entry
  } else {
    list.push(entry)
  }

  writeRawSetting('doctors_directory_json', JSON.stringify(list))
  return list
}

export function deleteDoctorEntry(doctorId) {
  const list = getDoctorsDirectory().filter((d) => Number(d.id) !== Number(doctorId))
  if (list.length === 0) {
    throw new Error('Keep at least one consultation desk or turn off the Doctors module instead.')
  }
  writeRawSetting('doctors_directory_json', JSON.stringify(list))
  return list
}
