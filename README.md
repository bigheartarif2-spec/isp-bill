# NetBill Pro — বাংলা ISP বিলিং ও মাইক্রোটিক ম্যানেজার

Node.js, Express, SQLite এবং MikroTik RouterOS API (`node-routeros`) ভিত্তিক পূর্ণাঙ্গ আইএসপি বিলিং ও গ্রাহক ব্যবস্থাপনা ওয়েব অ্যাপ্লিকেশন।

## ফোল্ডার কাঠামো (Folder Structure)

```text
├── server.ts                      # Express API সার্ভার, Auth, Billing, MikroTik & Vite/Static সার্ভার
├── server/
│   ├── db.ts                      # SQLite স্কিমা, ডাটাবেস ইনিশিয়ালাইজেশন ও ডিফল্ট ডাটা
│   ├── security.ts                # scrypt পাসওয়ার্ড হ্যাশিং, JWT টোকেন ও AES-256-GCM এনক্রিপশন
│   ├── mikrotik.ts                # node-routeros দিয়ে MikroTik API (/ppp/secret, /ppp/active)
│   └── cron.ts                    # node-cron প্রতিদিন রাত ১২:০০ টায় অটো-ডিসেবল জব
├── src/
│   ├── App.tsx                    # ড্যাশবোর্ড, গ্রাহক তালিকা, বিল আদায় ও নেভিগেশন
│   ├── index.css                  # Tailwind CSS v4 ও A4 প্রিন্ট স্টাইল
│   ├── lib/api.ts                 # API ক্লায়েন্ট ও বাংলা টাকা/তারিখ ফরম্যাটার
│   ├── types/
│   │   ├── isp.ts                 # ফ্রন্টএন্ড টাইপ ডেফিনিশন
│   │   └── node-routeros.d.ts     # node-routeros টাইপ ডিক্লারেশন
│   └── components/
│       ├── AuthScreen.tsx         # প্রথমবার অ্যাডমিন সেটআপ ও লগইন স্ক্রিন
│       ├── CustomerModal.tsx      # নতুন গ্রাহক যুক্ত / এডিট ফর্ম
│       ├── CollectBillModal.tsx   # ক্যাশ/বিকাশ/নগদ বিল আদায় ও ১ মাস মেয়াদ বৃদ্ধি
│       ├── PrintReportView.tsx    # প্রিন্টেবল A4 বকেয়া শিট ও CSV এক্সপোর্ট
│       ├── SettingsView.tsx       # কোম্পানি তথ্য, মাইক্রোটিক API ও প্যাকেজ সেটিংস
│       └── AutomationView.tsx     # ক্রন জব লগ ও মাইক্রোটিক/সার্ভার সেটআপ গাইড
├── data/isp_billing.db            # স্বয়ংক্রিয়ভাবে তৈরি হওয়া SQLite ডাটাবেস
├── .env.example                   # এনভায়রনমেন্ট ভ্যারিয়েবল টেমপ্লেট
└── package.json
```

## ১. ইনস্টলেশন (Windows PC বা Linux VPS)

১. **Node.js (v20 বা v22+) ইনস্টল করুন** এবং প্রজেক্ট ফোল্ডারে টার্মিনাল খুলুন:

```bash
npm install
```

২. **ডেভেলপমেন্ট মোডে চালাতে:**

```bash
npm run dev
```

৩. **প্রোডাকশন মোডে বিল্ড ও রান করতে (Windows / Linux VPS):**

```bash
npm run build
NODE_ENV=production npm start
```

Windows PowerShell-এ প্রোডাকশন চালু করতে:

```powershell
npm run build
$env:NODE_ENV="production"
npm start
```

ব্রাউজারে ভিজিট করুন: `http://localhost:3000` (অথবা আপনার VPS IP:3000)। প্রথমবার ওপেন করলে অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড সেটআপ ফর্ম দেখতে পাবেন।

## ২. MikroTik রাউটারে API ইউজার কনফিগারেশন

WinBox দিয়ে আপনার MikroTik রাউটারে প্রবেশ করে **New Terminal** এ নিচের কমান্ডগুলো চালান:

```routeros
/ip service set api disabled=no port=8728
/user group add name=billing_group policy=read,write,api,sensitive
/user add name=billing_api group=billing_group password="StrongApiPassword123"
```

এরপর ওয়েব অ্যাপের **মাইক্রোটিক ও সেটিংস** পেজে গিয়ে রাউটার IP, পোর্ট `8728`, ইউজার `billing_api` এবং পাসওয়ার্ড দিয়ে **"সংযোগ পরীক্ষা করুন"** বাটনে ক্লিক করুন।
