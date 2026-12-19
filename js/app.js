/**
 * KanKuBayar — Main SPA Controller
 * UAS Pemrograman 2 | Dipo Arya Mukti (231011400987)
 *
 * Fitur lengkap:
 * - Navigasi SPA (Beranda, Bayar Tagihan, Biaya Kuliah/SPP, Pulsa & Data, Riwayat, Bantuan)
 * - Dark / Light Mode + persistensi localStorage
 * - Cek Tagihan Umum (PLN, PDAM, Internet, Seminar/Event) dengan validasi & skeleton loading
 * - Biaya Kuliah / SPP (Mode NIM multi-select + Mode Kode Tagihan langsung)
 * - Isi Pulsa & Paket Data (6 provider, auto-detect prefix HP, mismatch warning, nominal custom)
 * - 3 Metode Pembayaran (Virtual Account, QRIS dengan qrcode.js + timer 5 menit, Teller/Kasir)
 * - Bukti Pembayaran / Struk (Print via @media print + Download PDF via jsPDF)
 * - Riwayat Transaksi (Search, Filter, Sort, Chart.js, Custom Confirm Clear History)
 */

'use strict';

/* ---------- Application State ---------- */
const state = {
  currentView: 'beranda',
  balanceHidden: false,
  promoIndex: 0,
  saldo: Storage.getSaldo(),
  history: Storage.getHistory(),
  profile: Storage.getProfile(),

  // Bayar Tagihan Umum
  billCategory: 'pln',
  activeBill: null,
  billMethod: null,
  billBank: 'BCA',

  // SPP / Biaya Kuliah
  sppMode: 'nim',
  activeSppStudent: null,
  selectedSppIds: new Set(),
  sppNimMethod: null,
  sppNimBank: 'BCA',
  activeSppCode: null,
  sppKodeMethod: null,
  sppKodeBank: 'BCA',

  // Pulsa & Paket Data
  phoneNumber: '',
  selectedProviderId: 'telkomsel',
  detectedProviderId: null,
  pulsaTab: 'pulsa', // 'pulsa' | 'data'
  selectedPulsaNominal: 50000,
  selectedPackageId: null,
  pulsaMethod: null,
  pulsaBank: 'BCA',

  // Modals & Timers
  activePaymentPayload: null,
  activePaymentBank: 'BCA',
  activeVaNumber: '',
  activeTellerCode: '',
  qrisTimerId: null,
  qrisSecondsLeft: 300,
  qrisExpired: false,
  activeReceiptTx: null,
  confirmCallback: null,

  // Charts
  berandaChart: null,
  riwayatChart: null,
};

const VIEW_TITLES = {
  beranda: 'Beranda',
  'bayar-tagihan': 'Bayar Tagihan',
  'biaya-kuliah': 'Biaya Kuliah / SPP',
  'pulsa-data': 'Pulsa & Paket Data',
  riwayat: 'Riwayat Transaksi',
  bantuan: 'Bantuan / FAQ',
};

/* ---------- Utility Shortcuts ---------- */
const $ = (id) => document.getElementById(id);

function setInlineError(el, msg) {
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    const span = el.querySelector('span');
    if (span) span.textContent = '';
    return;
  }
  const span = el.querySelector('span');
  if (span) span.textContent = msg;
  el.hidden = false;
}

function highlightMethodError(containerId) {
  const box = $(containerId);
  if (!box) return;
  box.classList.remove('method-box-error');
  void box.offsetWidth; // trigger reflow agar animasi dapat diulang
  box.classList.add('method-box-error');
  setTimeout(() => box.classList.remove('method-box-error'), 1800);
}

/* ---------- 1. Theme Management ---------- */
function applyTheme(mode) {
  const isDark = mode === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  const icon = $('theme-icon');
  if (icon) {
    icon.className = isDark ? 'fa-solid fa-sun text-amber-400' : 'fa-solid fa-moon';
  }
  Storage.setTheme(isDark ? 'dark' : 'light');
  // Render ulang grafik agar warna label menyesuaikan tema
  renderBerandaChart();
  renderRiwayatChart();
}

function toggleTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  applyTheme(isDark ? 'light' : 'dark');
  showToast(`Beralih ke mode ${isDark ? 'Terang (Light)' : 'Gelap (Dark)'}.`, 'info', 2000);
}

/* ---------- 2. Sidebar & SPA Navigation ---------- */
function toggleSidebar(open) {
  const sidebar = $('app-sidebar');
  const backdrop = $('sidebar-backdrop');
  if (!sidebar || !backdrop) return;
  if (open) {
    sidebar.classList.remove('-translate-x-full');
    backdrop.hidden = false;
  } else {
    sidebar.classList.add('-translate-x-full');
    backdrop.hidden = true;
  }
}

function navigateTo(view, options = {}) {
  const target = VIEW_TITLES[view] ? view : 'beranda';
  state.currentView = target;

  // Toggle visibility tiap section SPA
  Object.keys(VIEW_TITLES).forEach((key) => {
    const sec = $(`section-${key}`);
    if (sec) sec.hidden = key !== target;
  });

  // Update judul topbar
  if ($('page-title')) $('page-title').textContent = VIEW_TITLES[target];

  // Update status aktif navigasi sidebar
  document.querySelectorAll('.nav-item').forEach((link) => {
    if (link.dataset.nav === target) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  // Update status aktif bottom nav mobile
  document.querySelectorAll('.mobile-nav-item').forEach((btn) => {
    const active = btn.dataset.nav === target;
    btn.classList.toggle('text-light-primary', active);
    btn.classList.toggle('dark:text-dark-primary', active);
    btn.classList.toggle('text-light-on-surface-variant', !active);
    btn.classList.toggle('dark:text-dark-on-surface-variant', !active);
  });

  // Arahkan kategori jika berasal dari Akses Cepat / Search
  if (target === 'bayar-tagihan' && options.billCategory) {
    selectBillCategory(options.billCategory);
  }
  if (target === 'biaya-kuliah' && options.sppMode) {
    switchSppMode(options.sppMode);
  }
  if (target === 'riwayat') {
    renderRiwayatSection();
  }
  if (target === 'beranda') {
    renderBeranda();
  }

  toggleSidebar(false);
  if (history.replaceState) {
    history.replaceState(null, '', `#${target}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- 3. Global Quick Search ---------- */
function initQuickSearch() {
  const input = $('quick-search');
  const dropdown = $('quick-search-dropdown');
  if (!input || !dropdown) return;

  const quickLinks = [
    { label: 'Listrik PLN Pascabayar', sub: 'Bayar Tagihan • Contoh 123456789012', view: 'bayar-tagihan', cat: 'pln', icon: 'fa-solid fa-bolt' },
    { label: 'Air PDAM', sub: 'Bayar Tagihan • Contoh 0041982210', view: 'bayar-tagihan', cat: 'pdam', icon: 'fa-solid fa-droplet' },
    { label: 'Internet & TV Kabel', sub: 'Bayar Tagihan • Biznet / IndiHome', view: 'bayar-tagihan', cat: 'internet', icon: 'fa-solid fa-wifi' },
    { label: 'Seminar / Event Kampus', sub: 'Bayar Tagihan • SEM-TI-2026A', view: 'bayar-tagihan', cat: 'seminar', icon: 'fa-solid fa-ticket' },
    { label: 'Biaya Kuliah / SPP (NIM)', sub: 'Multi-select cicilan • 231011400987', view: 'biaya-kuliah', sppMode: 'nim', icon: 'fa-solid fa-graduation-cap' },
    { label: 'Kode Tagihan UTS / UAS', sub: 'Kode langsung • 986248962486438', view: 'biaya-kuliah', sppMode: 'kode', icon: 'fa-solid fa-barcode' },
    { label: 'Pulsa & Paket Data', sub: '6 Provider dengan deteksi prefix otomatis', view: 'pulsa-data', icon: 'fa-solid fa-mobile-screen-button' },
    { label: 'Riwayat Transaksi & Struk', sub: 'Statistik Chart.js, Cetak & PDF', view: 'riwayat', icon: 'fa-solid fa-clock-rotate-left' },
    { label: 'Bantuan / FAQ & Data Uji', sub: 'Panduan demo aplikasi simulasi', view: 'bantuan', icon: 'fa-regular fa-circle-question' },
  ];

  const renderResults = (query) => {
    const q = query.trim().toLowerCase();
    if (!q) {
      dropdown.hidden = true;
      return;
    }

    const serviceMatches = quickLinks.filter(
      (item) => item.label.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q)
    );
    const txMatches = state.history
      .filter((tx) => tx.id.toLowerCase().includes(q) || tx.serviceName.toLowerCase().includes(q) || tx.target.toLowerCase().includes(q))
      .slice(0, 3);

    if (serviceMatches.length === 0 && txMatches.length === 0) {
      dropdown.innerHTML = `<div class="p-4 text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Tidak ditemukan hasil untuk "${escapeHtml(query)}"</div>`;
      dropdown.hidden = false;
      return;
    }

    let html = '';
    serviceMatches.slice(0, 5).forEach((item) => {
      html += `
        <button type="button" data-qs-view="${item.view}" data-qs-cat="${item.cat || ''}" data-qs-spp="${item.sppMode || ''}" class="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer transition-colors">
          <span class="w-8 h-8 rounded-lg bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center shrink-0"><i class="${item.icon} text-xs"></i></span>
          <div class="min-w-0">
            <p class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">${escapeHtml(item.label)}</p>
            <p class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">${escapeHtml(item.sub)}</p>
          </div>
        </button>`;
    });

    if (txMatches.length > 0) {
      html += `<div class="px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-outline">Riwayat Transaksi</div>`;
      txMatches.forEach((tx) => {
        html += `
          <button type="button" data-qs-receipt="${escapeHtml(tx.id)}" class="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer">
            <div class="min-w-0">
              <p class="font-label text-label-md truncate">${escapeHtml(tx.serviceName)}</p>
              <p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">${escapeHtml(tx.id)}</p>
            </div>
            <span class="font-label text-label-sm tabular-nums text-light-primary dark:text-dark-primary shrink-0">${formatRupiah(tx.total)}</span>
          </button>`;
      });
    }

    dropdown.innerHTML = html;
    dropdown.hidden = false;

    dropdown.querySelectorAll('[data-qs-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dropdown.hidden = true;
        input.value = '';
        navigateTo(btn.dataset.qsView, {
          billCategory: btn.dataset.qsCat || undefined,
          sppMode: btn.dataset.qsSpp || undefined,
        });
      });
    });

    dropdown.querySelectorAll('[data-qs-receipt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dropdown.hidden = true;
        input.value = '';
        const found = state.history.find((t) => t.id === btn.dataset.qsReceipt);
        if (found) openReceiptModal(found);
      });
    });
  };

  input.addEventListener('input', (e) => renderResults(e.target.value));
  input.addEventListener('focus', (e) => { if (e.target.value.trim()) renderResults(e.target.value); });
  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !dropdown.contains(e.target)) dropdown.hidden = true;
  });
}

