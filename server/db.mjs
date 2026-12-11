import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = path.join(__dirname, 'data')
export const UPLOADS_DIR = path.join(__dirname, 'uploads')

fs.mkdirSync(DATA_DIR, { recursive: true })
fs.mkdirSync(UPLOADS_DIR, { recursive: true })

const keepFile = path.join(UPLOADS_DIR, '.gitkeep')
if (!fs.existsSync(keepFile)) {
  fs.writeFileSync(keepFile, '')
}

const dbPath = path.join(DATA_DIR, 'supermarket.sqlite')
export const db = new DatabaseSync(dbPath)

db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    address_line TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'Tamil Nadu',
    pincode TEXT NOT NULL DEFAULT '',
    login_count INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS login_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    event_type TEXT NOT NULL DEFAULT 'LOGIN',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sku TEXT UNIQUE,
    name TEXT NOT NULL,
    generic_name TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Rice, Atta & Grains',
    dosage_form TEXT NOT NULL DEFAULT 'Pack',
    pack_size TEXT NOT NULL DEFAULT '1 kg Pack',
    price REAL NOT NULL CHECK (price > 0),
    mrp REAL NOT NULL CHECK (mrp >= price),
    gst_percent REAL NOT NULL DEFAULT 5,
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    batch_number TEXT NOT NULL DEFAULT '',
    expiry_date TEXT NOT NULL DEFAULT '',
    drug_schedule TEXT NOT NULL DEFAULT 'OTC',
    manufacturer TEXT NOT NULL DEFAULT '',
    prescription_required INTEGER NOT NULL DEFAULT 0,
    featured INTEGER NOT NULL DEFAULT 0,
    image_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    usage_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    shipping_city TEXT NOT NULL,
    shipping_state TEXT NOT NULL,
    shipping_pincode TEXT NOT NULL,
    delivery_mode TEXT NOT NULL DEFAULT 'HOME_DELIVERY',
    prescription_note TEXT NOT NULL DEFAULT '',
    prescription_url TEXT NOT NULL DEFAULT '',
    prescription_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    doctor_name TEXT NOT NULL DEFAULT '',
    order_channel TEXT NOT NULL DEFAULT 'ONLINE',
    subtotal REAL NOT NULL,
    delivery_fee REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'ONLINE',
    payment_status TEXT NOT NULL DEFAULT 'PENDING',
    order_status TEXT NOT NULL DEFAULT 'CONFIRMED',
    razorpay_order_id TEXT NOT NULL DEFAULT '',
    razorpay_payment_id TEXT NOT NULL DEFAULT '',
    razorpay_signature TEXT NOT NULL DEFAULT '',
    payment_link_id TEXT NOT NULL DEFAULT '',
    failure_reason TEXT NOT NULL DEFAULT '',
    email_sent INTEGER NOT NULL DEFAULT 0,
    email_error TEXT NOT NULL DEFAULT '',
    whatsapp_bill_sent INTEGER NOT NULL DEFAULT 0,
    whatsapp_sent_at TEXT NOT NULL DEFAULT '',
    whatsapp_status_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    pack_size TEXT NOT NULL,
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    line_total REAL NOT NULL,
    batch_number TEXT NOT NULL DEFAULT '',
    expiry_date TEXT NOT NULL DEFAULT '',
    gst_percent REAL NOT NULL DEFAULT 5,
    drug_schedule TEXT NOT NULL DEFAULT 'OTC',
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cart_sessions (
    session_id TEXT PRIMARY KEY,
    user_id INTEGER,
    customer_name TEXT NOT NULL DEFAULT 'Guest Shopper',
    customer_email TEXT NOT NULL DEFAULT '',
    items_count INTEGER NOT NULL DEFAULT 0,
    cart_total REAL NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL,
    provider_response TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_type TEXT NOT NULL DEFAULT 'CUSTOMER',
    user_id INTEGER,
    actor_name TEXT NOT NULL DEFAULT 'Guest Visitor',
    actor_email TEXT NOT NULL DEFAULT '',
    event_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS prescriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rx_number TEXT NOT NULL UNIQUE,
    user_id INTEGER,
    order_id INTEGER,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL,
    delivery_mode TEXT NOT NULL DEFAULT 'HOME_DELIVERY',
    shipping_pincode TEXT NOT NULL DEFAULT '',
    shipping_address TEXT NOT NULL DEFAULT '',
    patient_notes TEXT NOT NULL DEFAULT '',
    file_url TEXT NOT NULL DEFAULT '',
    file_mime TEXT NOT NULL DEFAULT 'image/jpeg',
    status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
    doctor_name TEXT NOT NULL DEFAULT '',
    pharmacist_notes TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT NOT NULL DEFAULT '',
    reviewed_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS doctor_consultations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_number TEXT NOT NULL UNIQUE,
    doctor_id INTEGER NOT NULL,
    doctor_name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    patient_phone TEXT NOT NULL,
    patient_age TEXT NOT NULL DEFAULT '',
    consult_mode TEXT NOT NULL DEFAULT 'ONLINE_CALL',
    preferred_slot TEXT NOT NULL DEFAULT 'Morning (9:00 AM - 12:00 PM)',
    symptoms TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'BOOKED',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS otp_codes (
    phone TEXT PRIMARY KEY,
    otp_code TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sos_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sos_number TEXT NOT NULL UNIQUE,
    patient_name TEXT NOT NULL,
    patient_phone TEXT NOT NULL,
    emergency_type TEXT NOT NULL DEFAULT 'Express Grocery',
    medicines_needed TEXT NOT NULL,
    address_line TEXT NOT NULL,
    pincode TEXT NOT NULL DEFAULT '602024',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    dispatched_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visitor_sessions (
    session_id TEXT PRIMARY KEY,
    user_id INTEGER,
    customer_name TEXT NOT NULL DEFAULT 'Guest Visitor',
    customer_email TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    entered_at TEXT NOT NULL,
    login_at TEXT NOT NULL DEFAULT '',
    last_seen_at TEXT NOT NULL,
    exited_at TEXT NOT NULL DEFAULT '',
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    is_online INTEGER NOT NULL DEFAULT 1,
    searches_json TEXT NOT NULL DEFAULT '[]',
    clicks_json TEXT NOT NULL DEFAULT '[]',
    cart_adds_json TEXT NOT NULL DEFAULT '[]',
    purchases_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS dose_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    order_number TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    medicine_name TEXT NOT NULL,
    morning INTEGER NOT NULL DEFAULT 0,
    afternoon INTEGER NOT NULL DEFAULT 1,
    night INTEGER NOT NULL DEFAULT 0,
    food_timing TEXT NOT NULL DEFAULT 'MONTHLY_REFILL',
    duration_days INTEGER NOT NULL DEFAULT 30,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    last_sent_slot TEXT NOT NULL DEFAULT '',
    last_sent_at TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dose_reminder_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    schedule_id INTEGER NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    medicine_name TEXT NOT NULL,
    slot_label TEXT NOT NULL,
    day_number INTEGER NOT NULL DEFAULT 1,
    total_days INTEGER NOT NULL DEFAULT 30,
    message_text TEXT NOT NULL,
    delivery_channel TEXT NOT NULL DEFAULT 'WA_READY',
    created_at TEXT NOT NULL
  );
`)

// Authentic Indian / Tamil Nadu Supermarket Catalog across all 8 Departments
const SUPERMARKET_SEED_PRODUCTS = [
  // 1. Fruits & Vegetables (0% GST)
  {
    sku: 'SM-FV-101',
    name: 'Farm Fresh Country Tomatoes',
    generic_name: 'Nattu Thakkali • Morning Harvest Grade-A',
    category: 'Fruits & Vegetables',
    dosage_form: 'Fresh Produce',
    pack_size: '1 kg Pack',
    price: 38,
    mrp: 48,
    gst_percent: 0,
    stock: 140,
    batch_number: 'SM26F101',
    expiry_date: '2027-12-31',
    manufacturer: 'National Farm Direct',
    featured: 1,
    description: 'Juicy red country tomatoes sourced directly from local Tamil Nadu farms every morning.',
    usage_notes: 'Store in a cool airy basket or refrigerator crisper drawer.',
  },
  {
    sku: 'SM-FV-102',
    name: 'Red Bellary Onions',
    generic_name: 'Periya Vengayam • Dry Cured Grade-A',
    category: 'Fruits & Vegetables',
    dosage_form: 'Fresh Produce',
    pack_size: '1 kg Pack',
    price: 44,
    mrp: 56,
    gst_percent: 0,
    stock: 200,
    batch_number: 'SM26F102',
    expiry_date: '2027-12-31',
    manufacturer: 'National Farm Direct',
    featured: 1,
    description: 'Crisp, pungent medium-sized red onions ideal for sambar, biryani, and everyday curries.',
    usage_notes: 'Keep in a dry ventilated basket away from moisture.',
  },
  {
    sku: 'SM-FV-103',
    name: 'Ooty Fresh Potatoes',
    generic_name: 'Urulai Kizhangu • Washed Thin-Skin',
    category: 'Fruits & Vegetables',
    dosage_form: 'Fresh Produce',
    pack_size: '1 kg Pack',
    price: 42,
    mrp: 52,
    gst_percent: 0,
    stock: 150,
    batch_number: 'SM26F103',
    expiry_date: '2027-12-31',
    manufacturer: 'Nilgiris Growers Co-op',
    featured: 0,
    description: 'Creamy, thin-skinned Ooty potatoes perfect for masala roast, poriyal, and fries.',
    usage_notes: 'Store in a cool dark place; do not refrigerate.',
  },
  {
    sku: 'SM-FV-104',
    name: 'Royal Shimla Apples',
    generic_name: 'Crisp Sweet Red Apples • Handpicked',
    category: 'Fruits & Vegetables',
    dosage_form: 'Fresh Produce',
    pack_size: '1 kg (5-6 pcs)',
    price: 185,
    mrp: 220,
    gst_percent: 0,
    stock: 75,
    batch_number: 'SM26F104',
    expiry_date: '2027-12-31',
    manufacturer: 'Himalayan Orchards',
    featured: 1,
    description: 'Crunchy, naturally sweet Shimla apples sorted for zero bruises and crisp freshness.',
    usage_notes: 'Wash thoroughly before eating; chill for best crunch.',
  },
  {
    sku: 'SM-FV-105',
    name: 'Yelakki Small Bananas',
    generic_name: 'Elakki Vazhaipazham • Naturally Ripened',
    category: 'Fruits & Vegetables',
    dosage_form: 'Fresh Produce',
    pack_size: '500 g Bunch',
    price: 54,
    mrp: 65,
    gst_percent: 0,
    stock: 90,
    batch_number: 'SM26F105',
    expiry_date: '2027-12-31',
    manufacturer: 'Theni Farm Produce',
    featured: 0,
    description: 'Sweet, aromatic small Yelakki bananas ripened naturally without carbide.',
    usage_notes: 'Keep at room temperature and enjoy within 3-4 days.',
  },

  // 2. Rice, Atta & Grains (0% / 5% GST)
  {
    sku: 'SM-GR-201',
    name: 'India Gate Ponni Boiled Rice',
    generic_name: 'Aged Thanjavur Ponni Puzhungal Arisi',
    category: 'Rice, Atta & Grains',
    dosage_form: 'Bag',
    pack_size: '5 kg Bag',
    price: 365,
    mrp: 425,
    gst_percent: 5,
    stock: 95,
    batch_number: 'SM26G201',
    expiry_date: '2028-04-30',
    manufacturer: 'KRBL Agro Foods',
    featured: 1,
    description: 'Soft, fluffy aged Ponni boiled rice ideal for everyday South Indian meals.',
    usage_notes: 'Rinse twice and soak for 20 minutes before cooking.',
  },
  {
    sku: 'SM-GR-202',
    name: 'Daawat Rozana Basmati Rice',
    generic_name: 'Long Grain Aromatic Biryani Basmati',
    category: 'Rice, Atta & Grains',
    dosage_form: 'Bag',
    pack_size: '5 kg Bag',
    price: 495,
    mrp: 580,
    gst_percent: 5,
    stock: 60,
    batch_number: 'SM26G202',
    expiry_date: '2028-06-30',
    manufacturer: 'LT Foods Ltd',
    featured: 1,
    description: 'Extra-long slender Basmati grains that stay non-sticky for biryani and pulao.',
    usage_notes: 'Soak gently for 30 minutes before steaming.',
  },
  {
    sku: 'SM-GR-203',
    name: 'Aashirvaad Shudh Chakki Atta',
    generic_name: '100% Whole Wheat Chakki Fresh Flour',
    category: 'Rice, Atta & Grains',
    dosage_form: 'Bag',
    pack_size: '5 kg Pack',
    price: 258,
    mrp: 295,
    gst_percent: 5,
    stock: 110,
    batch_number: 'SM26G203',
    expiry_date: '2027-10-31',
    manufacturer: 'ITC Foods',
    featured: 1,
    description: 'Zero-maida whole wheat atta milled from MP Sharbati grains for soft rotis.',
    usage_notes: 'Transfer to an airtight steel or food-grade container after opening.',
  },
  {
    sku: 'SM-GR-204',
    name: 'Tata Sampann Unpolished Toor Dal',
    generic_name: 'Thuvaram Paruppu • High Protein',
    category: 'Rice, Atta & Grains',
    dosage_form: 'Bag',
    pack_size: '1 kg Pack',
    price: 178,
    mrp: 210,
    gst_percent: 0,
    stock: 130,
    batch_number: 'SM26G204',
    expiry_date: '2028-02-28',
    manufacturer: 'Tata Consumer Products',
    featured: 1,
    description: 'Naturally rich unpolished toor dal that cooks fast into rich, flavourful sambar.',
    usage_notes: 'Pressure cook for 3-4 whistles with a pinch of turmeric.',
  },
  {
    sku: 'SM-GR-205',
    name: 'Premium Whole Urad Dal (Orid)',
    generic_name: 'Ulutham Paruppu • Idli & Dosa Grade',
    category: 'Rice, Atta & Grains',
    dosage_form: 'Bag',
    pack_size: '1 kg Pack',
    price: 162,
    mrp: 190,
    gst_percent: 0,
    stock: 85,
    batch_number: 'SM26G205',
    expiry_date: '2028-01-31',
    manufacturer: 'National Gold Staples',
    featured: 0,
    description: 'Superior fluffy-grinding white urad gota specially selected for soft idlis and crispy vadas.',
    usage_notes: 'Soak for 3 hours before wet-grinding.',
  },

  // 3. Cooking Oils & Masala (5% / 12% GST)
  {
    sku: 'SM-OM-301',
    name: 'Gold Winner Refined Sunflower Oil',
    generic_name: 'Vitamin A & D Enriched Light Cooking Oil',
    category: 'Cooking Oils & Masala',
    dosage_form: 'Oil Bottle',
    pack_size: '1 Litre Pouch',
    price: 138,
    mrp: 160,
    gst_percent: 5,
    stock: 160,
    batch_number: 'SM26O301',
    expiry_date: '2028-03-31',
    manufacturer: 'Kaleesuwari Refinery',
    featured: 1,
    description: 'Tamil Nadu households favourite light, pure sunflower oil for frying and daily cooking.',
    usage_notes: 'Store away from direct sunlight; ideal for everyday cooking.',
  },
  {
    sku: 'SM-OM-302',
    name: 'Idhayam Pure Gingelly Oil',
    generic_name: 'Nallennai • Cold-Pressed Sesame Oil',
    category: 'Cooking Oils & Masala',
    dosage_form: 'Oil Bottle',
    pack_size: '1 Litre Bottle',
    price: 368,
    mrp: 415,
    gst_percent: 5,
    stock: 72,
    batch_number: 'SM26O302',
    expiry_date: '2028-05-31',
    manufacturer: 'V.V.V. & Sons Edible Oils',
    featured: 1,
    description: 'Authentic aromatic sesame oil rich in antioxidants for idli podi, pickles, and kara kuzhambu.',
    usage_notes: 'Tightly close cap after use to preserve sesame aroma.',
  },
  {
    sku: 'SM-OM-303',
    name: 'Aachi Sambar Powder',
    generic_name: 'Traditional South Indian Sambar Masala',
    category: 'Cooking Oils & Masala',
    dosage_form: 'Masala Box',
    pack_size: '200 g Pack',
    price: 82,
    mrp: 96,
    gst_percent: 5,
    stock: 120,
    batch_number: 'SM26O303',
    expiry_date: '2028-01-31',
    manufacturer: 'Aachi Masala Foods',
    featured: 1,
    description: 'Aromatic blend of roasted coriander, red chillies, fenugreek, and curry leaves.',
    usage_notes: 'Use 2 teaspoons per pot of boiling dal and vegetables.',
  },
  {
    sku: 'SM-OM-304',
    name: 'Sakthi Turmeric Powder (Manjal)',
    generic_name: 'Erode Curcumin-Rich Pure Turmeric',
    category: 'Cooking Oils & Masala',
    dosage_form: 'Masala Box',
    pack_size: '200 g Pack',
    price: 68,
    mrp: 78,
    gst_percent: 5,
    stock: 115,
    batch_number: 'SM26O304',
    expiry_date: '2028-04-30',
    manufacturer: 'Sakthi Masala Pvt Ltd',
    featured: 0,
    description: 'Vibrant golden turmeric ground from Erode turmeric fingers with zero added colour.',
    usage_notes: 'Keep in a dry airtight spice jar.',
  },
  {
    sku: 'SM-OM-305',
    name: 'GRB Pure Cow Ghee',
    generic_name: 'Granular Agmark Traditional Cow Ghee',
    category: 'Cooking Oils & Masala',
    dosage_form: 'Jar',
    pack_size: '500 ml Jar',
    price: 365,
    mrp: 410,
    gst_percent: 12,
    stock: 54,
    batch_number: 'SM26O305',
    expiry_date: '2028-02-28',
    manufacturer: 'GRB Dairy Foods',
    featured: 1,
    description: 'Rich, grainy Agmark pure cow ghee with unmistakable homemade aroma for pongal and sweets.',
    usage_notes: 'Use a clean dry spoon; keep lid tightly sealed.',
  },

  // 4. Dairy, Bread & Eggs (0% / 5% / 12% GST)
  {
    sku: 'SM-DB-401',
    name: 'Aavin Green Magic Standardized Milk',
    generic_name: 'Fresh Pasteurized Milk (4.5% Fat)',
    category: 'Dairy, Bread & Eggs',
    dosage_form: 'Dairy Carton',
    pack_size: '500 ml Pouch',
    price: 24,
    mrp: 25,
    gst_percent: 0,
    stock: 180,
    batch_number: 'SM26D401',
    expiry_date: '2027-12-31',
    manufacturer: 'TCMPF Aavin Dairy',
    featured: 1,
    description: 'Fresh chilled daily milk ideal for filter coffee, tea, curd setting, and kids.',
    usage_notes: 'Boil promptly after delivery and store refrigerated below 4°C.',
  },
  {
    sku: 'SM-DB-402',
    name: 'Hatsun Thick Farm Curd',
    generic_name: 'Probiotic Creamy Set Dahi Pouch',
    category: 'Dairy, Bread & Eggs',
    dosage_form: 'Dairy Carton',
    pack_size: '500 g Pouch',
    price: 38,
    mrp: 42,
    gst_percent: 5,
    stock: 95,
    batch_number: 'SM26D402',
    expiry_date: '2027-12-31',
    manufacturer: 'Hatsun Agro Product',
    featured: 1,
    description: 'Thick, non-sour creamy curd cultured from farm-fresh milk.',
    usage_notes: 'Keep chilled; enjoy with rice, raita, or buttermilk.',
  },
  {
    sku: 'SM-DB-403',
    name: 'Amul Pasteurised Salted Butter',
    generic_name: 'Utterly Butterly Delicious Table Butter',
    category: 'Dairy, Bread & Eggs',
    dosage_form: 'Dairy Carton',
    pack_size: '100 g Carton',
    price: 58,
    mrp: 62,
    gst_percent: 12,
    stock: 82,
    batch_number: 'SM26D403',
    expiry_date: '2027-11-30',
    manufacturer: 'GCMMF Amul',
    featured: 1,
    description: 'Classic creamy salted butter for toast, parathas, dosa, and baking.',
    usage_notes: 'Store refrigerated at 4°C.',
  },
  {
    sku: 'SM-DB-404',
    name: 'Milky Mist Fresh Malai Paneer',
    generic_name: 'Soft High-Protein Cottage Cheese Cube',
    category: 'Dairy, Bread & Eggs',
    dosage_form: 'Dairy Carton',
    pack_size: '200 g Pack',
    price: 96,
    mrp: 110,
    gst_percent: 5,
    stock: 64,
    batch_number: 'SM26D404',
    expiry_date: '2027-12-31',
    manufacturer: 'Milky Mist Dairy',
    featured: 0,
    description: 'Ultra-soft preservative-free paneer rich in protein and calcium for curries and tikka.',
    usage_notes: 'Soak cubes in warm salted water for 5 mins before cooking.',
  },
  {
    sku: 'SM-DB-405',
    name: 'Modern Whole Wheat Sandwich Bread',
    generic_name: 'Freshly Baked Soft Sliced Loaf',
    category: 'Dairy, Bread & Eggs',
    dosage_form: 'Bread',
    pack_size: '400 g Loaf',
    price: 48,
    mrp: 55,
    gst_percent: 0,
    stock: 70,
    batch_number: 'SM26D405',
    expiry_date: '2027-12-31',
    manufacturer: 'Modern Food Enterprises',
    featured: 0,
    description: 'Soft, nutritious whole-wheat slices baked fresh every morning for breakfast toast.',
    usage_notes: 'Reseal pack clip after opening; best enjoyed within 4 days.',
  },

  // 5. Snacks & Beverages (5% / 12% / 18% GST)
  {
    sku: 'SM-SB-501',
    name: 'Bru Instant Filter Coffee Blend',
    generic_name: '70% Coffee & 30% Chicory Roast',
    category: 'Snacks & Beverages',
    dosage_form: 'Pouch',
    pack_size: '200 g Refill Pack',
    price: 315,
    mrp: 355,
    gst_percent: 18,
    stock: 85,
    batch_number: 'SM26S501',
    expiry_date: '2028-04-30',
    manufacturer: 'Hindustan Unilever',
    featured: 1,
    description: 'Rich South Indian aromatic coffee blend crafted from finely roasted beans.',
    usage_notes: 'Stir 1 teaspoon in hot milk with sugar for rich frothy coffee.',
  },
  {
    sku: 'SM-SB-502',
    name: '3 Roses Natural Care Dust Tea',
    generic_name: 'Strong Assam Leaf & Dust Tea Blend',
    category: 'Snacks & Beverages',
    dosage_form: 'Masala Box',
    pack_size: '500 g Pack',
    price: 345,
    mrp: 390,
    gst_percent: 5,
    stock: 90,
    batch_number: 'SM26S502',
    expiry_date: '2028-05-31',
    manufacturer: 'Brooke Bond / HUL',
    featured: 1,
    description: 'Strong flavourful tea infused with cardamom, ginger, tulsi, and ashwagandha.',
    usage_notes: 'Boil 1 tsp in water & milk for 3 minutes for thick kadak chai.',
  },
  {
    sku: 'SM-SB-503',
    name: 'Britannia Good Day Cashew Cookies',
    generic_name: 'Rich Butter & Roasted Cashew Biscuits',
    category: 'Snacks & Beverages',
    dosage_form: 'Pouch',
    pack_size: '600 g Family Pack',
    price: 112,
    mrp: 135,
    gst_percent: 18,
    stock: 110,
    batch_number: 'SM26S503',
    expiry_date: '2027-11-30',
    manufacturer: 'Britannia Industries',
    featured: 1,
    description: 'Crunchy golden butter cookies loaded with roasted cashew bits for evening tea.',
    usage_notes: 'Keep in an airtight biscuit tin to retain crispness.',
  },
  {
    sku: 'SM-SB-504',
    name: 'Haldiram Classic Madras Mixture',
    generic_name: 'Crispy Spiced South Indian Namkeen',
    category: 'Snacks & Beverages',
    dosage_form: 'Pouch',
    pack_size: '400 g Pack',
    price: 108,
    mrp: 125,
    gst_percent: 12,
    stock: 76,
    batch_number: 'SM26S504',
    expiry_date: '2027-10-31',
    manufacturer: 'Haldiram Snacks',
    featured: 0,
    description: 'Crunchy gram-flour sev, peanuts, curry leaves, and mild South Indian spices.',
    usage_notes: 'Ready-to-eat tea-time snack.',
  },
  {
    sku: 'SM-SB-505',
    name: 'Paper Boat Aamras Mango Drink',
    generic_name: 'Real Alphonso Mango Pulp Beverage',
    category: 'Snacks & Beverages',
    dosage_form: 'Dairy Carton',
    pack_size: '1 Litre Tetra Pack',
    price: 105,
    mrp: 125,
    gst_percent: 12,
    stock: 65,
    batch_number: 'SM26S505',
    expiry_date: '2027-12-31',
    manufacturer: 'Hector Beverages',
    featured: 0,
    description: 'Rich, authentic mango pulp drink with no artificial preservatives.',
    usage_notes: 'Shake well and serve chilled.',
  },

  // 6. Household & Cleaning (18% GST)
  {
    sku: 'SM-HC-601',
    name: 'Surf Excel Matic Top Load Liquid',
    generic_name: 'Tough Stain Removal Washing Detergent',
    category: 'Household & Cleaning',
    dosage_form: 'Bottle',
    pack_size: '2 Litre Pouch',
    price: 365,
    mrp: 430,
    gst_percent: 18,
    stock: 68,
    batch_number: 'SM26H601',
    expiry_date: '2028-08-31',
    manufacturer: 'Hindustan Unilever',
    featured: 1,
    description: 'Fast-dissolving liquid detergent designed for top-load washing machines with zero residue.',
    usage_notes: 'Use 1 cap (60 ml) for regular load.',
  },
  {
    sku: 'SM-HC-602',
    name: 'Vim Lemon Dishwash Gel',
    generic_name: 'Concentrated Grease-Cutting Liquid',
    category: 'Household & Cleaning',
    dosage_form: 'Bottle',
    pack_size: '750 ml Bottle',
    price: 158,
    mrp: 185,
    gst_percent: 18,
    stock: 94,
    batch_number: 'SM26H602',
    expiry_date: '2028-07-31',
    manufacturer: 'Hindustan Unilever',
    featured: 1,
    description: 'Power of 100 lemons cuts tough burnt oil grease cleanly without scratching non-stick cookware.',
    usage_notes: 'Dilute 1 spoon in a bowl of water and scrub.',
  },
  {
    sku: 'SM-HC-603',
    name: 'Lizol Citrus Disinfectant Floor Cleaner',
    generic_name: '99.9% Germ-Kill Surface Cleaner',
    category: 'Household & Cleaning',
    dosage_form: 'Bottle',
    pack_size: '2 Litre Bottle',
    price: 358,
    mrp: 425,
    gst_percent: 18,
    stock: 58,
    batch_number: 'SM26H603',
    expiry_date: '2028-09-30',
    manufacturer: 'Reckitt Benckiser',
    featured: 0,
    description: 'Removes tough floor stains and kills 99.9% germs leaving a fresh citrus fragrance.',
    usage_notes: 'Mix 1 capful in half a bucket of water for mopping.',
  },
  {
    sku: 'SM-HC-604',
    name: 'Harpic Power Plus Toilet Cleaner',
    generic_name: '10x Max Clean Disinfectant Liquid',
    category: 'Household & Cleaning',
    dosage_form: 'Bottle',
    pack_size: '1 Litre Bottle',
    price: 189,
    mrp: 225,
    gst_percent: 18,
    stock: 72,
    batch_number: 'SM26H604',
    expiry_date: '2028-06-30',
    manufacturer: 'Reckitt Benckiser',
    featured: 0,
    description: 'Thick liquid formula clings under the rim to remove limescale and stubborn stains.',
    usage_notes: 'Apply around bowl, wait 20 minutes, brush lightly and flush.',
  },

  // 7. Personal & Baby Care (12% / 18% GST)
  {
    sku: 'SM-PB-701',
    name: 'Mysore Sandal Gold Bathing Soap',
    generic_name: 'Pure Sandalwood Oil Heritage Soap Pack',
    category: 'Personal & Baby Care',
    dosage_form: 'Soap Bar',
    pack_size: 'Pack of 3 (125 g each)',
    price: 218,
    mrp: 249,
    gst_percent: 18,
    stock: 85,
    batch_number: 'SM26P701',
    expiry_date: '2028-08-31',
    manufacturer: 'Karnataka Soaps & Detergents',
    featured: 1,
    description: 'Iconic Grade-1 sandalwood oil soap for glowing skin and lasting traditional fragrance.',
    usage_notes: 'Store on a dry soap dish after bath.',
  },
  {
    sku: 'SM-PB-702',
    name: 'Colgate Strong Teeth Toothpaste',
    generic_name: 'Calcium Boost Anti-Cavity Family Pack',
    category: 'Personal & Baby Care',
    dosage_form: 'Pouch',
    pack_size: '300 g Saver Pack',
    price: 162,
    mrp: 192,
    gst_percent: 18,
    stock: 105,
    batch_number: 'SM26P702',
    expiry_date: '2028-05-31',
    manufacturer: 'Colgate-Palmolive',
    featured: 0,
    description: 'Amino Shakti formula strengthens enamel and keeps breath minty fresh all day.',
    usage_notes: 'Brush twice daily for 2 minutes.',
  },
  {
    sku: 'SM-PB-703',
    name: 'Clinic Plus Strong & Long Shampoo',
    generic_name: 'Milk Protein Hair Nourishing Shampoo',
    category: 'Personal & Baby Care',
    dosage_form: 'Bottle',
    pack_size: '650 ml Pump Bottle',
    price: 335,
    mrp: 410,
    gst_percent: 18,
    stock: 64,
    batch_number: 'SM26P703',
    expiry_date: '2028-07-31',
    manufacturer: 'Hindustan Unilever',
    featured: 0,
    description: 'Gentle everyday family shampoo enriched with milk protein for smooth, strong hair.',
    usage_notes: 'Massage into wet scalp and rinse thoroughly.',
  },
  {
    sku: 'SM-PB-704',
    name: 'Pampers All-Round Protection Pants (M)',
    generic_name: 'Aloe Vera Lotion Anti-Rash Baby Diapers',
    category: 'Personal & Baby Care',
    dosage_form: 'Pouch',
    pack_size: 'Pack of 20 Pants (7-12 kg)',
    price: 279,
    mrp: 329,
    gst_percent: 12,
    stock: 56,
    batch_number: 'SM26P704',
    expiry_date: '2028-10-31',
    manufacturer: 'Procter & Gamble',
    featured: 1,
    description: 'Up to 12 hours dryness with ultra-soft cottony waistbands and anti-rash aloe lotion.',
    usage_notes: 'Pull on like pants; tear sides to dispose neatly.',
  },

  // 8. Instant Food & Bakery (5% / 12% / 18% GST)
  {
    sku: 'SM-IF-801',
    name: 'Maggi 2-Minute Masala Noodles',
    generic_name: 'Classic Masala Taste Family Pack',
    category: 'Instant Food & Bakery',
    dosage_form: 'Pouch',
    pack_size: 'Pack of 8 (560 g)',
    price: 108,
    mrp: 120,
    gst_percent: 18,
    stock: 135,
    batch_number: 'SM26I801',
    expiry_date: '2027-11-30',
    manufacturer: 'Nestle India',
    featured: 1,
    description: 'India favourite quick masala noodles with iron-fortified wheat noodles.',
    usage_notes: 'Boil in 210 ml water with Tastemaker for 2 minutes.',
  },
  {
    sku: 'SM-IF-802',
    name: 'iD Fresh Idly & Dosa Batter',
    generic_name: 'Stone-Ground Traditional Rice & Urad Batter',
    category: 'Instant Food & Bakery',
    dosage_form: 'Pouch',
    pack_size: '1 kg Pouch',
    price: 88,
    mrp: 99,
    gst_percent: 5,
    stock: 80,
    batch_number: 'SM26I802',
    expiry_date: '2027-12-31',
    manufacturer: 'iD Fresh Food',
    featured: 1,
    description: '100% natural RO-water stone-ground batter with zero soda or preservatives.',
    usage_notes: 'Keep refrigerated; add salt to taste before steaming soft idlis.',
  },
  {
    sku: 'SM-IF-803',
    name: 'Quaker Wholegrain Rolled Oats',
    generic_name: 'High-Fibre Beta-Glucan Breakfast Oats',
    category: 'Instant Food & Bakery',
    dosage_form: 'Pouch',
    pack_size: '1 kg Pack',
    price: 174,
    mrp: 205,
    gst_percent: 5,
    stock: 74,
    batch_number: 'SM26I803',
    expiry_date: '2028-03-31',
    manufacturer: 'PepsiCo India',
    featured: 0,
    description: 'Heart-healthy 100% wholegrain oats ready in 3 minutes for porridge or oats dosa.',
    usage_notes: 'Cook with milk or water for 3 minutes and top with fruits.',
  },
  {
    sku: 'SM-IF-804',
    name: 'Dabur 100% Pure Honey',
    generic_name: 'NMR Tested Natural Wildflower Honey',
    category: 'Instant Food & Bakery',
    dosage_form: 'Jar',
    pack_size: '500 g Squeeze Bottle',
    price: 215,
    mrp: 255,
    gst_percent: 5,
    stock: 66,
    batch_number: 'SM26I804',
    expiry_date: '2028-06-30',
    manufacturer: 'Dabur India Ltd',
    featured: 1,
    description: 'Pure natural honey with zero added sugar for warm lemon water, toast, and immunity.',
    usage_notes: 'Store at room temperature; do not refrigerate.',
  },
]

const SKU_PRODUCT_IMAGE_MAP = {
  'SM-FV-101': '/images/products/prod-tomatoes.webp',
  'SM-FV-102': '/images/products/prod-onions.webp',
  'SM-FV-103': '/images/products/prod-potatoes.webp',
  'SM-FV-104': '/images/products/prod-apples.webp',
  'SM-FV-105': '/images/products/prod-bananas.webp',
  'SM-GR-201': '/images/products/prod-ponni-rice.webp',
  'SM-GR-202': '/images/products/prod-basmati-rice.webp',
  'SM-GR-203': '/images/products/prod-wheat-atta.webp',
  'SM-GR-204': '/images/products/prod-toor-dal.webp',
  'SM-GR-205': '/images/products/prod-urad-dal.webp',
  'SM-OM-301': '/images/products/prod-sunflower-oil.webp',
  'SM-OM-302': '/images/products/prod-gingelly-oil.webp',
  'SM-OM-303': '/images/products/prod-sambar-powder.webp',
  'SM-OM-304': '/images/products/prod-turmeric-powder.webp',
  'SM-OM-305': '/images/products/prod-cow-ghee.webp',
  'SM-DB-401': '/images/products/prod-fresh-milk.webp',
  'SM-DB-402': '/images/products/prod-fresh-curd.webp',
  'SM-DB-403': '/images/products/prod-salted-butter.webp',
  'SM-DB-404': '/images/products/prod-paneer.webp',
  'SM-DB-405': '/images/products/prod-wheat-bread.webp',
  'SM-SB-501': '/images/products/prod-filter-coffee.webp',
  'SM-SB-502': '/images/products/prod-dust-tea.webp',
  'SM-SB-503': '/images/products/prod-cashew-cookies.webp',
  'SM-SB-504': '/images/products/prod-madras-mixture.webp',
  'SM-SB-505': '/images/products/prod-mango-drink.webp',
  'SM-HC-601': '/images/products/prod-detergent-liquid.webp',
  'SM-HC-602': '/images/products/prod-dishwash-gel.webp',
  'SM-HC-603': '/images/products/prod-floor-cleaner.webp',
  'SM-HC-604': '/images/products/prod-toilet-cleaner.webp',
  'SM-PB-701': '/images/products/prod-sandal-soap.webp',
  'SM-PB-702': '/images/products/prod-toothpaste.webp',
  'SM-PB-703': '/images/products/prod-shampoo.webp',
  'SM-PB-704': '/images/products/prod-baby-diapers.webp',
  'SM-IF-801': '/images/products/prod-masala-noodles.webp',
  'SM-IF-802': '/images/products/prod-idli-batter.webp',
  'SM-IF-803': '/images/products/prod-rolled-oats.webp',
  'SM-IF-804': '/images/products/prod-pure-honey.webp',
}

export function seedInitialCatalogIfEmpty() {
  // Migrate any legacy .jpg/.png image URLs in existing SQLite DBs to lightweight .webp
  db.prepare(
    `UPDATE products SET image_url = REPLACE(image_url, '.jpg', '.webp') WHERE image_url LIKE '/images/%.jpg'`,
  ).run()
  db.prepare(
    `UPDATE settings SET value = REPLACE(value, '.jpg', '.webp') WHERE value LIKE '%/images/studio/%.jpg%'`,
  ).run()

  const row = db.prepare('SELECT COUNT(*) AS count FROM products').get()
  if (row && Number(row.count) > 0) {
    // Ensure existing seeded products have their real studio product photos attached
    const updImg = db.prepare('UPDATE products SET image_url = ? WHERE sku = ? AND (image_url IS NULL OR image_url = \'\')')
    for (const [sku, imgUrl] of Object.entries(SKU_PRODUCT_IMAGE_MAP)) {
      updImg.run(imgUrl, sku)
    }
    return
  }

  const now = new Date().toISOString()
  const insert = db.prepare(`
    INSERT INTO products (
      sku, name, generic_name, category, dosage_form, pack_size,
      price, mrp, gst_percent, stock, batch_number, expiry_date,
      drug_schedule, manufacturer, prescription_required, featured,
      image_url, description, usage_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OTC', ?, 0, ?, ?, ?, ?, ?, ?)
  `)

  for (const item of SUPERMARKET_SEED_PRODUCTS) {
    insert.run(
      item.sku,
      item.name,
      item.generic_name,
      item.category,
      item.dosage_form,
      item.pack_size,
      item.price,
      item.mrp,
      item.gst_percent,
      item.stock,
      item.batch_number,
      item.expiry_date,
      item.manufacturer,
      item.featured,
      SKU_PRODUCT_IMAGE_MAP[item.sku] || '',
      item.description,
      item.usage_notes,
      now,
      now,
    )
  }
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? row.value : fallback
}

export function setSetting(key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value ?? ''))
}

export function recordActivityEvent({
  actorType = 'CUSTOMER',
  userId = null,
  actorName = 'Visitor',
  actorEmail = '',
  eventType = 'INFO',
  summary = '',
  metadata = {},
}) {
  try {
    const now = new Date().toISOString()
    db.prepare(`
      INSERT INTO activity_events (
        actor_type, user_id, actor_name, actor_email, event_type, summary, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(actorType),
      userId !== null && userId !== undefined ? Number(userId) : null,
      String(actorName || 'Visitor'),
      String(actorEmail || ''),
      String(eventType),
      String(summary || eventType),
      JSON.stringify(metadata || {}),
      now,
    )
  } catch {
    // Non-blocking audit log write
  }
}

function getTodayIstDateStr() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function mapProductRow(row) {
  if (!row) return null
  const expiryDate = String(row.expiry_date || '').trim()
  const todayIst = getTodayIstDateStr()
  let isExpired = false
  let daysToExpiry = null

  if (/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    isExpired = expiryDate < todayIst
    const expMs = Date.parse(`${expiryDate}T23:59:59+05:30`)
    const nowMs = Date.now()
    if (Number.isFinite(expMs)) {
      daysToExpiry = Math.ceil((expMs - nowMs) / 86400000)
    }
  }

  return {
    id: Number(row.id),
    sku: row.sku || `SM-${row.id}`,
    name: row.name,
    genericName: row.generic_name,
    category: row.category,
    dosageForm: row.dosage_form,
    packSize: row.pack_size,
    price: Number(row.price),
    mrp: Number(row.mrp),
    gstPercent: row.gst_percent !== undefined ? Number(row.gst_percent) : 5,
    stock: Number(row.stock),
    batchNumber: String(row.batch_number || '').trim(),
    expiryDate,
    drugSchedule: String(row.drug_schedule || 'OTC').trim().toUpperCase() || 'OTC',
    isExpired,
    daysToExpiry,
    manufacturer: row.manufacturer,
    prescriptionRequired: Boolean(row.prescription_required),
    featured: Boolean(row.featured),
    imageUrl:
      typeof row.image_url === 'string' && row.image_url.startsWith('/images/')
        ? row.image_url.replace(/\.(jpe?g|png)$/i, '.webp')
        : row.image_url || `/api/products/${row.id}/pack-art.svg`,
    hasCustomImage: Boolean(row.image_url),
    description: row.description,
    usageNotes: row.usage_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
