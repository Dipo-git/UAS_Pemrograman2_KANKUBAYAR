/**
 * KanKuBayar — Helper & Utility Functions
 * UAS Pemrograman 2 | Dipo Arya Mukti (231011400987)
 */

'use strict';

/* ---------- 1. Security Helper (XSS Prevention) ---------- */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/* ---------- 2. Formatting Rupiah & Tanggal Lokal Indonesia ---------- */
function formatRupiah(angka) {
  const numeric = Number(angka);
  if (!Number.isFinite(numeric)) return 'Rp 0';
  return 'Rp ' + Math.round(numeric).toLocaleString('id-ID');
}

function formatTanggal(dateObj = new Date(), withTime = false) {
  const date = dateObj instanceof Date ? dateObj : new Date(dateObj);
  if (Number.isNaN(date.getTime())) return '-';

  const datePart = date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (!withTime) return datePart;

  const timePart = date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return `${datePart}, ${timePart.replace('.', ':')} WIB`;
}

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/* ---------- 3. Validasi Regex & Deteksi Provider ---------- */
function validateBillId(category, value) {
  const clean = String(value ?? '').trim();
  if (!clean) {
    return { valid: false, message: 'ID pelanggan / kode referensi wajib diisi.' };
  }

  if (category === 'seminar') {
    const regex = /^[A-Za-z0-9-]{6,15}$/;
    if (!regex.test(clean)) {
      return {
        valid: false,
        message: 'Kode seminar harus 6–15 karakter alfanumerik (contoh: SEM-TI-2026A).',
      };
    }
    return { valid: true, normalized: clean.toUpperCase() };
  }

  // PLN, PDAM, Internet: 8–12 digit angka
  const numericRegex = /^\d{8,12}$/;
  if (!numericRegex.test(clean)) {
    return {
      valid: false,
      message: 'ID pelanggan harus berupa 8–12 digit angka tanpa spasi atau huruf.',
    };
  }
  return { valid: true, normalized: clean };
}

function validateNim(nim) {
  const clean = String(nim ?? '').trim();
  if (!clean) {
    return { valid: false, message: 'NIM wajib diisi.' };
  }
  if (!/^\d{12}$/.test(clean)) {
    return { valid: false, message: 'NIM harus tepat 12 digit angka (contoh: 231011400987).' };
  }
  return { valid: true, normalized: clean };
}

function validatePhone(phone) {
  const clean = String(phone ?? '').replace(/[\s-]/g, '');
  if (!clean) {
    return { valid: false, message: 'Nomor handphone wajib diisi.' };
  }
  if (!/^08\d{8,11}$/.test(clean)) {
    return {
      valid: false,
      message: 'Nomor HP harus diawali 08 dan terdiri dari 10–13 digit angka.',
    };
  }
  return { valid: true, normalized: clean };
}

/**
 * Deteksi otomatis provider seluler Indonesia berdasarkan 4 digit prefix nomor HP.
 * Mengembalikan objek provider dari `providerData` atau `null` jika tidak cocok.
 */
function detectProviderByPhone(phone) {
  const clean = String(phone ?? '').replace(/\D/g, '');
  if (clean.length < 4) return null;
  const prefix = clean.slice(0, 4);
  return providerData.find((p) => p.prefixes.includes(prefix)) || null;
}

/* ---------- 4. Generator Kode Transaksi, VA, dan Kode Teller ---------- */
function generateTransactionId() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `TXN-${y}${m}${d}-${rand}`;
}

function generateVirtualAccount(bankCode = 'BCA', seed = '') {
  const bank = paymentConfig.banks.find((b) => b.code === bankCode) || paymentConfig.banks[0];
  const digitsOnly = String(seed).replace(/\D/g, '');
  const tail = digitsOnly.length >= 10
    ? digitsOnly.slice(-10)
    : (digitsOnly + String(Math.floor(1000000000 + Math.random() * 9000000000))).slice(0, 10);
  const full = bank.prefix + tail;
  return full.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function generateTellerCode() {
  const part1 = String(Math.floor(1000 + Math.random() * 9000));
  const part2 = String(Math.floor(1000 + Math.random() * 9000));
  return `BK-${part1}-${part2}`;
}

/* ---------- 5. Simulasi API Async ---------- */
function simulateAsync(ms) {
  const delay = typeof ms === 'number' ? ms : Math.floor(800 + Math.random() * 700);
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/* ---------- 6. Clipboard API dengan Fallback ---------- */
async function copyToClipboard(text, successMsg = 'Nomor berhasil disalin!') {
  const clean = String(text ?? '').trim();
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(clean);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = clean;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
    showToast(successMsg, 'success');
    return true;
  } catch (err) {
    showToast('Gagal menyalin otomatis. Silakan salin manual.', 'error');
    return false;
  }
}

/* ---------- 7. Toast Notification System ---------- */
function showToast(message, type = 'info', duration = 3600) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const palette = {
    success: {
      border: 'border-emerald-500/40',
      iconWrap: 'bg-success-container text-on-success-container',
      icon: 'fa-solid fa-circle-check',
      title: 'Berhasil',
    },
    error: {
      border: 'border-red-500/40',
      iconWrap: 'bg-error-container text-on-error-container',
      icon: 'fa-solid fa-circle-exclamation',
      title: 'Perhatian',
    },
    warning: {
      border: 'border-amber-500/40',
      iconWrap: 'bg-warning-container text-on-warning-container',
      icon: 'fa-solid fa-triangle-exclamation',
      title: 'Peringatan',
    },
    info: {
      border: 'border-teal-500/40',
      iconWrap: 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container',
      icon: 'fa-solid fa-circle-info',
      title: 'Informasi',
    },
  };

  const style = palette[type] || palette.info;
  const toast = document.createElement('div');
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.className = `toast-item flex items-start gap-3 p-3.5 rounded-xl border ${style.border} bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest shadow-lg text-light-on-surface dark:text-dark-on-surface`;

  toast.innerHTML = `
    <span class="w-8 h-8 rounded-lg ${style.iconWrap} flex items-center justify-center shrink-0 mt-0.5">
      <i class="${style.icon}" aria-hidden="true"></i>
    </span>
    <div class="flex-1 min-w-0">
      <p class="font-label text-label-md leading-tight">${style.title}</p>
      <p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 break-words">${escapeHtml(message)}</p>
    </div>
    <button type="button" aria-label="Tutup notifikasi" class="toast-close w-6 h-6 rounded-md flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors cursor-pointer shrink-0">
      <i class="fa-solid fa-xmark text-xs" aria-hidden="true"></i>
    </button>
  `;

  const removeToast = () => {
    if (!toast.parentNode) return;
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 180);
  };

  toast.querySelector('.toast-close').addEventListener('click', removeToast);
  container.appendChild(toast);

  if (duration > 0) {
    setTimeout(removeToast, duration);
  }
}