/* ---------- 4. Profile & Sidebar User Card ---------- */
function renderProfileUI() {
  const { nama, loggedIn } = state.profile;
  const initials = (nama || 'BK')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  if ($('sidebar-avatar')) $('sidebar-avatar').textContent = initials || 'BK';
  if ($('sidebar-user-name')) $('sidebar-user-name').textContent = loggedIn ? nama : 'Tamu (Belum Masuk)';
  if ($('sidebar-user-status')) $('sidebar-user-status').textContent = loggedIn ? 'Masuk • Simulasi' : 'Mode Tamu';
  if ($('sidebar-status-dot')) {
    $('sidebar-status-dot').className = `w-2 h-2 rounded-full shrink-0 ${loggedIn ? 'bg-success' : 'bg-warning'}`;
  }
  if ($('greeting-name')) {
    $('greeting-name').textContent = loggedIn ? (nama.split(' ')[0] || nama) : 'Tamu';
  }
  if ($('profile-toggle-auth-btn')) {
    $('profile-toggle-auth-btn').textContent = loggedIn ? 'Keluar Mode Masuk (Simulasi)' : 'Masuk Kembali (Simulasi)';
  }
  if ($('sidebar-tx-badge')) {
    $('sidebar-tx-badge').textContent = String(state.history.length);
  }
}

function openProfileModal() {
  $('profile-name-input').value = state.profile.nama || '';
  $('profile-nim-input').value = state.profile.nim || '';
  $('profile-email-input').value = state.profile.email || '';
  renderProfileUI();
  openModal('profile-modal');
}

/* ---------- 5. Beranda (Saldo, Promo, Chart.js Donut, Recent Table) ---------- */
function renderWallet() {
  const txt = $('wallet-balance-text');
  const icon = $('balance-eye-icon');
  if (txt) {
    txt.textContent = state.balanceHidden ? 'Rp ••••••••' : formatRupiah(state.saldo);
  }
  if (icon) {
    icon.className = state.balanceHidden ? 'fa-regular fa-eye-slash text-sm' : 'fa-regular fa-eye text-sm';
  }
}

function setPromo(index) {
  state.promoIndex = (index + promoSlides.length) % promoSlides.length;
  const slide = promoSlides[state.promoIndex];
  if ($('promo-icon')) $('promo-icon').className = slide.icon;
  if ($('promo-title')) $('promo-title').textContent = slide.title;
  if ($('promo-desc')) $('promo-desc').textContent = slide.desc;

  document.querySelectorAll('.promo-dot').forEach((dot, i) => {
    const active = i === state.promoIndex;
    dot.classList.toggle('w-5', active);
    dot.classList.toggle('w-1.5', !active);
    dot.classList.toggle('bg-light-primary', active);
    dot.classList.toggle('dark:bg-dark-primary', active);
    dot.classList.toggle('bg-light-outline-variant', !active);
    dot.classList.toggle('dark:bg-dark-outline-variant', !active);
  });
}

function computeCategoryTotals(list = state.history) {
  const totals = {};
  let grandTotal = 0;
  let successCount = 0;

  list.forEach((tx) => {
    if (tx.status === 'Lunas') {
      successCount++;
      totals[tx.category] = (totals[tx.category] || 0) + Number(tx.total || 0);
      grandTotal += Number(tx.total || 0);
    }
  });

  const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  return { totals, sorted, grandTotal, successCount };
}

function renderBerandaChart() {
  const canvas = $('beranda-donut-chart');
  if (!canvas || typeof Chart === 'undefined') return;

  const { sorted, grandTotal, successCount } = computeCategoryTotals();
  if ($('beranda-total-spend')) $('beranda-total-spend').textContent = formatRupiah(grandTotal);
  if ($('beranda-tx-count-pill')) $('beranda-tx-count-pill').textContent = `${successCount} Tx`;

  const legendEl = $('beranda-donut-legend');
  const isDark = document.documentElement.classList.contains('dark');

  if (state.berandaChart) {
    state.berandaChart.destroy();
    state.berandaChart = null;
  }

  if (sorted.length === 0 || grandTotal === 0) {
    if (legendEl) {
      legendEl.innerHTML = `<li class="text-light-on-surface-variant dark:text-dark-on-surface-variant italic">Belum ada data pengeluaran.</li>`;
    }
    state.berandaChart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: ['Kosong'],
        datasets: [{ data: [1], backgroundColor: [isDark ? '#334155' : '#E2E8F0'], borderWidth: 0 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '70%',
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
      },
    });
    return;
  }

  const top3 = sorted.slice(0, 3);
  const labels = sorted.map(([cat]) => cat);
  const data = sorted.map(([, val]) => val);
  const colors = sorted.map(([cat]) => getCategoryBadgeMeta(cat).color);

  if (legendEl) {
    legendEl.innerHTML = top3
      .map(([cat, val]) => {
        const pct = Math.round((val / grandTotal) * 100);
        const meta = getCategoryBadgeMeta(cat);
        return `
          <li class="flex items-center justify-between gap-2">
            <span class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${meta.color}"></span>
              <span class="truncate text-light-on-surface-variant dark:text-dark-on-surface-variant">${escapeHtml(meta.label)}</span>
            </span>
            <span class="font-label text-label-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">${pct}%</span>
          </li>`;
      })
      .join('');
  }

  state.berandaChart = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data,
          backgroundColor: colors,
          borderColor: isDark ? '#1E293B' : '#FFFFFF',
          borderWidth: 2,
          hoverOffset: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.label}: ${formatRupiah(ctx.parsed)}`,
          },
        },
      },
    },
  });
}

function renderBerandaRecentTable() {
  const tbody = $('beranda-recent-tbody');
  const empty = $('beranda-recent-empty');
  if (!tbody || !empty) return;

  const recent = [...state.history].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  if (recent.length === 0) {
    tbody.innerHTML = '';
    empty.hidden = false;
    return;
  }

  empty.hidden = true;
  tbody.innerHTML = recent
    .map((tx) => {
      const meta = getCategoryBadgeMeta(tx.category);
      const isLunas = tx.status === 'Lunas';
      return `
        <tr class="hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container-low/70 transition-colors">
          <td class="py-3.5 px-5">
            <div class="flex items-center gap-3">
              <span class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style="background:${meta.color}">
                <i class="${meta.icon} text-sm" aria-hidden="true"></i>
              </span>
              <div class="min-w-0">
                <p class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">${escapeHtml(tx.serviceName)}</p>
                <p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">${escapeHtml(tx.target)}</p>
              </div>
            </div>
          </td>
          <td class="py-3.5 px-5 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap tabular-nums">${escapeHtml(tx.dateLabel.split(',')[0])}</td>
          <td class="py-3.5 px-5 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">${escapeHtml(tx.method)}</td>
          <td class="py-3.5 px-5 text-right font-label text-label-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap tabular-nums">${formatRupiah(tx.total)}</td>
          <td class="py-3.5 px-5 text-right whitespace-nowrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm ${isLunas ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}">
              <span class="w-1.5 h-1.5 rounded-full ${isLunas ? 'bg-success' : 'bg-warning'}"></span>
              ${escapeHtml(tx.status)}
            </span>
          </td>
        </tr>`;
    })
    .join('');
}

function renderBeranda() {
  renderWallet();
  renderProfileUI();
  renderBerandaRecentTable();
  renderBerandaChart();
  if ($('today-date')) $('today-date').textContent = formatTanggal(new Date(), false);
}

/* ---------- 6. Reusable Payment Method Selector Renderer ---------- */
function renderMethodRadios(containerId, currentMethod, currentBank, onMethodSelect, onBankSelect, compact = false) {
  const container = $(containerId);
  if (!container) return;

  if (compact) {
    const options = [
      { id: 'va', label: 'VA Bank', icon: 'fa-solid fa-building-columns' },
      { id: 'qris', label: 'QRIS', icon: 'fa-solid fa-qrcode' },
      { id: 'teller', label: 'Teller', icon: 'fa-solid fa-store' },
    ];
    container.innerHTML = options
      .map((opt) => {
        const active = currentMethod === opt.id;
        return `
          <button
            type="button"
            role="radio"
            aria-checked="${active}"
            data-m-pick="${opt.id}"
            class="py-2.5 px-2 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors cursor-pointer ${
              active
                ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary'
            }"
          >
            <i class="${opt.icon} text-sm" aria-hidden="true"></i>
            <span class="font-label text-[11px]">${opt.label}</span>
          </button>`;
      })
      .join('');

    container.querySelectorAll('[data-m-pick]').forEach((btn) => {
      btn.addEventListener('click', () => onMethodSelect(btn.dataset.mPick));
    });
    return;
  }

  // Full Card Style (untuk Bayar Tagihan & Kode Tagihan SPP)
  const items = [
    {
      id: 'va',
      title: 'Virtual Account',
      desc: 'Transfer otomatis via BCA, BNI, Mandiri, atau BRI',
      icon: 'fa-solid fa-building-columns',
      extra: `
        <div class="flex flex-wrap gap-1.5 mt-2.5">
          ${paymentConfig.banks
            .map((bank) => {
              const activeBank = currentMethod === 'va' && currentBank === bank.code;
              return `<button type="button" data-bank-pick="${bank.code}" class="px-2.5 py-1 rounded-lg border font-label text-[11px] transition-colors cursor-pointer ${
                activeBank
                  ? 'border-light-primary dark:border-dark-primary bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary'
              }">${bank.code}</button>`;
            })
            .join('')}
        </div>`,
    },
    {
      id: 'qris',
      title: 'QRIS',
      desc: 'Scan QR real-time via GoPay, OVO, Dana, Mobile Banking (Timer 5 menit)',
      icon: 'fa-solid fa-qrcode',
      extra: '',
    },
    {
      id: 'teller',
      title: 'Bayar di Teller / Kasir',
      desc: 'Dapatkan kode bayar unik untuk loket cabang & gerai mitra',
      icon: 'fa-solid fa-store',
      extra: '',
    },
  ];

  container.innerHTML = items
    .map((m) => {
      const active = currentMethod === m.id;
      return `
        <div
          role="radio"
          aria-checked="${active}"
          tabindex="0"
          data-m-pick="${m.id}"
          class="p-4 rounded-2xl border transition-colors cursor-pointer ${
            active
              ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container/35 dark:bg-dark-primary-container/25'
              : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface hover:border-light-primary'
          }"
        >
          <div class="flex items-start gap-3">
            <span class="w-10 h-10 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center shrink-0">
              <i class="${m.icon}" aria-hidden="true"></i>
            </span>
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-2">
                <p class="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">${m.title}</p>
                ${active ? '<i class="fa-solid fa-circle-check text-light-primary dark:text-dark-primary" aria-hidden="true"></i>' : ''}
              </div>
              <p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">${m.desc}</p>
              ${m.extra}
            </div>
          </div>
        </div>`;
    })
    .join('');

  container.querySelectorAll('[data-m-pick]').forEach((card) => {
    const pick = () => onMethodSelect(card.dataset.mPick);
    card.addEventListener('click', pick);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
  });

  container.querySelectorAll('[data-bank-pick]').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      onBankSelect(chip.dataset.bankPick);
    });
  });
}

/* ---------- 7. FLOW 1: BAYAR TAGIHAN UMUM (PLN/PDAM/Internet/Seminar) ---------- */
function selectBillCategory(cat) {
  state.billCategory = billCategoryMeta[cat] ? cat : 'pln';
  state.activeBill = null;

  document.querySelectorAll('.bill-cat-card').forEach((card) => {
    const active = card.dataset.billCat === state.billCategory;
    card.setAttribute('aria-selected', String(active));
    card.className = active
      ? 'bill-cat-card rounded-2xl border-2 border-light-primary dark:border-dark-primary bg-light-primary-container dark:bg-dark-primary-container p-4 text-left flex items-center gap-3.5 shadow-sm transition-colors cursor-pointer'
      : 'bill-cat-card rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:border-light-primary dark:hover:border-dark-primary p-4 text-left flex items-center gap-3.5 shadow-sm transition-colors cursor-pointer';
    const iconBox = card.querySelector('span');
    if (iconBox) {
      iconBox.className = active
        ? 'w-11 h-11 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0'
        : 'w-11 h-11 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center shrink-0';
    }
  });

  const meta = billCategoryMeta[state.billCategory];
  $('bill-input-title').textContent = meta.title;
  $('bill-input-label').textContent = meta.inputLabel;
  $('bill-rule-badge').textContent = meta.ruleText;
  const input = $('bill-id-input');
  input.placeholder = meta.placeholder;
  input.value = '';
  input.classList.remove('input-error');
  setInlineError($('bill-id-error'), '');

  // Sample hint pills
  const pillsWrap = $('bill-sample-pills');
  pillsWrap.innerHTML = meta.samples
    .map(
      (s) =>
        `<button type="button" data-sample-bill="${escapeHtml(s.id)}" class="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-primary-container hover:text-light-on-primary-container font-mono text-[12px] transition-colors cursor-pointer">${escapeHtml(s.id)} <span class="font-body text-[10px] opacity-75">(${escapeHtml(s.note)})</span></button>`
    )
    .join('');

  pillsWrap.querySelectorAll('[data-sample-bill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('bill-id-input').value = btn.dataset.sampleBill;
      $('bill-id-input').classList.remove('input-error');
      setInlineError($('bill-id-error'), '');
    });
  });

  $('bill-result-card').hidden = true;
  $('bill-loading-card').hidden = true;
  $('bill-placeholder-card').hidden = false;
  updateBillCheckoutUI();
}

function updateBillCheckoutUI() {
  renderMethodRadios(
    'bill-method-box',
    state.billMethod,
    state.billBank,
    (m) => {
      state.billMethod = m;
      updateBillCheckoutUI();
    },
    (b) => {
      state.billBank = b;
      state.billMethod = 'va';
      updateBillCheckoutUI();
    },
    false
  );

  const btn = $('bill-pay-btn');
  const hint = $('bill-pay-hint');
  const totalEl = $('bill-checkout-total');

  if (!state.activeBill) {
    totalEl.textContent = 'Rp 0';
    btn.disabled = true;
    hint.textContent = 'Cek tagihan terlebih dahulu untuk melanjutkan pembayaran.';
    return;
  }

  const isPaid = state.activeBill.effectiveStatus === 'paid';
  const total = state.activeBill.tagihanPokok + state.activeBill.denda + state.activeBill.adminFee;
  totalEl.textContent = formatRupiah(total);

  if (isPaid) {
    btn.disabled = true;
    hint.textContent = 'Tagihan ini sudah Lunas dan tidak dapat dibayar ulang.';
  } else {
    btn.disabled = false;
    hint.textContent = state.billMethod
      ? 'Klik Bayar Sekarang untuk melihat instruksi pembayaran.'
      : 'Silakan pilih metode pembayaran di atas terlebih dahulu.';
  }
}

function renderBillResult(bill) {
  const card = $('bill-result-card');
  const meta = billCategoryMeta[state.billCategory];
  const isPaid = bill.effectiveStatus === 'paid';
  const total = bill.tagihanPokok + bill.denda + bill.adminFee;

  card.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
      <div class="flex items-center gap-3">
        <span class="w-11 h-11 rounded-xl bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center shrink-0">
          <i class="${meta.icon} text-lg" aria-hidden="true"></i>
        </span>
        <div>
          <p class="font-label text-label-sm text-light-primary dark:text-dark-primary">${escapeHtml(meta.label)}</p>
          <h3 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">${escapeHtml(bill.nama)}</h3>
        </div>
      </div>
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-label-sm ${isPaid ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}">
        <span class="w-1.5 h-1.5 rounded-full ${isPaid ? 'bg-success' : 'bg-warning'}"></span>
        ${isPaid ? 'Sudah Lunas' : 'Belum Lunas'}
      </span>
    </div>

    <dl class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm">
      <div>
        <dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">ID Pelanggan / Kode</dt>
        <dd class="font-mono font-semibold text-light-on-surface dark:text-dark-on-surface mt-0.5">${escapeHtml(bill.id)}</dd>
      </div>
      <div>
        <dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Jatuh Tempo</dt>
        <dd class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">${escapeHtml(bill.jatuhTempo)}</dd>
      </div>
      <div class="sm:col-span-2">
        <dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Alamat / Keterangan Layanan</dt>
        <dd class="font-body text-body-md text-light-on-surface dark:text-dark-on-surface mt-0.5">${escapeHtml(bill.alamat)} — ${escapeHtml(bill.daya)} • Periode ${escapeHtml(bill.periode)}</dd>
      </div>
    </dl>

    <div class="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-col gap-2 text-body-sm">
      <div class="flex justify-between">
        <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Tagihan Pokok</span>
        <span class="font-label text-label-md tabular-nums">${formatRupiah(bill.tagihanPokok)}</span>
      </div>
      <div class="flex justify-between">
        <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Denda Keterlambatan</span>
        <span class="font-label text-label-md tabular-nums ${bill.denda > 0 ? 'text-error' : ''}">${formatRupiah(bill.denda)}</span>
      </div>
      <div class="flex justify-between">
        <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Biaya Admin</span>
        <span class="font-label text-label-md tabular-nums">${bill.adminFee === 0 ? 'Gratis (Promo)' : formatRupiah(bill.adminFee)}</span>
      </div>
      <div class="pt-2.5 mt-1 receipt-divider flex justify-between items-center">
        <span class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Total Tagihan</span>
        <span class="font-headline text-headline-md text-light-primary dark:text-dark-primary tabular-nums">${formatRupiah(total)}</span>
      </div>
    </div>

    ${isPaid ? `
      <div class="p-3 rounded-xl bg-success-container/70 text-on-success-container font-body text-body-sm flex items-center gap-2">
        <i class="fa-solid fa-circle-check shrink-0" aria-hidden="true"></i>
        <span>Tagihan ini sudah tercatat <strong>Lunas</strong>. Pembayaran ulang dinonaktifkan.</span>
      </div>` : ''}
  `;

  $('bill-placeholder-card').hidden = true;
  card.hidden = false;
}

