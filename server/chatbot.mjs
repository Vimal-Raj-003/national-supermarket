// Smart Bilingual (Tamil + English) National Supermarket Supermarket Assistant
import { db, mapProductRow } from './db.mjs'
import { getSiteConfig } from './siteConfig.mjs'

function detectTamilIntent(text, langHint = '') {
  if (langHint === 'ta') return true
  if (/[\u0B80-\u0BFF]/.test(text)) return true
  const tanglishWords = [
    'arisi',
    'paruppu',
    'ennai',
    'paal',
    'thayir',
    'kaikari',
    'thakkali',
    'vengayam',
    'masala',
    'sambar',
    'coffee',
    'eppadi',
    'epdi',
    'enga',
    'varala',
    'aagala',
    'agala',
    'panam',
    'vaangurathu',
    'vangurathu',
    'delivery',
    'rate',
  ]
  const lower = text.toLowerCase()
  return tanglishWords.some((w) => lower.includes(w))
}

function searchProductsByKeywords(keywords = [], limit = 4) {
  const seen = new Set()
  const results = []
  for (const kw of keywords) {
    const rows = db
      .prepare(
        `SELECT * FROM products
         WHERE stock > 0
           AND (LOWER(name) LIKE ? OR LOWER(generic_name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?)
         ORDER BY featured DESC, id ASC
         LIMIT ?`,
      )
      .all(`%${kw.toLowerCase()}%`, `%${kw.toLowerCase()}%`, `%${kw.toLowerCase()}%`, `%${kw.toLowerCase()}%`, limit)
    for (const r of rows) {
      if (!seen.has(r.id)) {
        seen.add(r.id)
        results.push(mapProductRow(r))
        if (results.length >= limit) return results
      }
    }
  }
  return results
}

const SUPERMARKET_KNOWLEDGE = [
  {
    id: 'rice_grains',
    match: /rice|ponni|basmati|atta|wheat|dal|paruppu|arisi|அரிசி|பருப்பு|கோதுமை|மாவு/i,
    searchTerms: ['ponni', 'basmati', 'atta', 'toor', 'urad'],
    replyTa:
      'அரிசி, ஆட்டா & பருப்பு வகைகள்:\n• பழைய தஞ்சாவூர் பொன்னி அரிசி, பாசுமதி அரிசி, ஆசீர்வாத் கோதுமை மாவு & பாலிஷ் செய்யப்படாத துவரம்/உளுத்தம் பருப்பு எப்போதும் ஃப்ரெஷ்ஷாக ஸ்டாக்கில் உள்ளது.\n• கீழே உள்ள பொருட்களை 1-Click-இல் உங்கள் கூடை (Basket)-இல் சேர்க்கலாம்.',
    replyEn:
      'Rice, Atta & Pulses Stock:\n• Aged Ponni Boiled Rice, Daawat Basmati, Aashirvaad Chakki Atta, and unpolished Toor & Urad Dal are freshly stocked.\n• Tap Add below to drop them straight into your basket.',
  },
  {
    id: 'oil_masala',
    match: /oil|ghee|sunflower|gingelly|sesame|masala|sambar|turmeric|எண்ணெய்|நெய்|நல்லெண்ணெய்|மசாலா|மஞ்சள்|சாம்பார்/i,
    searchTerms: ['gold winner', 'idhayam', 'ghee', 'sambar', 'turmeric'],
    replyTa:
      'சமையல் எண்ணெய், நெய் & மசாலா:\n• கோல்ட் வின்னர் சன்ஃபிளவர் ஆயில், இதயம் நல்லெண்ணெய், GRB பசு நெய், ஆச்சி சாம்பார் பொடி & சக்தி மஞ்சள் தூள் உடனடி டெலிவரிக்குத் தயாராக உள்ளது.',
    replyEn:
      'Cooking Oils, Ghee & Spices:\n• Gold Winner Sunflower Oil, Idhayam Gingelly Oil, GRB Pure Cow Ghee, Aachi Sambar Powder & Sakthi Turmeric are ready for express delivery.',
  },
  {
    id: 'produce',
    match: /veg|fruit|tomato|onion|potato|apple|banana|greens|காய்கறி|பழம்|தக்காளி|வெங்காயம்|உருளை|ஆப்பிள்|வாழைப்பழம்/i,
    searchTerms: ['tomato', 'onion', 'potato', 'apple', 'banana'],
    replyTa:
      'காலை அறுவடை காய்கறிகள் & பழங்கள்:\n• நாட்டு தக்காளி, பெரிய வெங்காயம், ஊட்டி உருளைக்கிழங்கு, சிம்லா ஆப்பிள் & ஏலக்கி வாழைப்பழம் தினமும் காலை ஃப்ரெஷ்ஷாக கிடைக்கும்.',
    replyEn:
      'Morning-Harvest Fruits & Vegetables:\n• Farm-fresh Country Tomatoes, Red Onions, Ooty Potatoes, Shimla Apples & Yelakki Bananas arrive fresh every morning.',
  },
  {
    id: 'dairy_breakfast',
    match: /milk|curd|butter|paneer|bread|batter|idli|oats|honey|பால்|தயிர்|வெண்ணெய்|பன்னீர்|பிரெட்|மாவு|தேன்/i,
    searchTerms: ['milk', 'curd', 'butter', 'paneer', 'bread', 'batter'],
    replyTa:
      'பால், தயிர், பிரெட் & காலை உணவு:\n• ஆவின் பால், ஹட்சன் தயிர், அமுல் வெண்ணெய், மில்கி மிஸ்ட் பன்னீர், மாடர்ன் பிரெட் & iD இட்லி-தோசை மாவு குளிரூட்டப்பட்ட நிலையில் உள்ளது.',
    replyEn:
      'Chilled Dairy & Breakfast Essentials:\n• Aavin Milk, Hatsun Curd, Amul Butter, Milky Mist Paneer, Modern Bread & iD Idly/Dosa Batter are chilled and ready for dispatch.',
  },
  {
    id: 'snacks_beverages',
    match: /coffee|tea|biscuit|cookie|snack|mixture|juice|noodle|maggi|காபி|டீ|பிஸ்கட்|மிக்சர்|நூடுல்ஸ்/i,
    searchTerms: ['bru', 'roses', 'good day', 'mixture', 'maggi'],
    replyTa:
      'காபி, டீ & ஸ்நாக்ஸ் வகைகள்:\n• Bru காபி, 3 Roses டீ, பிரிட்டானியா குக்கீஸ், ஹல்திராம் மிக்சர் & மேகி நூடுல்ஸ் தள்ளுபடி விலையில் கிடைக்கும்.',
    replyEn:
      'Coffee, Tea & Snacks:\n• Bru Coffee, 3 Roses Tea, Britannia Good Day Cookies, Haldiram Mixture & Maggi Noodles are available at special mart discounts.',
  },
  {
    id: 'household_personal',
    match: /soap|shampoo|detergent|surf|vim|lizol|harpic|toothpaste|diaper|pampers|சோப்பு|ஷாம்பு|டிடர்ஜென்ட்|பேஸ்ட்|டயப்பர்/i,
    searchTerms: ['surf', 'vim', 'lizol', 'mysore', 'colgate', 'pampers'],
    replyTa:
      'வீட்டு சுத்தம் & தனிப்பட்ட பராமரிப்பு:\n• Surf Excel, Vim Gel, Lizol, Harpic, மைசூர் சாண்டல் சோப்பு, கோல்கேட் & பேம்பர்ஸ் டயப்பர்கள் உடனடியாக கிடைக்கும்.',
    replyEn:
      'Household & Personal Care:\n• Surf Excel, Vim Lemon Gel, Lizol, Harpic, Mysore Sandal Soap, Colgate & Pampers Diapers are in stock.',
  },
]

