// public/js/app.js
// Tampilan web Katalog Buku Impor. Semua data diambil lewat API milik sendiri (/v2, /auth),
// dengan x-api-key pada setiap request dan Authorization: Bearer setelah login.
(() => {
  'use strict';

  const API_KEY = (window.APP_CONFIG && window.APP_CONFIG.apiKey) || '';
  const V = '/v2';
  const MATA_UANG = ['IDR', 'USD', 'EUR', 'GBP', 'JPY', 'SGD', 'MYR', 'AUD'];

  // ---------- Alat kecil ----------
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  // Semua teks dari API disisipkan lewat esc() agar tidak bisa menyuntikkan HTML (XSS)
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ESC[c]);
  const angka = n => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  // Untuk kurs dan hasil kecil (mis. 1 IDR = 0,0000525 EUR): tambah desimal agar tidak tampil "0"
  const angkaPresisi = n => {
    const v = Math.abs(Number(n));
    const d = v > 0 && v < 1 ? Math.min(8, Math.ceil(-Math.log10(v)) + 2) : 2;
    return Number(n).toLocaleString('id-ID', { maximumFractionDigits: d });
  };
  const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  // ---------- Status aplikasi ----------
  const state = {
    token: null, user: null,
    buku: [], penulis: [],
    kategori: 'Semua', cari: '',
    modeDaftar: false
  };
  try {
    state.token = sessionStorage.getItem('token');
    state.user = JSON.parse(sessionStorage.getItem('user') || 'null');
  } catch (e) { /* penyimpanan tidak tersedia: abaikan */ }

  function simpanSesi() {
    try {
      sessionStorage.setItem('token', state.token);
      sessionStorage.setItem('user', JSON.stringify(state.user));
    } catch (e) { /* abaikan */ }
  }
  function hapusSesi() {
    state.token = null; state.user = null;
    try { sessionStorage.removeItem('token'); sessionStorage.removeItem('user'); } catch (e) { /* abaikan */ }
  }

  // ---------- Pemanggil API ----------
  class GalatApi extends Error {
    constructor(status, pesan) { super(pesan); this.status = status; }
  }

  async function api(method, alamat, body) {
    const headers = { 'x-api-key': API_KEY };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token;

    let res;
    try {
      res = await fetch(alamat, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) {
      throw new GalatApi(0, 'Server tidak dapat dihubungi. Pastikan server sedang berjalan.');
    }

    const teks = await res.text();
    let data = null;
    if (teks) { try { data = JSON.parse(teks); } catch (e) { data = teks; } }

    if (!res.ok) {
      // Token ditolak (kedaluwarsa/rusak): kembali ke sampul buku
      if (res.status === 401 && state.token && !alamat.startsWith('/auth/')) {
        keluar('Sesi berakhir. Silakan masuk lagi.');
      }
      throw new GalatApi(res.status, (data && data.error) || 'Terjadi kesalahan (status ' + res.status + ')');
    }
    return data;
  }

  // ---------- Notifikasi ----------
  let timerToast;
  function toast(pesan, galat = false) {
    const el = $('#toast');
    el.textContent = pesan;
    el.className = 'toast tampil' + (galat ? ' galat' : '');
    clearTimeout(timerToast);
    timerToast = setTimeout(() => { el.className = 'toast'; }, 3800);
  }

  // ---------- Sampul buku (gambar atau pengganti) ----------
  const namaPenulis = id => { const p = state.penulis.find(a => a.id === id); return p ? p.name : 'Penulis tidak diketahui'; };
  const hue = teks => { let h = 0; for (const c of String(teks)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

  function sampulPengganti(b) {
    return `<div class="sampul-gen" style="--h:${hue(b.title)}"><span>${esc(b.title)}</span><small>${esc(namaPenulis(b.authorId))}</small></div>`;
  }
  // Taruh foto sampul di public/img/covers/<id>.jpg. Bila belum ada, tampil sampul pengganti.
  function sampul(b) {
    return `<div class="sampul"><img src="/img/covers/${b.id}.jpg" alt="Sampul ${esc(b.title)}" loading="lazy" data-id="${b.id}"></div>`;
  }
  function pasangGambarCadangan(wadah) {
    $$('.sampul img', wadah).forEach(img => {
      const ganti = () => {
        const b = state.buku.find(x => x.id === Number(img.dataset.id));
        if (b && img.parentElement) img.parentElement.outerHTML = sampulPengganti(b);
      };
      img.addEventListener('error', ganti, { once: true });
      if (img.complete && img.naturalWidth === 0) ganti();
    });
    $$('.lingkaran img', wadah).forEach(img => {
      const ganti = () => { if (img.parentElement) img.parentElement.textContent = img.dataset.huruf; };
      img.addEventListener('error', ganti, { once: true });
      if (img.complete && img.naturalWidth === 0) ganti();
    });
  }

  // ---------- Memuat data ----------
  async function muatData() {
    const [buku, penulis] = await Promise.all([api('GET', `${V}/books`), api('GET', `${V}/authors`)]);
    state.buku = buku;
    state.penulis = penulis;
  }

  // ---------- Menampilkan dashboard ----------
  function renderAplikasi() {
    const admin = state.user && state.user.role === 'admin';
    $('#info-akun').textContent = state.user ? `${state.user.username} · ${state.user.role}` : '';
    $('#kelola').hidden = !admin;
    $('#nav-admin').hidden = !admin;
    renderPilihan();
    renderKategori();
    renderFilter();
    renderGrid();
    if (admin) renderAdmin();
    pasangReveal();
  }

  function renderPilihan() {
    const b = state.buku[0];
    const el = $('#kartu-pilihan');
    if (!b) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `${sampul(b)}
      <div>
        <p class="label">Buku pilihan</p>
        <h3>${esc(b.title)}</h3>
        <p class="penulis">${esc(namaPenulis(b.authorId))}</p>
        <p class="harga">${angka(b.harga.nilai)} ${esc(b.harga.mata_uang)}</p>
        <button class="tombol kecil" data-detail="${b.id}">Lihat detail</button>
      </div>`;
    pasangGambarCadangan(el);
  }

  function daftarKategori() {
    const peta = new Map();
    state.buku.forEach(b => peta.set(b.category, (peta.get(b.category) || 0) + 1));
    return [...peta.entries()];
  }

  function renderKategori() {
    const daftar = daftarKategori();
    const el = $('#daftar-kategori');
    el.innerHTML = daftar.length
      ? daftar.map(([nama, n]) => `
          <button class="kat" data-kat="${esc(nama)}" title="${esc(nama)}">
            <span class="lingkaran"><img src="/img/kategori/${slug(nama)}.jpg" alt="" data-huruf="${esc(nama.charAt(0).toUpperCase())}"></span>
            <strong>${esc(nama)}</strong><small>${n} buku</small>
          </button>`).join('')
      : '<p class="kosong">Belum ada data kategori.</p>';
    pasangGambarCadangan(el);
  }

  function renderFilter() {
    const nama = ['Semua', ...daftarKategori().map(([n]) => n)];
    $('#filter').innerHTML = nama.map(n =>
      `<button data-kat="${esc(n)}" class="${n === state.kategori ? 'aktif' : ''}">${esc(n)}</button>`).join('');
  }

  function bukuTersaring() {
    const k = state.cari.trim().toLowerCase();
    return state.buku.filter(b =>
      (state.kategori === 'Semua' || b.category === state.kategori) &&
      (!k || b.title.toLowerCase().includes(k) || namaPenulis(b.authorId).toLowerCase().includes(k)));
  }

  function renderGrid() {
    const daftar = bukuTersaring();
    const el = $('#grid-buku');
    el.innerHTML = daftar.length
      ? daftar.map((b, i) => `
          <article class="kartu" data-detail="${b.id}" tabindex="0" style="--i:${Math.min(i, 14)}">
            ${sampul(b)}
            <h3>${esc(b.title)}</h3>
            <p class="penulis">${esc(namaPenulis(b.authorId))}</p>
            <p class="harga">${angka(b.harga.nilai)} ${esc(b.harga.mata_uang)}</p>
          </article>`).join('')
      : '<p class="kosong">Tidak ada buku yang cocok.</p>';
    pasangGambarCadangan(el);
  }

  function renderAdmin() {
    $('#tbody-admin').innerHTML = state.buku.map(b => `
      <tr>
        <td>${b.id}</td>
        <td>${esc(b.title)}</td>
        <td>${esc(b.category)}</td>
        <td>${angka(b.harga.nilai)} ${esc(b.harga.mata_uang)}</td>
        <td>${esc(namaPenulis(b.authorId))}</td>
        <td class="aksi">
          <button class="tombol garis kecil" data-ubah="${b.id}">Ubah</button>
          <button class="tombol bahaya kecil" data-hapus="${b.id}">Hapus</button>
        </td>
      </tr>`).join('');
  }

  // ---------- Dialog ----------
  function bukaModal(html) {
    $('#modal-isi').innerHTML = html;
    $('#modal').hidden = false;
  }
  function tutupModal() {
    $('#modal').hidden = true;
    $('#modal-isi').innerHTML = '';
  }

  // ---------- Detail buku + konversi harga (Frankfurter) + info (Open Library) ----------
  function bukaDetail(id) {
    const b = state.buku.find(x => x.id === id);
    if (!b) return;
    const p = state.penulis.find(a => a.id === b.authorId);
    bukaModal(`
      <div class="detail">
        <div class="detail-sampul">${sampul(b)}</div>
        <div>
          <p class="label">${esc(b.category)}</p>
          <h2>${esc(b.title)}</h2>
          <p class="penulis">${esc(p ? p.name : 'Penulis tidak diketahui')}${p ? ' · ' + esc(p.country) : ''}</p>
          <p class="harga-besar">${angka(b.harga.nilai)} ${esc(b.harga.mata_uang)}</p>
          <div class="kotak">
            <label for="pilih-ke">Konversi ke</label>
            <select id="pilih-ke">${MATA_UANG.map(m => `<option${m === 'IDR' ? ' selected' : ''}>${m}</option>`).join('')}</select>
            <div id="hasil-konversi" class="hasil" aria-live="polite">Memuat kurs…</div>
          </div>
          <div class="kotak">
            <button class="tombol garis kecil" id="btn-ol">Cari info di Open Library</button>
            <div id="hasil-ol" class="hasil" aria-live="polite"></div>
          </div>
        </div>
      </div>`);
    pasangGambarCadangan($('#modal-isi'));
    muatKonversi(b.id, 'IDR');
    $('#pilih-ke').addEventListener('change', e => {
      muatKonversi(b.id, e.target.value);
      // bila hasil Open Library sudah tampil, estimasinya ikut berganti mata uang
      if ($('#hasil-ol') && $('#hasil-ol').childElementCount) cariOpenLibrary(b.title, $('#hasil-ol'), e.target.value);
    });
    $('#btn-ol').addEventListener('click', () => cariOpenLibrary(b.title, $('#hasil-ol'), $('#pilih-ke').value));
  }

  let nomorCari = 0;
  const ASAL_KURS = {
    frankfurter: 'Frankfurter (terbaru)',
    cache: 'cache (Frankfurter tidak dapat dihubungi)',
    lokal: 'mata uang sama'
  };

  async function muatKonversi(id, ke) {
    const el = $('#hasil-konversi');
    if (!el) return;
    el.textContent = 'Memuat kurs…';
    try {
      const d = await api('GET', `${V}/books/${id}/konversi?ke=${encodeURIComponent(ke)}`);
      const el2 = $('#hasil-konversi');
      if (!el2) return; // dialog sudah ditutup
      const k = d.kurs;
      el2.innerHTML = `
        <p class="konversi">${angka(d.harga_asal.nilai)} ${esc(d.harga_asal.mata_uang)} = <strong>${angkaPresisi(d.harga_konversi.nilai)} ${esc(d.harga_konversi.mata_uang)}</strong></p>
        <p class="catatan">1 ${esc(k.dari)} = ${angkaPresisi(k.nilai)} ${esc(k.ke)}${k.tanggal ? ' · kurs ' + esc(k.tanggal) : ''} · sumber: ${esc(ASAL_KURS[k.sumber] || k.sumber)}</p>`;
    } catch (e) {
      const el2 = $('#hasil-konversi');
      if (el2) el2.innerHTML = `<p class="galat">${esc(e.message)}</p>`;
    }
  }

  // Open Library + estimasi harga (server menghitung, lalu Frankfurter mengonversi)
  function skeletonOL() {
    return '<div class="skeleton" aria-hidden="true"></div><div class="skeleton pendek" aria-hidden="true"></div>';
  }

  async function cariOpenLibrary(judul, wadah, ke = 'IDR') {
    const nomor = ++nomorCari; // hasil lama yang datang terlambat diabaikan
    wadah.innerHTML = skeletonOL();
    try {
      const d = await api('GET', `${V}/openlibrary/estimasi?title=${encodeURIComponent(judul)}&ke=${encodeURIComponent(ke)}`);
      if (nomor !== nomorCari || !wadah.isConnected) return;
      if (!d.data.length) { wadah.innerHTML = '<p class="catatan">Tidak ada hasil.</p>'; return; }
      const asal = d.sumber === 'cache' ? 'cache (Open Library tidak dapat dihubungi)' : 'Open Library (terbaru)';
      const k = d.kurs;
      const infoKurs = k
        ? `1 USD = ${angka(k.nilai)} ${esc(k.ke)}${k.tanggal ? ' · kurs ' + esc(k.tanggal) : ''} · sumber kurs: ${esc(ASAL_KURS[k.sumber] || k.sumber)}`
        : `Kurs ke ${esc(ke)} sedang tidak tersedia, estimasi ditampilkan dalam USD.`;
      wadah.innerHTML = `<ul class="hasil-daftar ol">${d.data.map((x, i) => {
        const e = x.estimasi, kv = e.konversi;
        const utama = kv
          ? `<span class="angka" data-naik="${kv.nilai}" data-mu="${esc(kv.mata_uang)}">${angka(kv.nilai)} ${esc(kv.mata_uang)}</span>`
          : `<span class="angka" data-naik="${e.dasar_usd.nilai}" data-mu="USD">${angka(e.dasar_usd.nilai)} USD</span>`;
        const rentang = kv
          ? `${angka(kv.min)} – ${angka(kv.max)} ${esc(kv.mata_uang)}`
          : `${angka(e.dasar_usd.min)} – ${angka(e.dasar_usd.max)} USD`;
        return `<li style="--i:${i}">
          <div class="ol-info">
            <strong>${esc(x.title)}</strong>
            <span>${esc(x.author)} · terbit pertama ${esc(x.firstPublishYear ?? '-')} · ISBN ${esc(x.isbn ?? '-')}</span>
          </div>
          <div class="estimasi">
            <span class="lencana">Estimasi</span>
            ${utama}
            <small>rentang ${rentang}</small>
          </div>
        </li>`;
      }).join('')}</ul>
      <p class="catatan">Perkiraan kasar berdasarkan tahun terbit, bukan harga pasar. ${infoKurs}</p>
      <p class="catatan">Sumber data buku: ${esc(asal)}</p>`;
      $$('[data-naik]', wadah).forEach(hitungNaik);
    } catch (e) {
      if (nomor === nomorCari && wadah.isConnected) wadah.innerHTML = `<p class="galat">${esc(e.message)}</p>`;
    }
  }

  // ---------- Formulir tambah/ubah buku (admin) ----------
  function bukaForm(b) {
    const ubah = Boolean(b);
    bukaModal(`
      <form id="form-buku" class="form-buku" novalidate>
        <h2>${ubah ? 'Ubah buku' : 'Tambah buku'}</h2>
        <label>Judul<input name="title" value="${esc(ubah ? b.title : '')}" required></label>
        <label>Kategori<input name="category" value="${esc(ubah ? b.category : '')}" required></label>
        <div class="dua">
          <label>Harga<input name="nilai" inputmode="decimal" value="${ubah ? esc(b.harga.nilai) : ''}" required></label>
          <label>Mata uang<input name="mata_uang" maxlength="3" value="${ubah ? esc(b.harga.mata_uang) : ''}" placeholder="USD" required></label>
        </div>
        <label>Penulis
          <select name="authorId">${state.penulis.map(a =>
            `<option value="${a.id}"${ubah && a.id === b.authorId ? ' selected' : ''}>${esc(a.name)} (${esc(a.country)})</option>`).join('')}</select>
        </label>
        <p id="galat-form" class="galat"></p>
        <div class="aksi-form">
          <button type="button" class="tombol garis" id="batal-form">Batal</button>
          <button type="submit" class="tombol">${ubah ? 'Simpan perubahan' : 'Tambahkan'}</button>
        </div>
      </form>`);
    $('#batal-form').addEventListener('click', tutupModal);
    $('#form-buku').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target.elements; // elements: cara pasti mengakses kolom (form.title bisa bentrok dengan atribut title)
      const nilaiTeks = f.nilai.value.trim().replace(',', '.');
      const body = {
        title: f.title.value.trim(),
        category: f.category.value.trim(),
        harga: { nilai: nilaiTeks === '' ? NaN : Number(nilaiTeks), mata_uang: f.mata_uang.value.trim().toUpperCase() },
        authorId: Number(f.authorId.value)
      };
      // NaN tidak bisa dikirim sebagai JSON, jadi ditolak di sini dengan pesan yang jelas
      if (Number.isNaN(body.harga.nilai)) { $('#galat-form').textContent = 'Harga harus berupa angka.'; return; }
      try {
        await api(ubah ? 'PUT' : 'POST', ubah ? `${V}/books/${b.id}` : `${V}/books`, body);
        tutupModal();
        await muatData();
        renderAplikasi();
        toast(ubah ? 'Buku berhasil diubah.' : 'Buku berhasil ditambahkan.');
      } catch (err) {
        $('#galat-form').textContent = err.message; // 400, 403, dsb. dari server
      }
    });
  }

  async function hapusBuku(id) {
    const b = state.buku.find(x => x.id === id);
    if (!b || !window.confirm(`Hapus buku "${b.title}"?`)) return;
    try {
      await api('DELETE', `${V}/books/${id}`);
      await muatData();
      renderAplikasi();
      toast('Buku berhasil dihapus.');
    } catch (err) {
      toast(err.message, true);
    }
  }

  // ---------- Login/registrasi + efek buku terbuka ----------
  const book = $('#book');

  function setPesan(teks) { $('#pesan-auth').textContent = teks; }
  function goyang() {
    const c = $('#cover');
    c.classList.remove('goyang');
    void c.offsetWidth; // memulai ulang animasi
    c.classList.add('goyang');
  }

  function setMode(daftar) {
    state.modeDaftar = daftar;
    $('#judul-form').textContent = daftar ? 'Daftar akun' : 'Masuk';
    $('#tombol-auth').textContent = daftar ? 'Daftar dan Buka Buku' : 'Buka Buku';
    $('#ganti-mode').textContent = daftar ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar';
    $('#in-password').autocomplete = daftar ? 'new-password' : 'current-password';
    setPesan('');
  }

  function tampilkanAplikasi() {
    document.body.className = 'state-app';
    window.scrollTo(0, 0);
  }

  // Sampul terbuka (±1,8 detik), lalu halaman dashboard muncul
  function bukaBuku() {
    renderAplikasi();
    const kurangGerak = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (kurangGerak) return tampilkanAplikasi();
    book.classList.add('terbuka');
    setTimeout(tampilkanAplikasi, 1750);
  }

  function keluar(pesan) {
    hapusSesi();
    state.buku = []; state.penulis = [];
    tutupModal();
    $('#in-password').value = '';
    document.body.className = 'state-login';
    book.classList.remove('terbuka'); // sampul menutup kembali
    ulangReveal();
    setPesan(pesan || '');
  }

  async function kirimForm(e) {
    e.preventDefault();
    const username = $('#in-username').value.trim();
    const password = $('#in-password').value;
    if (!username || !password) { setPesan('Username dan password wajib diisi.'); goyang(); return; }

    const tombol = $('#tombol-auth');
    tombol.disabled = true;
    setPesan('');
    try {
      if (state.modeDaftar) await api('POST', '/auth/register', { username, password });
      const d = await api('POST', '/auth/login', { username, password });
      state.token = d.token;
      state.user = d.user;
      simpanSesi();
      await muatData(); // data siap sebelum sampul dibuka
      bukaBuku();
    } catch (err) {
      hapusSesi();
      setPesan(err.message);
      goyang();
    } finally {
      tombol.disabled = false;
    }
  }

  // ---------- Pengikat peristiwa ----------
  $('#form-auth').addEventListener('submit', kirimForm);
  $('#ganti-mode').addEventListener('click', () => setMode(!state.modeDaftar));
  $('#btn-keluar').addEventListener('click', () => { keluar(); toast('Anda sudah keluar.'); });
  $('#modal-tutup').addEventListener('click', tutupModal);
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') tutupModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) tutupModal(); });

  $('#cari-buku').addEventListener('input', e => { state.cari = e.target.value; renderGrid(); });
  $('#btn-tambah').addEventListener('click', () => bukaForm(null));

  // Satu pendengar klik untuk seluruh dashboard (delegasi)
  $('#view-app').addEventListener('click', e => {
    const detail = e.target.closest('[data-detail]');
    if (detail) return bukaDetail(Number(detail.dataset.detail));

    const kat = e.target.closest('[data-kat]');
    if (kat) {
      state.kategori = kat.dataset.kat;
      renderFilter();
      renderGrid();
      if (kat.classList.contains('kat')) $('#koleksi').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const ubah = e.target.closest('[data-ubah]');
    if (ubah) return bukaForm(state.buku.find(b => b.id === Number(ubah.dataset.ubah)));
    const hapus = e.target.closest('[data-hapus]');
    if (hapus) return hapusBuku(Number(hapus.dataset.hapus));
  });
  $('#grid-buku').addEventListener('keydown', e => {
    const kartu = e.target.closest('[data-detail]');
    if (kartu && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); bukaDetail(Number(kartu.dataset.detail)); }
  });

  $('#form-ol').addEventListener('submit', e => {
    e.preventDefault();
    const judul = $('#in-ol').value.trim();
    if (!judul) return toast('Isi judul buku yang dicari.', true);
    state.olJudul = judul;
    cariOpenLibrary(judul, $('#hasil-ol-utama'), $('#ol-ke').value);
  });
  // ganti mata uang -> estimasi dihitung ulang untuk judul yang sama
  $('#ol-ke').addEventListener('change', e => {
    if (state.olJudul) cariOpenLibrary(state.olJudul, $('#hasil-ol-utama'), e.target.value);
  });

  $('#form-kurs').addEventListener('submit', async e => {
    e.preventDefault();
    const dari = $('#kurs-dari').value.trim().toUpperCase();
    const ke = $('#kurs-ke').value.trim().toUpperCase();
    const el = $('#hasil-kurs');
    el.textContent = 'Memuat…';
    try {
      const k = await api('GET', `${V}/kurs?dari=${encodeURIComponent(dari)}&ke=${encodeURIComponent(ke)}`);
      el.innerHTML = `<p class="konversi">1 ${esc(k.dari)} = <strong>${angkaPresisi(k.nilai)} ${esc(k.ke)}</strong></p>
        <p class="catatan">${k.tanggal ? 'Kurs ' + esc(k.tanggal) + ' · ' : ''}sumber: ${esc(ASAL_KURS[k.sumber] || k.sumber)}</p>`;
    } catch (err) {
      el.innerHTML = `<p class="galat">${esc(err.message)}</p>`;
    }
  });

  // Gambar utama beranda: bila foto belum ada, tampil rak buku bergaya CSS
  $('#hero-img').addEventListener('error', e => e.target.classList.add('hilang'));

  // ---------- Animasi ----------
  const kurangGerak = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Angka estimasi menghitung naik dari 0 ke nilai akhir
  function hitungNaik(el) {
    const akhir = Number(el.dataset.naik), mu = el.dataset.mu;
    if (!Number.isFinite(akhir) || kurangGerak()) return;
    const mulai = performance.now(), durasi = 900;
    const langkah = t => {
      const p = Math.min(1, (t - mulai) / durasi);
      const mudah = 1 - Math.pow(1 - p, 3); // melambat di akhir
      el.textContent = `${angka(akhir * mudah)} ${mu}`;
      if (p < 1 && el.isConnected) requestAnimationFrame(langkah);
      else el.textContent = `${angka(akhir)} ${mu}`;
    };
    requestAnimationFrame(langkah);
  }

  // Panel dan judul bagian muncul saat digulir ke layar
  let pengamat = null;
  function pasangReveal() {
    if (!('IntersectionObserver' in window) || kurangGerak()) return;
    if (!pengamat) {
      pengamat = new IntersectionObserver(daftar => daftar.forEach(x => {
        if (x.isIntersecting) { x.target.classList.add('masuk-layar'); pengamat.unobserve(x.target); }
      }), { threshold: 0.12 });
    }
    $$('main .panel, #koleksi > .kepala, #koleksi > .filter, footer').forEach(el => {
      if (el.hidden || el.classList.contains('masuk-layar')) return;
      el.classList.add('reveal');
      pengamat.observe(el);
    });
  }
  function ulangReveal() {
    $$('.reveal').forEach(el => { el.classList.remove('masuk-layar'); if (pengamat) pengamat.observe(el); });
  }

  // Kartu buku miring mengikuti kursor (hanya mouse, bukan layar sentuh)
  function pasangMiring(wadah) {
    wadah.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || kurangGerak()) return;
      const k = e.target.closest('.kartu');
      if (!k) return;
      const r = k.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      k.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
      k.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg');
    });
    wadah.addEventListener('pointerout', e => {
      const k = e.target.closest('.kartu');
      if (k && !k.contains(e.relatedTarget)) { k.style.removeProperty('--rx'); k.style.removeProperty('--ry'); }
    });
  }
  pasangMiring($('#grid-buku'));

  // Pilihan mata uang untuk estimasi di bagian Open Library
  $('#ol-ke').innerHTML = MATA_UANG.map(m => `<option${m === 'IDR' ? ' selected' : ''}>${m}</option>`).join('');

  // ---------- Mulai ----------
  // Bila token tersimpan di sesi browser (misalnya halaman dimuat ulang), langsung ke dashboard
  (async function mulai() {
    if (!state.token || !state.user) return;
    try {
      await muatData();
      renderAplikasi();
      book.classList.add('terbuka');
      tampilkanAplikasi();
    } catch (e) {
      hapusSesi();
    }
  })();
})();