async function handleBillLookup(e) {
  e.preventDefault();
  const input = $('bill-id-input');
  const val = input.value.trim();
  const validation = validateBillId(state.billCategory, val);

  if (!validation.valid) {
    input.classList.add('input-error');
    setInlineError($('bill-id-error'), validation.message);
    state.activeBill = null;
    $('bill-result-card').hidden = true;
    $('bill-placeholder-card').hidden = false;
    updateBillCheckoutUI();
    return;
  }

  input.classList.remove('input-error');
  setInlineError($('bill-id-error'), '');

  const btn = $('bill-check-btn');
  btn.disabled = true;
  $('bill-placeholder-card').hidden = true;
  $('bill-result-card').hidden = true;
  $('bill-loading-card').hidden = false;

  await simulateAsync();

  $('bill-loading-card').hidden = true;
  btn.disabled = false;

  const lookupMap = billData[state.billCategory] || {};
  const record = lookupMap[validation.normalized];

  if (!record) {
    state.activeBill = null;
    $('bill-placeholder-card').hidden = false;
    setInlineError($('bill-id-error'), `ID "${validation.normalized}" tidak ditemukan pada data simulasi ${billCategoryMeta[state.billCategory].label}. Gunakan salah satu contoh ID di bawah.`);
    showToast('ID pelanggan tidak ditemukan di database simulasi.', 'error');
    updateBillCheckoutUI();
    return;
  }

  const paidInStorage = Storage.isBillPaid(state.billCategory, record.id);
  state.activeBill = {
    ...record,
    category: state.billCategory,
    effectiveStatus: record.status === 'paid' || paidInStorage ? 'paid' : 'unpaid',
  };

  renderBillResult(state.activeBill);
  updateBillCheckoutUI();
  if (state.activeBill.effectiveStatus === 'paid') {
    showToast('Tagihan ini sudah berstatus Lunas.', 'info');
  } else {
    showToast(`Tagihan atas nama ${record.nama} berhasil dimuat.`, 'success');
  }
}

/* ---------- 8. FLOW 2: BIAYA KULIAH / SPP (Fitur Unggulan) ---------- */
function switchSppMode(mode) {
  state.sppMode = mode === 'kode' ? 'kode' : 'nim';
  const isNim = state.sppMode === 'nim';

  $('spp-tab-nim').setAttribute('aria-selected', String(isNim));
  $('spp-tab-kode').setAttribute('aria-selected', String(!isNim));

  const activeTabClass = 'px-4 py-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-primary dark:text-dark-primary font-label text-label-md shadow-sm transition-colors cursor-pointer';
  const inactiveTabClass = 'px-4 py-2 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-md transition-colors cursor-pointer';

  $('spp-tab-nim').className = isNim ? activeTabClass : inactiveTabClass;
  $('spp-tab-kode').className = !isNim ? activeTabClass : inactiveTabClass;

  $('spp-panel-nim').hidden = !isNim;
  $('spp-panel-kode').hidden = isNim;

  renderSppNimSummary();
  renderSppKodeCheckout();
}

function getEffectiveSppItemStatus(item) {
  return item.status === 'paid' || Storage.isSppItemPaid(item.id) ? 'paid' : 'unpaid';
}

function renderSppInstallments() {
  const student = state.activeSppStudent;
  if (!student) {
    $('spp-nim-result').hidden = true;
    return;
  }

  $('spp-student-nama').textContent = student.nama;
  $('spp-student-nim').textContent = student.nim;
  $('spp-student-prodi').textContent = student.prodi;
  $('spp-student-sem').textContent = student.semester;

  const tbody = $('spp-installment-tbody');
  const unpaidIds = [];

  tbody.innerHTML = student.items
    .map((item, idx) => {
      const status = getEffectiveSppItemStatus(item);
      const isPaid = status === 'paid';
      if (!isPaid) unpaidIds.push(item.id);
      const checked = !isPaid && state.selectedSppIds.has(item.id);

      return `
        <tr class="${isPaid ? 'bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/40 opacity-80' : 'hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container-low/70'} transition-colors">
          <td class="py-3.5 px-4">
            <input
              type="checkbox"
              data-spp-item-id="${escapeHtml(item.id)}"
              ${isPaid ? 'disabled' : ''}
              ${checked ? 'checked' : ''}
              aria-label="${isPaid ? `${escapeHtml(item.deskripsi)} sudah lunas` : `Pilih ${escapeHtml(item.deskripsi)}`}"
              class="spp-row-check w-4 h-4 rounded border-light-outline text-light-primary focus:ring-accent ${isPaid ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}"
            >
          </td>
          <td class="py-3.5 px-3 font-body text-body-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">${idx + 1}</td>
          <td class="py-3.5 px-4 font-label text-label-md text-light-on-surface dark:text-dark-on-surface">${escapeHtml(item.deskripsi)}</td>
          <td class="py-3.5 px-4 font-body text-body-sm tabular-nums whitespace-nowrap text-light-on-surface-variant dark:text-dark-on-surface-variant">${escapeHtml(item.jatuhTempo)}</td>
          <td class="py-3.5 px-4 text-right font-label text-label-md tabular-nums whitespace-nowrap text-light-on-surface dark:text-dark-on-surface">${formatRupiah(item.jumlah)}</td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm ${isPaid ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}">
              <span class="w-1.5 h-1.5 rounded-full ${isPaid ? 'bg-success' : 'bg-warning'}"></span>
              ${isPaid ? 'Lunas' : 'Belum Lunas'}
            </span>
          </td>
        </tr>`;
    })
    .join('');

  // Sinkronkan Select All checkbox
  const selectAll = $('spp-select-all');
  selectAll.disabled = unpaidIds.length === 0;
  selectAll.checked = unpaidIds.length > 0 && unpaidIds.every((id) => state.selectedSppIds.has(id));

  tbody.querySelectorAll('.spp-row-check').forEach((cb) => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.sppItemId;
      if (cb.checked) state.selectedSppIds.add(id);
      else state.selectedSppIds.delete(id);
      const stillAll = unpaidIds.length > 0 && unpaidIds.every((uid) => state.selectedSppIds.has(uid));
      selectAll.checked = stillAll;
      renderSppNimSummary();
    });
  });

  $('spp-nim-result').hidden = false;
  renderSppNimSummary();
}

