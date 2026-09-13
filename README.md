# FuelSlot — Digital Petrol Pump Booking & Forecourt Queue Management

> **"Book your fuel. Skip the queue."** · **"Your time matters."**

**FuelSlot** is a modern, production-grade digital petrol-pump booking and express queue-management platform. Customers can discover nearby petrol pumps, view available time slots, reserve an express forecourt bay, pay online, and receive a digital QR boarding pass. Petrol-pump attendants scan the pass, dispense the fuel, and any unspent balance is automatically refunded. Station owners manage forecourt slot capacity, staff, and daily revenue, while platform admins oversee station approvals and GMV.

---

## 🚀 Key Features & User Roles

### 1. 📱 Customer Mobile Experience
* **Discovery & Location**: GPS simulation & fuel hub selector (Anna Nagar, Guindy, Adyar, OMR, T. Nagar).
* **Live Fuel Rate Ticker**: Real-time prices for Petrol (MS), Diesel (HSD), and XP95 Premium.
* **Partner Petrol Stations & Radar Map**: Interactive forecourt radar map and filterable station list with distance and ratings.
* **Time Slot Selection**: Grouped slots across Morning, Afternoon, and Evening with real-time capacity badges.
* **3-Step Express Booking**:
  1. *Fuel & Amount Selection* (₹500, ₹1000, ₹1500, or custom value with live litre estimation).
  2. *Review Summary* with express bay fee & vehicle details.
  3. *Payment Simulation* (UPI: PhonePe, GPay, Paytm; Cards; Wallets) with success celebration and error retry handling.
* **Digital QR Boarding Pass**:
  - Distinctive boarding pass UI with side perforations, security watermark, and high-DPI 2D matrix QR token (`FS-20260913-4821`).
  - Single-tap directions, calendar reminder, and print/PDF support.
* **Live Forecourt Journey Timeline**:
  `Booked ✓ → Payment Confirmed ✓ → QR Pass Generated ✓ → Arriving at Station → Fueling → Completed`.
* **Bookings Ledger & Profile**: Upcoming, completed, and cancelled tabs with saved vehicles and time-saved metrics.

### 2. ⛽ Forecourt Attendant Experience
* **High-Readability Forecourt UI**: Built for staff standing beside dispensers under direct sunlight.
* **Service Metrics**: Live counters for total bookings, arriving vehicles, upcoming slots, and completed visits.
* **Giant "Scan Customer QR" Action**: Prominent primary button.
* **Interactive Camera Scanner Viewport**: Active laser scanline animation, target corner brackets, flashlight toggle, and multi-state pass verification (*Valid, Wrong Station, Expired*).
* **Forecourt Dispenser & Automated Refund**: Input actual meter reading (e.g. ₹920 against ₹1000 prepaid) with instant calculation of the ₹80 customer refund.

### 3. 🏢 Pump Owner / Manager Portal
* **Executive Dashboard**: Overview KPIs (revenue, completed visits, pending arrivals) and hourly peak demand distribution chart.
* **Slot Management**: Configure slot intervals (10/15/20/30 mins), vehicle capacity per slot, and 1-click **Block / Unblock** slot controls.
* **Staff Roster**: Add/remove attendants and assign dispenser bays.
* **Settlements**: Automated daily T+1 bank payout statements with UTR tracking.
* **Station Profile**: Operating hours and forecourt information editor.

### 4. 🛡️ Platform Admin Portal
* **Platform Command Center**: Total registered stations, active network pumps, today's GMV, and platform revenue.
* **Station KYC & Approvals Workflow**: Review new pump applications (PESO license, GSTIN, dispensers) with 1-click **Approve** or **Reject**.
* **Master Transaction Ledger**: Searchable audit ledger across all customer bookings.

### 5. ⚡ Demo Role Switcher & Guided Journey
* Discreet floating switcher to toggle between **Customer**, **Attendant**, **Pump Owner**, and **Admin** at any moment.
* **Interactive Flow Demonstration**: 1-click end-to-end journey simulator demonstrating the complete booking-to-fueling-to-refund lifecycle.

---

## 🛠️ Technology Stack

* **Framework**: [React 18](https://react.dev/) + [Vite](https://vite.dev/)
* **Language**: [TypeScript](https://www.typescriptlang.org/)
* **Styling**: Modern CSS design tokens + [Tailwind CSS v4](https://tailwindcss.com/)
* **Typography**: Plus Jakarta Sans & JetBrains Mono (for numeric readings & rates)
* **Icons**: [Lucide React](https://lucide.dev/)
* **Delight**: [Canvas Confetti](https://www.npmjs.com/package/canvas-confetti)
* **Storage**: Reactive local persistence engine with cross-role state synchronization

---

## 📦 Getting Started

### Prerequisites
* Node.js v18+ (tested on v22.17.0)
* npm v9+

### Installation
```bash
# Clone repository
git clone https://github.com/Mohan007N/Pump-Book.git
cd Pump-Book

# Install dependencies
npm install

# Start development server
npm run dev
```

Visit `http://localhost:5173/` in your browser.

### Production Build
```bash
npm run build
```

---

## 📄 License
MIT License © 2026 FuelSlot Technologies Inc.
