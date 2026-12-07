// client.js
// Client console: antarmuka terminal yang HANYA memanggil API Katalog Buku Impor milik sendiri.
// Client tidak pernah memanggil Frankfurter atau Open Library secara langsung.
const readline = require('readline/promises');
const { API_KEY } = require('./config'); // API key dibaca dari file .env (tidak ditulis di kode)

const API_URL = process.env.API_URL || 'http://localhost:3000';
const V = '/v2'; // semua resource memakai versi terbaru

// Status login: token disimpan di memori selama client berjalan
let token = null;
let pengguna = null; // { id, username, role }

// ---------- Pemanggil API ----------
async function panggilApi(method, alamat, body) {
  let res;
  try {
    // x-api-key dikirim pada SETIAP request; Authorization hanya jika sudah login
    const headers = { 'Content-Type': 'application/json', 'x-api-key': API_KEY };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    res = await fetch(API_URL + alamat, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (err) {
    throw new Error(`Server API tidak dapat dihubungi di ${API_URL}. Pastikan server sudah berjalan (node server.js).`);
  }

  const teks = await res.text();
  let data = null;
  if (teks) {
    try { data = JSON.parse(teks); } catch (e) { data = teks; }
  }

  // Token ditolak server (kedaluwarsa/rusak): hapus sesi agar pengguna login ulang
  if (res.status === 401 && token) {
    token = null;
    pengguna = null;
  }
  return { status: res.status, data };
}

// ---------- Tampilan ----------
const angka = n => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });

function garis() {
  console.log('-'.repeat(60));
}

// Tabel teks sederhana (tanpa tanda kutip dan kolom index seperti console.table)
function cetakTabel(baris) {
  const kolom = Object.keys(baris[0]);
  const lebar = kolom.map(k => Math.max(k.length, ...baris.map(b => String(b[k]).length)));
  const bentuk = nilai => nilai.map((v, i) => String(v).padEnd(lebar[i])).join(' | ');
  console.log(bentuk(kolom));
  console.log(lebar.map(l => '-'.repeat(l)).join('-+-'));
  baris.forEach(b => console.log(bentuk(kolom.map(k => b[k]))));
}

function tampilkanError(status, data) {
  const pesan = data && data.error ? data.error : JSON.stringify(data);
  console.log(`\n[GAGAL - status ${status}] ${pesan}`);
  if (status === 401) console.log('Petunjuk: login lewat menu 9 (token mungkin belum ada atau sudah kedaluwarsa).');
  if (status === 403) console.log('Petunjuk: akun Anda tidak berhak. Aksi ini hanya untuk role admin.');
}

function tabelBuku(daftar) {
  if (daftar.length === 0) {
    console.log('\n(tidak ada data)');
    return;
  }
  console.log();
  cetakTabel(
    daftar.map(b => ({ ID: b.id, Judul: b.title, Kategori: b.category, Harga: `${angka(b.harga.nilai)} ${b.harga.mata_uang}` }))
  );
}

function infoKurs(k) {
  const asal = { frankfurter: 'Frankfurter (terbaru)', cache: 'CACHE (Frankfurter tidak dapat dihubungi)', lokal: 'lokal (mata uang sama)' }[k.sumber] || k.sumber;
  const tanggal = k.tanggal ? `, tanggal kurs ${k.tanggal}` : '';
  return `1 ${k.dari} = ${angka(k.nilai)} ${k.ke}${tanggal} [${asal}]`;
}

// ---------- Input ----------
let rl; // antarmuka readline, dibuat di fungsi main (milik Pasha)

// Menampilkan pertanyaan, menunggu jawaban, membuang spasi di ujung
async function tanya(pertanyaan) {
  return (await rl.question(pertanyaan)).trim();
}

// Meminta ID, lalu memeriksa bentuknya di sisi client
async function tanyaId() {
  const id = await tanya('Masukkan ID buku: ');
  if (!/^\d+$/.test(id)) {
    console.log('\nID harus berupa bilangan bulat positif.');
    return null;                          // null → pemanggil berhenti
  }
  return id;
}

// Meminta data buku. Dipakai tambah (tanpa awal) dan ubah (awal = data lama)
async function tanyaDataBuku(awal = {}) {
  const hargaAwal = awal.harga || {};
  // hint: tampilkan nilai lama dalam [ ] jika ada
  const hint = nilai => (nilai !== undefined ? ` [${nilai}]` : '');
  // Jawaban kosong (Enter) → pakai nilai lama (awal.title), atau '' jika tidak ada
  const title = (await tanya(`Judul${hint(awal.title)}: `)) || awal.title || '';
  const category = (await tanya(`Kategori${hint(awal.category)}: `)) || awal.category || '';
  const hargaTeks = (await tanya(`Harga dalam mata uang asal${hint(hargaAwal.nilai)}: `))
    || (hargaAwal.nilai !== undefined ? String(hargaAwal.nilai) : '');
  const mataUang = (await tanya(`Mata uang, 3 huruf (USD/EUR/GBP/...)${hint(hargaAwal.mata_uang)}: `))
    || hargaAwal.mata_uang || '';
  const penulisTeks = (await tanya(`ID penulis (lihat menu 12)${hint(awal.authorId)}: `))
    || (awal.authorId !== undefined ? String(awal.authorId) : '');

  const nilai = Number(hargaTeks.replace(',', '.')); // "14,8" → 14.8
  if (hargaTeks === '' || Number.isNaN(nilai)) {
    console.log('\nHarga harus berupa angka.');
    return null;
  }
  const authorId = Number(penulisTeks);
  if (!Number.isInteger(authorId) || authorId < 1) {
    console.log('\nID penulis harus berupa bilangan bulat positif.');
    return null;
  }
  // Bentuk /v2: harga berupa objek { nilai, mata_uang }
  return { title, category, harga: { nilai, mata_uang: mataUang }, authorId };
}