function renderSppNimSummary() {
  renderMethodRadios(
    'spp-nim-method-box',
    state.sppNimMethod,
    state.sppNimBank,
    (m) => {
      state.sppNimMethod = m;
      renderSppNimSummary();
    },
    (b) => {
      state.sppNimBank = b;
      state.sppNimMethod = 'va';
      renderSppNimSummary();
    },
    true
  );

  const student = state.activeSppStudent;
  if (!student) return;

  const selectedItems = student.items.filter(
    (item) => getEffectiveSppItemStatus(item) === 'unpaid' && state.selectedSppIds.has(item.id)
  );
  const total = selectedItems.reduce((sum, i) => sum + i.jumlah, 0);

  $('spp-selected-badge').textContent = `${selectedItems.length} Item`;
  $('spp-total-amount').textContent = formatRupiah(total);

  const listEl = $('spp-selected-list');
  if (selectedItems.length === 0) {
    listEl.innerHTML = `<p class="text-light-on-surface-variant dark:text-dark-on-surface-variant italic">Belum ada cicilan dipilih. Centang satu atau lebih item di tabel.</p>`;
  } else {
    listEl.innerHTML = selectedItems
      .map(
        (i) => `
          <div class="flex items-start justify-between gap-2 pb-1.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant leading-snug">${escapeHtml(i.deskripsi)}</span>
            <span class="font-label text-label-sm tabular-nums shrink-0">${formatRupiah(i.jumlah)}</span>
          </div>`
      )
      .join('');
  }
}

async function handleSppNimLookup(e) {
  if (e) e.preventDefault();
  const input = $('spp-nim-input');
  const check = validateNim(input.value);
  if (!check.valid) {
    input.classList.add('input-error');
    setInlineError($('spp-nim-error'), check.message);
    $('spp-nim-result').hidden = true;
    state.activeSppStudent = null;
    return;
  }

  input.classList.remove('input-error');
  setInlineError($('spp-nim-error'), '');

  $('spp-nim-result').hidden = true;
  $('spp-nim-loading').hidden = false;
  $('spp-nim-btn').disabled = true;

  await simulateAsync();

  $('spp-nim-loading').hidden = true;
  $('spp-nim-btn').disabled = false;

  const student = sppData.byNim[check.normalized];
  if (!student) {
    state.activeSppStudent = null;
    setInlineError($('spp-nim-error'), `NIM "${check.normalized}" tidak terdaftar di database simulasi.`);
    showToast('NIM tidak ditemukan. Gunakan 231011400987, 210675432100, atau 221011400123.', 'error');
    return;
  }

  state.activeSppStudent = student;
  state.selectedSppIds = new Set();
  // Auto-centang item pertama yang belum lunas untuk kenyamanan demo
  const firstUnpaid = student.items.find((i) => getEffectiveSppItemStatus(i) === 'unpaid');
  if (firstUnpaid) state.selectedSppIds.add(firstUnpaid.id);

  renderSppInstallments();
  showToast(`Data cicilan SPP atas nama ${student.nama} dimuat.`, 'success');
}

function renderSppKodeCheckout() {
  renderMethodRadios(
    'spp-kode-method-box',
    state.sppKodeMethod,
    state.sppKodeBank,
    (m) => {
      state.sppKodeMethod = m;
      renderSppKodeCheckout();
    },
    (b) => {
      state.sppKodeBank = b;
      state.sppKodeMethod = 'va';
      renderSppKodeCheckout();
    },
    false
  );

  const btn = $('spp-kode-pay-btn');
  const totalEl = $('spp-kode-total');
  if (!state.activeSppCode) {
    totalEl.textContent = 'Rp 0';
    btn.disabled = true;
    return;
  }
  const isPaid = state.activeSppCode.effectiveStatus === 'paid';
  totalEl.textContent = formatRupiah(state.activeSppCode.jumlah);
  btn.disabled = isPaid;
}