export function handlePharmacyChatQuery({ message = '', lang = '', userId = null }) {
  const clean = String(message || '').trim()
  const lower = clean.toLowerCase()
  const isTa = detectTamilIntent(clean, lang)
  const cfg = getSiteConfig()
  const storeName = isTa && cfg.pharmacyNameTa ? cfg.pharmacyNameTa : cfg.pharmacyNameEn || 'National Supermarket'
  const phone = cfg.phoneDisplay || '99432 00746'

  if (!clean) {
    return {
      reply: isTa
        ? `வணக்கம்! ${storeName} உதவியாளர். அரிசி, எண்ணெய், காய்கறி, பால் அல்லது ஆர்டர் நிலையைக் கேளுங்கள்.`
        : `Hi! Welcome to ${storeName}. Ask for any grocery item, price, delivery timing, or Order ID.`,
      products: [],
      suggestions: ['அரிசி & பருப்பு', 'காய்கறி & பழங்கள்', 'எப்படி வாங்குவது?', 'Free Delivery?'],
    }
  }

  // 1. Order Tracking Lookup (ORD-... or SM-... or NP-...)
  const ordMatch = clean.match(/\b(?:ORD|NP|SM|POS)[-\s]?[A-Z0-9-]{4,}\b/i)
  if (ordMatch || /track|order\s*status|where.*order|ஆர்டர்\s*எங்கே|டெலிவரி\s*எப்போ/i.test(lower)) {
    const code = ordMatch ? ordMatch[0].replace(/\s+/g, '').toUpperCase() : ''
    let order = null
    if (code) {
      order = db.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ?').get(code)
    } else if (userId) {
      order = db
        .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 1')
        .get(Number(userId))
    }
    if (order) {
      return {
        reply: isTa
          ? `ஆர்டர் எண் ${order.order_number}\n• நிலை: ${order.order_status}\n• கட்டணம்: ${order.payment_status} (Rs.${Number(order.total_amount).toFixed(2)})\n• கூடுதல் உதவிக்கு ${phone} அழைக்கவும்.`
          : `Order ${order.order_number}\n• Status: ${order.order_status}\n• Payment: ${order.payment_status} (Rs.${Number(order.total_amount).toFixed(2)})\n• Call ${phone} for instant delivery desk help.`,
        products: [],
        action: { type: 'route', label: 'Open My Orders', target: '/orders' },
        suggestions: ['Open My Orders', 'Open Cart', 'அரிசி & பருப்பு'],
      }
    }
  }

  // 2. Payment / Checkout Help
  if (/pay|upi|razorpay|cod|cash|பேமெண்ட்|பணம்|ஒர்க்\s*ஆகல|fail/i.test(lower)) {
    return {
      reply: isTa
        ? `கட்டண உதவி (${storeName}):\n• UPI / Card / NetBanking (Razorpay) அல்லது வீட்டிற்கு வந்ததும் பணம் கொடுக்கும் Cash on Delivery (COD) இரண்டும் உள்ளது.\n• ஆன்லைன் பேமெண்ட் தாமதமானால் Checkout பக்கத்தில் Cash on Delivery தேர்வு செய்து உடனே ஆர்டர் போடலாம்.`
        : `Payment Support (${storeName}):\n• You can pay via Razorpay (UPI / Card / NetBanking) or choose Cash on Delivery (COD) / Pay at Counter.\n• If online payment is slow, simply switch to COD at Checkout for instant confirmation.`,
      products: [],
      action: { type: 'route', label: isTa ? 'Cash on Delivery ஆர்டர்' : 'Go to Checkout', target: '/checkout' },
      suggestions: ['Proceed to Checkout', 'Open Cart', 'எப்படி வாங்குவது?'],
    }
  }

  // 3. How to order / Delivery hours
  if (/how\s*to|buy|delivery|timing|open|address|location|எப்படி|வாங்குவது|டெலிவரி|நேரம்|முகவரி/i.test(lower)) {
    return {
      reply: isTa
        ? `${storeName} ஆர்டர் & டெலிவரி:\n1. தேவையான மளிகை / காய்கறிகளை "+ Add" செய்து கூடையில் சேர்க்கவும் (அல்லது "AI Scan List" மூலம் உங்கள் மளிகை சீட்டைப் படம் எடுத்து உடனே சேர்க்கலாம்!).\n2. Checkout-இல் முகவரி & COD / UPI தேர்வு செய்யவும்.\n• நேரம்: ${cfg.storeHours || '10:00 AM - 10:30 PM'} | இலவச ஹோம் டெலிவரி | போன்: ${phone}`
        : `Ordering from ${storeName} is simple:\n1. Tap "+ Add" on groceries or use "AI Scan List" to snap your handwritten grocery slip!\n2. Checkout with Home Delivery or 15-min Store Pickup (UPI / COD).\n• Hours: ${cfg.storeHours || '10:00 AM - 10:30 PM'} | Helpline: ${phone}`,
      products: [],
      action: { type: 'tel', label: `Call ${phone}`, target: `tel:${phone.replace(/[^\d+]/g, '')}` },
      suggestions: ['அரிசி & பருப்பு', 'காய்கறி & பழங்கள்', 'சமையல் எண்ணெய்', 'Open Cart'],
    }
  }

  // 4. Category / Knowledge Matches
  for (const kb of SUPERMARKET_KNOWLEDGE) {
    if (kb.match.test(clean)) {
      const items = searchProductsByKeywords(kb.searchTerms, 4)
      return {
        reply: isTa ? kb.replyTa : kb.replyEn,
        products: items,
        suggestions: ['அரிசி & பருப்பு', 'சமையல் எண்ணெய்', 'பால் & தயிர்', 'Open Cart'],
      }
    }
  }

  // 5. Direct Catalog Search Fallback
  const tokens = clean
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
  const matched = tokens.length > 0 ? searchProductsByKeywords(tokens, 4) : []
  if (matched.length > 0) {
    return {
      reply: isTa
        ? `"${clean}" தேடலுக்கு ${matched.length} பொருட்கள் ஸ்டாக்கில் உள்ளன. கீழே + Add செய்து உடனே வாங்கலாம்:`
        : `Found ${matched.length} matching item(s) in stock for "${clean}". Tap Add to place them in your basket:`,
      products: matched,
      suggestions: ['Open Cart', 'Proceed to Checkout', 'காய்கறி & பழங்கள்'],
    }
  }

  return {
    reply: isTa
      ? `"${clean}" பற்றிய விவரத்திற்கு எங்கள் ${storeName} கடையை ${phone} எண்ணில் அழைக்கவும் அல்லது மேலே உள்ள தேடல் பெட்டியில் தேடவும்.`
      : `For "${clean}", please call ${storeName} directly at ${phone} or upload your grocery list using the "AI Scan List" button above.`,
    products: searchProductsByKeywords(['ponni', 'sunflower', 'tomato', 'milk'], 3),
    action: { type: 'tel', label: `Call ${phone}`, target: `tel:${phone.replace(/[^\d+]/g, '')}` },
    suggestions: ['அரிசி & பருப்பு', 'காய்கறி & பழங்கள்', 'பால் & தயிர்', 'எப்படி வாங்குவது?'],
  }
}
