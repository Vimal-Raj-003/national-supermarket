import type { CartItem, Order, SiteConfig } from '../types'

export interface DrugSafetyAlert {
  id: string
  severity: 'high' | 'moderate' | 'caution'
  titleTa: string
  titleEn: string
  detailTa: string
  involvedMedicines: string[]
}

// Smart Supermarket Basket Tips (no clinical warnings; only helpful freshness/combo notes when relevant)
export function analyzeCartDrugSafety(cart: CartItem[]): DrugSafetyAlert[] {
  if (!cart || cart.length === 0) return []
  const alerts: DrugSafetyAlert[] = []
  const chilledItems = cart
    .filter((entry) => /milk|curd|paneer|butter|batter/i.test(`${entry.product.name} ${entry.product.category}`))
    .map((e) => e.product.name)
  if (chilledItems.length > 0) {
    alerts.push({
      id: 'fresh-cold-pack',
      severity: 'caution',
      titleTa: 'குளிரூட்டப்பட்ட பால் / தயிர் பாதுகாப்பான பேக்கிங்',
      titleEn: 'Insulated Cold-Chain Freshness Pack',
      detailTa: `${chilledItems.join(', ')} குளிரூட்டப்பட்ட பையில் தனியாக பேக் செய்து உடனடியாக டெலிவரி செய்யப்படும்.`,
      involvedMedicines: chilledItems,
    })
  }
  return alerts
}

export function buildTamilPillVoiceText(
  productName: string,
  genericName = '',
  packSize = '',
  usageNotes = '',
): { tamilText: string; englishHint: string } {
  const combined = `${productName} ${genericName} ${packSize} ${usageNotes}`.toLowerCase()

  if (/tomato|onion|potato|apple|banana|veg|fruit/i.test(combined)) {
    return {
      tamilText: `${productName}. தினமும் காலை பண்ணையில் இருந்து நேரடியாக வரும் ஃப்ரெஷ் காய்கறி மற்றும் பழம். குளிர்ந்த இடத்தில் சேமிக்கவும்.`,
      englishHint: 'Morning farm-harvest fresh produce. Store in a cool ventilated place.',
    }
  }

  if (/rice|ponni|basmati|atta|dal|paruppu/i.test(combined)) {
    return {
      tamilText: `${productName}. சுத்தமான தரம் பிரிக்கப்பட்ட மளிகைப் பொருள். திறந்த பின் காற்றுப் புகாத டப்பாவில் சேமிக்கவும்.`,
      englishHint: 'Grade-A cleaned staple grain. Store in an airtight container after opening.',
    }
  }

  if (/oil|ghee|sunflower|gingelly/i.test(combined)) {
    return {
      tamilText: `${productName}. சுத்தமான சமையல் எண்ணெய் மற்றும் நெய். சூரிய ஒளி படாத குளிர்ந்த இடத்தில் மூடி வைக்கவும்.`,
      englishHint: 'Pure cooking oil/ghee. Keep tightly closed away from direct sunlight.',
    }
  }

  if (/milk|curd|paneer|butter|batter/i.test(combined)) {
    return {
      tamilText: `${productName}. குளிரூட்டப்பட்ட பால் மற்றும் உணவுப் பொருள். வாங்கியவுடன் ஃபிரிட்ஜில் வைத்து பயன்படுத்தவும்.`,
      englishHint: 'Chilled dairy / fresh food. Keep refrigerated below 4°C.',
    }
  }

  return {
    tamilText: `${productName}. ${packSize || ''} தரமான சூப்பர் மார்க்கெட் பொருள். நங்கை சூப்பர் மார்க்கெட்டில் உடனடி ஹோம் டெலிவரியுடன் கிடைக்கும்.`,
    englishHint: usageNotes || 'Quality-checked grocery essential ready for fast home delivery.',
  }
}

export function speakTamilText(text: string, onEnd?: () => void): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onEnd) onEnd()
    return false
  }
  window.speechSynthesis.cancel()
  const utter = new SpeechSynthesisUtterance(text)
  const voices = window.speechSynthesis.getVoices()
  const tamilVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('ta')) ||
    voices.find((v) => /tamil/i.test(v.name)) ||
    voices.find((v) => v.lang.toLowerCase() === 'en-in')
  if (tamilVoice) {
    utter.voice = tamilVoice
    utter.lang = tamilVoice.lang
  } else {
    utter.lang = 'ta-IN'
  }
  utter.rate = 0.94
  utter.onend = () => {
    if (onEnd) onEnd()
  }
  utter.onerror = () => {
    if (onEnd) onEnd()
  }
  window.speechSynthesis.speak(utter)
  return true
}

export interface TamilVoiceMapping {
  query: string
  section?: string
  labelTa: string
}