/* ---------- 8. localStorage Wrapper (Persistent State) ---------- */
const STORAGE_KEYS = {
  saldo: 'kankubayar_saldo_v1',
  history: 'kankubayar_history_v1',
  paidItems: 'kankubayar_paid_items_v1',
  theme: 'kankubayar_theme_v1',
  profile: 'kankubayar_profile_v1',
};

const Storage = {
  _read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  _write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Abaikan quota error agar UI tetap berjalan
    }
  },

  getSaldo() {
    const val = this._read(STORAGE_KEYS.saldo, DEFAULT_SALDO);
    return Number.isFinite(Number(val)) ? Number(val) : DEFAULT_SALDO;
  },
  setSaldo(val) {
    this._write(STORAGE_KEYS.saldo, Math.max(0, Math.round(Number(val))));
  },

  getHistory() {
    const list = this._read(STORAGE_KEYS.history, null);
    return Array.isArray(list) ? list : [...defaultTransactions];
  },
  setHistory(list) {
    this._write(STORAGE_KEYS.history, Array.isArray(list) ? list : []);
  },

  /**
   * Menyimpan daftar ID tagihan/cicilan yang telah dibayar selama sesi/refresh.
   * Format: { bills: { "pln:123...": true }, sppItems: { "SPP-2310-04": true }, sppCodes: { "986248...": true } }
   */
  getPaidItems() {
    return this._read(STORAGE_KEYS.paidItems, {
      bills: {},
      sppItems: {},
      sppCodes: {},
    });
  },
  setPaidItems(obj) {
    this._write(STORAGE_KEYS.paidItems, obj);
  },
  markBillPaid(category, id) {
    const paid = this.getPaidItems();
    paid.bills[`${category}:${String(id).toUpperCase()}`] = true;
    this.setPaidItems(paid);
  },
  isBillPaid(category, id) {
    const paid = this.getPaidItems();
    return Boolean(paid.bills[`${category}:${String(id).toUpperCase()}`]);
  },
  markSppItemPaid(itemId) {
    const paid = this.getPaidItems();
    paid.sppItems[itemId] = true;
    this.setPaidItems(paid);
  },
  isSppItemPaid(itemId) {
    const paid = this.getPaidItems();
    return Boolean(paid.sppItems[itemId]);
  },
  markSppCodePaid(code) {
    const paid = this.getPaidItems();
    paid.sppCodes[String(code)] = true;
    this.setPaidItems(paid);
  },
  isSppCodePaid(code) {
    const paid = this.getPaidItems();
    return Boolean(paid.sppCodes[String(code)]);
  },

  getTheme() {
    return this._read(STORAGE_KEYS.theme, 'light');
  },
  setTheme(mode) {
    this._write(STORAGE_KEYS.theme, mode === 'dark' ? 'dark' : 'light');
  },

  getProfile() {
    return this._read(STORAGE_KEYS.profile, { ...DEFAULT_PROFILE });
  },
  setProfile(profile) {
    this._write(STORAGE_KEYS.profile, profile);
  },

  resetAllDemoData() {
    localStorage.removeItem(STORAGE_KEYS.saldo);
    localStorage.removeItem(STORAGE_KEYS.history);
    localStorage.removeItem(STORAGE_KEYS.paidItems);
    localStorage.removeItem(STORAGE_KEYS.profile);
  },
};

/* ---------- 9. Metadata Ikon Kategori untuk Tabel & Chart ---------- */
function getCategoryBadgeMeta(category) {
  const map = {
    PLN: { icon: 'fa-solid fa-bolt', label: 'PLN', color: '#0F766E' },
    PDAM: { icon: 'fa-solid fa-droplet', label: 'PDAM', color: '#0284C7' },
    Internet: { icon: 'fa-solid fa-wifi', label: 'Internet', color: '#4F46E5' },
    Seminar: { icon: 'fa-solid fa-ticket', label: 'Seminar', color: '#D97706' },
    SPP: { icon: 'fa-solid fa-graduation-cap', label: 'SPP', color: '#0D9488' },
    'Pulsa/Data': { icon: 'fa-solid fa-mobile-screen-button', label: 'Pulsa/Data', color: '#14B8A6' },
  };
  return map[category] || { icon: 'fa-solid fa-receipt', label: category, color: '#64748B' };
}