// ---------- Menu ----------
// MENU 1: lihat semua buku (boleh difilter kategori)
async function lihatSemua() {
  const kategori = await tanya('Filter kategori (kosongkan untuk semua): ');
  // encodeURIComponent mengamankan karakter khusus agar aman di URL
  const alamat = kategori ? `${V}/books?category=${encodeURIComponent(kategori)}` : `${V}/books`;
  const { status, data } = await panggilApi('GET', alamat);
  if (status !== 200) return tampilkanError(status, data);
  tabelBuku(data);
}

// MENU 2: detail satu buku
async function lihatDetail() {
  const id = await tanyaId();
  if (!id) return;                         // ID tidak valid → berhenti
  const { status, data } = await panggilApi('GET', `${V}/books/${id}`);
  if (status !== 200) return tampilkanError(status, data);
  tabelBuku([data]);                       // dibungkus array agar bisa ditampilkan sebagai tabel
}

// MENU 3: tambah buku
async function tambah() {
  const buku = await tanyaDataBuku();
  if (!buku) return;
  const { status, data } = await panggilApi('POST', `${V}/books`, buku);
  if (status !== 201) return tampilkanError(status, data);  // sukses = 201 Created
  console.log('\nBuku berhasil ditambahkan:');
  tabelBuku([data]);
}

// MENU 4: ubah buku
async function ubahBuku() {
  const id = await tanyaId();
  if (!id) return;
  const { status: statusLama, data: dataLama } = await panggilApi('GET', `${V}/books/${id}`);
  if (statusLama !== 200) return tampilkanError(statusLama, dataLama);
  const bukuBaru = await tanyaDataBuku(dataLama);
  if (!bukuBaru) return;
  const  { status, data } = await panggilApi('PUT', `${V}/books/${id}`, bukuBaru);
  if (status !== 200) return tampilkanError(status, data);
  console.log('\nBuku berhasil diubah:');
  tabelBuku([data]);
}

// MENU 5: hapus buku
async function hapus() {
  const id = await tanyaId();
  if (!id) return;
  const yakin = await tanya(`Yakin menghapus buku dengan ID ${id}? (y/n): `);
  if (yakin.toLowerCase() !== 'y') return console.log('\nPenghapusan dibatalkan.');
  const { status, data } = await panggilApi('DELETE', `${V}/books/${id}`);
  if (status !== 204) return tampilkanError(status, data);  // sukses = 204 No Content (tanpa body)
  console.log(`\nBuku dengan ID ${id} berhasil dihapus.`);
}

async function konversiHarga() {
  const id = await tanyaId();
  if (!id) return;
  const ke = (await tanya('Konversi ke mata uang (Enter = IDR): ')) || 'IDR';
  const { status, data } = await panggilApi('GET', `${V}/books/${id}/konversi?ke=${encodeURIComponent(ke)}`);
  if (status !== 200) return tampilkanError(status, data);

  console.log(`\nBuku    : ${data.title} (${data.category})`);
  console.log(`Harga   : ${angka(data.harga_asal.nilai)} ${data.harga_asal.mata_uang}`);
  console.log(`Kurs    : ${infoKurs(data.kurs)}`);
  console.log(`Konversi: ${angka(data.harga_konversi.nilai)} ${data.harga_konversi.mata_uang}`);
}

async function nilaiTotal() {
  const ke = (await tanya('Hitung total dalam mata uang (Enter = IDR): ')) || 'IDR';
  const { status, data } = await panggilApi('GET', `${V}/books/nilai-total?ke=${encodeURIComponent(ke)}`);
  if (status !== 200) return tampilkanError(status, data);

  console.log(`\nJumlah buku: ${data.jumlah_buku}`);
  console.log();
  cetakTabel(
    data.rincian.map(r => ({
      'Mata uang asal': r.mata_uang_asal,
      'Jumlah asal': angka(r.jumlah_asal),
      Kurs: angka(r.kurs),
      [`Jumlah (${data.mata_uang_tujuan})`]: angka(r.jumlah_konversi),
      Sumber: r.sumber_kurs
    }))
  );
  console.log(`TOTAL KATALOG: ${angka(data.total)} ${data.mata_uang_tujuan}`);
}

