# National Supermarket (நேஷனல் சூப்பர் மார்க்கெட்) — Dynamic Supermarket E-Commerce & POS Platform

Built on the exact same full-stack architecture as the Dynamic Pharmacy platform:

- **Storefront + Checkout + My Orders + Bulk/Packs Desk + Public QR Bill + Super Admin ERP**
- **Backend**: Express + Node.js native SQLite (`server/data/supermarket.sqlite`) on `http://127.0.0.1:4060`
- **Frontend**: React 19 + TypeScript + Vite 6 (`http://127.0.0.1:5176` dev, or built directly into `dist/` and served from `http://127.0.0.1:4060`)
- **Features**:
  - 8 Supermarket Departments & 36 Pre-Seeded Authentic Indian Grocery SKUs with Studio 3D Pack Illustrations
  - Live Two-Way Excel (`supermarket-inventory.xlsx`) & Google Sheets Sync with Real-Time SSE Updates
  - AI Grocery List Scanner (OCR photo -> auto-match catalog -> 1-click add to basket)
  - Tamil + English Voice Search & Bilingual Supermarket Chatbot
  - 15-Min Express Grocery Delivery Desk + Bulk Orders & Monthly Ration Packs (`/doctors`)
  - Razorpay Live Online Checkout + COD + Store Pickup + Printable GST Bill with QR Code
  - Walk-In POS Counter Billing + WhatsApp Baileys Auto-Receipt & Monthly Refill Reminders
  - Live Website Theme & CMS Customizer inside `/super-admin`

## Quick Start

```powershell
# Run API + Vite dev server together
npm run dev

# Or build and run single production server on http://127.0.0.1:4060
npm run build
npm start
```