function renderSppKodeResult(item) {
  const isPaid = item.effectiveStatus === 'paid';
  $('spp-kode-result').innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
      <div>
        <p class="font-mono text-mono-sm text-light-primary dark:text-dark-primary">${escapeHtml(item.code)}</p>
        <h3 class="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface mt-0.5">${escapeHtml(item.deskripsi)}</h3>
        <p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">${escapeHtml(item.code)} | ${escapeHtml(item.deskripsi)} | Semester ${escapeHtml(item.semester)} | ${isPaid ? 'Lunas' : 'Belum Lunas'}</p>
      </div>
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-label-sm ${isPaid ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}">
        <span class="w-1.5 h-1.5 rounded-full ${isPaid ? 'bg-success' : 'bg-warning'}"></span>
        ${isPaid ? 'Sudah Lunas' : 'Belum Lunas'}
      </span>
    </div>
    <dl class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-body-sm mt-4">
      <div><dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Nama Mahasiswa</dt><dd class="font-label text-label-md mt-0.5">${escapeHtml(item.nama)}</dd></div>
      <div><dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">NIM</dt><dd class="font-mono text-mono-sm mt-0.5">${escapeHtml(item.nim)}</dd></div>
      <div><dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Semester</dt><dd class="font-label text-label-md mt-0.5">${escapeHtml(item.semester)}</dd></div>
      <div><dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Jatuh Tempo</dt><dd class="font-label text-label-md tabular-nums mt-0.5">${escapeHtml(item.jatuhTempo)}</dd></div>
    </dl>
    <div class="mt-4 pt-4 receipt-divider flex items-center justify-between">
      <span class="font-title text-title-md">Total Tagihan</span>
      <span class="font-headline text-headline-lg text-light-primary dark:text-dark-primary tabular-nums">${formatRupiah(item.jumlah)}</span>
    </div>
    ${isPaid ? `<p class="mt-3 p-3 rounded-xl bg-success-container/70 text-on-success-container text-body-sm font-medium"><i class="fa-solid fa-circle-check mr-1.5"></i>Tagihan ini sudah Lunas dan tombol bayar dikunci.</p>` : ''}
  `;
  $('spp-kode-result').hidden = false;
}

async function handleSppKodeLookup(e) {
  if (e) e.preventDefault();
  const input = $('spp-kode-input');
  const val = input.value.trim();

  if (!/^\d{10,20}$/.test(val)) {
    input.classList.add('input-error');
    setInlineError($('spp-kode-error'), 'Kode tagihan harus berupa 10–20 digit angka (contoh: 986248962486438).');
    $('spp-kode-result').hidden = true;
    state.activeSppCode = null;
    renderSppKodeCheckout();
    return;
  }

  input.classList.remove('input-error');
  setInlineError($('spp-kode-error'), '');
  $('spp-kode-result').hidden = true;
  $('spp-kode-loading').hidden = false;
  $('spp-kode-btn').disabled = true;

  await simulateAsync();

  $('spp-kode-loading').hidden = true;
  $('spp-kode-btn').disabled = false;

  const found = sppData.byBillCode[val];
  if (!found) {
    state.activeSppCode = null;
    setInlineError($('spp-kode-error'), `Kode tagihan "${val}" tidak ditemukan. Coba 986248962486438.`);
    showToast('Kode tagihan SPP tidak ditemukan.', 'error');
    renderSppKodeCheckout();
    return;
  }

  state.activeSppCode = {
    ...found,
    effectiveStatus: found.status === 'paid' || Storage.isSppCodePaid(found.code) ? 'paid' : 'unpaid',
  };
  renderSppKodeResult(state.activeSppCode);
  renderSppKodeCheckout();
  showToast(`Kode tagihan ${found.deskripsi} berhasil ditemukan.`, 'success');
}

/* ---------- 9. FLOW 3: PULSA & PAKET DATA (6 Provider + Prefix Auto-Detect) ---------- */
function getActiveProvider() {
  return providerData.find((p) => p.id === state.selectedProviderId) || providerData[0];
}

function renderProviderGrid() {
  const grid = $('provider-grid');
  if (!grid) return;

  grid.innerHTML = providerData
    .map((p) => {
      const active = p.id === state.selectedProviderId;
      return `
        <button
          type="button"
          data-provider-id="${p.id}"
          aria-pressed="${active}"
          class="p-3 rounded-2xl border flex flex-col items-center justify-center gap-2 transition-all cursor-pointer ${
            active
              ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container/40 dark:bg-dark-primary-container/30 shadow-sm'
              : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:border-light-primary'
          }"
        >
          <span class="w-10 h-10 rounded-xl flex items-center justify-center text-white font-display font-bold text-xs shadow-sm" style="background:${p.color}">${escapeHtml(p.short)}</span>
          <span class="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface text-center leading-tight">${escapeHtml(p.name)}</span>
        </button>`;
    })
    .join('');

  grid.querySelectorAll('[data-provider-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedProviderId = btn.dataset.providerId;
      state.selectedPackageId = null;
      renderProviderGrid();
      renderPulsaProducts();
      checkProviderMismatch();
      renderPulsaPreview();
    });
  });
}

function checkProviderMismatch() {
  const errEl = $('provider-mismatch-error');
  const detected = state.detectedProviderId
    ? providerData.find((p) => p.id === state.detectedProviderId)
    : null;
  const selected = getActiveProvider();

  if (detected && selected && detected.id !== selected.id) {
    setInlineError(
      errEl,
      `Prefix nomor HP terdeteksi sebagai ${detected.name}, tetapi Anda memilih ${selected.name}. Ubah provider ke ${detected.name} atau periksa nomor HP Anda.`
    );
    return true;
  }
  setInlineError(errEl, '');
  return false;
}

function renderPulsaProducts() {
  const provider = getActiveProvider();
  const isPulsa = state.pulsaTab === 'pulsa';

  $('pulsa-tab-pulsa').setAttribute('aria-selected', String(isPulsa));
  $('pulsa-tab-data').setAttribute('aria-selected', String(!isPulsa));
  const actCls = 'px-5 py-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-primary dark:text-dark-primary font-label text-label-md shadow-sm cursor-pointer';
  const inactCls = 'px-5 py-2 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md cursor-pointer';
  $('pulsa-tab-pulsa').className = isPulsa ? actCls : inactCls;
  $('pulsa-tab-data').className = !isPulsa ? actCls : inactCls;

  $('pulsa-panel-nominal').hidden = !isPulsa;
  $('pulsa-panel-data').hidden = isPulsa;

  // Render 5 Nominal Pulsa Tetap
  const nomGrid = $('pulsa-nominal-grid');
  nomGrid.innerHTML = provider.pulsaNominals
    .map((nom) => {
      const active = state.selectedPulsaNominal === nom;
      return `
        <button type="button" data-nominal="${nom}" class="p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
          active
            ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container/40 dark:bg-dark-primary-container/30'
            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface hover:border-light-primary'
        }">
          <p class="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">${(nom / 1000)}rb</p>
          <p class="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-0.5">${formatRupiah(nom)}</p>
        </button>`;
    })
    .join('');

  nomGrid.querySelectorAll('[data-nominal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedPulsaNominal = Number(btn.dataset.nominal);
      $('pulsa-custom-input').value = '';
      renderPulsaProducts();
      renderPulsaPreview();
    });
  });

  // Render Paket Data per Provider
  const pkgGrid = $('data-package-grid');
  pkgGrid.innerHTML = provider.packages
    .map((pkg) => {
      const active = state.selectedPackageId === pkg.id;
      return `
        <button type="button" data-pkg-id="${pkg.id}" class="p-4 rounded-xl border text-left flex flex-col justify-between gap-2 transition-all cursor-pointer ${
          active
            ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary-container/40 dark:bg-dark-primary-container/30'
            : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface hover:border-light-primary'
        }">
          <div>
            <p class="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">${escapeHtml(pkg.name)}</p>
            <p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">${escapeHtml(pkg.detail)}</p>
          </div>
          <p class="font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">${formatRupiah(pkg.price)}</p>
        </button>`;
    })
    .join('');

  pkgGrid.querySelectorAll('[data-pkg-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedPackageId = btn.dataset.pkgId;
      renderPulsaProducts();
      renderPulsaPreview();
    });
  });
}

function getSelectedPulsaItem() {
  const provider = getActiveProvider();
  if (state.pulsaTab === 'pulsa') {
    const customVal = Number($('pulsa-custom-input').value);
    if (customVal >= 10000) {
      return {
        label: `Pulsa ${provider.name} ${formatRupiah(customVal)}`,
        detail: 'Isi Ulang Nominal Custom',
        price: Math.round(customVal),
      };
    }
    if (state.selectedPulsaNominal >= 10000) {
      return {
        label: `Pulsa ${provider.name} ${formatRupiah(state.selectedPulsaNominal)}`,
        detail: 'Isi Ulang Pulsa Reguler',
        price: state.selectedPulsaNominal,
      };
    }
    return null;
  }

  const pkg = provider.packages.find((p) => p.id === state.selectedPackageId);
  if (!pkg) return null;
  return {
    label: `${pkg.name} (${provider.name})`,
    detail: pkg.detail,
    price: pkg.price,
  };
}

function renderPulsaPreview() {
  renderMethodRadios(
    'pulsa-method-box',
    state.pulsaMethod,
    state.pulsaBank,
    (m) => {
      state.pulsaMethod = m;
      renderPulsaPreview();
    },
    (b) => {
      state.pulsaBank = b;
      state.pulsaMethod = 'va';
      renderPulsaPreview();
    },
    true
  );

  const provider = getActiveProvider();
  const item = getSelectedPulsaItem();
  const cleanPhone = state.phoneNumber.replace(/\D/g, '');

  $('pulsa-preview-phone').textContent = cleanPhone || '-';
  $('pulsa-preview-provider').textContent = provider.name;
  $('pulsa-preview-item').textContent = item ? item.label : 'Belum dipilih';
  $('pulsa-preview-admin').textContent = formatRupiah(provider.adminFee);
  $('pulsa-preview-total').textContent = item ? formatRupiah(item.price + provider.adminFee) : 'Rp 0';
}

function handlePhoneInput(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  state.phoneNumber = digits;
  const input = $('phone-input');
  if (input.value !== digits) input.value = digits;

  const detected = detectProviderByPhone(digits);
  const pill = $('detected-provider-pill');
  if (detected) {
    const changed = state.detectedProviderId !== detected.id;
    state.detectedProviderId = detected.id;
    // Otomatis pilih provider saat prefix cocok
    if (changed) {
      state.selectedProviderId = detected.id;
      state.selectedPackageId = null;
      renderProviderGrid();
      renderPulsaProducts();
    }
    pill.innerHTML = `<span class="w-2 h-2 rounded-full" style="background:${detected.color}"></span><span>Terdeteksi: ${escapeHtml(detected.name)}</span>`;
    pill.hidden = false;
  } else {
    state.detectedProviderId = null;
    pill.hidden = true;
  }

  if (digits.length >= 4 && !digits.startsWith('08')) {
    input.classList.add('input-error');
    setInlineError($('phone-error'), 'Nomor HP Indonesia harus diawali 08.');
  } else if (digits.length > 0 && digits.length < 10) {
    input.classList.remove('input-error');
    setInlineError($('phone-error'), '');
  } else {
    input.classList.remove('input-error');
    setInlineError($('phone-error'), '');
  }

  checkProviderMismatch();
  renderPulsaPreview();
}

/* ---------- 10. MODAL ENGINE (Escape + Backdrop + QRIS Cleanup) ---------- */
function openModal(id) {
  const modal = $(id);
  if (!modal) return;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  // Fokus ke tombol close pertama untuk aksesibilitas
  const focusable = modal.querySelector('button:not([disabled]), input:not([disabled])');
  if (focusable) setTimeout(() => focusable.focus(), 50);
}

function closeModal(id) {
  const modal = $(id);
  if (!modal) return;
  modal.hidden = true;
  if (id === 'payment-modal') {
    stopQrisTimer();
  }
  const anyOpen = ['payment-modal', 'receipt-modal', 'confirm-modal', 'profile-modal'].some(
    (mId) => !$(mId)?.hidden
  );
  if (!anyOpen) document.body.style.overflow = '';
}

function showConfirmModal(title, message, onConfirm) {
  $('confirm-modal-title').textContent = title;
  $('confirm-modal-message').textContent = message;
  state.confirmCallback = onConfirm;
  openModal('confirm-modal');
}

/* ---------- 11. PAYMENT INSTRUCTION MODAL (VA / QRIS / TELLER) ---------- */
function stopQrisTimer() {
  if (state.qrisTimerId) {
    clearInterval(state.qrisTimerId);
    state.qrisTimerId = null;
  }
}

function startQrisTimer() {
  stopQrisTimer();
  state.qrisSecondsLeft = 300; // 5 menit
  state.qrisExpired = false;

  const badge = $('qris-timer-badge');
  const textEl = $('qris-countdown-text');
  badge.hidden = false;
  badge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-mono text-label-sm tabular-nums';
  textEl.textContent = formatCountdown(state.qrisSecondsLeft);

  state.qrisTimerId = setInterval(() => {
    state.qrisSecondsLeft -= 1;
    if (state.qrisSecondsLeft <= 0) {
      stopQrisTimer();
      state.qrisExpired = true;
      textEl.textContent = '00:00';
      badge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-on-error-container font-mono text-label-sm tabular-nums';
      renderQrisExpiredState();
      return;
    }
    textEl.textContent = formatCountdown(state.qrisSecondsLeft);
  }, 1000);
}

function renderQrisCode(payloadText) {
  const wrap = $('qris-canvas-wrapper');
  if (!wrap) return;
  wrap.innerHTML = '';

  if (typeof QRCode !== 'undefined') {
    new QRCode(wrap, {
      text: payloadText,
      width: 168,
      height: 168,
      colorDark: '#0F172A',
      colorLight: '#FFFFFF',
      correctLevel: QRCode.CorrectLevel.M,
    });
  } else {
    wrap.innerHTML = `<div class="w-40 h-40 flex flex-col items-center justify-center text-center text-xs text-slate-600 p-2"><i class="fa-solid fa-qrcode text-4xl mb-2"></i><span>QR Simulasi<br>${escapeHtml(payloadText.slice(0, 18))}</span></div>`;
  }
}

function renderQrisExpiredState() {
  const container = $('qris-content-area');
  if (!container) return;
  container.innerHTML = `
    <div class="p-6 rounded-2xl border border-dashed border-error bg-error-container/30 flex flex-col items-center text-center gap-3">
      <span class="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center"><i class="fa-regular fa-clock text-xl"></i></span>
      <div>
        <p class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Kode QRIS Kedaluwarsa</p>
        <p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">Batas waktu 5 menit telah habis. Silakan buat ulang kode QR baru.</p>
      </div>
      <button type="button" id="qris-regenerate-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer">
        <i class="fa-solid fa-rotate-right text-xs"></i> Generate Ulang QR
      </button>
    </div>`;
  $('confirm-payment-btn').disabled = true;
  $('qris-regenerate-btn')?.addEventListener('click', () => {
    renderPaymentModalBody(state.activePaymentPayload);
  });
}

function renderPaymentModalBody(payload) {
  const body = $('payment-modal-body');
  const confirmBtn = $('confirm-payment-btn');
  confirmBtn.disabled = false;
  confirmBtn.innerHTML = `<i class="fa-solid fa-circle-check text-sm" aria-hidden="true"></i><span>Saya Sudah Bayar / Konfirmasi</span>`;
  stopQrisTimer();
  $('qris-timer-badge').hidden = true;

  if (payload.method === 'va') {
    const bank = paymentConfig.banks.find((b) => b.code === state.activePaymentBank) || paymentConfig.banks[0];
    state.activeVaNumber = generateVirtualAccount(bank.code, payload.target);

    body.innerHTML = `
      <div class="flex flex-wrap gap-1.5" role="group" aria-label="Pilih bank Virtual Account">
        ${paymentConfig.banks
          .map(
            (b) => `
            <button type="button" data-modal-bank="${b.code}" class="px-3 py-1.5 rounded-xl border font-label text-label-sm cursor-pointer transition-colors ${
              b.code === bank.code
                ? 'border-light-primary dark:border-dark-primary bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary'
            }">${b.code}</button>`
          )
          .join('')}
      </div>

      <div class="p-4 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <span class="font-label text-label-lg">${escapeHtml(bank.name)}</span>
          <span class="font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">${formatRupiah(payload.total)}</span>
        </div>
        <div class="p-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex items-center justify-between gap-2">
          <span id="modal-va-text" class="font-mono text-title-md tracking-wider tabular-nums select-all">${escapeHtml(state.activeVaNumber)}</span>
          <button type="button" id="copy-va-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-sm cursor-pointer shrink-0">
            <i class="fa-regular fa-copy text-xs" aria-hidden="true"></i> Salin
          </button>
        </div>
      </div>

      <details open class="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
        <summary class="px-4 py-3 flex items-center justify-between font-label text-label-md cursor-pointer">
          <span>Cara Transfer via ${escapeHtml(bank.name)}</span>
          <i class="fa-solid fa-chevron-down accordion-chevron text-xs text-light-outline" aria-hidden="true"></i>
        </summary>
        <ol class="px-4 pb-4 pl-8 list-decimal flex flex-col gap-1.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          ${bank.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
        </ol>
      </details>
    `;

    body.querySelectorAll('[data-modal-bank]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activePaymentBank = btn.dataset.modalBank;
        renderPaymentModalBody(payload);
      });
    });
    $('copy-va-btn')?.addEventListener('click', () => {
      copyToClipboard(state.activeVaNumber.replace(/\s/g, ''), `Nomor ${bank.name} disalin!`);
    });
    return;
  }

  if (payload.method === 'qris') {
    const qrisPayload = `KANKUBAYAR|${payload.category}|${payload.target}|RP${payload.total}|${Date.now()}`;
    body.innerHTML = `
      <div id="qris-content-area" class="p-5 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface flex flex-col items-center text-center gap-3">
        <div class="w-full flex items-center justify-between">
          <span class="font-label text-label-md">QRIS Nasional (Simulasi)</span>
          <span class="font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">${formatRupiah(payload.total)}</span>
        </div>
        <div id="qris-canvas-wrapper" aria-label="Kode QRIS pembayaran simulasi"></div>
        <p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">NMID: ID102030405060 • KanKuBayar Merchant</p>
        <p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Pindai QR di atas menggunakan aplikasi e-wallet atau mobile banking, lalu klik tombol konfirmasi di bawah.</p>
      </div>
    `;
    renderQrisCode(qrisPayload);
    startQrisTimer();
    return;
  }

  // Teller / Kasir
  state.activeTellerCode = generateTellerCode();
  body.innerHTML = `
    <div class="p-4 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface flex flex-col gap-3">
      <div class="flex items-center justify-between">
        <span class="font-label text-label-lg">Kode Pembayaran Teller / Kasir</span>
        <span class="font-headline text-title-md text-light-primary dark:text-dark-primary tabular-nums">${formatRupiah(payload.total)}</span>
      </div>
      <div class="p-3.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex items-center justify-between gap-2">
        <span class="font-mono text-headline-md tracking-widest select-all">${escapeHtml(state.activeTellerCode)}</span>
        <button type="button" id="copy-teller-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-sm cursor-pointer shrink-0">
          <i class="fa-regular fa-copy text-xs" aria-hidden="true"></i> Salin
        </button>
      </div>
    </div>

    <div class="flex flex-col gap-2">
      <p class="font-label text-label-md">Lokasi Kantor &amp; Loket Mitra (Simulasi):</p>
      <ul class="flex flex-col gap-2 text-body-sm">
        ${paymentConfig.tellerLocations
          .map(
            (loc) => `
            <li class="p-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex gap-3">
              <i class="fa-solid fa-location-dot text-light-primary dark:text-dark-primary mt-0.5 shrink-0" aria-hidden="true"></i>
              <div class="min-w-0">
                <p class="font-label text-label-md">${escapeHtml(loc.name)}</p>
                <p class="text-light-on-surface-variant dark:text-dark-on-surface-variant text-[12px]">${escapeHtml(loc.address)}</p>
                <p class="text-light-outline text-[11px] mt-0.5"><i class="fa-regular fa-clock mr-1"></i>${escapeHtml(loc.hours)}</p>
              </div>
            </li>`
          )
          .join('')}
      </ul>
    </div>
  `;
  $('copy-teller-btn')?.addEventListener('click', () => {
    copyToClipboard(state.activeTellerCode, 'Kode pembayaran Teller disalin!');
  });
}

function openPaymentModal(payload) {
  state.activePaymentPayload = payload;
  state.activePaymentBank = payload.bank || 'BCA';

  $('payment-modal-subtitle').textContent = `${payload.serviceName} • ${payload.target}`;
  $('payment-modal-saldo').textContent = formatRupiah(state.saldo);

  renderPaymentModalBody(payload);
  openModal('payment-modal');
}

async function handleConfirmPayment() {
  const payload = state.activePaymentPayload;
  if (!payload) return;

  if (payload.method === 'qris' && state.qrisExpired) {
    showToast('Kode QRIS sudah kedaluwarsa. Silakan generate ulang QR.', 'error');
    return;
  }

  // Cek kecukupan saldo simulasi
  if (state.saldo < payload.total) {
    showToast(`Saldo simulasi tidak cukup (${formatRupiah(state.saldo)}). Klik "Top Up Simulasi" di Beranda.`, 'error', 4500);
    return;
  }

  const btn = $('confirm-payment-btn');
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><span>Memproses pembayaran...</span>`;

  await simulateAsync(1200);
  stopQrisTimer();

  // Kurangi saldo simulasi & simpan ke localStorage
  state.saldo = Math.max(0, state.saldo - payload.total);
  Storage.setSaldo(state.saldo);

  // Tandai tagihan / cicilan sebagai Lunas di localStorage
  if (payload.onPaid) payload.onPaid();

  // Tentukan label metode pembayaran lengkap
  let methodLabel = 'QRIS';
  let refDetail = '';
  if (payload.method === 'va') {
    methodLabel = `${state.activePaymentBank} Virtual Account`;
    refDetail = `VA: ${state.activeVaNumber}`;
  } else if (payload.method === 'teller') {
    methodLabel = 'Bayar di Teller / Kasir';
    refDetail = `Kode: ${state.activeTellerCode}`;
  }

  const now = new Date();
  const txRecord = {
    id: generateTransactionId(),
    timestamp: now.getTime(),
    dateLabel: formatTanggal(now, true),
    category: payload.category,
    serviceName: payload.serviceName,
    target: payload.target,
    customerName: payload.customerName || state.profile.nama,
    detail: refDetail ? `${payload.detail} • ${refDetail}` : payload.detail,
    method: methodLabel,
    subtotal: payload.subtotal,
    denda: payload.denda || 0,
    adminFee: payload.adminFee || 0,
    total: payload.total,
    status: 'Lunas',
  };

  state.history.unshift(txRecord);
  Storage.setHistory(state.history);

  // Sinkronkan seluruh UI
  renderWallet();
  renderProfileUI();
  renderBerandaRecentTable();
  renderBerandaChart();
  if (state.currentView === 'riwayat') renderRiwayatSection();

  closeModal('payment-modal');
  showToast(`Pembayaran ${payload.serviceName} sebesar ${formatRupiah(payload.total)} berhasil!`, 'success', 4000);
  openReceiptModal(txRecord);
}

