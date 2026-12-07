// Studio-shaded 3D product illustrations for Supermarket groceries, produce, oils, dairy & household items

const ACCENTS = [
  { main: '#15803D', dark: '#166534', soft: '#DCFCE7', label: '#22C55E' },
  { main: '#D97706', dark: '#92400E', soft: '#FEF3C7', label: '#F59E0B' },
  { main: '#0F766E', dark: '#115E59', soft: '#CCFBF1', label: '#14B8A6' },
  { main: '#B91C1C', dark: '#7F1D1D', soft: '#FEE2E2', label: '#EF4444' },
  { main: '#1D4ED8', dark: '#1E3A8A', soft: '#DBEAFE', label: '#3B82F6' },
  { main: '#7C3AED', dark: '#5B21B6', soft: '#EDE9FE', label: '#8B5CF6' },
]

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function shortMark(name = '') {
  const words = String(name).trim().split(/[\s-]+/).filter(Boolean)
  const pick = words[0] && words[0].length <= 3 && words[1] ? `${words[0]} ${words[1]}` : words[0] || 'FRESH'
  return pick.slice(0, 10).toUpperCase()
}

export function renderStudioPackSvg(row) {
  const id = Number(row?.id || 1)
  const form = String(row?.dosage_form || 'Pack').toLowerCase()
  const cat = String(row?.category || '').toLowerCase()
  const pack = escapeXml(String(row?.pack_size || '').slice(0, 14))
  const brand = escapeXml(shortMark(row?.name))
  const pal = ACCENTS[id % ACCENTS.length]

  // 1. Fresh Fruits & Vegetables Crate
  if (form.includes('produce') || form.includes('fresh') || cat.includes('fruit') || cat.includes('veg')) {
    const isFruit = /apple|banana|mango|pomegranate|orange|grape|fruit/i.test(`${row?.name}`)
    const orb1 = isFruit ? '#DC2626' : '#16A34A'
    const orb2 = isFruit ? '#F59E0B' : '#EF4444'
    const orb3 = isFruit ? '#15803D' : '#65A30D'
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
      <ellipse cx="130" cy="196" rx="82" ry="8" fill="#0F172A" opacity="0.09"/>
      <circle cx="94" cy="96" r="28" fill="${orb1}"/>
      <circle cx="132" cy="84" r="30" fill="${orb2}"/>
      <circle cx="166" cy="98" r="26" fill="${orb3}"/>
      <path d="M128 52 C136 38 152 38 154 50 C142 54 134 56 128 52 Z" fill="#15803D"/>
      <rect x="48" y="108" width="164" height="78" rx="12" fill="#B45309" stroke="#78350F" stroke-width="1.5"/>
      <rect x="48" y="128" width="164" height="10" fill="#92400E"/>
      <rect x="48" y="154" width="164" height="10" fill="#92400E"/>
      <rect x="74" y="122" width="112" height="44" rx="8" fill="#FFFFFF"/>
      <text x="130" y="142" text-anchor="middle" fill="#15803D" font-family="Arial, sans-serif" font-size="11.5" font-weight="800">${brand}</text>
      <text x="130" y="157" text-anchor="middle" fill="#64748B" font-family="Arial, sans-serif" font-size="9" font-weight="700">FARM FRESH • ${pack}</text>
    </svg>`
  }

  // 2. Rice / Atta / Dal / Sugar Sack Bag
  if (form.includes('bag') || form.includes('sack') || cat.includes('rice') || cat.includes('grain')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
      <ellipse cx="130" cy="196" rx="68" ry="8" fill="#0F172A" opacity="0.09"/>
      <path d="M84 36 L176 36 L192 178 Q192 190 176 190 L84 190 Q68 190 68 178 Z" fill="#FFFBEB" stroke="#D97706" stroke-width="1.8"/>
      <rect x="84" y="28" width="92" height="14" rx="5" fill="${pal.main}"/>
      <rect x="78" y="64" width="104" height="78" rx="10" fill="#FFFFFF" stroke="#E2E8F0"/>
      <rect x="78" y="64" width="104" height="24" rx="8" fill="${pal.main}"/>
      <text x="130" y="80" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="11" font-weight="800">${brand}</text>
      <circle cx="130" cy="112" r="14" fill="${pal.soft}"/>
      <path d="M124 116 Q130 100 136 116" stroke="${pal.main}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <text x="130" y="168" text-anchor="middle" fill="#92400E" font-family="Arial, sans-serif" font-size="10" font-weight="800">${pack || 'STAPLES'}</text>
    </svg>`
  }

  // 3. Cooking Oil / Ghee / Liquid Bottle
  if (form.includes('oil') || form.includes('bottle') || form.includes('jar') || form.includes('liquid')) {
    const isOil = cat.includes('oil') || form.includes('oil')
    const bodyFill = isOil ? '#F59E0B' : pal.main
    const bodySoft = isOil ? '#FEF3C7' : pal.soft
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
      <ellipse cx="130" cy="196" rx="50" ry="8" fill="#0F172A" opacity="0.09"/>
      <rect x="112" y="20" width="36" height="18" rx="5" fill="${pal.dark}"/>
      <rect x="118" y="38" width="24" height="12" fill="#E2E8F0"/>
      <path d="M104 50 L156 50 L172 80 L172 178 Q172 192 156 192 L104 192 Q88 192 88 178 L88 80 Z" fill="${bodyFill}" stroke="#CBD5E1" stroke-width="1.2"/>
      <rect x="92" y="92" width="76" height="68" rx="8" fill="#FFFFFF"/>
      <rect x="92" y="92" width="76" height="20" rx="6" fill="${pal.main}"/>
      <text x="130" y="106" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="10" font-weight="800">${brand}</text>
      <circle cx="130" cy="134" r="11" fill="${bodySoft}"/>
      <text x="130" y="154" text-anchor="middle" fill="#475569" font-family="Arial, sans-serif" font-size="8.5" font-weight="700">${pack}</text>
    </svg>`
  }

  // 4. Dairy / Milk Carton / Bread / Eggs
  if (form.includes('dairy') || form.includes('carton') || form.includes('bread') || cat.includes('dairy')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
      <ellipse cx="130" cy="196" rx="56" ry="8" fill="#0F172A" opacity="0.09"/>
      <polygon points="88,58 130,28 172,58" fill="#DBEAFE" stroke="#1D4ED8" stroke-width="1.5"/>
      <rect x="88" y="58" width="84" height="132" rx="8" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="1.5"/>
      <rect x="88" y="58" width="84" height="32" fill="#1D4ED8"/>
      <text x="130" y="79" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="11.5" font-weight="800">${brand}</text>
      <circle cx="130" cy="126" r="22" fill="#EFF6FF"/>
      <path d="M130 112 C138 124 138 134 130 138 C122 134 122 124 130 112 Z" fill="#2563EB"/>
      <text x="130" y="174" text-anchor="middle" fill="#1E3A8A" font-family="Arial, sans-serif" font-size="9.5" font-weight="700">${pack || 'FRESH DAIRY'}</text>
    </svg>`
  }

  // 5. Soap Bar / Personal Care
  if (form.includes('soap') || form.includes('bar')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
      <ellipse cx="130" cy="192" rx="76" ry="8" fill="#0F172A" opacity="0.08"/>
      <rect x="44" y="54" width="142" height="94" rx="12" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.5"/>
      <rect x="44" y="54" width="36" height="94" rx="12" fill="${pal.main}"/>
      <rect x="64" y="54" width="16" height="94" fill="${pal.main}"/>
      <rect x="92" y="72" width="78" height="22" rx="6" fill="${pal.soft}"/>
      <text x="131" y="87" text-anchor="middle" fill="${pal.main}" font-family="Arial, sans-serif" font-size="11" font-weight="800">${brand}</text>
      <text x="131" y="114" text-anchor="middle" fill="#64748B" font-family="Arial, sans-serif" font-size="9" font-weight="700">${pack || 'BATH BAR'}</text>
      <g transform="translate(128, 122)">
        <rect x="0" y="0" width="90" height="58" rx="28" fill="${pal.soft}" stroke="${pal.main}" stroke-width="1.5"/>
        <ellipse cx="45" cy="29" rx="30" ry="15" fill="#FFFFFF" opacity="0.82"/>
      </g>
    </svg>`
  }

  // 6. Masala / Spice Box / Tea / Coffee Carton
  if (form.includes('box') || form.includes('masala') || form.includes('tin') || cat.includes('masala')) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
      <ellipse cx="130" cy="196" rx="66" ry="8" fill="#0F172A" opacity="0.09"/>
      <rect x="68" y="34" width="124" height="154" rx="12" fill="#FFFFFF" stroke="${pal.main}" stroke-width="1.8"/>
      <rect x="68" y="34" width="124" height="44" rx="10" fill="${pal.main}"/>
      <text x="130" y="61" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="12" font-weight="800">${brand}</text>
      <circle cx="130" cy="118" r="26" fill="${pal.soft}"/>
      <circle cx="130" cy="118" r="14" fill="${pal.label}" opacity="0.85"/>
      <text x="130" y="170" text-anchor="middle" fill="#334155" font-family="Arial, sans-serif" font-size="9.5" font-weight="700">${pack || 'AROMA SEAL'}</text>
    </svg>`
  }

  // 7. Default: Standing Supermarket Pouch (Snacks, Detergent, Instant Food, Coffee)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220">
    <ellipse cx="130" cy="196" rx="64" ry="8" fill="#0F172A" opacity="0.09"/>
    <path d="M74 34 L186 34 L196 178 Q196 190 182 190 L78 190 Q64 190 64 178 Z" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.6"/>
    <path d="M74 34 L186 34 L189 68 L71 68 Z" fill="${pal.main}"/>
    <text x="130" y="56" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="11.5" font-weight="800">${brand}</text>
    <rect x="82" y="84" width="96" height="58" rx="10" fill="${pal.soft}"/>
    <circle cx="130" cy="113" r="16" fill="${pal.label}"/>
    <text x="130" y="168" text-anchor="middle" fill="#475569" font-family="Arial, sans-serif" font-size="9.5" font-weight="700">${pack || 'VALUE PACK'}</text>
  </svg>`
}
