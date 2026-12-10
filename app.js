/* ==========================================================================
   RuangUang – Personal Finance Tracker
   Arsitektur modular offline-first dengan IndexedDB & siap untuk ekspansi sync.
   ========================================================================== */
(function (global) {
  'use strict';

  const APP_VERSION = '1.0.0';
  const DB_NAME = 'RuangUangDB';
  const DB_VERSION = 1;

  const MONTH_NAMES_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const TX_TYPES = {
    INCOME: 'INCOME',
    EXPENSE: 'EXPENSE',
    TRANSFER: 'TRANSFER',
    OPENING_BALANCE: 'OPENING_BALANCE'
  };

  const TX_TYPE_LABELS = {
    INCOME: 'Pemasukan',
    EXPENSE: 'Pengeluaran',
    TRANSFER: 'Transfer',
    OPENING_BALANCE: 'Saldo Awal'
  };

  const ACCOUNT_TYPES = ['Bank', 'E-Wallet', 'Tunai', 'Lainnya'];

  const INITIAL_ACCOUNTS = [
    { name: 'Bank Mandiri', type: 'Bank', isActive: true },
    { name: 'BCA', type: 'Bank', isActive: true },
    { name: 'DANA', type: 'E-Wallet', isActive: true },
    { name: 'Cash', type: 'Tunai', isActive: true },
    { name: 'ShopeePay', type: 'E-Wallet', isActive: true },
    { name: 'Bank Lain', type: 'Bank', isActive: true }
  ];

  const INITIAL_INCOME_CATEGORIES = [
    'Gaji',
    'Uang jajan suami',
    'Usaha/Jualan',
    'Bonus',
    'Freelance',
    'Hadiah',
    'Lain-lain'
  ];

  const INITIAL_EXPENSE_CATEGORIES = [
    'Makanan & Minuman',
    'Belanja Rumah',
    'Kebutuhan Pribadi',
    'Kebutuhan Cila',
    'Transportasi',
    'Tagihan & Utilitas',
    'Pendidikan',
    'Kesehatan',
    'Cicilan',
    'Hiburan',
    'Tabungan',
    'Lain-lain'
  ];

  const CHART_COLORS = [
    '#14532d', '#16a34a', '#0284c7', '#d97706', '#7c3aed',
    '#dc2626', '#0d9488', '#db2777', '#4f46e5', '#65a30d',
    '#ea580c', '#475569'
  ];

  /* --------------------------------------------------------------------------
     1. Utilities: Formatting, Dates, Validation, Security
     -------------------------------------------------------------------------- */
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function getTodayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function isValidISODate(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return false;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }

  function formatDateID(isoDate) {
    if (!isValidISODate(isoDate)) return '-';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  function parseFlexibleDateToISO(input) {
    if (typeof input !== 'string') return null;
    const s = input.trim();
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return isValidISODate(s) ? s : null;
    }
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
      const dd = pad2(Number(m[1]));
      const mm = pad2(Number(m[2]));
      const yyyy = m[3];
      const iso = `${yyyy}-${mm}-${dd}`;
      return isValidISODate(iso) ? iso : null;
    }
    return null;
  }

  function formatIDR(amount) {
    const num = Number(amount) || 0;
    const abs = Math.abs(Math.round(num));
    const formatted = abs.toLocaleString('id-ID');
    return num < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
  }

  function parseWholeRupiah(value) {
    if (typeof value === 'number') {
      return Number.isInteger(value) && value > 0 ? value : null;
    }
    if (typeof value !== 'string') return null;
    let s = value.trim();
    if (!s) return null;
    s = s.replace(/rp/gi, '').replace(/\s+/g, '');
    // Reject explicit negative sign or invalid characters
    if (!/^[0-9.,]+$/.test(s)) return null;
    // Handle Indonesian thousands dots (e.g., 1.500.000) or plain digits
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
      s = s.replace(/,/g, '');
    } else if (/[.,]/.test(s)) {
      // Check if trailing ,00 or .00
      const zeroCents = s.match(/^([\d.,]+)[.,]00$/);
      if (zeroCents) {
        s = zeroCents[1].replace(/[.,]/g, '');
      } else {
        return null; // Reject fractional rupiah
      }
    }
    if (!/^\d+$/.test(s)) return null;
    const n = Number(s);
    if (!Number.isSafeInteger(n) || n <= 0) return null;
    return n;
  }

  function parseNonNegativeRupiah(value) {
    if (value === 0 || value === '0') return 0;
    return parseWholeRupiah(value);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function daysInMonth(year, month1To12) {
    return new Date(year, month1To12, 0).getDate();
  }

  /* --------------------------------------------------------------------------
     2. Financial Period Engine (Cycle: 25th to 24th of next month)
     Example:
       Period "2026-11" (November 2026) = 2026-10-25 to 2026-11-24
       Period "2027-01" (Januari 2027)  = 2026-12-25 to 2027-01-24
     -------------------------------------------------------------------------- */
  function getPeriodKeyForDate(isoDate) {
    if (!isValidISODate(isoDate)) return getPeriodKeyForDate(getTodayISO());
    let [year, month, day] = isoDate.split('-').map(Number);
    if (day >= 25) {
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    return `${year}-${pad2(month)}`;
  }

  function getPeriodBounds(periodKey) {
    const [year, month] = periodKey.split('-').map(Number);
    let prevYear = year;
    let prevMonth = month - 1;
    if (prevMonth < 1) {
      prevMonth = 12;
      prevYear -= 1;
    }
    const startDate = `${prevYear}-${pad2(prevMonth)}-25`;
    const endDate = `${year}-${pad2(month)}-24`;
    return { periodKey, year, month, startDate, endDate };
  }

  function formatPeriodLabel(periodKey) {
    if (!/^\d{4}-\d{2}$/.test(periodKey || '')) return '';
    const [year, month] = periodKey.split('-').map(Number);
    return `${MONTH_NAMES_ID[month - 1]} ${year}`;
  }

  function shiftPeriodKey(periodKey, deltaMonths) {
    const [y, m] = periodKey.split('-').map(Number);
    const dt = new Date(y, m - 1 + deltaMonths, 1);
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
  }

  function buildAvailablePeriodKeys(state) {
    const currentKey = getPeriodKeyForDate(getTodayISO());
    const set = new Set();
    for (let i = -12; i <= 6; i++) {
      set.add(shiftPeriodKey(currentKey, i));
    }
    (state.transactions || []).forEach((tx) => {
      if (isValidISODate(tx.date)) set.add(getPeriodKeyForDate(tx.date));
    });
    (state.allocations || []).forEach((a) => {
      if (/^\d{4}-\d{2}$/.test(a.periodKey || '')) set.add(a.periodKey);
    });
    (state.budgets || []).forEach((b) => {
      if (/^\d{4}-\d{2}$/.test(b.periodKey || '')) set.add(b.periodKey);
    });
    if (state.selectedPeriod) set.add(state.selectedPeriod);
    return Array.from(set).sort().reverse();
  }

  /* --------------------------------------------------------------------------
     3. Financial Calculations (Pure functions for accuracy & testability)
     -------------------------------------------------------------------------- */
  function computeAccountBalance(accountId, transactions, upToDate = null) {
    let balance = 0;
    for (const tx of transactions) {
      if (upToDate && tx.date > upToDate) continue;
      const amt = Number(tx.amount) || 0;
      if (tx.type === TX_TYPES.OPENING_BALANCE && tx.accountId === accountId) {
        balance += amt;
      } else if (tx.type === TX_TYPES.INCOME && tx.accountId === accountId) {
        balance += amt;
      } else if (tx.type === TX_TYPES.EXPENSE && tx.accountId === accountId) {
        balance -= amt;
      } else if (tx.type === TX_TYPES.TRANSFER) {
        if (tx.accountId === accountId) balance -= amt;
        if (tx.targetAccountId === accountId) balance += amt;
      }
    }
    return balance;
  }

  function computeAllAccountBalances(accounts, transactions, upToDate = null) {
    const map = new Map();
    for (const acc of accounts) {
      map.set(acc.id, 0);
    }
    for (const tx of transactions) {
      if (upToDate && tx.date > upToDate) continue;
      const amt = Number(tx.amount) || 0;
      if (tx.type === TX_TYPES.OPENING_BALANCE || tx.type === TX_TYPES.INCOME) {
        if (map.has(tx.accountId)) {
          map.set(tx.accountId, map.get(tx.accountId) + amt);
        }
      } else if (tx.type === TX_TYPES.EXPENSE) {
        if (map.has(tx.accountId)) {
          map.set(tx.accountId, map.get(tx.accountId) - amt);
        }
      } else if (tx.type === TX_TYPES.TRANSFER) {
        if (map.has(tx.accountId)) {
          map.set(tx.accountId, map.get(tx.accountId) - amt);
        }
        if (map.has(tx.targetAccountId)) {
          map.set(tx.targetAccountId, map.get(tx.targetAccountId) + amt);
        }
      }
    }
    return map;
  }

  function getTransactionsInPeriod(transactions, periodKey) {
    const { startDate, endDate } = getPeriodBounds(periodKey);
    return transactions.filter((tx) => tx.date >= startDate && tx.date <= endDate);
  }

  function computePeriodTotals(periodTransactions) {
    let totalIncome = 0;
    let totalExpense = 0;
    let totalTransfer = 0;
    for (const tx of periodTransactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === TX_TYPES.INCOME) totalIncome += amt;
      else if (tx.type === TX_TYPES.EXPENSE) totalExpense += amt;
      else if (tx.type === TX_TYPES.TRANSFER) totalTransfer += amt;
    }
    return {
      totalIncome,
      totalExpense,
      totalTransfer,
      netDifference: totalIncome - totalExpense
    };
  }

  function computeAllocationUsage(allocation, transactions) {
    let spent = 0;
    let linkedCount = 0;
    for (const tx of transactions) {
      if (tx.type === TX_TYPES.EXPENSE && tx.allocationId === allocation.id) {
        spent += Number(tx.amount) || 0;
        linkedCount += 1;
      }
    }
    const allocated = Number(allocation.amount) || 0;
    const remaining = allocated - spent;
    const pct = allocated > 0 ? (spent / allocated) * 100 : (spent > 0 ? 100 : 0);
    return { allocated, spent, remaining, pct, linkedCount };
  }

  function getBudgetStatusInfo(pct) {
    if (pct > 100) {
      return { key: 'exceeded', label: 'Melebihi budget', badgeClass: 'badge-danger', barClass: 'danger' };
    }
    if (pct >= 100) {
      return { key: 'full', label: 'Budget habis', badgeClass: 'badge-danger', barClass: 'danger' };
    }
    if (pct >= 90) {
      return { key: 'alert', label: 'Peringatan (90%+)', badgeClass: 'badge-alert', barClass: 'alert' };
    }
    if (pct >= 70) {
      return { key: 'warn', label: 'Mendekati batas (70%+)', badgeClass: 'badge-warn', barClass: 'warn' };
    }
    return { key: 'ok', label: 'Aman', badgeClass: 'badge-income', barClass: '' };
  }

  function computeBudgetUsage(budget, periodTransactions) {
    let spent = 0;
    for (const tx of periodTransactions) {
      if (tx.type === TX_TYPES.EXPENSE && tx.categoryId === budget.categoryId) {
        spent += Number(tx.amount) || 0;
      }
    }
    const limit = Number(budget.amount) || 0;
    const remaining = limit - spent;
    const pct = limit > 0 ? (spent / limit) * 100 : (spent > 0 ? 100 : 0);
    const status = getBudgetStatusInfo(pct);
    return { limit, spent, remaining, pct, status };
  }

  function computeScheduleDateInMonth(schedule, year, month1To12) {
    const maxDay = daysInMonth(year, month1To12);
    const day = schedule.scheduleType === 'LAST_DAY'
      ? maxDay
      : Math.min(Math.max(1, Number(schedule.dayOfMonth) || 1), maxDay);
    return `${year}-${pad2(month1To12)}-${pad2(day)}`;
  }

  function computeNextScheduleDate(schedule, refDateISO = null) {
    const ref = refDateISO || getTodayISO();
    const [y, m] = ref.split('-').map(Number);
    const thisMonthDate = computeScheduleDateInMonth(schedule, y, m);
    if (thisMonthDate >= ref) return thisMonthDate;
    let ny = y;
    let nm = m + 1;
    if (nm > 12) {
      nm = 1;
      ny += 1;
    }
    return computeScheduleDateInMonth(schedule, ny, nm);
  }

  function sortTransactionsDesc(list) {
    return [...list].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.id || 0) - (a.id || 0);
    });
  }

  /* --------------------------------------------------------------------------
     4. Transaction & Domain Validation
     -------------------------------------------------------------------------- */
  function validateTransactionInput(payload, context) {
    const errors = [];
    const { type, date, accountId, targetAccountId, categoryId, allocationId, amount } = payload;
    if (!Object.values(TX_TYPES).includes(type)) {
      errors.push('Jenis transaksi tidak valid.');
    }
    if (!isValidISODate(date)) {
      errors.push('Tanggal transaksi tidak valid.');
    }
    if (!Number.isInteger(amount) || amount <= 0) {
      errors.push('Jumlah harus berupa Rupiah bulat lebih dari nol.');
    }
    const accountExists = (id) => context.accounts.some((a) => a.id === id);
    if (!accountId || !accountExists(accountId)) {
      errors.push(type === TX_TYPES.TRANSFER ? 'Akun asal harus dipilih.' : 'Akun harus dipilih.');
    }
    if (type === TX_TYPES.TRANSFER) {
      if (!targetAccountId || !accountExists(targetAccountId)) {
        errors.push('Akun tujuan transfer harus dipilih.');
      } else if (targetAccountId === accountId) {
        errors.push('Akun asal dan akun tujuan transfer harus berbeda.');
      }
    }
    if (type === TX_TYPES.INCOME || type === TX_TYPES.EXPENSE) {
      const cat = context.categories.find((c) => c.id === categoryId && c.type === type);
      if (!cat) {
        errors.push('Kategori transaksi yang valid harus dipilih.');
      }
    }
    if (type === TX_TYPES.EXPENSE && allocationId !== null && allocationId !== undefined) {
      const alloc = context.allocations.find((a) => a.id === allocationId);
      if (!alloc) {
        errors.push('Alokasi dana yang dipilih tidak ditemukan.');
      }
    }
    return errors;
  }

  /* --------------------------------------------------------------------------
     5. IndexedDB Persistence Layer (with clean Sync-ready record shape)
     -------------------------------------------------------------------------- */
  const DB = {
    instance: null,

    open() {
      if (this.instance) return Promise.resolve(this.instance);
      return new Promise((resolve, reject) => {
        if (!global.indexedDB) {
          reject(new Error('Browser ini tidak mendukung IndexedDB.'));
          return;
        }
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains('accounts')) {
            const s = db.createObjectStore('accounts', { keyPath: 'id', autoIncrement: true });
            s.createIndex('name', 'name', { unique: false });
          }
          if (!db.objectStoreNames.contains('categories')) {
            const s = db.createObjectStore('categories', { keyPath: 'id', autoIncrement: true });
            s.createIndex('type', 'type', { unique: false });
          }
          if (!db.objectStoreNames.contains('transactions')) {
            const s = db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
            s.createIndex('date', 'date', { unique: false });
            s.createIndex('type', 'type', { unique: false });
            s.createIndex('accountId', 'accountId', { unique: false });
            s.createIndex('categoryId', 'categoryId', { unique: false });
            s.createIndex('allocationId', 'allocationId', { unique: false });
          }
          if (!db.objectStoreNames.contains('allocations')) {
            const s = db.createObjectStore('allocations', { keyPath: 'id', autoIncrement: true });
            s.createIndex('periodKey', 'periodKey', { unique: false });
          }
          if (!db.objectStoreNames.contains('budgets')) {
            const s = db.createObjectStore('budgets', { keyPath: 'id', autoIncrement: true });
            s.createIndex('periodKey', 'periodKey', { unique: false });
          }
          if (!db.objectStoreNames.contains('schedules')) {
            db.createObjectStore('schedules', { keyPath: 'id', autoIncrement: true });
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' });
          }
        };
        req.onsuccess = () => {
          this.instance = req.result;
          this.instance.onversionchange = () => {
            this.instance.close();
            this.instance = null;
          };
          resolve(this.instance);
        };
        req.onerror = () => {
          reject(new Error('Gagal membuka database lokal RuangUang.'));
        };
        req.onblocked = () => {
          reject(new Error('Database lokal sedang digunakan oleh tab lain. Tutup tab lain lalu muat ulang.'));
        };
      });
    },

    async getAll(storeName) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([storeName], 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(new Error(`Gagal membaca data ${storeName}.`));
      });
    },

    async getSetting(key, defaultValue = null) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['settings'], 'readonly');
        const req = tx.objectStore('settings').get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : defaultValue);
        req.onerror = () => reject(new Error('Gagal membaca pengaturan.'));
      });
    },

    async setSetting(key, value) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['settings'], 'readwrite');
        const req = tx.objectStore('settings').put({ key, value, updatedAt: nowISO() });
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => reject(new Error('Gagal menyimpan pengaturan.'));
        tx.onabort = () => reject(new Error('Penyimpanan pengaturan dibatalkan.'));
        req.onerror = () => {};
      });
    },

    async add(storeName, data) {
      const db = await this.open();
      const record = { ...data };
      // WAJIB: Hilangkan properti id sepenuhnya sebelum add() agar autoIncrement bekerja konsisten
      delete record.id;
      const ts = nowISO();
      if (!record.createdAt) record.createdAt = ts;
      record.updatedAt = ts;

      return new Promise((resolve, reject) => {
        let insertedId = null;
        const tx = db.transaction([storeName], 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.add(record);
        req.onsuccess = (ev) => {
          insertedId = ev.target.result;
        };
        tx.oncomplete = () => resolve({ ...record, id: insertedId });
        tx.onerror = () => reject(new Error(`Gagal menambah data ke ${storeName}: ${tx.error ? tx.error.message : 'kesalahan database'}`));
        tx.onabort = () => reject(new Error(`Penyimpanan ke ${storeName} dibatalkan.`));
      });
    },

    async put(storeName, data) {
      if (!Number.isInteger(data.id) || data.id <= 0) {
        throw new Error(`ID data tidak valid untuk memperbarui ${storeName}.`);
      }
      const db = await this.open();
      const record = { ...data, updatedAt: nowISO() };
      return new Promise((resolve, reject) => {
        const tx = db.transaction([storeName], 'readwrite');
        const store = tx.objectStore(storeName);
        store.put(record);
        tx.oncomplete = () => resolve(record);
        tx.onerror = () => reject(new Error(`Gagal memperbarui data di ${storeName}: ${tx.error ? tx.error.message : 'kesalahan database'}`));
        tx.onabort = () => reject(new Error(`Pembaruan ${storeName} dibatalkan.`));
      });
    },

    async remove(storeName, id) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([storeName], 'readwrite');
        tx.objectStore(storeName).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(new Error(`Gagal menghapus data dari ${storeName}.`));
        tx.onabort = () => reject(new Error(`Penghapusan dari ${storeName} dibatalkan.`));
      });
    },

    async restoreFullSnapshot(snapshot) {
      const db = await this.open();
      const storeNames = ['accounts', 'categories', 'transactions', 'allocations', 'budgets', 'schedules', 'settings'];
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeNames, 'readwrite');
        for (const name of storeNames) {
          const store = tx.objectStore(name);
          store.clear();
          const rows = snapshot.data[name] || [];
          for (const row of rows) {
            const clean = { ...row };
            if (name !== 'settings' && (!Number.isInteger(clean.id) || clean.id <= 0)) {
              delete clean.id;
            }
            store.put(clean);
          }
        }
        // Pastikan flag seeded tetap true setelah restore
        tx.objectStore('settings').put({ key: 'seeded', value: true, updatedAt: nowISO() });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(new Error('Gagal memulihkan cadangan JSON. Data sebelumnya tetap aman.'));
        tx.onabort = () => reject(new Error('Restore dibatalkan. Data sebelumnya tetap aman.'));
      });
    }
  };

  /* --------------------------------------------------------------------------
     6. Future Sync Adapter Slot (No fake sync; local-only in v1.0.0)
     -------------------------------------------------------------------------- */
  const SyncArchitecture = {
    mode: 'local-only',
    schemaVersion: 1,
    describe() {
      return 'Penyimpanan lokal IndexedDB per perangkat. Siap diperluas dengan SyncAdapter di masa depan.';
    }
  };

  /* --------------------------------------------------------------------------
     7. CSV & XLSX Export / CSV Import Helpers
     -------------------------------------------------------------------------- */
  function csvCell(val) {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function buildCSVString(headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    for (const row of rows) {
      lines.push(row.map(csvCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  function parseCSVText(text) {
    const clean = text.replace(/^\uFEFF/, '');
    // Detect delimiter from first non-empty line
    const firstLine = clean.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const commaCount = (firstLine.match(/,/g) || []).length;
    const semiCount = (firstLine.match(/;/g) || []).length;
    const delimiter = semiCount > commaCount ? ';' : ',';

    const rows = [];
    let currentRow = [];
    let currentVal = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentVal += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentVal += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          currentRow.push(currentVal.trim());
          currentVal = '';
        } else if (ch === '\r' && next === '\n') {
          currentRow.push(currentVal.trim());
          if (currentRow.some((c) => c !== '')) rows.push(currentRow);
          currentRow = [];
          currentVal = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          currentRow.push(currentVal.trim());
          if (currentRow.some((c) => c !== '')) rows.push(currentRow);
          currentRow = [];
          currentVal = '';
        } else {
          currentVal += ch;
        }
      }
    }
    if (currentVal.length > 0 || currentRow.length > 0) {
      currentRow.push(currentVal.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
    }
    return { delimiter, rows };
  }

  // Pure JS minimal valid XLSX writer (ZIP STORE + OOXML) — zero external libraries
  const CRC32_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32Bytes(u8) {
    let crc = 0xffffffff;
    for (let i = 0; i < u8.length; i++) {
      crc = CRC32_TABLE[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function encodeUTF8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const buf = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) buf.push(c);
      else if (c < 0x800) buf.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else buf.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(buf);
  }

  function createZipUint8(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const f of files) {
      const nameBytes = encodeUTF8(f.name);
      const dataBytes = typeof f.content === 'string' ? encodeUTF8(f.content) : f.content;
      const crc = crc32Bytes(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalSize = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalSize);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  function colIndexToLetter(idx0) {
    let n = idx0 + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function xmlEsc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildXLSXUint8(sheets) {
    const validSheets = sheets.map((sh, i) => ({
      name: (sh.name || `Sheet${i + 1}`).replace(/[\\/?*\[\]:]/g, '').slice(0, 31) || `Sheet${i + 1}`,
      headers: sh.headers || [],
      rows: sh.rows || []
    }));

    const files = [];
    const sheetOverrides = validSheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('');

    files.push({
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheetOverrides}
</Types>`
    });

    files.push({
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    });

    const sheetEntries = validSheets
      .map((sh, i) => `<sheet name="${xmlEsc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('');

    files.push({
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheetEntries}</sheets>
</workbook>`
    });

    const relEntries = validSheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('') +
      `<Relationship Id="rId${validSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`;

    files.push({
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relEntries}</Relationships>`
    });

    files.push({
      name: 'xl/styles.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF14532D"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
</styleSheet>`
    });

    validSheets.forEach((sh, idx) => {
      const allRows = [sh.headers, ...sh.rows];
      const rowsXml = allRows
        .map((row, rIdx) => {
          const rowNum = rIdx + 1;
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          const cellsXml = row
            .map((val, cIdx) => {
              const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
              if (rIdx > 0 && typeof val === 'number' && Number.isFinite(val)) {
                return `<c r="${ref}"><v>${val}</v></c>`;
              }
              return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${xmlEsc(val)}</t></is></c>`;
            })
            .join('');
          return `<row r="${rowNum}">${cellsXml}</row>`;
        })
        .join('');

      files.push({
        name: `xl/worksheets/sheet${idx + 1}.xml`,
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${rowsXml}</sheetData>
</worksheet>`
      });
    });

    return createZipUint8(files);
  }

  /* --------------------------------------------------------------------------
     8. Export Core API for Node Unit Testing (without DOM side effects)
     -------------------------------------------------------------------------- */
  const CoreExport = {
    APP_VERSION,
    TX_TYPES,
    TX_TYPE_LABELS,
    INITIAL_ACCOUNTS,
    INITIAL_INCOME_CATEGORIES,
    INITIAL_EXPENSE_CATEGORIES,
    formatIDR,
    formatDateID,
    parseWholeRupiah,
    parseFlexibleDateToISO,
    getPeriodKeyForDate,
    getPeriodBounds,
    formatPeriodLabel,
    shiftPeriodKey,
    computeAccountBalance,
    computeAllAccountBalances,
    getTransactionsInPeriod,
    computePeriodTotals,
    computeAllocationUsage,
    computeBudgetUsage,
    getBudgetStatusInfo,
    computeNextScheduleDate,
    validateTransactionInput,
    buildCSVString,
    parseCSVText,
    buildXLSXUint8
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CoreExport;
  }
  global.RuangUangCore = CoreExport;

  // Stop here when imported in Node test environment without DOM
  if (typeof document === 'undefined') {
    return;
  }

  /* --------------------------------------------------------------------------
     9. Application State & Store Helpers
     -------------------------------------------------------------------------- */
  const ROUTE_TITLES = {
    home: 'Home',
    transactions: 'Transaksi',
    allocations: 'Alokasi Dana',
    budgets: 'Budget',
    reports: 'Laporan',
    data: 'Data & Cadangan',
    accounts: 'Akun',
    categories: 'Kategori',
    schedules: 'Jadwal Pemasukan',
    settings: 'Pengaturan'
  };

  const state = {
    route: 'home',
    selectedPeriod: getPeriodKeyForDate(getTodayISO()),
    accounts: [],
    categories: [],
    transactions: [],
    allocations: [],
    budgets: [],
    schedules: [],
    lastBackupAt: null,
    txFilter: {
      scope: 'period', // 'period' | 'custom' | 'all'
      startDate: '',
      endDate: '',
      type: 'ALL',
      accountId: 'ALL',
      categoryId: 'ALL',
      search: ''
    },
    reportState: {
      tab: 'summary', // 'summary' | 'category' | 'account_history' | 'transfers' | 'allocations' | 'budgets'
      scope: 'period',
      startDate: '',
      endDate: '',
      accountId: 'ALL',
      categoryId: 'ALL',
      type: 'ALL'
    },
    csvImport: {
      headers: [],
      rows: [],
      mapping: null,
      preview: null
    },
    deferredPrompt: null,
    isSubmitting: false
  };

  function getAccountById(id) {
    return state.accounts.find((a) => a.id === id) || null;
  }

  function getCategoryById(id) {
    return state.categories.find((c) => c.id === id) || null;
  }

  function getAllocationById(id) {
    return state.allocations.find((a) => a.id === id) || null;
  }

  function accountName(id) {
    const a = getAccountById(id);
    return a ? a.name : '(Akun Dihapus)';
  }

  function categoryName(id) {
    const c = getCategoryById(id);
    return c ? c.name : '(Tanpa Kategori)';
  }

  function allocationName(id) {
    const al = getAllocationById(id);
    return al ? al.name : '';
  }

  /* --------------------------------------------------------------------------
     10. Initialization & Seed Data
     -------------------------------------------------------------------------- */
  async function ensureSeedData() {
    const seeded = await DB.getSetting('seeded', false);
    const existingAccounts = await DB.getAll('accounts');
    const existingCategories = await DB.getAll('categories');

    if (!seeded && existingAccounts.length === 0) {
      for (const acc of INITIAL_ACCOUNTS) {
        await DB.add('accounts', { ...acc, note: '' });
      }
    }
    if (!seeded && existingCategories.length === 0) {
      for (const name of INITIAL_INCOME_CATEGORIES) {
        await DB.add('categories', { name, type: TX_TYPES.INCOME, isDefault: true });
      }
      for (const name of INITIAL_EXPENSE_CATEGORIES) {
        await DB.add('categories', { name, type: TX_TYPES.EXPENSE, isDefault: true });
      }
    }
    if (!seeded) {
      await DB.setSetting('seeded', true);
      await DB.setSetting('appSchemaVersion', SyncArchitecture.schemaVersion);
    }
  }

  async function reloadStateFromDB() {
    const [accounts, categories, transactions, allocations, budgets, schedules, savedPeriod, lastBackupAt] =
      await Promise.all([
        DB.getAll('accounts'),
        DB.getAll('categories'),
        DB.getAll('transactions'),
        DB.getAll('allocations'),
        DB.getAll('budgets'),
        DB.getAll('schedules'),
        DB.getSetting('selectedPeriod', null),
        DB.getSetting('lastBackupAt', null)
      ]);

    state.accounts = accounts.sort((a, b) => a.id - b.id);
    state.categories = categories.sort((a, b) => a.id - b.id);
    state.transactions = sortTransactionsDesc(transactions);
    state.allocations = allocations.sort((a, b) => b.periodKey.localeCompare(a.periodKey) || a.id - b.id);
    state.budgets = budgets.sort((a, b) => a.id - b.id);
    state.schedules = schedules.sort((a, b) => a.id - b.id);
    state.lastBackupAt = lastBackupAt;

    if (savedPeriod && /^\d{4}-\d{2}$/.test(savedPeriod)) {
      state.selectedPeriod = savedPeriod;
    } else {
      state.selectedPeriod = getPeriodKeyForDate(getTodayISO());
    }
  }

  /* --------------------------------------------------------------------------
     11. UI Helpers: Toasts, Modals, Confirmations, Downloads
     -------------------------------------------------------------------------- */
  function showToast(message, variant = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${variant === 'error' ? 'toast-error' : variant === 'warn' ? 'toast-warn' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3600);
  }

  function openModal(title, bodyHtml, onReady = null) {
    const overlay = document.getElementById('modalOverlay');
    const titleEl = document.getElementById('modalTitle');
    const bodyEl = document.getElementById('modalBody');
    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    overlay.classList.remove('hidden');
    if (typeof onReady === 'function') {
      onReady(bodyEl);
    }
  }

  function closeModal() {
    document.getElementById('modalOverlay').classList.add('hidden');
    document.getElementById('modalBody').innerHTML = '';
    state.isSubmitting = false;
  }

  function showConfirm({ title = 'Konfirmasi', message, okLabel = 'Ya, Lanjutkan', okClass = 'btn-primary', extraHtml = '' }) {
    return new Promise((resolve) => {
      const overlay = document.getElementById('confirmOverlay');
      const titleEl = document.getElementById('confirmTitle');
      const msgEl = document.getElementById('confirmMessage');
      const extraEl = document.getElementById('confirmExtra');
      const okBtn = document.getElementById('confirmOkBtn');
      const cancelBtn = document.getElementById('confirmCancelBtn');

      titleEl.textContent = title;
      msgEl.textContent = message;
      if (extraHtml) {
        extraEl.innerHTML = extraHtml;
        extraEl.classList.remove('hidden');
      } else {
        extraEl.innerHTML = '';
        extraEl.classList.add('hidden');
      }
      okBtn.textContent = okLabel;
      okBtn.className = `btn ${okClass}`;
      overlay.classList.remove('hidden');

      const cleanup = (result) => {
        overlay.classList.add('hidden');
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        resolve(result);
      };

      okBtn.onclick = () => cleanup(true);
      cancelBtn.onclick = () => cleanup(false);
    });
  }

  function triggerBlobDownload(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* --------------------------------------------------------------------------
     12. SVG Chart Builders (100% Offline, Responsive)
     -------------------------------------------------------------------------- */
  function renderIncomeExpenseSVG(income, expense, historyPoints) {
    // Comparison bar chart across recent periods (up to 4 periods ending in selectedPeriod)
    const width = 560;
    const height = 220;
    const padL = 16;
    const padR = 16;
    const padT = 22;
    const padB = 38;
    const plotH = height - padT - padB;
    const maxVal = Math.max(
      1,
      income,
      expense,
      ...historyPoints.flatMap((p) => [p.income, p.expense])
    );

    const groupW = (width - padL - padR) / historyPoints.length;
    const barW = Math.min(28, Math.max(14, groupW * 0.26));

    const bars = historyPoints
      .map((pt, i) => {
        const cx = padL + groupW * i + groupW / 2;
        const hIn = Math.max(2, (pt.income / maxVal) * plotH);
        const hEx = Math.max(2, (pt.expense / maxVal) * plotH);
        const yIn = padT + plotH - hIn;
        const yEx = padT + plotH - hEx;
        const isCurrent = pt.periodKey === state.selectedPeriod;
        return `
          <g>
            ${isCurrent ? `<rect x="${(cx - groupW * 0.42).toFixed(1)}" y="4" width="${(groupW * 0.84).toFixed(1)}" height="${height - 8}" rx="8" fill="#f0fdf4"/>` : ''}
            <rect x="${(cx - barW - 3).toFixed(1)}" y="${yIn.toFixed(1)}" width="${barW}" height="${hIn.toFixed(1)}" rx="4" fill="#15803d">
              <title>Pemasukan ${escapeHtml(pt.shortLabel)}: ${formatIDR(pt.income)}</title>
            </rect>
            <rect x="${(cx + 3).toFixed(1)}" y="${yEx.toFixed(1)}" width="${barW}" height="${hEx.toFixed(1)}" rx="4" fill="#dc2626">
              <title>Pengeluaran ${escapeHtml(pt.shortLabel)}: ${formatIDR(pt.expense)}</title>
            </rect>
            <text x="${cx.toFixed(1)}" y="${height - 14}" text-anchor="middle" font-size="11" font-weight="${isCurrent ? '700' : '500'}" fill="${isCurrent ? '#14532d' : '#4a5e52'}">${escapeHtml(pt.shortLabel)}</text>
          </g>
        `;
      })
      .join('');

    return `
      <div class="chart-container">
        <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:230px;display:block;" role="img" aria-label="Grafik Pemasukan dan Pengeluaran">
          <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="#dce6df" stroke-width="1"/>
          ${bars}
        </svg>
      </div>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-dot" style="background:#15803d;"></span>Pemasukan (${formatIDR(income)})</span>
        <span class="legend-item"><span class="legend-dot" style="background:#dc2626;"></span>Pengeluaran (${formatIDR(expense)})</span>
      </div>
    `;
  }

  function renderCategoryDonutSVG(items) {
    if (!items.length) {
      return '<div class="empty-state">Belum ada pengeluaran pada periode ini.</div>';
    }
    const total = items.reduce((s, it) => s + it.total, 0);
    const size = 180;
    const cx = 90;
    const cy = 90;
    const r = 64;
    const strokeW = 28;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const segments = items.map((it, i) => {
      const frac = total > 0 ? it.total / total : 0;
      const dash = frac * circ;
      const color = CHART_COLORS[i % CHART_COLORS.length];
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${escapeHtml(it.name)}: ${formatIDR(it.total)} (${(frac * 100).toFixed(1)}%)</title></circle>`;
      offset += dash;
      return seg;
    }).join('');

    const legend = items.slice(0, 8).map((it, i) => {
      const pct = total > 0 ? ((it.total / total) * 100).toFixed(1) : '0.0';
      const color = CHART_COLORS[i % CHART_COLORS.length];
      return `
        <div class="legend-item" style="justify-content:space-between;width:100%;">
          <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;">
            <span class="legend-dot" style="background:${color};"></span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.name)}</span>
          </span>
          <span style="font-weight:700;white-space:nowrap;">${formatIDR(it.total)} (${pct}%)</span>
        </div>
      `;
    }).join('');

    return `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:18px;">
        <svg viewBox="0 0 ${size} ${size}" width="160" height="160" style="flex-shrink:0;margin:0 auto;" role="img" aria-label="Grafik Pengeluaran per Kategori">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#eef4f0" stroke-width="${strokeW}"/>
          ${segments}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="11" fill="#6b7f73">Total</text>
          <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="12" font-weight="700" fill="#0f2419">${escapeHtml(formatIDR(total))}</text>
        </svg>
        <div style="flex:1;min-width:200px;display:flex;flex-direction:column;gap:8px;font-size:13px;">
          ${legend}
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     13. Navigation & Global Period Bar
     -------------------------------------------------------------------------- */
  function renderPeriodSelector() {
    const sel = document.getElementById('globalPeriodSelect');
    const keys = buildAvailablePeriodKeys(state);
    sel.innerHTML = keys
      .map((k) => `<option value="${k}" ${k === state.selectedPeriod ? 'selected' : ''}>${escapeHtml(formatPeriodLabel(k))}</option>`)
      .join('');

    const bounds = getPeriodBounds(state.selectedPeriod);
    document.getElementById('periodRangeHint').textContent =
      `Siklus ${formatDateID(bounds.startDate)} – ${formatDateID(bounds.endDate)}`;
  }

  function updateActiveNavUI() {
    document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === state.route);
    });
    document.querySelectorAll('#bottomNav .bottom-nav-item[data-route]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === state.route);
    });
    document.getElementById('pageTitle').textContent = ROUTE_TITLES[state.route] || 'RuangUang';
  }

  function setDrawerOpen(open) {
    document.getElementById('sidebar').classList.toggle('open', open);
    document.getElementById('drawerBackdrop').classList.toggle('open', open);
  }

  function navigateTo(route) {
    if (!ROUTE_TITLES[route]) route = 'home';
    state.route = route;
    setDrawerOpen(false);
    updateActiveNavUI();
    renderCurrentView();
  }

  /* --------------------------------------------------------------------------
     14. Transaction Modal (Add / Edit all 4 types + Allocation/Budget warnings)
     -------------------------------------------------------------------------- */
  function openTransactionModal(options = {}) {
    const editingTx = options.tx || null;
    const initialType = editingTx ? editingTx.type : (options.defaultType || TX_TYPES.EXPENSE);
    const initialDate = editingTx ? editingTx.date : (options.defaultDate || getTodayISO());
    const initialAmount = editingTx ? editingTx.amount : (options.defaultAmount || '');
    const initialAccountId = editingTx ? editingTx.accountId : (options.defaultAccountId || '');
    const initialTargetAccountId = editingTx ? editingTx.targetAccountId : '';
    const initialCategoryId = editingTx ? editingTx.categoryId : (options.defaultCategoryId || '');
    const initialAllocationId = editingTx && editingTx.allocationId ? editingTx.allocationId : '';
    const initialNote = editingTx ? (editingTx.note || '') : (options.defaultNote || '');

    const title = editingTx ? 'Edit Transaksi' : 'Catat Transaksi Baru';
    const typeTabsHtml = editingTx
      ? `<div class="alert-box alert-info" style="margin-bottom:14px;">Mengedit transaksi: <strong>${escapeHtml(TX_TYPE_LABELS[initialType])}</strong></div>`
      : `
        <div class="type-tabs" id="txTypeTabs">
          <button type="button" class="type-tab ${initialType === TX_TYPES.EXPENSE ? 'active' : ''}" data-type="EXPENSE">Pengeluaran</button>
          <button type="button" class="type-tab ${initialType === TX_TYPES.INCOME ? 'active' : ''}" data-type="INCOME">Pemasukan</button>
          <button type="button" class="type-tab ${initialType === TX_TYPES.TRANSFER ? 'active' : ''}" data-type="TRANSFER">Transfer</button>
          <button type="button" class="type-tab ${initialType === TX_TYPES.OPENING_BALANCE ? 'active' : ''}" data-type="OPENING_BALANCE">Saldo Awal</button>
        </div>
      `;

    const html = `
      <form id="txForm" novalidate>
        ${typeTabsHtml}
        <input type="hidden" id="txTypeInput" value="${initialType}">
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="txDateInput">Tanggal</label>
            <input type="date" id="txDateInput" class="form-control" value="${escapeHtml(initialDate)}" required>
            <span class="form-hint" id="txDateReadable">Format: ${formatDateID(initialDate)}</span>
          </div>
          <div class="form-group">
            <label class="form-label" for="txAmountInput">Jumlah (Rupiah)</label>
            <input type="text" inputmode="numeric" id="txAmountInput" class="form-control" placeholder="Contoh: 150000" value="${initialAmount ? String(initialAmount) : ''}" required>
            <span class="form-hint" id="txAmountPreview">${initialAmount ? formatIDR(initialAmount) : 'Masukkan angka bulat > 0'}</span>
          </div>

          <div class="form-group" id="txAccountGroup">
            <label class="form-label" for="txAccountSelect" id="txAccountLabel">Akun</label>
            <select id="txAccountSelect" class="form-control" required></select>
          </div>

          <div class="form-group hidden" id="txTargetAccountGroup">
            <label class="form-label" for="txTargetAccountSelect">Akun Tujuan</label>
            <select id="txTargetAccountSelect" class="form-control"></select>
          </div>

          <div class="form-group" id="txCategoryGroup">
            <label class="form-label" for="txCategorySelect">Kategori</label>
            <select id="txCategorySelect" class="form-control"></select>
          </div>

          <div class="form-group full hidden" id="txAllocationGroup">
            <label class="form-label" for="txAllocationSelect">Alokasi Terkait (Opsional)</label>
            <select id="txAllocationSelect" class="form-control"></select>
            <span class="form-hint" id="txAllocationHint"></span>
          </div>

          <div class="form-group full">
            <label class="form-label" for="txNoteInput">Catatan</label>
            <textarea id="txNoteInput" class="form-control" placeholder="Keterangan transaksi (opsional)">${escapeHtml(initialNote)}</textarea>
          </div>
        </div>

        <div id="txFormError" class="form-error hidden" style="margin-top:12px;"></div>

        <div class="modal-actions">
          <button type="button" id="txCancelBtn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="txSubmitBtn" class="btn btn-primary">${editingTx ? 'Simpan Perubahan' : 'Simpan Transaksi'}</button>
        </div>
      </form>
    `;

    openModal(title, html, (root) => {
      const typeInput = root.querySelector('#txTypeInput');
      const dateInput = root.querySelector('#txDateInput');
      const dateHint = root.querySelector('#txDateReadable');
      const amountInput = root.querySelector('#txAmountInput');
      const amountPreview = root.querySelector('#txAmountPreview');
      const accSelect = root.querySelector('#txAccountSelect');
      const accLabel = root.querySelector('#txAccountLabel');
      const targetGroup = root.querySelector('#txTargetAccountGroup');
      const targetSelect = root.querySelector('#txTargetAccountSelect');
      const catGroup = root.querySelector('#txCategoryGroup');
      const catSelect = root.querySelector('#txCategorySelect');
      const allocGroup = root.querySelector('#txAllocationGroup');
      const allocSelect = root.querySelector('#txAllocationSelect');
      const allocHint = root.querySelector('#txAllocationHint');
      const noteInput = root.querySelector('#txNoteInput');
      const errorBox = root.querySelector('#txFormError');
      const submitBtn = root.querySelector('#txSubmitBtn');

      function populateAccounts(selectEl, selectedVal) {
        const list = state.accounts.filter((a) => a.isActive || a.id === selectedVal);
        selectEl.innerHTML = '<option value="">-- Pilih Akun --</option>' + list
          .map((a) => `<option value="${a.id}" ${Number(selectedVal) === a.id ? 'selected' : ''}>${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isActive ? '' : ' [Nonaktif]'}</option>`)
          .join('');
      }

      function populateCategories(txType, selectedVal) {
        const list = state.categories.filter((c) => c.type === txType);
        catSelect.innerHTML = '<option value="">-- Pilih Kategori --</option>' + list
          .map((c) => `<option value="${c.id}" ${Number(selectedVal) === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`)
          .join('');
      }

      function populateAllocations(selectedVal) {
        const datePeriod = isValidISODate(dateInput.value)
          ? getPeriodKeyForDate(dateInput.value)
          : state.selectedPeriod;
        const sortedAllocs = [...state.allocations].sort((a, b) => {
          const aMatch = a.periodKey === datePeriod ? 0 : 1;
          const bMatch = b.periodKey === datePeriod ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;
          return b.periodKey.localeCompare(a.periodKey);
        });
        allocSelect.innerHTML = '<option value="">-- Tidak Dikaitkan ke Alokasi --</option>' + sortedAllocs
          .map((al) => {
            const usage = computeAllocationUsage(al, state.transactions);
            return `<option value="${al.id}" ${Number(selectedVal) === al.id ? 'selected' : ''}>${escapeHtml(al.name)} (${escapeHtml(formatPeriodLabel(al.periodKey))} • Sisa ${formatIDR(usage.remaining)})</option>`;
          })
          .join('');
        updateAllocHint();
      }

      function updateAllocHint() {
        const alId = Number(allocSelect.value);
        if (!alId) {
          allocHint.textContent = 'Opsional: kaitkan pengeluaran ini ke alokasi dana tertentu.';
          return;
        }
        const al = getAllocationById(alId);
        if (!al) return;
        const usage = computeAllocationUsage(al, state.transactions);
        allocHint.textContent = `Alokasi: ${formatIDR(usage.allocated)} • Terpakai: ${formatIDR(usage.spent)} • Sisa: ${formatIDR(usage.remaining)}`;
      }

      function syncTypeUI(txType) {
        typeInput.value = txType;
        root.querySelectorAll('#txTypeTabs .type-tab').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.type === txType);
        });

        if (txType === TX_TYPES.INCOME) {
          accLabel.textContent = 'Akun Tujuan';
          targetGroup.classList.add('hidden');
          catGroup.classList.remove('hidden');
          allocGroup.classList.add('hidden');
          populateCategories(TX_TYPES.INCOME, catSelect.value || initialCategoryId);
        } else if (txType === TX_TYPES.EXPENSE) {
          accLabel.textContent = 'Akun Sumber';
          targetGroup.classList.add('hidden');
          catGroup.classList.remove('hidden');
          allocGroup.classList.remove('hidden');
          populateCategories(TX_TYPES.EXPENSE, catSelect.value || initialCategoryId);
        } else if (txType === TX_TYPES.TRANSFER) {
          accLabel.textContent = 'Akun Asal';
          targetGroup.classList.remove('hidden');
          catGroup.classList.add('hidden');
          allocGroup.classList.add('hidden');
        } else if (txType === TX_TYPES.OPENING_BALANCE) {
          accLabel.textContent = 'Akun';
          targetGroup.classList.add('hidden');
          catGroup.classList.add('hidden');
          allocGroup.classList.add('hidden');
        }
      }

      populateAccounts(accSelect, initialAccountId || (state.accounts[0] ? state.accounts[0].id : ''));
      populateAccounts(targetSelect, initialTargetAccountId);
      populateAllocations(initialAllocationId);
      syncTypeUI(initialType);

      root.querySelectorAll('#txTypeTabs .type-tab').forEach((btn) => {
        btn.addEventListener('click', () => syncTypeUI(btn.dataset.type));
      });

      dateInput.addEventListener('change', () => {
        dateHint.textContent = isValidISODate(dateInput.value)
          ? `Format: ${formatDateID(dateInput.value)} (${formatPeriodLabel(getPeriodKeyForDate(dateInput.value))})`
          : 'Tanggal belum valid';
        populateAllocations(allocSelect.value);
      });

      amountInput.addEventListener('input', () => {
        const parsed = parseWholeRupiah(amountInput.value);
        amountPreview.textContent = parsed ? formatIDR(parsed) : 'Masukkan angka bulat > 0';
      });

      allocSelect.addEventListener('change', updateAllocHint);
      root.querySelector('#txCancelBtn').addEventListener('click', closeModal);

      root.querySelector('#txForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (state.isSubmitting) return;
        errorBox.classList.add('hidden');
        errorBox.textContent = '';

        const txType = typeInput.value;
        const dateVal = dateInput.value;
        const parsedAmount = parseWholeRupiah(amountInput.value);
        const accId = Number(accSelect.value) || null;
        const targetAccId = txType === TX_TYPES.TRANSFER ? (Number(targetSelect.value) || null) : null;
        const catId = (txType === TX_TYPES.INCOME || txType === TX_TYPES.EXPENSE) ? (Number(catSelect.value) || null) : null;
        const allocId = txType === TX_TYPES.EXPENSE && allocSelect.value ? Number(allocSelect.value) : null;
        const noteVal = noteInput.value.trim();

        const payload = {
          type: txType,
          date: dateVal,
          amount: parsedAmount,
          accountId: accId,
          targetAccountId: targetAccId,
          categoryId: catId,
          allocationId: allocId,
          note: noteVal
        };

        const validationErrors = validateTransactionInput(payload, state);
        if (validationErrors.length > 0) {
          errorBox.textContent = validationErrors[0];
          errorBox.classList.remove('hidden');
          return;
        }

        // Check Allocation overspend warning (never blocks after user confirms)
        if (txType === TX_TYPES.EXPENSE && allocId) {
          const al = getAllocationById(allocId);
          if (al) {
            const otherTxs = editingTx
              ? state.transactions.filter((t) => t.id !== editingTx.id)
              : state.transactions;
            const usage = computeAllocationUsage(al, otherTxs);
            if (parsedAmount > usage.remaining) {
              const proceed = await showConfirm({
                title: 'Peringatan Melebihi Alokasi',
                message: `Pengeluaran ${formatIDR(parsedAmount)} melebihi sisa alokasi "${al.name}" (${formatIDR(usage.remaining)}). Tetap lanjutkan menyimpan transaksi?`,
                okLabel: 'Tetap Simpan',
                okClass: 'btn-primary'
              });
              if (!proceed) return;
            }
          }
        }

        state.isSubmitting = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Menyimpan...';

        try {
          if (editingTx) {
            await DB.put('transactions', {
              ...editingTx,
              ...payload,
              id: editingTx.id
            });
          } else {
            await DB.add('transactions', payload);
          }

          await reloadStateFromDB();
          renderPeriodSelector();

          // Non-blocking budget threshold toast warning
          if (txType === TX_TYPES.EXPENSE && catId) {
            const pKey = getPeriodKeyForDate(dateVal);
            const budget = state.budgets.find((b) => b.periodKey === pKey && b.categoryId === catId);
            if (budget) {
              const pTxs = getTransactionsInPeriod(state.transactions, pKey);
              const bUsage = computeBudgetUsage(budget, pTxs);
              if (bUsage.pct >= 70) {
                showToast(
                  `Budget "${categoryName(catId)}" (${formatPeriodLabel(pKey)}): ${bUsage.status.label} (${bUsage.pct.toFixed(0)}%)`,
                  bUsage.pct >= 100 ? 'error' : 'warn'
                );
              }
            }
          }

          closeModal();
          renderCurrentView();
          showToast(editingTx ? 'Transaksi berhasil diperbarui.' : 'Transaksi berhasil disimpan.');
        } catch (err) {
          errorBox.textContent = err.message || 'Gagal menyimpan transaksi ke database.';
          errorBox.classList.remove('hidden');
          state.isSubmitting = false;
          submitBtn.disabled = false;
          submitBtn.textContent = editingTx ? 'Simpan Perubahan' : 'Simpan Transaksi';
        }
      });
    });
  }

  async function handleDeleteTransaction(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    const confirmed = await showConfirm({
      title: 'Hapus Transaksi?',
      message: `Yakin ingin menghapus transaksi ${TX_TYPE_LABELS[tx.type]} tanggal ${formatDateID(tx.date)} sebesar ${formatIDR(tx.amount)}? Tindakan ini tidak dapat dibatalkan.`,
      okLabel: 'Hapus Transaksi',
      okClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
      await DB.remove('transactions', txId);
      await reloadStateFromDB();
      renderPeriodSelector();
      renderCurrentView();
      showToast('Transaksi berhasil dihapus.');
    } catch (err) {
      showToast(err.message || 'Gagal menghapus transaksi.', 'error');
    }
  }

  /* --------------------------------------------------------------------------
     15. Page Views: Home, Transaksi, Alokasi, Budget, Laporan, Data, Akun, Kategori, Jadwal, Setting
     -------------------------------------------------------------------------- */
  function renderTransactionRowHtml(tx, options = { showActions: true }) {
    const badgeClass =
      tx.type === TX_TYPES.INCOME ? 'badge-income'
      : tx.type === TX_TYPES.EXPENSE ? 'badge-expense'
      : tx.type === TX_TYPES.TRANSFER ? 'badge-transfer'
      : 'badge-opening';

    const amtClass =
      tx.type === TX_TYPES.INCOME ? 'text-income'
      : tx.type === TX_TYPES.EXPENSE ? 'text-expense'
      : tx.type === TX_TYPES.TRANSFER ? 'text-transfer'
      : 'text-opening';

    const amtPrefix = tx.type === TX_TYPES.INCOME ? '+' : tx.type === TX_TYPES.EXPENSE ? '-' : '';

    let headline = '';
    if (tx.type === TX_TYPES.TRANSFER) {
      headline = `${accountName(tx.accountId)} → ${accountName(tx.targetAccountId)}`;
    } else if (tx.type === TX_TYPES.OPENING_BALANCE) {
      headline = `Saldo Awal • ${accountName(tx.accountId)}`;
    } else {
      headline = `${categoryName(tx.categoryId)} • ${accountName(tx.accountId)}`;
    }

    const allocTag = tx.allocationId
      ? `<span class="badge badge-neutral">Alokasi: ${escapeHtml(allocationName(tx.allocationId) || 'Terhapus')}</span>`
      : '';

    const actionsHtml = options.showActions
      ? `
        <div class="row-actions">
          <button type="button" class="btn btn-sm btn-secondary js-edit-tx" data-id="${tx.id}">Edit</button>
          <button type="button" class="btn btn-sm btn-ghost text-expense js-delete-tx" data-id="${tx.id}">Hapus</button>
        </div>
      `
      : '';

    return `
      <div class="item-row">
        <div class="item-row-main">
          <div class="item-row-title">
            <span class="badge ${badgeClass}">${escapeHtml(TX_TYPE_LABELS[tx.type])}</span>
            <span>${escapeHtml(headline)}</span>
            ${allocTag}
          </div>
          <div class="item-row-meta">
            ${formatDateID(tx.date)}${tx.note ? ` • ${escapeHtml(tx.note)}` : ''}
          </div>
        </div>
        <div class="item-row-right">
          <div class="item-amount ${amtClass}">${amtPrefix}${formatIDR(tx.amount)}</div>
          ${actionsHtml}
        </div>
      </div>
    `;
  }

  function bindTransactionRowButtons(container) {
    container.querySelectorAll('.js-edit-tx').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tx = state.transactions.find((t) => t.id === Number(btn.dataset.id));
        if (tx) openTransactionModal({ tx });
      });
    });
    container.querySelectorAll('.js-delete-tx').forEach((btn) => {
      btn.addEventListener('click', () => handleDeleteTransaction(Number(btn.dataset.id)));
    });
  }

  // --- HOME DASHBOARD ---
  function renderHomeView(container) {
    const pKey = state.selectedPeriod;
    const bounds = getPeriodBounds(pKey);
    const periodTxs = getTransactionsInPeriod(state.transactions, pKey);
    const totals = computePeriodTotals(periodTxs);
    const balancesMap = computeAllAccountBalances(state.accounts, state.transactions, bounds.endDate);
    let totalAllAccounts = 0;
    balancesMap.forEach((v) => { totalAllAccounts += v; });

    // History for 4 periods ending in selectedPeriod
    const historyPoints = [-3, -2, -1, 0].map((offset) => {
      const k = shiftPeriodKey(pKey, offset);
      const txs = getTransactionsInPeriod(state.transactions, k);
      const t = computePeriodTotals(txs);
      const [yy, mm] = k.split('-').map(Number);
      return {
        periodKey: k,
        shortLabel: `${MONTH_NAMES_ID[mm - 1].slice(0, 3)} ${String(yy).slice(2)}`,
        income: t.totalIncome,
        expense: t.totalExpense
      };
    });

    // Expenses by category in selected period
    const catTotalsMap = new Map();
    for (const tx of periodTxs) {
      if (tx.type === TX_TYPES.EXPENSE) {
        catTotalsMap.set(tx.categoryId, (catTotalsMap.get(tx.categoryId) || 0) + tx.amount);
      }
    }
    const categoryBreakdown = Array.from(catTotalsMap.entries())
      .map(([cid, total]) => ({ categoryId: cid, name: categoryName(cid), total }))
      .sort((a, b) => b.total - a.total);

    // Budgets in selected period
    const periodBudgets = state.budgets
      .filter((b) => b.periodKey === pKey)
      .map((b) => ({ budget: b, name: categoryName(b.categoryId), usage: computeBudgetUsage(b, periodTxs) }))
      .sort((a, b) => b.usage.pct - a.usage.pct);

    // Allocations in selected period
    const periodAllocs = state.allocations
      .filter((a) => a.periodKey === pKey)
      .map((a) => ({ alloc: a, usage: computeAllocationUsage(a, state.transactions) }));

    const recentTxs = periodTxs.slice(0, 7);

    container.innerHTML = `
      <div class="stack-lg">
        <!-- 4 KPI Cards -->
        <section class="grid-4" aria-label="Ringkasan Keuangan">
          <div class="kpi-card kpi-card-highlight">
            <div class="kpi-label">Total Saldo Seluruh Akun</div>
            <div class="kpi-value">${formatIDR(totalAllAccounts)}</div>
            <div class="kpi-meta">Per ${formatDateID(bounds.endDate)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Pemasukan</div>
            <div class="kpi-value text-income">${formatIDR(totals.totalIncome)}</div>
            <div class="kpi-meta">${escapeHtml(formatPeriodLabel(pKey))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Pengeluaran</div>
            <div class="kpi-value text-expense">${formatIDR(totals.totalExpense)}</div>
            <div class="kpi-meta">${escapeHtml(formatPeriodLabel(pKey))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Selisih Pemasukan & Pengeluaran</div>
            <div class="kpi-value ${totals.netDifference >= 0 ? 'text-income' : 'text-expense'}">${totals.netDifference >= 0 ? '+' : ''}${formatIDR(totals.netDifference)}</div>
            <div class="kpi-meta">${totals.netDifference >= 0 ? 'Surplus periode' : 'Defisit periode'}</div>
          </div>
        </section>

        <!-- Account Balances -->
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Saldo Per Akun</h2>
              <p class="card-subtitle">Dihitung otomatis dari Saldo Awal + Pemasukan - Pengeluaran + Transfer Masuk - Transfer Keluar</p>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="homeGoAccountsBtn">Kelola Akun</button>
          </div>
          <div class="account-chip-grid">
            ${state.accounts.map((acc) => {
              const bal = balancesMap.get(acc.id) || 0;
              return `
                <div class="account-chip ${acc.isActive ? '' : 'inactive'}">
                  <div class="account-chip-name">${escapeHtml(acc.name)}${acc.isActive ? '' : ' (Nonaktif)'}</div>
                  <div class="account-chip-type">${escapeHtml(acc.type)}</div>
                  <div class="account-chip-balance ${bal < 0 ? 'text-expense' : ''}">${formatIDR(bal)}</div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <!-- Charts Row -->
        <section class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Pemasukan vs Pengeluaran</h2>
                <p class="card-subtitle">Perbandingan 4 siklus terakhir</p>
              </div>
            </div>
            ${renderIncomeExpenseSVG(totals.totalIncome, totals.totalExpense, historyPoints)}
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Pengeluaran Berdasarkan Kategori</h2>
                <p class="card-subtitle">${escapeHtml(formatPeriodLabel(pKey))}</p>
              </div>
            </div>
            ${renderCategoryDonutSVG(categoryBreakdown)}
          </div>
        </section>

        <!-- Progress Budget & Alokasi Dana -->
        <section class="grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Progress Budget</h2>
                <p class="card-subtitle">${escapeHtml(formatPeriodLabel(pKey))}</p>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="homeGoBudgetsBtn">Atur Budget</button>
            </div>
            ${periodBudgets.length === 0
              ? '<div class="empty-state">Belum ada budget untuk periode ini.</div>'
              : `<div class="stack-md">
                  ${periodBudgets.map((item) => `
                    <div>
                      <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:13px;">
                        <strong>${escapeHtml(item.name)}</strong>
                        <span class="badge ${item.usage.status.badgeClass}">${item.usage.pct.toFixed(0)}% • ${escapeHtml(item.usage.status.label)}</span>
                      </div>
                      <div class="progress-track">
                        <div class="progress-fill ${item.usage.status.barClass}" style="width:${Math.min(100, item.usage.pct).toFixed(1)}%"></div>
                      </div>
                      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-subtle);margin-top:4px;">
                        <span>Terpakai: ${formatIDR(item.usage.spent)}</span>
                        <span>Budget: ${formatIDR(item.usage.limit)}</span>
                      </div>
                    </div>
                  `).join('')}
                </div>`
            }
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Ringkasan Alokasi Dana</h2>
                <p class="card-subtitle">${escapeHtml(formatPeriodLabel(pKey))}</p>
              </div>
              <button type="button" class="btn btn-sm btn-secondary" id="homeGoAllocsBtn">Kelola Alokasi</button>
            </div>
            ${periodAllocs.length === 0
              ? '<div class="empty-state">Belum ada alokasi dana pada periode ini.</div>'
              : `<div class="stack-md">
                  ${periodAllocs.map(({ alloc, usage }) => `
                    <div style="padding:10px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);">
                      <div style="display:flex;justify-content:space-between;gap:8px;font-size:14px;">
                        <strong>${escapeHtml(alloc.name)}</strong>
                        <span class="font-weight:700 ${usage.remaining < 0 ? 'text-expense' : 'text-income'}">Sisa: ${formatIDR(usage.remaining)}</span>
                      </div>
                      <div style="font-size:12px;color:var(--text-subtle);margin-top:4px;">
                        Dana: ${formatIDR(usage.allocated)} • Terpakai: ${formatIDR(usage.spent)} (${usage.linkedCount} transaksi)
                      </div>
                    </div>
                  `).join('')}
                </div>`
            }
          </div>
        </section>

        <!-- Recent Transactions -->
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Transaksi Terbaru</h2>
              <p class="card-subtitle">Periode ${escapeHtml(formatPeriodLabel(pKey))}</p>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="homeGoTxBtn">Lihat Semua</button>
          </div>
          ${recentTxs.length === 0
            ? '<div class="empty-state">Belum ada transaksi pada periode ini. Tekan "+ Transaksi" untuk mulai mencatat.</div>'
            : `<div class="list-cards">${recentTxs.map((t) => renderTransactionRowHtml(t)).join('')}</div>`
          }
        </section>
      </div>
    `;

    container.querySelector('#homeGoAccountsBtn').addEventListener('click', () => navigateTo('accounts'));
    container.querySelector('#homeGoBudgetsBtn').addEventListener('click', () => navigateTo('budgets'));
    container.querySelector('#homeGoAllocsBtn').addEventListener('click', () => navigateTo('allocations'));
    container.querySelector('#homeGoTxBtn').addEventListener('click', () => navigateTo('transactions'));
    bindTransactionRowButtons(container);
  }

  // --- TRANSAKSI VIEW ---
  function getFilteredTransactions(filter) {
    let list = [...state.transactions];
    if (filter.scope === 'period') {
      const bounds = getPeriodBounds(state.selectedPeriod);
      list = list.filter((tx) => tx.date >= bounds.startDate && tx.date <= bounds.endDate);
    } else if (filter.scope === 'custom') {
      if (isValidISODate(filter.startDate)) {
        list = list.filter((tx) => tx.date >= filter.startDate);
      }
      if (isValidISODate(filter.endDate)) {
        list = list.filter((tx) => tx.date <= filter.endDate);
      }
    }
    if (filter.type && filter.type !== 'ALL') {
      list = list.filter((tx) => tx.type === filter.type);
    }
    if (filter.accountId && filter.accountId !== 'ALL') {
      const aid = Number(filter.accountId);
      list = list.filter((tx) => tx.accountId === aid || tx.targetAccountId === aid);
    }
    if (filter.categoryId && filter.categoryId !== 'ALL') {
      const cid = Number(filter.categoryId);
      list = list.filter((tx) => tx.categoryId === cid);
    }
    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim().toLowerCase();
      list = list.filter((tx) => {
        const hay = [
          tx.note || '',
          accountName(tx.accountId),
          tx.targetAccountId ? accountName(tx.targetAccountId) : '',
          tx.categoryId ? categoryName(tx.categoryId) : '',
          tx.allocationId ? allocationName(tx.allocationId) : '',
          formatDateID(tx.date)
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
    }
    return sortTransactionsDesc(list);
  }

  function renderTransactionsView(container) {
    const f = state.txFilter;
    const filtered = getFilteredTransactions(f);
    const totals = computePeriodTotals(filtered);

    container.innerHTML = `
      <div class="stack-lg">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Filter & Pencarian Transaksi</h2>
              <p class="card-subtitle">Default mengikuti periode aktif (${escapeHtml(formatPeriodLabel(state.selectedPeriod))}), atau gunakan rentang tanggal khusus.</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-outline" id="txResetFilterBtn">Reset Filter</button>
              <button type="button" class="btn btn-sm btn-primary" id="txAddBtn">+ Catat Transaksi</button>
            </div>
          </div>

          <div class="filter-bar">
            <div class="form-group">
              <label class="form-label" for="fScope">Cakupan Tanggal</label>
              <select id="fScope" class="form-control">
                <option value="period" ${f.scope === 'period' ? 'selected' : ''}>Periode Terpilih (${escapeHtml(formatPeriodLabel(state.selectedPeriod))})</option>
                <option value="custom" ${f.scope === 'custom' ? 'selected' : ''}>Rentang Tanggal Khusus</option>
                <option value="all" ${f.scope === 'all' ? 'selected' : ''}>Semua Tanggal</option>
              </select>
            </div>

            <div class="form-group ${f.scope === 'custom' ? '' : 'hidden'}" id="fStartGroup">
              <label class="form-label" for="fStartDate">Dari Tanggal</label>
              <input type="date" id="fStartDate" class="form-control" value="${escapeHtml(f.startDate)}">
            </div>

            <div class="form-group ${f.scope === 'custom' ? '' : 'hidden'}" id="fEndGroup">
              <label class="form-label" for="fEndDate">Sampai Tanggal</label>
              <input type="date" id="fEndDate" class="form-control" value="${escapeHtml(f.endDate)}">
            </div>

            <div class="form-group">
              <label class="form-label" for="fType">Jenis</label>
              <select id="fType" class="form-control">
                <option value="ALL" ${f.type === 'ALL' ? 'selected' : ''}>Semua Jenis</option>
                <option value="INCOME" ${f.type === 'INCOME' ? 'selected' : ''}>Pemasukan</option>
                <option value="EXPENSE" ${f.type === 'EXPENSE' ? 'selected' : ''}>Pengeluaran</option>
                <option value="TRANSFER" ${f.type === 'TRANSFER' ? 'selected' : ''}>Transfer</option>
                <option value="OPENING_BALANCE" ${f.type === 'OPENING_BALANCE' ? 'selected' : ''}>Saldo Awal</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="fAccount">Akun</label>
              <select id="fAccount" class="form-control">
                <option value="ALL">Semua Akun</option>
                ${state.accounts.map((a) => `<option value="${a.id}" ${String(f.accountId) === String(a.id) ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="fCategory">Kategori</label>
              <select id="fCategory" class="form-control">
                <option value="ALL">Semua Kategori</option>
                ${state.categories.map((c) => `<option value="${c.id}" ${String(f.categoryId) === String(c.id) ? 'selected' : ''}>${escapeHtml(c.name)} (${c.type === 'INCOME' ? 'Masuk' : 'Keluar'})</option>`).join('')}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="fSearch">Cari Catatan / Kata Kunci</label>
              <input type="search" id="fSearch" class="form-control" placeholder="Cari..." value="${escapeHtml(f.search)}">
            </div>
          </div>
        </div>

        <div class="grid-3">
          <div class="kpi-card">
            <div class="kpi-label">Jumlah Data Ditampilkan</div>
            <div class="kpi-value">${filtered.length} Transaksi</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Pemasukan (Filter)</div>
            <div class="kpi-value text-income">${formatIDR(totals.totalIncome)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Pengeluaran (Filter)</div>
            <div class="kpi-value text-expense">${formatIDR(totals.totalExpense)}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Daftar Transaksi</h2>
          </div>
          ${filtered.length === 0
            ? '<div class="empty-state">Tidak ada transaksi yang sesuai filter saat ini.</div>'
            : `<div class="list-cards">${filtered.map((t) => renderTransactionRowHtml(t)).join('')}</div>`
          }
        </div>
      </div>
    `;

    const rerender = () => renderTransactionsView(container);
    container.querySelector('#txAddBtn').addEventListener('click', () => openTransactionModal());
    container.querySelector('#txResetFilterBtn').addEventListener('click', () => {
      state.txFilter = { scope: 'period', startDate: '', endDate: '', type: 'ALL', accountId: 'ALL', categoryId: 'ALL', search: '' };
      rerender();
    });
    container.querySelector('#fScope').addEventListener('change', (e) => {
      f.scope = e.target.value;
      if (f.scope === 'custom' && !f.startDate) {
        const b = getPeriodBounds(state.selectedPeriod);
        f.startDate = b.startDate;
        f.endDate = b.endDate;
      }
      rerender();
    });
    container.querySelector('#fStartDate').addEventListener('change', (e) => { f.startDate = e.target.value; rerender(); });
    container.querySelector('#fEndDate').addEventListener('change', (e) => { f.endDate = e.target.value; rerender(); });
    container.querySelector('#fType').addEventListener('change', (e) => { f.type = e.target.value; rerender(); });
    container.querySelector('#fAccount').addEventListener('change', (e) => { f.accountId = e.target.value; rerender(); });
    container.querySelector('#fCategory').addEventListener('change', (e) => { f.categoryId = e.target.value; rerender(); });
    container.querySelector('#fSearch').addEventListener('input', (e) => {
      f.search = e.target.value;
      // Preserve focus on search input after re-render? Better: update list or keep cursor
      const pos = e.target.selectionStart;
      rerender();
      const inputAgain = container.querySelector('#fSearch');
      if (inputAgain) {
        inputAgain.focus();
        inputAgain.setSelectionRange(pos, pos);
      }
    });
    bindTransactionRowButtons(container);
  }

  // --- ALOKASI DANA VIEW ---
  function openAllocationModal(editingAlloc = null) {
    const periodKeys = buildAvailablePeriodKeys(state);
    const defaultPeriod = editingAlloc ? editingAlloc.periodKey : state.selectedPeriod;
    const html = `
      <form id="allocForm" novalidate>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label" for="allocNameInput">Nama Alokasi</label>
            <input type="text" id="allocNameInput" class="form-control" placeholder="Contoh: Alokasi Cila" value="${editingAlloc ? escapeHtml(editingAlloc.name) : ''}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="allocPeriodSelect">Periode</label>
            <select id="allocPeriodSelect" class="form-control">
              ${periodKeys.map((k) => `<option value="${k}" ${k === defaultPeriod ? 'selected' : ''}>${escapeHtml(formatPeriodLabel(k))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="allocAmountInput">Jumlah Dana (Rupiah)</label>
            <input type="text" inputmode="numeric" id="allocAmountInput" class="form-control" placeholder="Contoh: 1000000" value="${editingAlloc ? editingAlloc.amount : ''}" required>
          </div>
          <div class="form-group full">
            <label class="form-label" for="allocNoteInput">Catatan</label>
            <textarea id="allocNoteInput" class="form-control" placeholder="Keterangan tujuan alokasi (opsional)">${editingAlloc ? escapeHtml(editingAlloc.note || '') : ''}</textarea>
          </div>
        </div>
        <div id="allocFormError" class="form-error hidden" style="margin-top:12px;"></div>
        <div class="modal-actions">
          <button type="button" id="allocCancelBtn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="allocSubmitBtn" class="btn btn-primary">${editingAlloc ? 'Simpan Perubahan' : 'Simpan Alokasi'}</button>
        </div>
      </form>
    `;
    openModal(editingAlloc ? 'Edit Alokasi Dana' : 'Tambah Alokasi Dana', html, (root) => {
      root.querySelector('#allocCancelBtn').addEventListener('click', closeModal);
      const errBox = root.querySelector('#allocFormError');
      const submitBtn = root.querySelector('#allocSubmitBtn');

      root.querySelector('#allocForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (state.isSubmitting) return;
        errBox.classList.add('hidden');
        const name = root.querySelector('#allocNameInput').value.trim();
        const periodKey = root.querySelector('#allocPeriodSelect').value;
        const amount = parseWholeRupiah(root.querySelector('#allocAmountInput').value);
        const note = root.querySelector('#allocNoteInput').value.trim();

        if (!name) {
          errBox.textContent = 'Nama alokasi wajib diisi.';
          errBox.classList.remove('hidden');
          return;
        }
        if (!amount) {
          errBox.textContent = 'Jumlah dana alokasi harus berupa Rupiah bulat lebih dari nol.';
          errBox.classList.remove('hidden');
          return;
        }

        state.isSubmitting = true;
        submitBtn.disabled = true;
        try {
          if (editingAlloc) {
            await DB.put('allocations', { ...editingAlloc, name, periodKey, amount, note, id: editingAlloc.id });
          } else {
            await DB.add('allocations', { name, periodKey, amount, note });
          }
          await reloadStateFromDB();
          closeModal();
          renderCurrentView();
          showToast(editingAlloc ? 'Alokasi diperbarui.' : 'Alokasi dana ditambahkan.');
        } catch (err) {
          errBox.textContent = err.message || 'Gagal menyimpan alokasi.';
          errBox.classList.remove('hidden');
          state.isSubmitting = false;
          submitBtn.disabled = false;
        }
      });
    });
  }

  function renderAllocationsView(container) {
    const pKey = state.selectedPeriod;
    const periodAllocs = state.allocations.filter((a) => a.periodKey === pKey);
    const otherAllocs = state.allocations.filter((a) => a.periodKey !== pKey);

    let totalAllocated = 0;
    let totalSpent = 0;
    periodAllocs.forEach((al) => {
      const u = computeAllocationUsage(al, state.transactions);
      totalAllocated += u.allocated;
      totalSpent += u.spent;
    });

    const renderCard = (al) => {
      const u = computeAllocationUsage(al, state.transactions);
      const isOver = u.remaining < 0;
      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${escapeHtml(al.name)}</h3>
              <p class="card-subtitle">${escapeHtml(formatPeriodLabel(al.periodKey))}${al.note ? ` • ${escapeHtml(al.note)}` : ''}</p>
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-sm btn-secondary js-edit-alloc" data-id="${al.id}">Edit</button>
              <button type="button" class="btn btn-sm btn-ghost text-expense js-del-alloc" data-id="${al.id}">Hapus</button>
            </div>
          </div>
          <div class="progress-track" style="margin-bottom:10px;">
            <div class="progress-fill ${isOver ? 'danger' : u.pct >= 80 ? 'warn' : ''}" style="width:${Math.min(100, u.pct).toFixed(1)}%"></div>
          </div>
          <div class="grid-3" style="gap:10px;">
            <div>
              <div class="text-muted" style="font-size:12px;">Dana Dialokasikan</div>
              <div style="font-weight:700;">${formatIDR(u.allocated)}</div>
            </div>
            <div>
              <div class="text-muted" style="font-size:12px;">Pengeluaran Terkait (${u.linkedCount})</div>
              <div style="font-weight:700;" class="text-expense">${formatIDR(u.spent)}</div>
            </div>
            <div>
              <div class="text-muted" style="font-size:12px;">Sisa Alokasi</div>
              <div style="font-weight:700;" class="${isOver ? 'text-expense' : 'text-income'}">${formatIDR(u.remaining)}</div>
            </div>
          </div>
        </div>
      `;
    };

    container.innerHTML = `
      <div class="stack-lg">
        <div class="alert-box alert-info">
          <strong>Catatan Alokasi Dana:</strong> Alokasi dana adalah perencanaan pembagian dana berdasarkan tujuan. Membuat alokasi <strong>tidak</strong> mengurangi saldo akun; saldo akun hanya berkurang saat Anda mencatat transaksi pengeluaran.
        </div>

        <div class="grid-3">
          <div class="kpi-card">
            <div class="kpi-label">Total Alokasi (${escapeHtml(formatPeriodLabel(pKey))})</div>
            <div class="kpi-value">${formatIDR(totalAllocated)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Terpakai</div>
            <div class="kpi-value text-expense">${formatIDR(totalSpent)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Sisa Alokasi</div>
            <div class="kpi-value ${totalAllocated - totalSpent < 0 ? 'text-expense' : 'text-income'}">${formatIDR(totalAllocated - totalSpent)}</div>
          </div>
        </div>

        <div class="card-header" style="margin-bottom:0;">
          <h2 class="card-title">Alokasi Periode ${escapeHtml(formatPeriodLabel(pKey))}</h2>
          <button type="button" class="btn btn-primary" id="addAllocBtn">+ Tambah Alokasi</button>
        </div>

        ${periodAllocs.length === 0
          ? '<div class="card"><div class="empty-state">Belum ada alokasi dana untuk periode ini.</div></div>'
          : `<div class="grid-2">${periodAllocs.map(renderCard).join('')}</div>`
        }

        ${otherAllocs.length > 0
          ? `
            <div class="stack-md">
              <h3 class="card-title" style="color:var(--text-muted);">Alokasi Periode Lainnya</h3>
              <div class="grid-2">${otherAllocs.map(renderCard).join('')}</div>
            </div>
          `
          : ''
        }
      </div>
    `;

    container.querySelector('#addAllocBtn').addEventListener('click', () => openAllocationModal());
    container.querySelectorAll('.js-edit-alloc').forEach((btn) => {
      btn.addEventListener('click', () => {
        const al = getAllocationById(Number(btn.dataset.id));
        if (al) openAllocationModal(al);
      });
    });
    container.querySelectorAll('.js-del-alloc').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const al = getAllocationById(id);
        if (!al) return;
        const linked = state.transactions.filter((t) => t.allocationId === id);
        if (linked.length > 0) {
          showToast(`Alokasi "${al.name}" terhubung dengan ${linked.length} transaksi pengeluaran. Lepaskan kaitan transaksi terlebih dahulu sebelum menghapus.`, 'error');
          return;
        }
        const ok = await showConfirm({
          title: 'Hapus Alokasi?',
          message: `Hapus alokasi "${al.name}" (${formatPeriodLabel(al.periodKey)})?`,
          okLabel: 'Hapus',
          okClass: 'btn-danger'
        });
        if (!ok) return;
        await DB.remove('allocations', id);
        await reloadStateFromDB();
        renderCurrentView();
        showToast('Alokasi berhasil dihapus.');
      });
    });
  }

  // --- BUDGET VIEW ---
  function openBudgetModal(editingBudget = null) {
    const periodKeys = buildAvailablePeriodKeys(state);
    const defaultPeriod = editingBudget ? editingBudget.periodKey : state.selectedPeriod;
    const expenseCats = state.categories.filter((c) => c.type === TX_TYPES.EXPENSE);

    const html = `
      <form id="budgetForm" novalidate>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="budgetPeriodSelect">Periode</label>
            <select id="budgetPeriodSelect" class="form-control">
              ${periodKeys.map((k) => `<option value="${k}" ${k === defaultPeriod ? 'selected' : ''}>${escapeHtml(formatPeriodLabel(k))}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="budgetCategorySelect">Kategori Pengeluaran</label>
            <select id="budgetCategorySelect" class="form-control">
              ${expenseCats.map((c) => `<option value="${c.id}" ${editingBudget && editingBudget.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group full">
            <label class="form-label" for="budgetAmountInput">Nominal Budget (Rupiah)</label>
            <input type="text" inputmode="numeric" id="budgetAmountInput" class="form-control" placeholder="Contoh: 2000000" value="${editingBudget ? editingBudget.amount : ''}" required>
          </div>
        </div>
        <div id="budgetFormError" class="form-error hidden" style="margin-top:12px;"></div>
        <div class="modal-actions">
          <button type="button" id="budgetCancelBtn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="budgetSubmitBtn" class="btn btn-primary">${editingBudget ? 'Simpan Perubahan' : 'Simpan Budget'}</button>
        </div>
      </form>
    `;

    openModal(editingBudget ? 'Edit Budget Kategori' : 'Tambah Budget Kategori', html, (root) => {
      root.querySelector('#budgetCancelBtn').addEventListener('click', closeModal);
      const errBox = root.querySelector('#budgetFormError');
      const submitBtn = root.querySelector('#budgetSubmitBtn');

      root.querySelector('#budgetForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (state.isSubmitting) return;
        errBox.classList.add('hidden');
        const periodKey = root.querySelector('#budgetPeriodSelect').value;
        const categoryId = Number(root.querySelector('#budgetCategorySelect').value);
        const amount = parseWholeRupiah(root.querySelector('#budgetAmountInput').value);

        if (!categoryId) {
          errBox.textContent = 'Kategori pengeluaran harus dipilih.';
          errBox.classList.remove('hidden');
          return;
        }
        if (!amount) {
          errBox.textContent = 'Nominal budget harus berupa Rupiah bulat lebih dari nol.';
          errBox.classList.remove('hidden');
          return;
        }

        const duplicate = state.budgets.find(
          (b) => b.periodKey === periodKey && b.categoryId === categoryId && (!editingBudget || b.id !== editingBudget.id)
        );
        if (duplicate) {
          errBox.textContent = `Budget untuk kategori "${categoryName(categoryId)}" pada periode ${formatPeriodLabel(periodKey)} sudah ada.`;
          errBox.classList.remove('hidden');
          return;
        }

        state.isSubmitting = true;
        submitBtn.disabled = true;
        try {
          if (editingBudget) {
            await DB.put('budgets', { ...editingBudget, periodKey, categoryId, amount, id: editingBudget.id });
          } else {
            await DB.add('budgets', { periodKey, categoryId, amount });
          }
          await reloadStateFromDB();
          closeModal();
          renderCurrentView();
          showToast(editingBudget ? 'Budget diperbarui.' : 'Budget berhasil disimpan.');
        } catch (err) {
          errBox.textContent = err.message || 'Gagal menyimpan budget.';
          errBox.classList.remove('hidden');
          state.isSubmitting = false;
          submitBtn.disabled = false;
        }
      });
    });
  }

  function renderBudgetsView(container) {
    const pKey = state.selectedPeriod;
    const periodTxs = getTransactionsInPeriod(state.transactions, pKey);
    const periodBudgets = state.budgets.filter((b) => b.periodKey === pKey);

    let totalBudget = 0;
    let totalSpentBudgeted = 0;
    const rows = periodBudgets.map((b) => {
      const usage = computeBudgetUsage(b, periodTxs);
      totalBudget += usage.limit;
      totalSpentBudgeted += usage.spent;
      return { budget: b, catName: categoryName(b.categoryId), usage };
    }).sort((a, b) => b.usage.pct - a.usage.pct);

    const totalPeriodExpense = computePeriodTotals(periodTxs).totalExpense;
    const totalRemaining = totalBudget - totalSpentBudgeted;
    const totalPct = totalBudget > 0 ? (totalSpentBudgeted / totalBudget) * 100 : 0;
    const totalStatus = getBudgetStatusInfo(totalPct);

    container.innerHTML = `
      <div class="stack-lg">
        <div class="grid-4">
          <div class="kpi-card">
            <div class="kpi-label">Total Budget</div>
            <div class="kpi-value">${formatIDR(totalBudget)}</div>
            <div class="kpi-meta">${escapeHtml(formatPeriodLabel(pKey))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Pengeluaran (Kategori Budget)</div>
            <div class="kpi-value text-expense">${formatIDR(totalSpentBudgeted)}</div>
            <div class="kpi-meta">Total seluruh pengeluaran: ${formatIDR(totalPeriodExpense)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Sisa Budget</div>
            <div class="kpi-value ${totalRemaining < 0 ? 'text-expense' : 'text-income'}">${formatIDR(totalRemaining)}</div>
            <div class="kpi-meta">Status keseluruhan</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Persentase Penggunaan</div>
            <div class="kpi-value">${totalPct.toFixed(1)}%</div>
            <div class="kpi-meta"><span class="badge ${totalStatus.badgeClass}">${escapeHtml(totalStatus.label)}</span></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Daftar Budget Kategori – ${escapeHtml(formatPeriodLabel(pKey))}</h2>
              <p class="card-subtitle">Ambang peringatan: 70% mendekati batas • 90% peringatan • 100% budget habis • &gt;100% melebihi budget (tidak memblokir transaksi)</p>
            </div>
            <button type="button" class="btn btn-primary" id="addBudgetBtn">+ Tambah Budget</button>
          </div>

          ${rows.length === 0
            ? '<div class="empty-state">Belum ada budget untuk periode ini. Klik "+ Tambah Budget" untuk membuatnya.</div>'
            : `<div class="stack-md">
                ${rows.map(({ budget, catName, usage }) => `
                  <div style="padding:14px;border:1px solid var(--border);border-radius:var(--radius-md);">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <strong style="font-size:15px;">${escapeHtml(catName)}</strong>
                        <span class="badge ${usage.status.badgeClass}">${usage.pct.toFixed(1)}% • ${escapeHtml(usage.status.label)}</span>
                      </div>
                      <div class="row-actions">
                        <button type="button" class="btn btn-sm btn-secondary js-edit-budget" data-id="${budget.id}">Edit</button>
                        <button type="button" class="btn btn-sm btn-ghost text-expense js-del-budget" data-id="${budget.id}">Hapus</button>
                      </div>
                    </div>
                    <div class="progress-track" style="margin-bottom:8px;">
                      <div class="progress-fill ${usage.status.barClass}" style="width:${Math.min(100, usage.pct).toFixed(1)}%"></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px;">
                      <span>Budget: <strong>${formatIDR(usage.limit)}</strong></span>
                      <span>Realisasi: <strong class="text-expense">${formatIDR(usage.spent)}</strong></span>
                      <span>Sisa: <strong class="${usage.remaining < 0 ? 'text-expense' : 'text-income'}">${formatIDR(usage.remaining)}</strong></span>
                    </div>
                  </div>
                `).join('')}
              </div>`
          }
        </div>
      </div>
    `;

    container.querySelector('#addBudgetBtn').addEventListener('click', () => openBudgetModal());
    container.querySelectorAll('.js-edit-budget').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = state.budgets.find((x) => x.id === Number(btn.dataset.id));
        if (b) openBudgetModal(b);
      });
    });
    container.querySelectorAll('.js-del-budget').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const b = state.budgets.find((x) => x.id === id);
        if (!b) return;
        const ok = await showConfirm({
          title: 'Hapus Budget?',
          message: `Hapus budget kategori "${categoryName(b.categoryId)}" (${formatPeriodLabel(b.periodKey)})?`,
          okLabel: 'Hapus',
          okClass: 'btn-danger'
        });
        if (!ok) return;
        await DB.remove('budgets', id);
        await reloadStateFromDB();
        renderCurrentView();
        showToast('Budget berhasil dihapus.');
      });
    });
  }

  // --- LAPORAN (REPORTS) VIEW ---
  function getReportFilteredTxs() {
    const rf = state.reportState;
    return getFilteredTransactions({
      scope: rf.scope,
      startDate: rf.startDate,
      endDate: rf.endDate,
      accountId: rf.accountId,
      categoryId: rf.categoryId,
      type: rf.type,
      search: ''
    });
  }

  function buildReportExportData() {
    const rf = state.reportState;
    const txs = getReportFilteredTxs();
    const tab = rf.tab;

    if (tab === 'category') {
      const map = new Map();
      for (const tx of txs) {
        if (tx.type !== TX_TYPES.EXPENSE) continue;
        map.set(tx.categoryId, (map.get(tx.categoryId) || 0) + tx.amount);
      }
      const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
      const rows = Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([cid, amt]) => [
          categoryName(cid),
          amt,
          total > 0 ? `${((amt / total) * 100).toFixed(1)}%` : '0%'
        ]);
      return {
        sheetName: 'Pengeluaran per Kategori',
        filenameBase: `laporan-kategori-${state.selectedPeriod}`,
        headers: ['Kategori', 'Total Pengeluaran (IDR)', 'Persentase'],
        rows
      };
    }

    if (tab === 'allocations') {
      const allocs = rf.scope === 'period'
        ? state.allocations.filter((a) => a.periodKey === state.selectedPeriod)
        : state.allocations;
      const rows = allocs.map((al) => {
        const u = computeAllocationUsage(al, txs.length && rf.scope !== 'period' ? txs : state.transactions);
        return [al.name, formatPeriodLabel(al.periodKey), u.allocated, u.spent, u.remaining, al.note || ''];
      });
      return {
        sheetName: 'Penggunaan Alokasi',
        filenameBase: `laporan-alokasi-${state.selectedPeriod}`,
        headers: ['Nama Alokasi', 'Periode', 'Dana Alokasi (IDR)', 'Terpakai (IDR)', 'Sisa (IDR)', 'Catatan'],
        rows
      };
    }

    if (tab === 'budgets') {
      const bPeriod = state.selectedPeriod;
      const pTxs = getTransactionsInPeriod(txs, bPeriod);
      const budgets = state.budgets.filter((b) => b.periodKey === bPeriod);
      const rows = budgets.map((b) => {
        const u = computeBudgetUsage(b, pTxs);
        return [categoryName(b.categoryId), formatPeriodLabel(b.periodKey), u.limit, u.spent, u.remaining, `${u.pct.toFixed(1)}%`, u.status.label];
      });
      return {
        sheetName: 'Budget vs Realisasi',
        filenameBase: `laporan-budget-${bPeriod}`,
        headers: ['Kategori', 'Periode', 'Budget (IDR)', 'Realisasi (IDR)', 'Sisa (IDR)', 'Persentase', 'Status'],
        rows
      };
    }

    // Default / summary / account_history / transfers -> transaction ledger matching active filters
    const filteredTxs = tab === 'transfers'
      ? txs.filter((t) => t.type === TX_TYPES.TRANSFER)
      : txs;

    const rows = filteredTxs.map((tx) => [
      formatDateID(tx.date),
      TX_TYPE_LABELS[tx.type],
      accountName(tx.accountId),
      tx.type === TX_TYPES.TRANSFER ? accountName(tx.targetAccountId) : '',
      tx.categoryId ? categoryName(tx.categoryId) : '',
      tx.allocationId ? allocationName(tx.allocationId) : '',
      tx.amount,
      tx.note || ''
    ]);
    return {
      sheetName: 'Laporan Transaksi',
      filenameBase: `laporan-ruanguang-${state.selectedPeriod}`,
      headers: ['Tanggal', 'Jenis', 'Akun / Sumber', 'Akun Tujuan', 'Kategori', 'Alokasi', 'Jumlah (IDR)', 'Catatan'],
      rows
    };
  }

  function renderReportsView(container) {
    const rf = state.reportState;
    const filteredTxs = getReportFilteredTxs();
    const totals = computePeriodTotals(filteredTxs);

    // Group income & expense by period across all filtered transactions
    const periodSummaryMap = new Map();
    for (const tx of filteredTxs) {
      const pk = getPeriodKeyForDate(tx.date);
      if (!periodSummaryMap.has(pk)) {
        periodSummaryMap.set(pk, { periodKey: pk, income: 0, expense: 0 });
      }
      const row = periodSummaryMap.get(pk);
      if (tx.type === TX_TYPES.INCOME) row.income += tx.amount;
      else if (tx.type === TX_TYPES.EXPENSE) row.expense += tx.amount;
    }
    const periodSummaryRows = Array.from(periodSummaryMap.values()).sort((a, b) => b.periodKey.localeCompare(a.periodKey));

    // Expense by category
    const catMap = new Map();
    for (const tx of filteredTxs) {
      if (tx.type === TX_TYPES.EXPENSE) {
        catMap.set(tx.categoryId, (catMap.get(tx.categoryId) || 0) + tx.amount);
      }
    }
    const catRows = Array.from(catMap.entries())
      .map(([cid, amount]) => ({ categoryId: cid, name: categoryName(cid), amount }))
      .sort((a, b) => b.amount - a.amount);

    // Transfers
    const transferRows = filteredTxs.filter((tx) => tx.type === TX_TYPES.TRANSFER);

    // Running account balance history (chronological)
    const targetAccountId = rf.accountId !== 'ALL' ? Number(rf.accountId) : (state.accounts[0] ? state.accounts[0].id : null);
    let runningBal = 0;
    const chronological = [...state.transactions].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    const bounds = rf.scope === 'period' ? getPeriodBounds(state.selectedPeriod) : null;
    const accountLedger = [];
    for (const tx of chronological) {
      let delta = 0;
      if ((tx.type === TX_TYPES.OPENING_BALANCE || tx.type === TX_TYPES.INCOME) && tx.accountId === targetAccountId) {
        delta = tx.amount;
      } else if (tx.type === TX_TYPES.EXPENSE && tx.accountId === targetAccountId) {
        delta = -tx.amount;
      } else if (tx.type === TX_TYPES.TRANSFER) {
        if (tx.accountId === targetAccountId) delta -= tx.amount;
        if (tx.targetAccountId === targetAccountId) delta += tx.amount;
      }
      if (delta === 0) continue;
      runningBal += delta;
      const inRange =
        rf.scope === 'all' ||
        (rf.scope === 'period' && tx.date >= bounds.startDate && tx.date <= bounds.endDate) ||
        (rf.scope === 'custom' && (!rf.startDate || tx.date >= rf.startDate) && (!rf.endDate || tx.date <= rf.endDate));
      if (inRange) {
        accountLedger.push({ tx, delta, balanceAfter: runningBal });
      }
    }
    accountLedger.reverse();

    // Allocations & Budgets
    const allocRows = (rf.scope === 'period'
      ? state.allocations.filter((a) => a.periodKey === state.selectedPeriod)
      : state.allocations
    ).map((al) => ({ alloc: al, usage: computeAllocationUsage(al, state.transactions) }));

    const periodTxsForBudget = getTransactionsInPeriod(state.transactions, state.selectedPeriod);
    const budgetRows = state.budgets
      .filter((b) => b.periodKey === state.selectedPeriod)
      .map((b) => ({ budget: b, name: categoryName(b.categoryId), usage: computeBudgetUsage(b, periodTxsForBudget) }));

    let tabContentHtml = '';
    if (rf.tab === 'summary') {
      tabContentHtml = `
        <div class="stack-md">
          <h3 class="card-title">Ringkasan Pemasukan & Pengeluaran per Periode</h3>
          ${periodSummaryRows.length === 0
            ? '<div class="empty-state">Tidak ada data pemasukan atau pengeluaran untuk filter ini.</div>'
            : `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Periode</th><th class="num">Pemasukan</th><th class="num">Pengeluaran</th><th class="num">Selisih</th></tr></thead>
                <tbody>
                  ${periodSummaryRows.map((r) => `
                    <tr>
                      <td><strong>${escapeHtml(formatPeriodLabel(r.periodKey))}</strong></td>
                      <td class="num text-income">${formatIDR(r.income)}</td>
                      <td class="num text-expense">${formatIDR(r.expense)}</td>
                      <td class="num ${r.income - r.expense >= 0 ? 'text-income' : 'text-expense'}"><strong>${formatIDR(r.income - r.expense)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table></div>`
          }
        </div>
      `;
    } else if (rf.tab === 'category') {
      const tot = catRows.reduce((s, r) => s + r.amount, 0);
      tabContentHtml = `
        <div class="stack-md">
          <h3 class="card-title">Pengeluaran per Kategori</h3>
          ${catRows.length === 0
            ? '<div class="empty-state">Belum ada pengeluaran pada filter ini.</div>'
            : `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Kategori</th><th class="num">Total Pengeluaran</th><th class="num">Porsi</th></tr></thead>
                <tbody>
                  ${catRows.map((r) => `
                    <tr>
                      <td><strong>${escapeHtml(r.name)}</strong></td>
                      <td class="num text-expense">${formatIDR(r.amount)}</td>
                      <td class="num">${tot > 0 ? ((r.amount / tot) * 100).toFixed(1) : '0.0'}%</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table></div>`
          }
        </div>
      `;
    } else if (rf.tab === 'account_history') {
      tabContentHtml = `
        <div class="stack-md">
          <h3 class="card-title">Riwayat Saldo Akun: ${escapeHtml(accountName(targetAccountId))}</h3>
          ${accountLedger.length === 0
            ? '<div class="empty-state">Belum ada mutasi saldo untuk akun dan rentang ini.</div>'
            : `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Tanggal</th><th>Jenis</th><th>Keterangan</th><th class="num">Mutasi</th><th class="num">Saldo Setelah</th></tr></thead>
                <tbody>
                  ${accountLedger.map((item) => `
                    <tr>
                      <td>${formatDateID(item.tx.date)}</td>
                      <td><span class="badge badge-neutral">${escapeHtml(TX_TYPE_LABELS[item.tx.type])}</span></td>
                      <td>${escapeHtml(item.tx.categoryId ? categoryName(item.tx.categoryId) : (item.tx.note || '-'))}${item.tx.note && item.tx.categoryId ? ` (${escapeHtml(item.tx.note)})` : ''}</td>
                      <td class="num ${item.delta >= 0 ? 'text-income' : 'text-expense'}">${item.delta >= 0 ? '+' : ''}${formatIDR(item.delta)}</td>
                      <td class="num"><strong>${formatIDR(item.balanceAfter)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table></div>`
          }
        </div>
      `;
    } else if (rf.tab === 'transfers') {
      tabContentHtml = `
        <div class="stack-md">
          <h3 class="card-title">Laporan Transfer Antar Akun</h3>
          ${transferRows.length === 0
            ? '<div class="empty-state">Belum ada transfer pada filter ini.</div>'
            : `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Tanggal</th><th>Akun Asal</th><th>Akun Tujuan</th><th>Catatan</th><th class="num">Jumlah</th></tr></thead>
                <tbody>
                  ${transferRows.map((tx) => `
                    <tr>
                      <td>${formatDateID(tx.date)}</td>
                      <td>${escapeHtml(accountName(tx.accountId))}</td>
                      <td>${escapeHtml(accountName(tx.targetAccountId))}</td>
                      <td>${escapeHtml(tx.note || '-')}</td>
                      <td class="num text-transfer"><strong>${formatIDR(tx.amount)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table></div>`
          }
        </div>
      `;
    } else if (rf.tab === 'allocations') {
      tabContentHtml = `
        <div class="stack-md">
          <h3 class="card-title">Laporan Penggunaan Alokasi Dana</h3>
          ${allocRows.length === 0
            ? '<div class="empty-state">Belum ada alokasi dana untuk filter ini.</div>'
            : `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Alokasi</th><th>Periode</th><th class="num">Dana</th><th class="num">Terpakai</th><th class="num">Sisa</th></tr></thead>
                <tbody>
                  ${allocRows.map(({ alloc, usage }) => `
                    <tr>
                      <td><strong>${escapeHtml(alloc.name)}</strong></td>
                      <td>${escapeHtml(formatPeriodLabel(alloc.periodKey))}</td>
                      <td class="num">${formatIDR(usage.allocated)}</td>
                      <td class="num text-expense">${formatIDR(usage.spent)}</td>
                      <td class="num ${usage.remaining < 0 ? 'text-expense' : 'text-income'}"><strong>${formatIDR(usage.remaining)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table></div>`
          }
        </div>
      `;
    } else if (rf.tab === 'budgets') {
      tabContentHtml = `
        <div class="stack-md">
          <h3 class="card-title">Perbandingan Budget dan Realisasi – ${escapeHtml(formatPeriodLabel(state.selectedPeriod))}</h3>
          ${budgetRows.length === 0
            ? '<div class="empty-state">Belum ada budget pada periode terpilih.</div>'
            : `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Kategori</th><th class="num">Budget</th><th class="num">Realisasi</th><th class="num">Sisa</th><th class="num">Pemakaian</th><th>Status</th></tr></thead>
                <tbody>
                  ${budgetRows.map(({ name, usage }) => `
                    <tr>
                      <td><strong>${escapeHtml(name)}</strong></td>
                      <td class="num">${formatIDR(usage.limit)}</td>
                      <td class="num text-expense">${formatIDR(usage.spent)}</td>
                      <td class="num ${usage.remaining < 0 ? 'text-expense' : 'text-income'}">${formatIDR(usage.remaining)}</td>
                      <td class="num">${usage.pct.toFixed(1)}%</td>
                      <td><span class="badge ${usage.status.badgeClass}">${escapeHtml(usage.status.label)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table></div>`
          }
        </div>
      `;
    }

    container.innerHTML = `
      <div class="stack-lg">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Filter Laporan & Ekspor</h2>
              <p class="card-subtitle">Data yang diekspor ke CSV dan Excel otomatis mengikuti filter yang aktif.</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-secondary" id="repExportCsvBtn">Export CSV</button>
              <button type="button" class="btn btn-sm btn-primary" id="repExportXlsxBtn">Export Excel (.xlsx)</button>
            </div>
          </div>

          <div class="filter-bar">
            <div class="form-group">
              <label class="form-label" for="rScope">Periode / Tanggal</label>
              <select id="rScope" class="form-control">
                <option value="period" ${rf.scope === 'period' ? 'selected' : ''}>Periode (${escapeHtml(formatPeriodLabel(state.selectedPeriod))})</option>
                <option value="custom" ${rf.scope === 'custom' ? 'selected' : ''}>Rentang Tanggal Khusus</option>
                <option value="all" ${rf.scope === 'all' ? 'selected' : ''}>Semua Periode</option>
              </select>
            </div>
            <div class="form-group ${rf.scope === 'custom' ? '' : 'hidden'}">
              <label class="form-label" for="rStart">Tanggal Mulai</label>
              <input type="date" id="rStart" class="form-control" value="${escapeHtml(rf.startDate)}">
            </div>
            <div class="form-group ${rf.scope === 'custom' ? '' : 'hidden'}">
              <label class="form-label" for="rEnd">Tanggal Akhir</label>
              <input type="date" id="rEnd" class="form-control" value="${escapeHtml(rf.endDate)}">
            </div>
            <div class="form-group">
              <label class="form-label" for="rAccount">Akun</label>
              <select id="rAccount" class="form-control">
                <option value="ALL">Semua Akun</option>
                ${state.accounts.map((a) => `<option value="${a.id}" ${String(rf.accountId) === String(a.id) ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="rCategory">Kategori</label>
              <select id="rCategory" class="form-control">
                <option value="ALL">Semua Kategori</option>
                ${state.categories.map((c) => `<option value="${c.id}" ${String(rf.categoryId) === String(c.id) ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="rType">Jenis Transaksi</label>
              <select id="rType" class="form-control">
                <option value="ALL" ${rf.type === 'ALL' ? 'selected' : ''}>Semua Jenis</option>
                <option value="INCOME" ${rf.type === 'INCOME' ? 'selected' : ''}>Pemasukan</option>
                <option value="EXPENSE" ${rf.type === 'EXPENSE' ? 'selected' : ''}>Pengeluaran</option>
                <option value="TRANSFER" ${rf.type === 'TRANSFER' ? 'selected' : ''}>Transfer</option>
                <option value="OPENING_BALANCE" ${rf.type === 'OPENING_BALANCE' ? 'selected' : ''}>Saldo Awal</option>
              </select>
            </div>
          </div>
        </div>

        <div class="grid-3">
          <div class="kpi-card">
            <div class="kpi-label">Total Pemasukan</div>
            <div class="kpi-value text-income">${formatIDR(totals.totalIncome)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Pengeluaran</div>
            <div class="kpi-value text-expense">${formatIDR(totals.totalExpense)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Selisih</div>
            <div class="kpi-value ${totals.netDifference >= 0 ? 'text-income' : 'text-expense'}">${formatIDR(totals.netDifference)}</div>
          </div>
        </div>

        <div class="sub-tabs" role="tablist">
          <button type="button" class="sub-tab ${rf.tab === 'summary' ? 'active' : ''}" data-tab="summary">Pemasukan & Pengeluaran</button>
          <button type="button" class="sub-tab ${rf.tab === 'category' ? 'active' : ''}" data-tab="category">Per Kategori</button>
          <button type="button" class="sub-tab ${rf.tab === 'account_history' ? 'active' : ''}" data-tab="account_history">Riwayat Saldo Akun</button>
          <button type="button" class="sub-tab ${rf.tab === 'transfers' ? 'active' : ''}" data-tab="transfers">Transfer Antar Akun</button>
          <button type="button" class="sub-tab ${rf.tab === 'allocations' ? 'active' : ''}" data-tab="allocations">Penggunaan Alokasi</button>
          <button type="button" class="sub-tab ${rf.tab === 'budgets' ? 'active' : ''}" data-tab="budgets">Budget vs Realisasi</button>
        </div>

        <div class="card">
          ${tabContentHtml}
        </div>
      </div>
    `;

    const rerender = () => renderReportsView(container);
    container.querySelectorAll('.sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => { rf.tab = btn.dataset.tab; rerender(); });
    });
    container.querySelector('#rScope').addEventListener('change', (e) => {
      rf.scope = e.target.value;
      if (rf.scope === 'custom' && !rf.startDate) {
        const b = getPeriodBounds(state.selectedPeriod);
        rf.startDate = b.startDate;
        rf.endDate = b.endDate;
      }
      rerender();
    });
    container.querySelector('#rStart').addEventListener('change', (e) => { rf.startDate = e.target.value; rerender(); });
    container.querySelector('#rEnd').addEventListener('change', (e) => { rf.endDate = e.target.value; rerender(); });
    container.querySelector('#rAccount').addEventListener('change', (e) => { rf.accountId = e.target.value; rerender(); });
    container.querySelector('#rCategory').addEventListener('change', (e) => { rf.categoryId = e.target.value; rerender(); });
    container.querySelector('#rType').addEventListener('change', (e) => { rf.type = e.target.value; rerender(); });

    container.querySelector('#repExportCsvBtn').addEventListener('click', () => {
      const exp = buildReportExportData();
      const csv = buildCSVString(exp.headers, exp.rows);
      triggerBlobDownload(`${exp.filenameBase}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      showToast('Laporan CSV berhasil diekspor.');
    });

    container.querySelector('#repExportXlsxBtn').addEventListener('click', () => {
      const exp = buildReportExportData();
      const bytes = buildXLSXUint8([{ name: exp.sheetName, headers: exp.headers, rows: exp.rows }]);
      triggerBlobDownload(`${exp.filenameBase}.xlsx`, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      showToast('Laporan Excel (.xlsx) berhasil diekspor.');
    });
  }

  // --- DATA: EXPORT, IMPORT CSV, BACKUP & RESTORE JSON ---
  async function createAndDownloadJSONBackup(prefix = 'ruanguang-backup') {
    const snapshot = {
      app: 'RuangUang',
      schemaVersion: SyncArchitecture.schemaVersion,
      appVersion: APP_VERSION,
      exportedAt: nowISO(),
      data: {
        accounts: await DB.getAll('accounts'),
        categories: await DB.getAll('categories'),
        transactions: await DB.getAll('transactions'),
        allocations: await DB.getAll('allocations'),
        budgets: await DB.getAll('budgets'),
        schedules: await DB.getAll('schedules'),
        settings: await DB.getAll('settings')
      }
    };
    const stamp = nowISO().replace(/[:T]/g, '-').slice(0, 19);
    const filename = `${prefix}-${stamp}.json`;
    triggerBlobDownload(filename, new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
    await DB.setSetting('lastBackupAt', snapshot.exportedAt);
    state.lastBackupAt = snapshot.exportedAt;
    return snapshot;
  }

  function validateBackupSnapshot(parsed) {
    if (!parsed || typeof parsed !== 'object') return 'File JSON tidak valid.';
    if (parsed.app !== 'RuangUang') return 'File bukan cadangan resmi RuangUang.';
    if (!parsed.data || typeof parsed.data !== 'object') return 'Struktur data cadangan tidak lengkap.';
    const requiredArrays = ['accounts', 'categories', 'transactions', 'allocations', 'budgets', 'schedules'];
    for (const key of requiredArrays) {
      if (!Array.isArray(parsed.data[key])) {
        return `Bagian "${key}" pada file cadangan tidak valid.`;
      }
    }
    return null;
  }

  function autoDetectCsvMapping(headers) {
    const findIdx = (patterns) => headers.findIndex((h) => patterns.some((p) => h.toLowerCase().includes(p)));
    return {
      date: Math.max(0, findIdx(['tanggal', 'date', 'tgl'])),
      type: findIdx(['jenis', 'type', 'tipe']),
      account: findIdx(['akun', 'account', 'rekening', 'sumber']),
      targetAccount: findIdx(['tujuan', 'target']),
      category: findIdx(['kategori', 'category']),
      amount: findIdx(['jumlah', 'nominal', 'amount', 'nilai']),
      note: findIdx(['catatan', 'keterangan', 'note', 'deskripsi'])
    };
  }

  function normalizeCsvTxType(raw) {
    const s = (raw || '').trim().toLowerCase();
    if (!s) return TX_TYPES.EXPENSE;
    if (['income', 'pemasukan', 'masuk', 'kredit'].includes(s)) return TX_TYPES.INCOME;
    if (['expense', 'pengeluaran', 'keluar', 'debit', 'belanja'].includes(s)) return TX_TYPES.EXPENSE;
    if (['transfer', 'pindah', 'mutasi'].includes(s)) return TX_TYPES.TRANSFER;
    if (['opening_balance', 'saldo awal', 'saldo_awal', 'opening'].includes(s)) return TX_TYPES.OPENING_BALANCE;
    return null;
  }

  function buildCsvPreview(rows, mapping) {
    const validItems = [];
    const invalidItems = [];
    const duplicateItems = [];

    const existingSignatures = new Set(
      state.transactions.map((t) => `${t.date}|${t.type}|${t.amount}|${t.accountId}|${(t.note || '').trim().toLowerCase()}`)
    );
    const seenInFile = new Set();

    rows.forEach((row, idx) => {
      const rowNum = idx + 2; // 1-based + header
      const rawDate = mapping.date >= 0 ? (row[mapping.date] || '') : '';
      const rawType = mapping.type >= 0 ? (row[mapping.type] || '') : 'Pengeluaran';
      const rawAcc = mapping.account >= 0 ? (row[mapping.account] || '') : '';
      const rawTarget = mapping.targetAccount >= 0 ? (row[mapping.targetAccount] || '') : '';
      const rawCat = mapping.category >= 0 ? (row[mapping.category] || '') : '';
      const rawAmt = mapping.amount >= 0 ? (row[mapping.amount] || '') : '';
      const rawNote = mapping.note >= 0 ? (row[mapping.note] || '') : '';

      const isoDate = parseFlexibleDateToISO(rawDate);
      const txType = normalizeCsvTxType(rawType);
      const amount = parseWholeRupiah(rawAmt);
      const acc = state.accounts.find((a) => a.name.toLowerCase() === rawAcc.trim().toLowerCase());

      const reasons = [];
      if (!isoDate) reasons.push(`Tanggal tidak valid ("${rawDate}")`);
      if (!txType) reasons.push(`Jenis tidak dikenal ("${rawType}")`);
      if (!amount) reasons.push(`Nominal tidak valid ("${rawAmt}")`);
      if (!acc) reasons.push(`Akun tidak ditemukan ("${rawAcc}")`);

      let targetAcc = null;
      if (txType === TX_TYPES.TRANSFER) {
        targetAcc = state.accounts.find((a) => a.name.toLowerCase() === rawTarget.trim().toLowerCase());
        if (!targetAcc) reasons.push(`Akun tujuan tidak ditemukan ("${rawTarget}")`);
        else if (acc && targetAcc.id === acc.id) reasons.push('Akun asal & tujuan sama');
      }

      let cat = null;
      if (txType === TX_TYPES.INCOME || txType === TX_TYPES.EXPENSE) {
        cat = state.categories.find((c) => c.type === txType && c.name.toLowerCase() === rawCat.trim().toLowerCase());
        if (!cat) reasons.push(`Kategori ${TX_TYPE_LABELS[txType]} tidak ditemukan ("${rawCat}")`);
      }

      if (reasons.length > 0) {
        invalidItems.push({ rowNum, rawDate, rawType, rawAcc, rawAmt, reasons });
        return;
      }

      const payload = {
        type: txType,
        date: isoDate,
        amount,
        accountId: acc.id,
        targetAccountId: targetAcc ? targetAcc.id : null,
        categoryId: cat ? cat.id : null,
        allocationId: null,
        note: rawNote.trim()
      };

      const sig = `${payload.date}|${payload.type}|${payload.amount}|${payload.accountId}|${payload.note.toLowerCase()}`;
      if (existingSignatures.has(sig) || seenInFile.has(sig)) {
        duplicateItems.push({ rowNum, payload });
      } else {
        seenInFile.add(sig);
        validItems.push({ rowNum, payload });
      }
    });

    return { validItems, invalidItems, duplicateItems };
  }

  function renderDataView(container) {
    const ci = state.csvImport;
    const backupLabel = state.lastBackupAt ? formatDateID(state.lastBackupAt.slice(0, 10)) : 'Belum pernah';

    let csvStepHtml = '';
    if (ci.headers.length > 0 && ci.mapping) {
      const colOpts = (selectedIdx, allowNone = false) => {
        const noneOpt = allowNone ? `<option value="-1" ${selectedIdx === -1 ? 'selected' : ''}>-- Tidak Ada --</option>` : '';
        return noneOpt + ci.headers.map((h, i) => `<option value="${i}" ${selectedIdx === i ? 'selected' : ''}>${escapeHtml(h)}</option>`).join('');
      };

      const previewHtml = ci.preview
        ? `
          <div class="stack-md" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border);">
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <span class="badge badge-income">Siap Diimpor: ${ci.preview.validItems.length}</span>
              <span class="badge badge-warn">Duplikat Dilewati: ${ci.preview.duplicateItems.length}</span>
              <span class="badge badge-danger">Baris Tidak Valid: ${ci.preview.invalidItems.length}</span>
            </div>

            ${ci.preview.invalidItems.length > 0
              ? `<div class="alert-box alert-danger">
                  <strong>Baris tidak valid (tidak akan diimpor):</strong>
                  <ul style="margin:6px 0 0 18px;padding:0;">
                    ${ci.preview.invalidItems.slice(0, 8).map((inv) => `<li>Baris ${inv.rowNum}: ${escapeHtml(inv.reasons.join(', '))}</li>`).join('')}
                  </ul>
                </div>`
              : ''
            }

            ${ci.preview.validItems.length > 0
              ? `<div class="table-wrap"><table class="data-table">
                  <thead><tr><th>Baris</th><th>Tanggal</th><th>Jenis</th><th>Akun</th><th>Kategori</th><th class="num">Jumlah</th><th>Catatan</th></tr></thead>
                  <tbody>
                    ${ci.preview.validItems.slice(0, 10).map(({ rowNum, payload }) => `
                      <tr>
                        <td>${rowNum}</td>
                        <td>${formatDateID(payload.date)}</td>
                        <td>${escapeHtml(TX_TYPE_LABELS[payload.type])}</td>
                        <td>${escapeHtml(accountName(payload.accountId))}${payload.targetAccountId ? ` → ${escapeHtml(accountName(payload.targetAccountId))}` : ''}</td>
                        <td>${payload.categoryId ? escapeHtml(categoryName(payload.categoryId)) : '-'}</td>
                        <td class="num">${formatIDR(payload.amount)}</td>
                        <td>${escapeHtml(payload.note || '-')}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table></div>`
              : ''
            }

            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" id="confirmCsvImportBtn" ${ci.preview.validItems.length === 0 ? 'disabled' : ''}>
                Simpan ${ci.preview.validItems.length} Transaksi Valid
              </button>
              <button type="button" class="btn btn-ghost" id="cancelCsvImportBtn">Batal Import</button>
            </div>
          </div>
        `
        : '';

      csvStepHtml = `
        <div class="stack-md" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border);">
          <h3 class="card-title">Pemetaan Kolom CSV (${ci.rows.length} baris ditemukan)</h3>
          <div class="filter-bar">
            <div class="form-group"><label class="form-label">Kolom Tanggal</label><select class="form-control js-csv-map" data-field="date">${colOpts(ci.mapping.date)}</select></div>
            <div class="form-group"><label class="form-label">Kolom Jenis</label><select class="form-control js-csv-map" data-field="type">${colOpts(ci.mapping.type, true)}</select></div>
            <div class="form-group"><label class="form-label">Kolom Akun</label><select class="form-control js-csv-map" data-field="account">${colOpts(ci.mapping.account)}</select></div>
            <div class="form-group"><label class="form-label">Kolom Akun Tujuan (Transfer)</label><select class="form-control js-csv-map" data-field="targetAccount">${colOpts(ci.mapping.targetAccount, true)}</select></div>
            <div class="form-group"><label class="form-label">Kolom Kategori</label><select class="form-control js-csv-map" data-field="category">${colOpts(ci.mapping.category, true)}</select></div>
            <div class="form-group"><label class="form-label">Kolom Jumlah</label><select class="form-control js-csv-map" data-field="amount">${colOpts(ci.mapping.amount)}</select></div>
            <div class="form-group"><label class="form-label">Kolom Catatan</label><select class="form-control js-csv-map" data-field="note">${colOpts(ci.mapping.note, true)}</select></div>
          </div>
          <div>
            <button type="button" class="btn btn-secondary" id="previewCsvBtn">Pratinjau & Cek Duplikat</button>
          </div>
          ${previewHtml}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="stack-lg">
        <div class="grid-2">
          <!-- Export & Backup -->
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Export & Backup Data</h2>
                <p class="card-subtitle">Backup terakhir: <strong>${backupLabel}</strong> • Total transaksi: <strong>${state.transactions.length}</strong></p>
              </div>
            </div>
            <div class="stack-sm">
              <button type="button" class="btn btn-primary" id="exportAllCsvBtn">Export Semua Transaksi ke CSV</button>
              <button type="button" class="btn btn-secondary" id="exportPeriodCsvBtn">Export Transaksi Periode (${escapeHtml(formatPeriodLabel(state.selectedPeriod))}) ke CSV</button>
              <button type="button" class="btn btn-outline" id="backupJsonBtn">Backup Seluruh Database ke JSON</button>
            </div>
          </div>

          <!-- Restore JSON -->
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Restore Database dari JSON</h2>
                <p class="card-subtitle">Pulihkan seluruh akun, kategori, transaksi, alokasi, budget, dan jadwal.</p>
              </div>
            </div>
            <div class="alert-box alert-warn" style="margin-bottom:12px;">
              Restore akan mengganti data saat ini setelah Anda mengonfirmasi. Anda juga dapat mengunduh backup otomatis sebelum restore dijalankan.
            </div>
            <div class="form-group">
              <label class="form-label" for="restoreJsonInput">Pilih File Backup (.json)</label>
              <input type="file" id="restoreJsonInput" accept=".json,application/json" class="form-control">
            </div>
          </div>
        </div>

        <!-- Import CSV -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Import Transaksi dari CSV</h2>
              <p class="card-subtitle">Mendukung pemisah koma (,) atau titik koma (;), format tanggal DD/MM/YYYY atau YYYY-MM-DD, dengan deteksi duplikat otomatis.</p>
            </div>
            <button type="button" class="btn btn-sm btn-outline" id="downloadCsvTemplateBtn">Unduh Contoh CSV</button>
          </div>
          <div class="form-group" style="max-width:460px;">
            <label class="form-label" for="importCsvInput">Pilih File CSV (.csv)</label>
            <input type="file" id="importCsvInput" accept=".csv,text/csv" class="form-control">
          </div>
          ${csvStepHtml}
        </div>
      </div>
    `;

    container.querySelector('#exportAllCsvBtn').addEventListener('click', () => {
      const headers = ['Tanggal', 'Jenis', 'Akun', 'Akun Tujuan', 'Kategori', 'Alokasi', 'Jumlah', 'Catatan'];
      const rows = state.transactions.map((tx) => [
        formatDateID(tx.date),
        TX_TYPE_LABELS[tx.type],
        accountName(tx.accountId),
        tx.type === TX_TYPES.TRANSFER ? accountName(tx.targetAccountId) : '',
        tx.categoryId ? categoryName(tx.categoryId) : '',
        tx.allocationId ? allocationName(tx.allocationId) : '',
        tx.amount,
        tx.note || ''
      ]);
      triggerBlobDownload('ruanguang-semua-transaksi.csv', new Blob([buildCSVString(headers, rows)], { type: 'text/csv;charset=utf-8' }));
      showToast('Semua transaksi berhasil diekspor ke CSV.');
    });

    container.querySelector('#exportPeriodCsvBtn').addEventListener('click', () => {
      const txs = getTransactionsInPeriod(state.transactions, state.selectedPeriod);
      const headers = ['Tanggal', 'Jenis', 'Akun', 'Akun Tujuan', 'Kategori', 'Alokasi', 'Jumlah', 'Catatan'];
      const rows = txs.map((tx) => [
        formatDateID(tx.date),
        TX_TYPE_LABELS[tx.type],
        accountName(tx.accountId),
        tx.type === TX_TYPES.TRANSFER ? accountName(tx.targetAccountId) : '',
        tx.categoryId ? categoryName(tx.categoryId) : '',
        tx.allocationId ? allocationName(tx.allocationId) : '',
        tx.amount,
        tx.note || ''
      ]);
      triggerBlobDownload(`ruanguang-transaksi-${state.selectedPeriod}.csv`, new Blob([buildCSVString(headers, rows)], { type: 'text/csv;charset=utf-8' }));
      showToast(`Transaksi periode ${formatPeriodLabel(state.selectedPeriod)} diekspor.`);
    });

    container.querySelector('#backupJsonBtn').addEventListener('click', async () => {
      try {
        await createAndDownloadJSONBackup();
        renderDataView(container);
        showToast('Backup JSON berhasil dibuat dan diunduh.');
      } catch (err) {
        showToast(err.message || 'Gagal membuat backup JSON.', 'error');
      }
    });

    container.querySelector('#downloadCsvTemplateBtn').addEventListener('click', () => {
      const headers = ['Tanggal', 'Jenis', 'Akun', 'Akun Tujuan', 'Kategori', 'Jumlah', 'Catatan'];
      const rows = [
        [formatDateID(getTodayISO()), 'Pemasukan', 'Bank Mandiri', '', 'Gaji', '5000000', 'Gaji bulanan'],
        [formatDateID(getTodayISO()), 'Pengeluaran', 'DANA', '', 'Makanan & Minuman', '45000', 'Makan siang'],
        [formatDateID(getTodayISO()), 'Transfer', 'Bank Mandiri', 'DANA', '', '500000', 'Top up DANA']
      ];
      triggerBlobDownload('contoh-import-ruanguang.csv', new Blob([buildCSVString(headers, rows)], { type: 'text/csv;charset=utf-8' }));
    });

    container.querySelector('#restoreJsonInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const errMsg = validateBackupSnapshot(parsed);
        if (errMsg) {
          showToast(errMsg, 'error');
          e.target.value = '';
          return;
        }
        const summaryHtml = `
          <div>File: <strong>${escapeHtml(file.name)}</strong></div>
          <div>Akun: ${parsed.data.accounts.length} • Kategori: ${parsed.data.categories.length} • Transaksi: ${parsed.data.transactions.length}</div>
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px;cursor:pointer;">
            <input type="checkbox" id="autoBackupBeforeRestore" checked>
            <span>Unduh backup data saat ini terlebih dahulu (disarankan)</span>
          </label>
        `;
        const ok = await showConfirm({
          title: 'Konfirmasi Restore Database',
          message: 'Restore akan mengganti seluruh data RuangUang di browser ini dengan isi file cadangan. Lanjutkan?',
          okLabel: 'Ya, Pulihkan Data',
          okClass: 'btn-danger',
          extraHtml: summaryHtml
        });
        if (!ok) {
          e.target.value = '';
          return;
        }
        const autoBackup = document.getElementById('autoBackupBeforeRestore');
        if (autoBackup && autoBackup.checked) {
          await createAndDownloadJSONBackup('ruanguang-pra-restore');
        }
        await DB.restoreFullSnapshot(parsed);
        await reloadStateFromDB();
        renderPeriodSelector();
        renderCurrentView();
        showToast('Database berhasil dipulihkan dari file backup JSON.');
      } catch (err) {
        showToast('File JSON tidak dapat dibaca atau rusak.', 'error');
        e.target.value = '';
      }
    });

    container.querySelector('#importCsvInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseCSVText(text);
        if (parsed.rows.length < 2) {
          showToast('File CSV harus memiliki baris header dan minimal 1 baris data.', 'error');
          return;
        }
        ci.headers = parsed.rows[0];
        ci.rows = parsed.rows.slice(1);
        ci.mapping = autoDetectCsvMapping(ci.headers);
        ci.preview = buildCsvPreview(ci.rows, ci.mapping);
        renderDataView(container);
      } catch (err) {
        showToast('Gagal membaca file CSV.', 'error');
      }
    });

    container.querySelectorAll('.js-csv-map').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        ci.mapping[e.target.dataset.field] = Number(e.target.value);
      });
    });

    const previewBtn = container.querySelector('#previewCsvBtn');
    if (previewBtn) {
      previewBtn.addEventListener('click', () => {
        ci.preview = buildCsvPreview(ci.rows, ci.mapping);
        renderDataView(container);
      });
    }

    const cancelCsvBtn = container.querySelector('#cancelCsvImportBtn');
    if (cancelCsvBtn) {
      cancelCsvBtn.addEventListener('click', () => {
        state.csvImport = { headers: [], rows: [], mapping: null, preview: null };
        renderDataView(container);
      });
    }

    const confirmCsvBtn = container.querySelector('#confirmCsvImportBtn');
    if (confirmCsvBtn) {
      confirmCsvBtn.addEventListener('click', async () => {
        if (!ci.preview || ci.preview.validItems.length === 0) return;
        const ok = await showConfirm({
          title: 'Konfirmasi Import CSV',
          message: `Simpan ${ci.preview.validItems.length} transaksi valid ke database lokal? (${ci.preview.duplicateItems.length} duplikat dan ${ci.preview.invalidItems.length} baris tidak valid akan dilewati).`,
          okLabel: 'Import Sekarang',
          okClass: 'btn-primary'
        });
        if (!ok) return;
        try {
          for (const item of ci.preview.validItems) {
            await DB.add('transactions', item.payload);
          }
          state.csvImport = { headers: [], rows: [], mapping: null, preview: null };
          await reloadStateFromDB();
          renderPeriodSelector();
          renderCurrentView();
          showToast('Import CSV selesai dan transaksi tersimpan.');
        } catch (err) {
          showToast(err.message || 'Gagal menyimpan hasil import CSV.', 'error');
        }
      });
    }
  }

  // --- AKUN (ACCOUNTS) VIEW ---
  function openAccountModal(editingAcc = null) {
    const html = `
      <form id="accForm" novalidate>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label" for="accNameInput">Nama Akun</label>
            <input type="text" id="accNameInput" class="form-control" placeholder="Contoh: Bank BSI" value="${editingAcc ? escapeHtml(editingAcc.name) : ''}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="accTypeSelect">Jenis Akun</label>
            <select id="accTypeSelect" class="form-control">
              ${ACCOUNT_TYPES.map((t) => `<option value="${t}" ${editingAcc && editingAcc.type === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="accStatusSelect">Status</label>
            <select id="accStatusSelect" class="form-control">
              <option value="1" ${!editingAcc || editingAcc.isActive ? 'selected' : ''}>Aktif</option>
              <option value="0" ${editingAcc && !editingAcc.isActive ? 'selected' : ''}>Nonaktif</option>
            </select>
          </div>
        </div>
        <div id="accFormError" class="form-error hidden" style="margin-top:12px;"></div>
        <div class="modal-actions">
          <button type="button" id="accCancelBtn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="accSubmitBtn" class="btn btn-primary">${editingAcc ? 'Simpan Perubahan' : 'Tambah Akun'}</button>
        </div>
      </form>
    `;
    openModal(editingAcc ? 'Edit Akun' : 'Tambah Akun Baru', html, (root) => {
      root.querySelector('#accCancelBtn').addEventListener('click', closeModal);
      const errBox = root.querySelector('#accFormError');
      const submitBtn = root.querySelector('#accSubmitBtn');

      root.querySelector('#accForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (state.isSubmitting) return;
        errBox.classList.add('hidden');
        const name = root.querySelector('#accNameInput').value.trim();
        const type = root.querySelector('#accTypeSelect').value;
        const isActive = root.querySelector('#accStatusSelect').value === '1';

        if (!name) {
          errBox.textContent = 'Nama akun wajib diisi.';
          errBox.classList.remove('hidden');
          return;
        }
        const dup = state.accounts.find((a) => a.name.toLowerCase() === name.toLowerCase() && (!editingAcc || a.id !== editingAcc.id));
        if (dup) {
          errBox.textContent = `Akun dengan nama "${name}" sudah ada.`;
          errBox.classList.remove('hidden');
          return;
        }

        state.isSubmitting = true;
        submitBtn.disabled = true;
        try {
          if (editingAcc) {
            await DB.put('accounts', { ...editingAcc, name, type, isActive, id: editingAcc.id });
          } else {
            await DB.add('accounts', { name, type, isActive, note: '' });
          }
          await reloadStateFromDB();
          closeModal();
          renderCurrentView();
          showToast(editingAcc ? 'Akun diperbarui.' : 'Akun baru ditambahkan.');
        } catch (err) {
          errBox.textContent = err.message || 'Gagal menyimpan akun.';
          errBox.classList.remove('hidden');
          state.isSubmitting = false;
          submitBtn.disabled = false;
        }
      });
    });
  }

  function renderAccountsView(container) {
    const bounds = getPeriodBounds(state.selectedPeriod);
    const periodBalances = computeAllAccountBalances(state.accounts, state.transactions, bounds.endDate);
    const overallBalances = computeAllAccountBalances(state.accounts, state.transactions, null);
    let totalOverall = 0;
    overallBalances.forEach((v) => { totalOverall += v; });

    container.innerHTML = `
      <div class="stack-lg">
        <div class="grid-2">
          <div class="kpi-card kpi-card-highlight">
            <div class="kpi-label">Total Saldo Seluruh Akun (Semua Waktu)</div>
            <div class="kpi-value">${formatIDR(totalOverall)}</div>
            <div class="kpi-meta">${state.accounts.filter((a) => a.isActive).length} akun aktif</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Atur Saldo Awal Akun</div>
            <div class="kpi-meta" style="margin-top:8px;">Untuk memasukkan saldo awal saat pertama memakai aplikasi, gunakan jenis transaksi <strong>Saldo Awal</strong> agar tidak terhitung sebagai pemasukan.</div>
            <button type="button" class="btn btn-sm btn-secondary" id="accOpeningBalBtn" style="margin-top:10px;">+ Input Saldo Awal</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Daftar Akun</h2>
              <p class="card-subtitle">Akun yang sudah memiliki histori transaksi tidak dapat dihapus agar riwayat tetap utuh (nonaktifkan jika tidak dipakai lagi).</p>
            </div>
            <button type="button" class="btn btn-primary" id="addAccBtn">+ Tambah Akun</button>
          </div>

          <div class="list-cards">
            ${state.accounts.map((acc) => {
              const balPeriod = periodBalances.get(acc.id) || 0;
              const balAll = overallBalances.get(acc.id) || 0;
              return `
                <div class="item-row">
                  <div class="item-row-main">
                    <div class="item-row-title">
                      <span>${escapeHtml(acc.name)}</span>
                      <span class="badge badge-neutral">${escapeHtml(acc.type)}</span>
                      <span class="badge ${acc.isActive ? 'badge-income' : 'badge-warn'}">${acc.isActive ? 'Aktif' : 'Nonaktif'}</span>
                    </div>
                    <div class="item-row-meta">
                      Saldo s/d akhir ${escapeHtml(formatPeriodLabel(state.selectedPeriod))}: <strong>${formatIDR(balPeriod)}</strong>
                    </div>
                  </div>
                  <div class="item-row-right">
                    <div class="item-amount ${balAll < 0 ? 'text-expense' : ''}">${formatIDR(balAll)}</div>
                    <div class="row-actions">
                      <button type="button" class="btn btn-sm btn-secondary js-edit-acc" data-id="${acc.id}">Edit</button>
                      <button type="button" class="btn btn-sm btn-ghost text-expense js-del-acc" data-id="${acc.id}">Hapus</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    container.querySelector('#addAccBtn').addEventListener('click', () => openAccountModal());
    container.querySelector('#accOpeningBalBtn').addEventListener('click', () => openTransactionModal({ defaultType: TX_TYPES.OPENING_BALANCE }));
    container.querySelectorAll('.js-edit-acc').forEach((btn) => {
      btn.addEventListener('click', () => {
        const acc = getAccountById(Number(btn.dataset.id));
        if (acc) openAccountModal(acc);
      });
    });
    container.querySelectorAll('.js-del-acc').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const acc = getAccountById(id);
        if (!acc) return;
        const usedCount = state.transactions.filter((t) => t.accountId === id || t.targetAccountId === id).length;
        if (usedCount > 0) {
          showToast(`Akun "${acc.name}" tidak dapat dihapus karena masih digunakan di ${usedCount} transaksi. Ubah status menjadi Nonaktif jika sudah tidak digunakan.`, 'error');
          return;
        }
        const ok = await showConfirm({
          title: 'Hapus Akun?',
          message: `Yakin ingin menghapus akun "${acc.name}"?`,
          okLabel: 'Hapus Akun',
          okClass: 'btn-danger'
        });
        if (!ok) return;
        await DB.remove('accounts', id);
        await reloadStateFromDB();
        renderCurrentView();
        showToast('Akun berhasil dihapus.');
      });
    });
  }

  // --- KATEGORI (CATEGORIES) VIEW ---
  function openCategoryModal(editingCat = null) {
    const html = `
      <form id="catForm" novalidate>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label" for="catNameInput">Nama Kategori</label>
            <input type="text" id="catNameInput" class="form-control" placeholder="Contoh: Investasi" value="${editingCat ? escapeHtml(editingCat.name) : ''}" required>
          </div>
          <div class="form-group full">
            <label class="form-label" for="catTypeSelect">Jenis Kategori</label>
            <select id="catTypeSelect" class="form-control" ${editingCat ? 'disabled' : ''}>
              <option value="EXPENSE" ${!editingCat || editingCat.type === TX_TYPES.EXPENSE ? 'selected' : ''}>Pengeluaran</option>
              <option value="INCOME" ${editingCat && editingCat.type === TX_TYPES.INCOME ? 'selected' : ''}>Pemasukan</option>
            </select>
            ${editingCat ? '<span class="form-hint">Jenis kategori tidak dapat diubah setelah dibuat agar transaksi lama tetap konsisten.</span>' : ''}
          </div>
        </div>
        <div id="catFormError" class="form-error hidden" style="margin-top:12px;"></div>
        <div class="modal-actions">
          <button type="button" id="catCancelBtn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="catSubmitBtn" class="btn btn-primary">${editingCat ? 'Simpan Perubahan' : 'Tambah Kategori'}</button>
        </div>
      </form>
    `;
    openModal(editingCat ? 'Edit Kategori' : 'Tambah Kategori Baru', html, (root) => {
      root.querySelector('#catCancelBtn').addEventListener('click', closeModal);
      const errBox = root.querySelector('#catFormError');
      const submitBtn = root.querySelector('#catSubmitBtn');

      root.querySelector('#catForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (state.isSubmitting) return;
        errBox.classList.add('hidden');
        const name = root.querySelector('#catNameInput').value.trim();
        const type = editingCat ? editingCat.type : root.querySelector('#catTypeSelect').value;

        if (!name) {
          errBox.textContent = 'Nama kategori wajib diisi.';
          errBox.classList.remove('hidden');
          return;
        }
        const dup = state.categories.find(
          (c) => c.type === type && c.name.toLowerCase() === name.toLowerCase() && (!editingCat || c.id !== editingCat.id)
        );
        if (dup) {
          errBox.textContent = `Kategori "${name}" pada jenis ${TX_TYPE_LABELS[type]} sudah ada.`;
          errBox.classList.remove('hidden');
          return;
        }

        state.isSubmitting = true;
        submitBtn.disabled = true;
        try {
          if (editingCat) {
            await DB.put('categories', { ...editingCat, name, id: editingCat.id });
          } else {
            await DB.add('categories', { name, type, isDefault: false });
          }
          await reloadStateFromDB();
          closeModal();
          renderCurrentView();
          showToast(editingCat ? 'Kategori diperbarui.' : 'Kategori ditambahkan.');
        } catch (err) {
          errBox.textContent = err.message || 'Gagal menyimpan kategori.';
          errBox.classList.remove('hidden');
          state.isSubmitting = false;
          submitBtn.disabled = false;
        }
      });
    });
  }

  function renderCategoriesView(container) {
    const incomeCats = state.categories.filter((c) => c.type === TX_TYPES.INCOME);
    const expenseCats = state.categories.filter((c) => c.type === TX_TYPES.EXPENSE);

    const renderGroup = (title, badgeCls, list) => `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${title} (${list.length})</h2>
        </div>
        <div class="list-cards">
          ${list.map((c) => `
            <div class="item-row">
              <div class="item-row-main">
                <div class="item-row-title">
                  <span>${escapeHtml(c.name)}</span>
                  <span class="badge ${badgeCls}">${escapeHtml(TX_TYPE_LABELS[c.type])}</span>
                </div>
              </div>
              <div class="row-actions">
                <button type="button" class="btn btn-sm btn-secondary js-edit-cat" data-id="${c.id}">Edit</button>
                <button type="button" class="btn btn-sm btn-ghost text-expense js-del-cat" data-id="${c.id}">Hapus</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    container.innerHTML = `
      <div class="stack-lg">
        <div class="card-header" style="margin-bottom:0;">
          <p class="card-subtitle" style="margin:0;">Kategori yang sedang digunakan di transaksi atau budget tidak dapat dihapus.</p>
          <button type="button" class="btn btn-primary" id="addCatBtn">+ Tambah Kategori</button>
        </div>
        <div class="grid-2">
          ${renderGroup('Kategori Pengeluaran', 'badge-expense', expenseCats)}
          ${renderGroup('Kategori Pemasukan', 'badge-income', incomeCats)}
        </div>
      </div>
    `;

    container.querySelector('#addCatBtn').addEventListener('click', () => openCategoryModal());
    container.querySelectorAll('.js-edit-cat').forEach((btn) => {
      btn.addEventListener('click', () => {
        const c = getCategoryById(Number(btn.dataset.id));
        if (c) openCategoryModal(c);
      });
    });
    container.querySelectorAll('.js-del-cat').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const c = getCategoryById(id);
        if (!c) return;
        const usedTx = state.transactions.filter((t) => t.categoryId === id).length;
        const usedBudget = state.budgets.filter((b) => b.categoryId === id).length;
        if (usedTx > 0 || usedBudget > 0) {
          showToast(`Kategori "${c.name}" sedang digunakan (${usedTx} transaksi, ${usedBudget} budget) dan tidak dapat dihapus.`, 'error');
          return;
        }
        const ok = await showConfirm({
          title: 'Hapus Kategori?',
          message: `Yakin ingin menghapus kategori "${c.name}"?`,
          okLabel: 'Hapus',
          okClass: 'btn-danger'
        });
        if (!ok) return;
        await DB.remove('categories', id);
        await reloadStateFromDB();
        renderCurrentView();
        showToast('Kategori berhasil dihapus.');
      });
    });
  }

  // --- JADWAL PEMASUKAN (INCOME SCHEDULES) VIEW ---
  function openScheduleModal(editingSch = null) {
    const sType = editingSch ? editingSch.scheduleType : 'DAY_OF_MONTH';
    const html = `
      <form id="schForm" novalidate>
        <div class="form-grid">
          <div class="form-group full">
            <label class="form-label" for="schNameInput">Nama Pemasukan</label>
            <input type="text" id="schNameInput" class="form-control" placeholder="Contoh: Gaji / Uang jajan suami" value="${editingSch ? escapeHtml(editingSch.name) : ''}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="schAmountInput">Nominal Perkiraan (Rupiah)</label>
            <input type="text" inputmode="numeric" id="schAmountInput" class="form-control" placeholder="Contoh: 5000000" value="${editingSch ? editingSch.estimatedAmount : ''}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="schRuleSelect">Aturan Tanggal</label>
            <select id="schRuleSelect" class="form-control">
              <option value="DAY_OF_MONTH" ${sType === 'DAY_OF_MONTH' ? 'selected' : ''}>Setiap Tanggal Tertentu</option>
              <option value="LAST_DAY" ${sType === 'LAST_DAY' ? 'selected' : ''}>Setiap Tanggal Terakhir Bulan</option>
            </select>
          </div>
          <div class="form-group ${sType === 'LAST_DAY' ? 'hidden' : ''}" id="schDayGroup">
            <label class="form-label" for="schDayInput">Tanggal (1–31)</label>
            <input type="number" min="1" max="31" id="schDayInput" class="form-control" value="${editingSch && editingSch.dayOfMonth ? editingSch.dayOfMonth : 25}">
          </div>
          <div class="form-group full">
            <label class="form-label" for="schNoteInput">Keterangan</label>
            <textarea id="schNoteInput" class="form-control" placeholder="Catatan pengingat (opsional)">${editingSch ? escapeHtml(editingSch.note || '') : ''}</textarea>
          </div>
        </div>
        <div id="schFormError" class="form-error hidden" style="margin-top:12px;"></div>
        <div class="modal-actions">
          <button type="button" id="schCancelBtn" class="btn btn-ghost">Batal</button>
          <button type="submit" id="schSubmitBtn" class="btn btn-primary">${editingSch ? 'Simpan Perubahan' : 'Simpan Jadwal'}</button>
        </div>
      </form>
    `;

    openModal(editingSch ? 'Edit Jadwal Pemasukan' : 'Tambah Jadwal Pemasukan', html, (root) => {
      root.querySelector('#schCancelBtn').addEventListener('click', closeModal);
      const ruleSel = root.querySelector('#schRuleSelect');
      const dayGroup = root.querySelector('#schDayGroup');
      const errBox = root.querySelector('#schFormError');
      const submitBtn = root.querySelector('#schSubmitBtn');

      ruleSel.addEventListener('change', () => {
        dayGroup.classList.toggle('hidden', ruleSel.value === 'LAST_DAY');
      });

      root.querySelector('#schForm').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (state.isSubmitting) return;
        errBox.classList.add('hidden');
        const name = root.querySelector('#schNameInput').value.trim();
        const estimatedAmount = parseWholeRupiah(root.querySelector('#schAmountInput').value);
        const scheduleType = ruleSel.value;
        const dayOfMonth = scheduleType === 'LAST_DAY' ? null : Number(root.querySelector('#schDayInput').value);
        const note = root.querySelector('#schNoteInput').value.trim();

        if (!name) {
          errBox.textContent = 'Nama pemasukan wajib diisi.';
          errBox.classList.remove('hidden');
          return;
        }
        if (!estimatedAmount) {
          errBox.textContent = 'Nominal perkiraan harus berupa Rupiah bulat lebih dari nol.';
          errBox.classList.remove('hidden');
          return;
        }
        if (scheduleType === 'DAY_OF_MONTH' && (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)) {
          errBox.textContent = 'Tanggal harus antara 1 sampai 31.';
          errBox.classList.remove('hidden');
          return;
        }

        state.isSubmitting = true;
        submitBtn.disabled = true;
        try {
          const rec = { name, estimatedAmount, scheduleType, dayOfMonth, note, isActive: true };
          if (editingSch) {
            await DB.put('schedules', { ...editingSch, ...rec, id: editingSch.id });
          } else {
            await DB.add('schedules', rec);
          }
          await reloadStateFromDB();
          closeModal();
          renderCurrentView();
          showToast(editingSch ? 'Jadwal diperbarui.' : 'Jadwal pemasukan ditambahkan.');
        } catch (err) {
          errBox.textContent = err.message || 'Gagal menyimpan jadwal.';
          errBox.classList.remove('hidden');
          state.isSubmitting = false;
          submitBtn.disabled = false;
        }
      });
    });
  }

  function renderSchedulesView(container) {
    const totalEst = state.schedules.reduce((s, x) => s + (Number(x.estimatedAmount) || 0), 0);

    container.innerHTML = `
      <div class="stack-lg">
        <div class="alert-box alert-info">
          <strong>Pengingat Manual:</strong> Jadwal pemasukan hanya berfungsi sebagai pengingat dan estimasi. Sistem <strong>tidak pernah</strong> menambahkan transaksi atau mengubah saldo akun secara otomatis. Catat transaksi secara manual setelah uang benar-benar diterima.
        </div>

        <div class="grid-2">
          <div class="kpi-card">
            <div class="kpi-label">Total Estimasi Jadwal Rutin</div>
            <div class="kpi-value text-income">${formatIDR(totalEst)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Jumlah Jadwal Terdaftar</div>
            <div class="kpi-value">${state.schedules.length} Jadwal</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Daftar Jadwal Pemasukan Rutin</h2>
            <button type="button" class="btn btn-primary" id="addSchBtn">+ Tambah Jadwal</button>
          </div>

          ${state.schedules.length === 0
            ? '<div class="empty-state">Belum ada jadwal pemasukan. Contoh: Gaji setiap tanggal terakhir bulan berjalan, atau Uang jajan suami setiap tanggal 25.</div>'
            : `<div class="list-cards">
                ${state.schedules.map((sch) => {
                  const nextISO = computeNextScheduleDate(sch);
                  const ruleText = sch.scheduleType === 'LAST_DAY'
                    ? 'Setiap tanggal terakhir bulan berjalan'
                    : `Setiap tanggal ${sch.dayOfMonth}`;
                  return `
                    <div class="item-row">
                      <div class="item-row-main">
                        <div class="item-row-title">
                          <span>${escapeHtml(sch.name)}</span>
                          <span class="badge badge-income">${escapeHtml(ruleText)}</span>
                        </div>
                        <div class="item-row-meta">
                          Perkiraan berikutnya: <strong>${formatDateID(nextISO)}</strong>${sch.note ? ` • ${escapeHtml(sch.note)}` : ''}
                        </div>
                      </div>
                      <div class="item-row-right">
                        <div class="item-amount text-income">${formatIDR(sch.estimatedAmount)}</div>
                        <div class="row-actions">
                          <button type="button" class="btn btn-sm btn-primary js-record-sch" data-id="${sch.id}">Catat Manual</button>
                          <button type="button" class="btn btn-sm btn-secondary js-edit-sch" data-id="${sch.id}">Edit</button>
                          <button type="button" class="btn btn-sm btn-ghost text-expense js-del-sch" data-id="${sch.id}">Hapus</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </div>
      </div>
    `;

    container.querySelector('#addSchBtn').addEventListener('click', () => openScheduleModal());
    container.querySelectorAll('.js-record-sch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sch = state.schedules.find((s) => s.id === Number(btn.dataset.id));
        if (!sch) return;
        const matchedCat = state.categories.find(
          (c) => c.type === TX_TYPES.INCOME && c.name.toLowerCase() === sch.name.toLowerCase()
        );
        openTransactionModal({
          defaultType: TX_TYPES.INCOME,
          defaultAmount: sch.estimatedAmount,
          defaultCategoryId: matchedCat ? matchedCat.id : '',
          defaultNote: sch.name
        });
      });
    });
    container.querySelectorAll('.js-edit-sch').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sch = state.schedules.find((s) => s.id === Number(btn.dataset.id));
        if (sch) openScheduleModal(sch);
      });
    });
    container.querySelectorAll('.js-del-sch').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const sch = state.schedules.find((s) => s.id === id);
        if (!sch) return;
        const ok = await showConfirm({
          title: 'Hapus Jadwal?',
          message: `Hapus jadwal pemasukan "${sch.name}"?`,
          okLabel: 'Hapus',
          okClass: 'btn-danger'
        });
        if (!ok) return;
        await DB.remove('schedules', id);
        await reloadStateFromDB();
        renderCurrentView();
        showToast('Jadwal berhasil dihapus.');
      });
    });
  }

  // --- SETTING VIEW ---
  function renderSettingsView(container) {
    const swActive = ('serviceWorker' in navigator) && !!navigator.serviceWorker.controller;
    const isStandalone = global.matchMedia && global.matchMedia('(display-mode: standalone)').matches;

    container.innerHTML = `
      <div class="stack-lg">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Informasi Aplikasi RuangUang</h2>
          </div>
          <div class="stack-sm" style="font-size:14px;">
            <div><strong>Nama Aplikasi:</strong> RuangUang – Personal Finance Tracker</div>
            <div><strong>Versi Aplikasi:</strong> v${APP_VERSION}</div>
            <div><strong>Siklus Keuangan:</strong> Tanggal 25 sampai tanggal 24 bulan berikutnya</div>
            <div><strong>Format Mata Uang & Tanggal:</strong> Rupiah (IDR) • DD/MM/YYYY</div>
            <div><strong>Status Offline (Service Worker):</strong> ${swActive ? '<span class="badge badge-income">Aktif & Siap Offline</span>' : '<span class="badge badge-neutral">Menunggu Registrasi / Halaman Pertama</span>'}</div>
            <div><strong>Mode Tampilan:</strong> ${isStandalone ? 'Terpasang sebagai Aplikasi (PWA Standalone)' : 'Browser Web'}</div>
            <div><strong>Arsitektur Penyimpanan:</strong> ${escapeHtml(SyncArchitecture.describe())}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Privasi & Keamanan Data</h2>
          </div>
          <div class="alert-box alert-info">
            Seluruh data keuangan Anda disimpan secara lokal di perangkat ini menggunakan IndexedDB. RuangUang tidak mengirimkan data ke server eksternal maupun layanan analitik pihak ketiga. Data tablet dan laptop tidak tersinkronisasi otomatis pada versi ini — gunakan menu <strong>Data</strong> untuk Backup & Restore JSON jika ingin memindahkan data antar perangkat.
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Pemeliharaan Cache PWA</h2>
          </div>
          <p class="card-subtitle" style="margin-bottom:12px;">Jika Anda baru memperbarui versi aplikasi di GitHub Pages dan ingin memeriksa pembaruan Service Worker secara manual:</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary" id="checkUpdateBtn">Periksa Pembaruan Aplikasi</button>
            <button type="button" class="btn btn-outline" id="goBackupFromSettingsBtn">Buka Menu Backup & Restore</button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#goBackupFromSettingsBtn').addEventListener('click', () => navigateTo('data'));
    container.querySelector('#checkUpdateBtn').addEventListener('click', async () => {
      if (!('serviceWorker' in navigator)) {
        showToast('Browser tidak mendukung Service Worker.', 'warn');
        return;
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
          showToast('Pemeriksaan pembaruan selesai. Aplikasi sudah menggunakan versi terbaru jika tidak ada banner pembaruan.');
        } else {
          showToast('Service Worker belum terdaftar.', 'warn');
        }
      } catch (err) {
        showToast('Tidak dapat memeriksa pembaruan saat offline.', 'warn');
      }
    });
  }

  function renderCurrentView() {
    const main = document.getElementById('mainContent');
    if (!main) return;
    switch (state.route) {
      case 'home': renderHomeView(main); break;
      case 'transactions': renderTransactionsView(main); break;
      case 'allocations': renderAllocationsView(main); break;
      case 'budgets': renderBudgetsView(main); break;
      case 'reports': renderReportsView(main); break;
      case 'data': renderDataView(main); break;
      case 'accounts': renderAccountsView(main); break;
      case 'categories': renderCategoriesView(main); break;
      case 'schedules': renderSchedulesView(main); break;
      case 'settings': renderSettingsView(main); break;
      default: renderHomeView(main);
    }
  }

  /* --------------------------------------------------------------------------
     16. Service Worker Registration, Online/Offline & PWA Install Prompt
     -------------------------------------------------------------------------- */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              document.getElementById('swUpdateBanner').classList.remove('hidden');
            }
          });
        });
      })
      .catch(() => {
        // Silent failure in environments without SW (e.g. file://)
      });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // New SW took control
      document.getElementById('swUpdateBanner').classList.remove('hidden');
    });
  }

  function setupConnectivityListeners() {
    const banner = document.getElementById('offlineBanner');
    const syncStatus = () => {
      banner.classList.toggle('hidden', navigator.onLine);
    };
    window.addEventListener('online', syncStatus);
    window.addEventListener('offline', syncStatus);
    syncStatus();
  }

  function setupInstallPrompt() {
    const installBtn = document.getElementById('installPwaBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      installBtn.classList.remove('hidden');
    });
    installBtn.addEventListener('click', async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      installBtn.classList.add('hidden');
    });
    window.addEventListener('appinstalled', () => {
      installBtn.classList.add('hidden');
      showToast('RuangUang berhasil dipasang sebagai aplikasi.');
    });
  }

  /* --------------------------------------------------------------------------
     17. Bootstrap
     -------------------------------------------------------------------------- */
  async function bootstrap() {
    // Bind global UI events
    document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.route));
    });
    document.querySelectorAll('#bottomNav .bottom-nav-item[data-route]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.route));
    });
    document.getElementById('bottomMoreBtn').addEventListener('click', () => setDrawerOpen(true));
    document.getElementById('openSidebarBtn').addEventListener('click', () => setDrawerOpen(true));
    document.getElementById('closeSidebarBtn').addEventListener('click', () => setDrawerOpen(false));
    document.getElementById('drawerBackdrop').addEventListener('click', () => setDrawerOpen(false));

    document.getElementById('quickAddTxBtn').addEventListener('click', () => openTransactionModal());
    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
      if (e.target.id === 'modalOverlay') closeModal();
    });
    document.getElementById('reloadAppBtn').addEventListener('click', () => {
      window.location.reload();
    });

    document.getElementById('globalPeriodSelect').addEventListener('change', async (e) => {
      state.selectedPeriod = e.target.value;
      await DB.setSetting('selectedPeriod', state.selectedPeriod);
      renderPeriodSelector();
      renderCurrentView();
    });

    setupConnectivityListeners();
    setupInstallPrompt();
    registerServiceWorker();

    try {
      await DB.open();
      await ensureSeedData();
      await reloadStateFromDB();
      renderPeriodSelector();
      updateActiveNavUI();
      renderCurrentView();
    } catch (err) {
      document.getElementById('storageStatusText').textContent = 'Database Gagal Dimuat';
      document.getElementById('mainContent').innerHTML = `
        <div class="alert-box alert-danger">
          <strong>Terjadi kesalahan saat membuka database lokal:</strong> ${escapeHtml(err.message)}
        </div>
      `;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(typeof window !== 'undefined' ? window : globalThis);