async function cekKurs() {
  const dari = (await tanya('Dari mata uang (Enter = USD): ')) || 'USD';
  const ke = (await tanya('Ke mata uang (Enter = IDR): ')) || 'IDR';
  const { status, data } = await panggilApi('GET', `${V}/kurs?dari=${encodeURIComponent(dari)}&ke=${encodeURIComponent(ke)}`);
  if (status !== 200) return tampilkanError(status, data);
  console.log(`\n${infoKurs(data)}`);
}

// MENU 9: login (mendapatkan token)
async function login() {
  const username = await tanya('Username: ');
  const password = await tanya('Password: ');
  const { status, data } = await panggilApi('POST', '/auth/login', { username, password });
  if (status !== 200) return tampilkanError(status, data);
  token = data.token;
  pengguna = data.user;
  console.log(`\nLogin berhasil. Masuk sebagai ${pengguna.username} (role: ${pengguna.role}).`);
  console.log(`Token berlaku ${data.expiresIn} detik.`);
}

// MENU 10: registrasi akun baru (selalu berrole user)
async function registrasi() {
  const username = await tanya('Username baru: ');
  const password = await tanya('Password (minimal 8 karakter): ');
  const { status, data } = await panggilApi('POST', '/auth/register', { username, password });
  if (status !== 201) return tampilkanError(status, data);
  console.log(`\nRegistrasi berhasil: ${data.data.username} (role: ${data.data.role}). Silakan login lewat menu 9.`);
}

// MENU 11: logout (membuang token dari memori client)
async function logout() {
  if (!token) return console.log('\nAnda belum login.');
  token = null;
  pengguna = null;
  console.log('\nLogout berhasil.');
}

// MENU 12: daftar penulis (untuk mengetahui ID penulis saat menambah buku)
async function lihatPenulis() {
  const { status, data } = await panggilApi('GET', `${V}/authors`);
  if (status !== 200) return tampilkanError(status, data);
  if (data.length === 0) return console.log('\n(tidak ada data)');
  console.log();
  cetakTabel(data.map(a => ({ ID: a.id, Nama: a.name, Negara: a.country })));
}

// MENU 13: cari informasi buku di Open Library (public API kedua)
async function cariOpenLibrary() {
  const judul = await tanya('Judul yang dicari: ');
  const { status, data } = await panggilApi('GET', `${V}/openlibrary?title=${encodeURIComponent(judul)}`);
  if (status !== 200) return tampilkanError(status, data);
  if (data.data.length === 0) return console.log('\n(tidak ada hasil)');
  console.log();
  cetakTabel(data.data.map(b => ({
    Judul: b.title,
    Penulis: b.author,
    'Terbit pertama': b.firstPublishYear ?? '-',
    ISBN: b.isbn ?? '-'
  })));
  const asal = data.sumber === 'cache' ? 'CACHE (Open Library tidak dapat dihubungi)' : 'Open Library (terbaru)';
  console.log(`Sumber data: ${asal}`);
}

const MENU = {
  '1': ['Lihat semua buku', lihatSemua],
  '2': ['Lihat detail buku', lihatDetail],
  '3': ['Tambah buku', tambah],
  '4': ['Ubah buku', ubahBuku],
  '5': ['Hapus buku', hapus],
  '6': ['Konversi harga buku (Frankfurter)', konversiHarga],
  '7': ['Total nilai katalog (Frankfurter)', nilaiTotal],
  '8': ['Cek kurs terkini (Frankfurter)', cekKurs],
  '9': ['Login', login],
  '10': ['Registrasi akun baru', registrasi],
  '11': ['Logout', logout],
  '12': ['Lihat daftar penulis', lihatPenulis],
  '13': ['Cari info buku (Open Library)', cariOpenLibrary]
};

function cetakMenu() {
  console.log();
  garis();
  console.log(' SISTEM KATALOG BUKU IMPOR');
  console.log(pengguna ? ` Login sebagai: ${pengguna.username} (${pengguna.role})` : ' Belum login');
  garis();
  for (const [kunci, [label]] of Object.entries(MENU)) console.log(` ${kunci}. ${label}`);
  console.log(' 0. Keluar');
  garis();
}

async function main() {
  rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log(`Terhubung ke API: ${API_URL}`);

  try {
    while (true) {
      cetakMenu();
      const pilihan = await tanya('Pilih menu: ');
      if (pilihan === '0') break;

      const item = MENU[pilihan];
      if (!item) {
        console.log('\nPilihan tidak valid.');
        continue;
      }
      try {
        await item[1]();
      } catch (err) {
        console.log(`\n[ERROR] ${err.message}`); // misalnya server mati: client tidak crash
      }
    }
    console.log('\nTerima kasih.');
  } catch (err) {
    // Input ditutup (misalnya Ctrl+D): keluar dengan tenang
    if (err.code !== 'ERR_USE_AFTER_CLOSE') console.log(`\n[ERROR] ${err.message}`);
  } finally {
    rl.close();
  }
}

main();