/* ---------- 12. RECEIPT MODAL (Print + jsPDF Export) ---------- */
function openReceiptModal(tx) {
  state.activeReceiptTx = tx;
  $('receipt-total-display').textContent = formatRupiah(tx.total);

  const rows = [
    ['ID Transaksi', tx.id, true],
    ['Tanggal & Waktu', tx.dateLabel, false],
    ['Layanan', tx.serviceName, false],
    ['Tujuan / ID', tx.target, true],
    ['Nama Pelanggan', tx.customerName || '-', false],
    ['Keterangan', tx.detail || '-', false],
    ['Metode Bayar', tx.method, false],
    ['Subtotal', formatRupiah(tx.subtotal ?? tx.total), false],
  ];
  if (tx.denda > 0) rows.push(['Denda', formatRupiah(tx.denda), false]);
  if (tx.adminFee > 0) rows.push(['Biaya Admin', formatRupiah(tx.adminFee), false]);

  $('receipt-details-list').innerHTML = rows
    .map(
      ([label, val, isMono]) => `
        <div class="flex items-start justify-between gap-4">
          <dt class="text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">${escapeHtml(label)}</dt>
          <dd class="${isMono ? 'font-mono text-mono-sm' : 'font-label text-label-md'} text-right text-light-on-surface dark:text-dark-on-surface break-words">${escapeHtml(val)}</dd>
        </div>`
    )
    .join('');

  openModal('receipt-modal');
}

function downloadReceiptPDF() {
  const tx = state.activeReceiptTx;
  if (!tx) return;

  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Library jsPDF gagal dimuat. Periksa koneksi internet untuk CDN.', 'error');
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' });
  const w = doc.internal.pageSize.getWidth();

  // Header Brand
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, w, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('KanKuBayar', 14, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Bukti Pembayaran Simulasi (Client-Side Demo)', 14, 22);

  // Badge Berhasil
  doc.setFillColor(209, 250, 229);
  doc.roundedRect(w - 42, 10, 28, 9, 4, 4, 'F');
  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('BERHASIL', w - 28, 16, { align: 'center' });

  // Total
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Total Pembayaran', 14, 42);
  doc.setTextColor(15, 118, 110);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(formatRupiah(tx.total), 14, 51);

  // Garis pemisah
  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([2, 2], 0);
  doc.line(14, 57, w - 14, 57);
  doc.setLineDashPattern([], 0);

  // Rincian
  let y = 66;
  const pdfRows = [
    ['ID Transaksi', tx.id],
    ['Tanggal & Waktu', tx.dateLabel],
    ['Kategori', tx.category],
    ['Layanan', tx.serviceName],
    ['Nomor / ID Tujuan', tx.target],
    ['Nama', tx.customerName || '-'],
    ['Metode Bayar', tx.method],
    ['Subtotal', formatRupiah(tx.subtotal ?? tx.total)],
  ];
  if (tx.denda > 0) pdfRows.push(['Denda', formatRupiah(tx.denda)]);
  if (tx.adminFee > 0) pdfRows.push(['Biaya Admin', formatRupiah(tx.adminFee)]);
  pdfRows.push(['Total Dibayar', formatRupiah(tx.total)]);

  doc.setFontSize(9.5);
  pdfRows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(k, 14, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(String(v), w - 65);
    doc.text(wrapped, w - 14, y, { align: 'right' });
    y += Math.max(7, wrapped.length * 5 + 2);
  });

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(14, y + 6, w - 14, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Catatan: Dokumen ini adalah bukti transaksi simulasi akademik (bukan uang nyata).', w / 2, y + 14, { align: 'center' });
  doc.text('KanKuBayar • UAS Pemrograman 2 — Dipo Arya Mukti (231011400987)', w / 2, y + 19, { align: 'center' });

  doc.save(`Struk-KanKuBayar-${tx.id}.pdf`);
  showToast(`PDF struk ${tx.id} berhasil diunduh!`, 'success');
}

/* ---------- 13. RIWAYAT TRANSAKSI & CHART.JS ---------- */
function renderRiwayatChart() {
  const canvas = $('riwayat-bar-chart');
  if (!canvas || typeof Chart === 'undefined') return;

  const { sorted, grandTotal } = computeCategoryTotals();
  const summaryEl = $('riwayat-chart-summary');
  const isDark = document.documentElement.classList.contains('dark');

  if (state.riwayatChart) {
    state.riwayatChart.destroy();
    state.riwayatChart = null;
  }

  const allCats = ['SPP', 'PLN', 'PDAM', 'Internet', 'Pulsa/Data', 'Seminar'];
  const catMap = Object.fromEntries(sorted);
  const labels = allCats;
  const data = allCats.map((c) => catMap[c] || 0);
  const colors = allCats.map((c) => getCategoryBadgeMeta(c).color);

  if (summaryEl) {
    if (grandTotal === 0) {
      summaryEl.innerHTML = `<p class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant italic">Belum ada data pengeluaran. Grafik akan terisi otomatis setelah transaksi berhasil.</p>`;
    } else {
      summaryEl.innerHTML = sorted
        .map(([cat, val]) => {
          const pct = Math.round((val / grandTotal) * 100);
          const meta = getCategoryBadgeMeta(cat);
          return `
            <div class="flex flex-col gap-1">
              <div class="flex justify-between text-body-sm">
                <span class="font-label text-label-sm">${escapeHtml(meta.label)}</span>
                <span class="font-label text-label-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">${pct}% (${formatRupiah(val)})</span>
              </div>
              <div class="h-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container overflow-hidden">
                <div class="h-full rounded-full transition-all" style="width:${pct}%; background:${meta.color}"></div>
              </div>
            </div>`;
        })
        .join('');
    }
  }

  state.riwayatChart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Total Pengeluaran (Rp)',
          data,
          backgroundColor: colors,
          borderRadius: 8,
          maxBarThickness: 32,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => formatRupiah(ctx.parsed.x),
          },
        },
      },
      scales: {
        x: {
          grid: { color: isDark ? 'rgba(51,65,85,0.6)' : 'rgba(226,232,240,0.9)' },
          ticks: {
            color: isDark ? '#94A3B8' : '#475569',
            callback: (val) => (val >= 1000000 ? `${val / 1000000}jt` : `${val / 1000}rb`),
          },
        },
        y: {
          grid: { display: false },
          ticks: { color: isDark ? '#F1F5F9' : '#0F172A', font: { weight: '600' } },
        },
      },
    },
  });
}