const TAMIL_VOICE_RULES: Array<{ pattern: RegExp; result: TamilVoiceMapping }> = [
  { pattern: /அரிசி|பொன்னி|பாசுமதி|rice|ponni|basmati/i, result: { query: 'Rice', labelTa: 'அரிசி (Rice)' } },
  { pattern: /பருப்பு|துவரம்|உளுத்தம்|dal|paruppu/i, result: { query: 'Dal', labelTa: 'பருப்பு வகைகள் (Dal)' } },
  { pattern: /எண்ணெய்|நல்லெண்ணெய்|நெய்|oil|ghee/i, result: { query: '', section: 'Cooking Oils & Masala', labelTa: 'சமையல் எண்ணெய் & நெய்' } },
  { pattern: /காய்கறி|பழம்|தக்காளி|வெங்காயம்|உருளை|ஆப்பிள்|veg|fruit|tomato|onion/i, result: { query: '', section: 'Fruits & Vegetables', labelTa: 'காய்கறிகள் & பழங்கள்' } },
  { pattern: /பால்|தயிர்|வெண்ணெய்|பன்னீர்|பிரெட்|milk|curd|butter|bread/i, result: { query: '', section: 'Dairy, Bread & Eggs', labelTa: 'பால், தயிர் & பிரெட்' } },
  { pattern: /காபி|டீ|பிஸ்கட்|மிக்சர்|ஸ்நாக்ஸ்|coffee|tea|biscuit|snack/i, result: { query: '', section: 'Snacks & Beverages', labelTa: 'காபி, டீ & ஸ்நாக்ஸ்' } },
  { pattern: /சோப்பு|ஷாம்பு|பேஸ்ட்|டயப்பர்|soap|shampoo|diaper/i, result: { query: '', section: 'Personal & Baby Care', labelTa: 'சோப்பு & தனிப்பட்ட பராமரிப்பு' } },
  { pattern: /டிடர்ஜென்ட்|விம்|லிசால்|சுத்தம்|surf|vim|lizol|clean/i, result: { query: '', section: 'Household & Cleaning', labelTa: 'வீட்டு சுத்தம் & டிடர்ஜென்ட்' } },
  { pattern: /நூடுல்ஸ்|மேகி|மாவு|ஓட்ஸ்|தேன்|maggi|oats|honey|batter/i, result: { query: '', section: 'Instant Food & Bakery', labelTa: 'இன்ஸ்டன்ட் உணவு & பேக்கரி' } },
]

export function translateTamilVoiceQuery(rawTranscript: string): TamilVoiceMapping {
  const cleaned = String(rawTranscript || '').trim()
  for (const rule of TAMIL_VOICE_RULES) {
    if (rule.pattern.test(cleaned)) {
      return rule.result
    }
  }
  return {
    query: cleaned,
    labelTa: cleaned,
  }
}

export function buildWhatsAppBillShareUrl(
  order: Order,
  siteConfig: SiteConfig,
  billImageUrl?: string,
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const liveTrackUrl = `${origin}/bill/${order.orderNumber}`
  const fullPngUrl = billImageUrl ? `${origin}${billImageUrl}` : ''

  const statusMap: Record<string, string> = {
    CONFIRMED: 'ஆர்டர் உறுதியானது (Confirmed)',
    PACKED: 'மளிகைப் பொருட்கள் பேக் செய்யப்பட்டது (Packed)',
    OUT_FOR_DELIVERY: 'டெலிவரிக்கு புறப்பட்டது (Out for Delivery)',
    DELIVERED: 'டெலிவரி முடிந்தது (Delivered)',
  }
  const statusLabel = statusMap[order.orderStatus] || order.orderStatus || 'Confirmed'

  const itemLines = order.items
    .map((it, idx) => `${idx + 1}. ${it.productName} x${it.quantity} = Rs.${it.lineTotal.toFixed(2)}`)
    .join('\n')

  const lines = [
    `*${siteConfig.pharmacyNameEn}${siteConfig.pharmacyNameTa ? ` (${siteConfig.pharmacyNameTa})` : ''}*`,
    `Bill No: *${order.orderNumber}*`,
    `Customer: ${order.customerName}`,
    `Live Status: *${statusLabel}*`,
    '',
    '*Grocery Items:*',
    itemLines,
    `*Net Total: Rs.${order.totalAmount.toFixed(2)}* (${order.paymentStatus})`,
    '',
    `Digital GST Bill & Live Delivery Track:`,
    liveTrackUrl,
    ...(fullPngUrl ? [`Bill Image (PNG): ${fullPngUrl}`] : []),
  ]

  const cleanCustomerPhone = String(order.customerPhone || '').replace(/\D/g, '').slice(-10)
  const targetPhone =
    cleanCustomerPhone.length === 10
      ? `91${cleanCustomerPhone}`
      : String(siteConfig.whatsappNumber || '919943200746').replace(/\D/g, '')

  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(lines.join('\n'))}`
}

export function buildWhatsApp27DayRefillUrl(
  customerName: string,
  customerPhone: string,
  itemsSummary: string,
  storeName: string,
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const cleanPhone = String(customerPhone || '').replace(/\D/g, '').slice(-10)
  const target = cleanPhone.length === 10 ? `91${cleanPhone}` : '919943200746'
  const msg = [
    `வணக்கம் ${customerName}! *${storeName}* அன்புடன் நினைவூட்டுகிறது:`,
    `உங்கள் மாதாந்திர மளிகைப் பொருட்கள் (*${itemsSummary}*) மீண்டும் ஆர்டர் செய்ய நேரமாகிவிட்டது.`,
    `1-Click-இல் வீட்டிற்கே ஃப்ரெஷ்ஷாக ஆர்டர் செய்ய: ${origin}/orders`,
  ].join('\n')
  return `https://wa.me/${target}?text=${encodeURIComponent(msg)}`
}
