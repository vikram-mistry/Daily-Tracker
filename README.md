# 🥛 Trackit Pro

**Trackit Pro** is a personal tracking Progressive Web App (PWA) designed specifically for iPhone and mobile web. Built with an **offline-first philosophy** and an **Apple Human Interface Guidelines (HIG)** aesthetic, Trackit Pro makes it effortless to monitor daily milk deliveries, manage cooking gas cylinder lifecycles, and track monthly household utility costs.

[![Live App](https://img.shields.io/badge/Live_App-Visit_Site-007AFF?style=for-the-badge&logo=safari&logoColor=white)](https://vikram-mistry.github.io/Daily-Tracker/)
[![Version](https://img.shields.io/badge/Version-2.1.0-blue?style=for-the-badge)](https://github.com/vikram-mistry/Daily-Tracker)
[![PWA Ready](https://img.shields.io/badge/PWA-Ready-34C759?style=for-the-badge&logo=pwa&logoColor=white)](https://vikram-mistry.github.io/Daily-Tracker/)
[![Offline First](https://img.shields.io/badge/Offline--First-IndexedDB-FF9500?style=for-the-badge)](https://github.com/vikram-mistry/Daily-Tracker)
[![Firebase Sync](https://img.shields.io/badge/Cloud_Sync-Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)

---

## 📱 Live App

👉 **[https://vikram-mistry.github.io/Daily-Tracker/](https://vikram-mistry.github.io/Daily-Tracker/)**

Add it to your iPhone Home Screen via Safari (**Share → Add to Home Screen**) for a native app experience with offline capability and instant loading.

---

## ✨ Features

### 🍎 Apple-Inspired Design System (iOS HIG)
* **Native Look & Feel**: Built around Apple system colors (System Blue, Green, Orange, Red), SF Pro typography hierarchy, and grouped inset cards.
* **Compact Single-Row Navigation**: Dynamic month switcher (`< Sep '26 >`) embedded beside the header title to maximize vertical content space.
* **Docked iOS Tab Bar**: Full-width bottom navigation accounting for `env(safe-area-inset-bottom)` and minimum 44×44px touch targets.
* **Flawless Dark Mode**: Context-aware color tokens (`--bg`, `--surface`, `--label-primary`, `--separator`) provide a high-contrast experience without neon oversaturation.

### 🏠 Home Dashboard (Today's Action Cockpit)
* **One-Tap Today's Milk Card**: Log today's scheduled delivery instantly (**Delivered** / **Pause**), fill earlier unmarked days in one tap, or jump straight to edit.
* **Monthly Spending Breakdown**: Scannable overview displaying total monthly spend itemized into Milk and Gas with a **month-over-month comparison badge** (e.g. `↑ +₹120 vs Nov`).
* **Gas Cylinder Longevity Card**: Real-time forecast estimating remaining days, projected empty date, and **Est. cost/day** based on your historical cylinder lifespan, plus an amber **Low Gas** alert when ≤ 5 days remain.
* **Milk Delivery Summary**: Monthly liters, total spend, MoM delta, and **projected end-of-month milk bill**.
* **6M / 12M Spend Trend Chart**: Interactive stacked bar chart comparing monthly Milk and Gas spending over the last 6 or 12 months — tap any bar for exact breakdowns.

### 🥛 Milk Tracker
* **Interactive Calendar Grid**: At-a-glance view of daily milk deliveries with color-coded status (green for delivered, orange for paused, blue accent ring for today, and a subtle orange corner dot for **custom qty/rate anomaly days**).
* **One-Tap "Log Today" & Smart Backfill**: Automatically fills today and every unmarked day since your last logged entry this month using each date's effective scheduled quantity and rate (skipping existing/paused days).
* **Delivery Progress & MoM Pill**: Visual progress bar (`X of 30 days`) plus a month-over-month delta badge (`+1.5L vs Nov`).
* **Bulk Pause & Quick Pause**: Select multiple dates to mark vacations or holidays in one tap, or right-click / long-press any date to toggle pause immediately.
* **Bill Payment Status**: Compact **Mark Paid / Paid** pill for the current month that carries into your bill reports and receipts.
* **One-Tap WhatsApp Share**: Generates an itemized milk bill report (using your custom title, address, payment status, daily breakdown, paused dates, total, and optional UPI ID) and opens directly to your vendor's WhatsApp chat when a vendor number is configured.
* **Printable / PDF Monthly Receipt**: Clean light-mode receipt view tailored for Safari Print / Save as PDF.
* **Native System Share & Swipe Gestures**: Compatible with iOS Share Sheet / AirDrop / clipboard copy, plus swipe left to delete or swipe right to edit any logged entry.

### ⛽ Gas Tracker
* **Cylinder Lifecycle Tracking**: Record installation date, empty/replacement date, refill amount, cylinder weight (kg), and vendor notes with date validation.
* **Accurate Cost Metrics**: Shows **actual Cost/Day** for completed cylinders, **Est. Cost/Day** (based on average lifespan) for active cylinders so day-0 entries never distort daily cost, and **Cost/KG** in cylinder details.
* **Summary Averages & Low-Gas Alert**: Displays average lifespan and average cost/day across completed cylinders, plus an amber banner when the active cylinder has ≤ 5 estimated days left.
* **Cylinder History**: Grouped inset cards with "Active" status badges, quick-view modal sheets, and swipe-to-manage actions.

### ⚙️ Settings & Schedule Automation
* **Rate & Quantity Schedules**: Define past or future milk price/quantity changes with effective dates; reconciliation strictly updates active entries on or after the effective date while leaving earlier records untouched.
* **Bill Report & Payment Details**: Customize **Report Title**, **Address / Flat No.**, optional **Vendor WhatsApp Number**, and optional **UPI ID / Payment Note**. Includes a **collapsible `Paid Months` history** with bounded scroll and 1-tap unmark.
* **Gas Defaults**: Set your default cylinder refill weight (default `14.2 kg`).
* **Currency & Appearance**: Customize currency symbol (`₹`, `$`, `€`, etc.) and toggle between Light and Dark themes.
* **Rolling Local Auto-Snapshots**: Automatically keeps the last 3 monthly snapshots locally in IndexedDB (never synced to Firestore) with manual **Save Now** and 1-tap **Restore** inside a collapsible section.

### ☁️ Cloud Sync, Native Polish & Data Safeguards
* **Google Authentication & Bi-Directional Sync**: Single-tap Google sign-in with Cloud Firestore Last-Write-Wins merging, union-merged rule histories, and conflict-free timestamped `paidMonths` merging.
* **Live Sync Status & Offline Mode**: Subtle header avatar dot / spinning sync indicator, **Offline** pill, **Last synced** relative timestamp in the Account & Sync sheet, and automatic sync on reconnect.
* **Pull-to-Refresh, Toasts & Haptics**: Pull down on Home or Settings to trigger cloud sync; non-blocking iOS-style toast notifications replace browser alerts; subtle haptic feedback on supported mobile devices.
* **PWA App Shortcuts**: W3C manifest shortcuts for quick access to *Log Today's Milk* and *Check Gas Status* (supported on Android/desktop browsers).
* **100% Offline Support & JSON Backup**: Full CRUD powered by local IndexedDB (safe local-time date handling across timezones), manual JSON export/restore, and cloud-aware Delete All Data.

---

## 🛠 Tech Stack

* **Framework**: [React](https://react.dev/) + [Vite](https://vitejs.dev/)
* **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
* **Animations**: [Framer Motion](https://www.framer.com/motion/)
* **Icons**: [Lucide React](https://lucide.dev/)
* **Local Storage**: IndexedDB (Native Web API)
* **Cloud Backend**: [Firebase](https://firebase.google.com/) (Cloud Firestore & Authentication)
* **PWA**: [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Service Worker with auto-update caching)

---

## 📲 How to Install on iPhone

1. Open **[https://vikram-mistry.github.io/Daily-Tracker/](https://vikram-mistry.github.io/Daily-Tracker/)** in **Safari**.
2. Tap the **Share** button (the square with an upward arrow at the bottom of the screen).
3. Scroll down and tap **"Add to Home Screen"**.
4. Tap **Add** in the top right corner.
5. Trackit Pro will appear on your Home Screen as a standalone, fullscreen iOS app.

---

## 💻 Development & Deployment

### Local Development
```bash
# Clone the repository
git clone https://github.com/vikram-mistry/Daily-Tracker.git

# Navigate to project directory
cd Daily-Tracker

# Install dependencies
npm install

# Start development server
npm run dev
```

### Production Build & Deploy
```bash
# Build for production
npm run build

# Deploy to GitHub Pages
npm run deploy
```

---

## 📄 License & Credits

Designed and developed by **Vikram Mistry**.  
Built for personal daily tracking with privacy and offline reliability first.