function renderRiwayatTable() {
  const q = ($('history-search')?.value || '').trim().toLowerCase();
  const cat = $('history-filter-cat')?.value || 'all';
  const status = $('history-filter-status')?.value || 'all';
  const sort = $('history-sort')?.value || 'newest';

  let rows = state.history.filter((tx) => {
    const matchQ =
      !q ||
      tx.id.toLowerCase().includes(q) ||
      tx.serviceName.toLowerCase().includes(q) ||
      tx.target.toLowerCase().includes(q) ||
      (tx.customerName || '').toLowerCase().includes(q);
    const matchCat = cat === 'all' || tx.category === cat;
    const matchStatus = status === 'all' || tx.status === status;
    return matchQ && matchCat && matchStatus;
  });

  if (sort === 'newest') rows.sort((a, b) => b.timestamp - a.timestamp);
  else if (sort === 'oldest') rows.sort((a, b) => a.timestamp - b.timestamp);
  else if (sort === 'highest') rows.sort((a, b) => b.total - a.total);
  else if (sort === 'lowest') rows.sort((a, b) => a.total - b.total);

  const wrap = $('history-table-wrap');
  const empty = $('history-empty-state');
  const tbody = $('history-tbody');

  if (rows.length === 0) {
    wrap.hidden = true;
    empty.hidden = false;
    tbody.innerHTML = '';
    return;
  }

  wrap.hidden = false;
  empty.hidden = true;

  tbody.innerHTML = rows
    .map((tx) => {
      const isLunas = tx.status === 'Lunas';
      return `
        <tr class="hover:bg-light-surface-container-low/70 dark:hover:bg-dark-surface-container-low/70 transition-colors">
          <td class="py-3.5 px-4 font-mono text-mono-sm whitespace-nowrap">${escapeHtml(tx.id)}</td>
          <td class="py-3.5 px-4 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap tabular-nums">${escapeHtml(tx.dateLabel)}</td>
          <td class="py-3.5 px-4">
            <p class="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">${escapeHtml(tx.serviceName)}</p>
            <p class="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">${escapeHtml(tx.target)}</p>
          </td>
          <td class="py-3.5 px-4 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">${escapeHtml(tx.method)}</td>
          <td class="py-3.5 px-4 text-right font-label text-label-md tabular-nums whitespace-nowrap">${formatRupiah(tx.total)}</td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm ${isLunas ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}">
              <span class="w-1.5 h-1.5 rounded-full ${isLunas ? 'bg-success' : 'bg-warning'}"></span>
              ${escapeHtml(tx.status)}
            </span>
          </td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <button type="button" data-view-receipt="${escapeHtml(tx.id)}" class="px-3 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary hover:bg-light-primary-container dark:hover:bg-dark-primary-container font-label text-label-sm cursor-pointer transition-colors">
              <i class="fa-solid fa-receipt mr-1 text-[11px]" aria-hidden="true"></i>Lihat Struk
            </button>
          </td>
        </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-view-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tx = state.history.find((t) => t.id === btn.dataset.viewReceipt);
      if (tx) openReceiptModal(tx);
    });
  });
}

function renderRiwayatSection() {
  const { sorted, grandTotal, successCount } = computeCategoryTotals();
  $('kpi-count').textContent = `${state.history.length} Transaksi`;
  $('kpi-total').textContent = formatRupiah(grandTotal);
  $('kpi-success').textContent = `${successCount} Lunas`;
  $('kpi-top-cat').textContent = sorted.length > 0 ? getCategoryBadgeMeta(sorted[0][0]).label : '-';

  renderRiwayatChart();
  renderRiwayatTable();
}

/* ---------- 14. FAQ RENDERER ---------- */
function renderFaq() {
  const wrap = $('faq-container');
  if (!wrap) return;
  wrap.innerHTML = faqData
    .map(
      (item, idx) => `
        <details ${idx === 0 ? 'open' : ''} class="bk-card overflow-hidden">
          <summary class="px-5 py-4 flex items-center justify-between gap-4 font-title text-title-md text-light-on-surface dark:text-dark-on-surface cursor-pointer hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container-low/50">
            <span>${escapeHtml(item.q)}</span>
            <i class="fa-solid fa-chevron-down accordion-chevron text-xs text-light-outline shrink-0" aria-hidden="true"></i>
          </summary>
          <div class="px-5 pb-4 font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            ${escapeHtml(item.a)}
          </div>
        </details>`
    )
    .join('');
}

/* ---------- 15. Event Binding & Initialization ---------- */
function bindEvents() {
  // Navigation links & buttons
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(el.dataset.nav);
    });
  });

  // Quick access cards on Beranda
  document.querySelectorAll('[data-quick-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(btn.dataset.quickTarget, {
        billCategory: btn.dataset.quickCat || undefined,
      });
    });
  });

  // Sidebar mobile toggle
  $('sidebar-open-btn')?.addEventListener('click', () => toggleSidebar(true));
  $('sidebar-close-btn')?.addEventListener('click', () => toggleSidebar(false));
  $('sidebar-backdrop')?.addEventListener('click', () => toggleSidebar(false));

  // Theme toggle
  $('theme-toggle-btn')?.addEventListener('click', toggleTheme);

  // Notification dropdown
  const notifBtn = $('notif-btn');
  const notifPanel = $('notif-panel');
  notifBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = notifPanel.hidden;
    notifPanel.hidden = !open;
    notifBtn.setAttribute('aria-expanded', String(open));
  });
  $('notif-mark-read')?.addEventListener('click', () => {
    $('notif-dot').hidden = true;
    notifPanel.hidden = true;
    notifBtn.setAttribute('aria-expanded', 'false');
    showToast('Semua notifikasi ditandai sudah dibaca.', 'info', 2200);
  });
  document.addEventListener('click', (e) => {
    if (notifPanel && !notifPanel.hidden && !notifPanel.contains(e.target) && !notifBtn.contains(e.target)) {
      notifPanel.hidden = true;
      notifBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // Wallet actions
  $('toggle-balance-btn')?.addEventListener('click', () => {
    state.balanceHidden = !state.balanceHidden;
    renderWallet();
  });
  $('topup-sim-btn')?.addEventListener('click', () => {
    state.saldo += 250000;
    Storage.setSaldo(state.saldo);
    renderWallet();
    showToast('Top Up Simulasi +Rp 250.000 berhasil ditambahkan!', 'success');
  });
  $('reset-saldo-btn')?.addEventListener('click', () => {
    showConfirmModal(
      'Reset Saldo Simulasi?',
      `Saldo saat ini (${formatRupiah(state.saldo)}) akan dikembalikan ke nilai awal ${formatRupiah(DEFAULT_SALDO)}.`,
      () => {
        state.saldo = DEFAULT_SALDO;
        Storage.setSaldo(state.saldo);
        renderWallet();
        showToast('Saldo simulasi dikembalikan ke Rp 5.750.000.', 'info');
      }
    );
  });

  // Promo carousel
  document.querySelectorAll('.promo-dot').forEach((dot) => {
    dot.addEventListener('click', () => setPromo(Number(dot.dataset.promo)));
  });
  $('promo-next-btn')?.addEventListener('click', () => setPromo(state.promoIndex + 1));

  // Bill payment flow
  document.querySelectorAll('.bill-cat-card').forEach((card) => {
    card.addEventListener('click', () => selectBillCategory(card.dataset.billCat));
  });
  $('bill-lookup-form')?.addEventListener('submit', handleBillLookup);
  $('bill-id-input')?.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (!val) {
      e.target.classList.remove('input-error');
      setInlineError($('bill-id-error'), '');
      return;
    }
    const res = validateBillId(state.billCategory, val);
    e.target.classList.toggle('input-error', !res.valid);
    setInlineError($('bill-id-error'), res.valid ? '' : res.message);
  });
  $('bill-pay-btn')?.addEventListener('click', () => {
    if (!state.activeBill) return;
    if (state.activeBill.effectiveStatus === 'paid') {
      showToast('Tagihan ini sudah Lunas dan tidak bisa dibayar ulang.', 'warning');
      return;
    }
    if (!state.billMethod) {
      showToast('Pilih metode pembayaran terlebih dahulu (VA, QRIS, atau Teller)!', 'error');
      highlightMethodError('bill-method-box');
      return;
    }
    const b = state.activeBill;
    const total = b.tagihanPokok + b.denda + b.adminFee;
    const meta = billCategoryMeta[b.category];
    openPaymentModal({
      category: meta.shortLabel,
      serviceName: `${meta.label} (${b.nama})`,
      target: b.id,
      customerName: b.nama,
      detail: `Periode ${b.periode}`,
      subtotal: b.tagihanPokok,
      denda: b.denda,
      adminFee: b.adminFee,
      total,
      method: state.billMethod,
      bank: state.billBank,
      onPaid: () => {
        Storage.markBillPaid(b.category, b.id);
        b.effectiveStatus = 'paid';
        renderBillResult(b);
        updateBillCheckoutUI();
      },
    });
  });

  // SPP flow
  $('spp-tab-nim')?.addEventListener('click', () => switchSppMode('nim'));
  $('spp-tab-kode')?.addEventListener('click', () => switchSppMode('kode'));
  $('spp-nim-form')?.addEventListener('submit', handleSppNimLookup);
  $('spp-kode-form')?.addEventListener('submit', handleSppKodeLookup);

  document.querySelectorAll('[data-fill-nim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('spp-nim-input').value = btn.dataset.fillNim;
      $('spp-nim-input').classList.remove('input-error');
      setInlineError($('spp-nim-error'), '');
    });
  });
  document.querySelectorAll('[data-fill-kode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('spp-kode-input').value = btn.dataset.fillKode;
      $('spp-kode-input').classList.remove('input-error');
      setInlineError($('spp-kode-error'), '');
    });
  });
  $('spp-select-all')?.addEventListener('change', (e) => {
    const student = state.activeSppStudent;
    if (!student) return;
    if (e.target.checked) {
      student.items.forEach((i) => {
        if (getEffectiveSppItemStatus(i) === 'unpaid') state.selectedSppIds.add(i.id);
      });
    } else {
      state.selectedSppIds.clear();
    }
    renderSppInstallments();
  });
  $('spp-nim-pay-btn')?.addEventListener('click', () => {
    const student = state.activeSppStudent;
    if (!student) return;
    const selected = student.items.filter(
      (i) => getEffectiveSppItemStatus(i) === 'unpaid' && state.selectedSppIds.has(i.id)
    );
    if (selected.length === 0) {
      showToast('Pilih minimal satu cicilan SPP yang Belum Lunas!', 'error');
      return;
    }
    if (!state.sppNimMethod) {
      showToast('Pilih metode pembayaran terlebih dahulu (VA, QRIS, atau Teller)!', 'error');
      highlightMethodError('spp-nim-method-box');
      return;
    }
    const total = selected.reduce((sum, i) => sum + i.jumlah, 0);
    openPaymentModal({
      category: 'SPP',
      serviceName: `SPP / Biaya Kuliah (${selected.length} Item)`,
      target: `NIM ${student.nim}`,
      customerName: student.nama,
      detail: `${student.prodi} • ${selected.map((s) => s.deskripsi.split('-').pop().trim()).join(', ')}`,
      subtotal: total,
      denda: 0,
      adminFee: 0,
      total,
      method: state.sppNimMethod,
      bank: state.sppNimBank,
      onPaid: () => {
        selected.forEach((item) => Storage.markSppItemPaid(item.id));
        state.selectedSppIds.clear();
        renderSppInstallments();
      },
    });
  });

  $('spp-kode-pay-btn')?.addEventListener('click', () => {
    const item = state.activeSppCode;
    if (!item) return;
    if (item.effectiveStatus === 'paid') {
      showToast('Tagihan ini sudah Lunas.', 'warning');
      return;
    }
    if (!state.sppKodeMethod) {
      showToast('Pilih metode pembayaran terlebih dahulu!', 'error');
      highlightMethodError('spp-kode-method-box');
      return;
    }
    openPaymentModal({
      category: 'SPP',
      serviceName: `${item.deskripsi} (Sem. ${item.semester})`,
      target: item.code,
      customerName: item.nama,
      detail: `NIM ${item.nim} • ${item.prodi}`,
      subtotal: item.jumlah,
      denda: 0,
      adminFee: 0,
      total: item.jumlah,
      method: state.sppKodeMethod,
      bank: state.sppKodeBank,
      onPaid: () => {
        Storage.markSppCodePaid(item.code);
        item.effectiveStatus = 'paid';
        renderSppKodeResult(item);
        renderSppKodeCheckout();
      },
    });
  });

  // Pulsa & Paket Data flow
  $('phone-input')?.addEventListener('input', (e) => handlePhoneInput(e.target.value));
  document.querySelectorAll('[data-fill-phone]').forEach((btn) => {
    btn.addEventListener('click', () => handlePhoneInput(btn.dataset.fillPhone));
  });
  $('pulsa-tab-pulsa')?.addEventListener('click', () => {
    state.pulsaTab = 'pulsa';
    renderPulsaProducts();
    renderPulsaPreview();
  });
  $('pulsa-tab-data')?.addEventListener('click', () => {
    state.pulsaTab = 'data';
    if (!state.selectedPackageId) {
      state.selectedPackageId = getActiveProvider().packages[0]?.id || null;
    }
    renderPulsaProducts();
    renderPulsaPreview();
  });
  $('pulsa-custom-input')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (v > 0) state.selectedPulsaNominal = 0;
    renderPulsaPreview();
  });
  $('pulsa-pay-btn')?.addEventListener('click', () => {
    const phoneCheck = validatePhone(state.phoneNumber);
    if (!phoneCheck.valid) {
      $('phone-input').classList.add('input-error');
      setInlineError($('phone-error'), phoneCheck.message);
      showToast(phoneCheck.message, 'error');
      return;
    }
    if (checkProviderMismatch()) {
      showToast('Provider tidak cocok dengan prefix nomor HP!', 'error');
      return;
    }
    const item = getSelectedPulsaItem();
    if (!item) {
      showToast(
        state.pulsaTab === 'pulsa'
          ? 'Pilih nominal pulsa atau isi nominal custom minimal Rp 10.000.'
          : 'Pilih salah satu paket data terlebih dahulu.',
        'error'
      );
      return;
    }
    if (!state.pulsaMethod) {
      showToast('Pilih metode pembayaran terlebih dahulu!', 'error');
      highlightMethodError('pulsa-method-box');
      return;
    }
    const provider = getActiveProvider();
    openPaymentModal({
      category: 'Pulsa/Data',
      serviceName: item.label,
      target: phoneCheck.normalized,
      customerName: state.profile.nama,
      detail: item.detail,
      subtotal: item.price,
      denda: 0,
      adminFee: provider.adminFee,
      total: item.price + provider.adminFee,
      method: state.pulsaMethod,
      bank: state.pulsaBank,
    });
  });

  // Payment & Receipt modals
  $('confirm-payment-btn')?.addEventListener('click', handleConfirmPayment);
  $('receipt-print-btn')?.addEventListener('click', () => window.print());
  $('receipt-pdf-btn')?.addEventListener('click', downloadReceiptPDF);

  // Confirm modal
  $('confirm-modal-yes-btn')?.addEventListener('click', () => {
    const cb = state.confirmCallback;
    state.confirmCallback = null;
    closeModal('confirm-modal');
    if (typeof cb === 'function') cb();
  });

  // Close modal triggers
  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => closeModal(el.dataset.closeModal));
  });

  // Riwayat filters & actions
  ['history-search', 'history-filter-cat', 'history-filter-status', 'history-sort'].forEach((id) => {
    $(id)?.addEventListener(id === 'history-search' ? 'input' : 'change', renderRiwayatTable);
  });
  $('toggle-riwayat-chart-btn')?.addEventListener('click', () => {
    const body = $('riwayat-chart-body');
    const btn = $('toggle-riwayat-chart-btn');
    const willHide = !body.hidden;
    body.hidden = willHide;
    btn.querySelector('i').className = willHide ? 'fa-solid fa-chevron-down text-[11px]' : 'fa-solid fa-chevron-up text-[11px]';
    btn.querySelector('span').textContent = willHide ? 'Tampilkan' : 'Sembunyikan';
  });
  $('clear-history-btn')?.addEventListener('click', () => {
    if (state.history.length === 0) {
      showToast('Riwayat transaksi sudah kosong.', 'info');
      return;
    }
    showConfirmModal(
      'Hapus Semua Riwayat?',
      'Seluruh riwayat transaksi simulasi akan dihapus dari localStorage. Tindakan ini tidak dapat dibatalkan.',
      () => {
        state.history = [];
        Storage.setHistory([]);
        renderProfileUI();
        renderBerandaRecentTable();
        renderBerandaChart();
        renderRiwayatSection();
        showToast('Seluruh riwayat transaksi berhasil dihapus.', 'info');
      }
    );
  });
  $('restore-history-btn')?.addEventListener('click', () => {
    state.history = [...defaultTransactions];
    Storage.setHistory(state.history);
    $('history-search').value = '';
    $('history-filter-cat').value = 'all';
    $('history-filter-status').value = 'all';
    renderProfileUI();
    renderBerandaRecentTable();
    renderBerandaChart();
    renderRiwayatSection();
    showToast('Data demo riwayat transaksi berhasil dimuat ulang.', 'success');
  });

  // Profile modal
  $('open-profile-btn')?.addEventListener('click', openProfileModal);
  $('profile-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nama = $('profile-name-input').value.trim();
    if (!nama) return;
    state.profile = {
      ...state.profile,
      nama,
      nim: $('profile-nim-input').value.trim() || state.profile.nim,
      email: $('profile-email-input').value.trim() || state.profile.email,
      loggedIn: true,
    };
    Storage.setProfile(state.profile);
    renderProfileUI();
    closeModal('profile-modal');
    showToast('Profil simulasi berhasil diperbarui.', 'success');
  });
  $('profile-toggle-auth-btn')?.addEventListener('click', () => {
    state.profile.loggedIn = !state.profile.loggedIn;
    Storage.setProfile(state.profile);
    renderProfileUI();
    closeModal('profile-modal');
    showToast(state.profile.loggedIn ? 'Masuk kembali ke mode simulasi.' : 'Beralih ke mode tamu.', 'info');
  });
  $('profile-reset-demo-btn')?.addEventListener('click', () => {
    closeModal('profile-modal');
    showConfirmModal(
      'Reset Seluruh Data Demo?',
      'Saldo, riwayat transaksi, status Lunas tagihan/SPP, dan profil akan dikembalikan ke awal.',
      () => {
        Storage.resetAllDemoData();
        state.saldo = DEFAULT_SALDO;
        state.history = [...defaultTransactions];
        state.profile = { ...DEFAULT_PROFILE };
        state.activeBill = null;
        state.activeSppStudent = null;
        state.selectedSppIds = new Set();
        state.activeSppCode = null;
        if ($('spp-nim-result')) $('spp-nim-result').hidden = true;
        if ($('spp-kode-result')) $('spp-kode-result').hidden = true;
        if ($('spp-nim-input')) $('spp-nim-input').value = '231011400987';
        if ($('spp-kode-input')) $('spp-kode-input').value = '';
        renderBeranda();
        selectBillCategory('pln');
        renderSppKodeCheckout();
        renderRiwayatSection();
        handleSppNimLookup(null);
        showToast('Seluruh data demo telah direset ke kondisi awal.', 'success');
      }
    );
  });

  // Global Keyboard Accessibility (Escape menutup modal/sidebar/dropdown)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('confirm-modal').hidden) closeModal('confirm-modal');
      else if (!$('receipt-modal').hidden) closeModal('receipt-modal');
      else if (!$('payment-modal').hidden) closeModal('payment-modal');
      else if (!$('profile-modal').hidden) closeModal('profile-modal');
      toggleSidebar(false);
      if ($('notif-panel')) $('notif-panel').hidden = true;
      if ($('quick-search-dropdown')) $('quick-search-dropdown').hidden = true;
    }
  });
}

/* ---------- 16. Bootstrap Application ---------- */
function initApp() {
  // Sync theme icon sesuai class yang sudah di-set di <head>
  const savedTheme = Storage.getTheme();
  const isDark = savedTheme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  if ($('theme-icon')) {
    $('theme-icon').className = isDark ? 'fa-solid fa-sun text-amber-400' : 'fa-solid fa-moon';
  }

  // Render komponen awal
  setPromo(0);
  renderBeranda();
  selectBillCategory('pln');
  renderSppNimSummary();
  renderSppKodeCheckout();
  renderProviderGrid();
  renderPulsaProducts();
  renderPulsaPreview();
  renderFaq();
  initQuickSearch();
  bindEvents();

  // Muat default view berdasarkan URL hash
  const hash = window.location.hash.replace('#', '');
  navigateTo(VIEW_TITLES[hash] ? hash : 'beranda');

  // Auto-load demo NIM 231011400987 agar halaman SPP langsung informatif saat dibuka
  handleSppNimLookup(null);
}

document.addEventListener('DOMContentLoaded', initApp);
