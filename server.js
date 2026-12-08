// ===== IDENTITAS (syarat tugas) =====
// Dicetak ke terminal setiap kali server dijalankan
console.log('Nama: Sabina Rahayu | Stambuk: F5512520071');
console.log('Nama: Kadek Dwi Mahardika | Stambuk: F5512520049');
console.log('Nama: Muh. Zulfikar Pulukadang | Stambuk: F5512520052');
console.log('Nama: Pasha Abdul Qadir | Stambuk: F5512520069');

// ===== IMPOR MODUL =====
const http = require('http');              // membuat server web
const fs = require('fs').promises;         // baca/tulis file, versi Promise (bisa pakai await)
const path = require('path');              // menyusun alamat file
const { ambilKurs, KursError } = require('./services/frankfurter'); // dari file Zulfikar
const { cariBuku } = require('./services/openlibrary');
const { schema, root, graphql } = require('./graphql/schema');
const { periksaApiKey } = require('./middleware/apiKey');
const { periksaToken } = require('./middleware/autentikasi');
const { periksaRole } = require('./middleware/otorisasi');
const { parse } = require('graphql'); // untuk mengenali apakah query GraphQL berisi mutation
const { buatHash, verifikasiPassword } = require('./auth/password');
const { buatToken, verifikasiToken } = require('./auth/token');
const { API_KEY, TOKEN_SECRET, TOKEN_EXPIRES_IN } = require('./config');

// ===== PENGATURAN =====
const PORT = process.env.PORT || 3000;     // port dari environment, kalau tidak ada pakai 3000
const DATA_FILE = path.join(__dirname, 'data', 'books.json'); // alamat lengkap books.json
const AUTHORS_FILE = path.join(__dirname, 'data', 'authors.json');
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const SUNSET_V1 = 'Wed, 30 Jun 2027 23:59:59 GMT'; // tanggal /v1 resmi dimatikan (format tanggal HTTP)
const PUBLIC_DIR = path.join(__dirname, 'public'); // folder tampilan web (HTML, CSS, JS, gambar)
const JENIS_FILE = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};
const BATAS_BODY = 1_000_000;              // batas body request: ±1 MB

// =====================================================
// Penyimpanan JSON
// =====================================================
// Membaca seluruh isi books.json menjadi array JavaScript
async function bacaData() {
  try {
    // readFile membaca teks file, JSON.parse mengubah teks menjadi array
    return JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
  } catch (err) {
    // ENOENT = file belum ada → anggap katalog kosong
    if (err.code === 'ENOENT') return [];
    // Error lain (misalnya JSON rusak) → lempar ulang, jangan dianggap kosong
    // Kalau dianggap kosong, POST berikutnya akan MENIMPA data lama
    throw err;
  }
}

// Menyimpan array ke books.json
async function tulisData(data) {
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// Membaca seluruh data pengguna dari users.json
async function bacaPengguna() {
  try {
    return JSON.parse(await fs.readFile(USERS_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

// Menyimpan seluruh data pengguna ke users.json
async function simpanPengguna(data) {
  await fs.writeFile(
    USERS_FILE,
    JSON.stringify(data, null, 2),
    'utf8'
  );
}

// Membaca seluruh data penulis dari authors.json
async function bacaPenulis() {
  try {
    return JSON.parse(await fs.readFile(AUTHORS_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

// Menyimpan seluruh data penulis ke authors.json
async function tulisPenulis(data) {
  await fs.writeFile(
    AUTHORS_FILE,
    JSON.stringify(data, null, 2),
    'utf8'
  );
}

//memeriksa apakah authorID tersedia di authors.json
async function penulisTersedia(authorId) {
  const authors = await bacaPenulis();
  return authors.some(author => author.id === authorId);
}

// =====================================================
// Fungsi bantu respons
// =====================================================
// Fungsi dasar mengirim respons JSON
function kirimJson(res, statusCode, data, headerTambahan = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8', // beri tahu klien: isinya JSON
    ...headerTambahan                                   // gabungkan header opsional (Location, Allow)
  });
  res.end(JSON.stringify(data));  // kirim body lalu tutup respons
}

// Error dengan format seragam: { "error": "pesan" }
function kirimError(res, statusCode, pesan, headerTambahan = {}) {
  kirimJson(res, statusCode, { error: pesan }, headerTambahan);
}

// Status 405 + header Allow berisi method yang boleh dipakai
function metodeTidakDiizinkan(res, diizinkan) {
  kirimError(res, 405, 'Method Not Allowed', { Allow: diizinkan });
}

// Menerjemahkan error kurs (dari Zulfikar) menjadi status HTTP
function kirimErrorKurs(res, err) {
  if (err instanceof KursError) {
    // kode mata uang salah → 400 (salah pengguna); selain itu → 502 (layanan luar gagal)
    const status = err.kode === 'MATA_UANG_TIDAK_VALID' ? 400 : 502;
    return kirimError(res, status, err.message);
  }
  throw err; // error tak terduga: lempar ke pembungkus server → 500
}

// =====================================================
// Membaca dan memvalidasi body request
// =====================================================
// Membaca body request (datang bertahap lewat event), dibungkus Promise agar bisa di-await
function bacaBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';                          // wadah penampung potongan data
    req.on('data', chunk => {               // setiap ada potongan data masuk
      body += chunk;
      if (body.length > BATAS_BODY) {       // lebih dari 1 MB?
        reject(Object.assign(new Error('Body terlalu besar'), { status: 413 }));
        req.destroy();                      // putus koneksi
      }
    });
    req.on('end', () => resolve(body));     // data selesai → kembalikan teks utuh
    req.on('error', reject);                // error koneksi → teruskan
  });
}

// Mengubah teks menjadi objek JSON, atau melempar error 400
function parseObjekJson(teks) {
  let data;
  try {
    data = JSON.parse(teks);                // lapis 1: apakah ini JSON?
  } catch (e) {
    throw Object.assign(new Error('Body request bukan JSON yang valid'), { status: 400 });
  }
  // lapis 2: apakah berbentuk objek? (null dan array juga bertipe 'object' di JavaScript)
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw Object.assign(new Error('Body request harus berupa objek JSON'), { status: 400 });
  }
  return data;
}

const adalahTeks = v => typeof v === 'string' && v.trim() !== '';
const cekAngka = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const FORMAT_MATA_UANG = /^[A-Za-z]{3}$/;

// Mengembalikan { error } atau { nilai } (objek buku bersih tanpa id)
function validasiBuku(data) {
 const kurang = ['title', 'category', 'price', 'currency', 'authorId']
  .filter(f => data[f] === undefined || data[f] === null || data[f] === '');
  if (kurang.length > 0) return { error: `Field wajib belum diisi: ${kurang.join(', ')}` };

  if (!adalahTeks(data.title)) return { error: 'Field title harus berupa teks yang tidak kosong' };
  if (!adalahTeks(data.category)) return { error: 'Field category harus berupa teks yang tidak kosong' };
  if (!cekAngka(data.price)) return { error: 'Field price harus berupa angka (number) yang valid dan >= 0' };
  if (typeof data.currency !== 'string' || !FORMAT_MATA_UANG.test(data.currency)) {
    return { error: 'Field currency harus berupa kode mata uang 3 huruf, misalnya USD atau EUR' };
  }

  if (!Number.isInteger(data.authorId) || data.authorId < 1) {
  return { error: 'Field authorId harus berupa bilangan bulat positif' };
}

  return {
    nilai: {
      title: data.title.trim(),
      category: data.category.trim(),
      price: data.price,
      currency: data.currency.toUpperCase(),
      authorId: data.authorId
    }
  };
}

//fungsi utilitas

// Memeriksa id di URL. Hasil: angka, atau null jika tidak valid
function parseId(teks) {
  if (!/^\d+$/.test(teks)) return null;   // harus seluruhnya digit (tolak "abc", "-1", "1.5")
  const id = Number(teks);
  return id >= 1 ? id : null;             // tolak 0
}

// Membaca kode mata uang dari parameter URL
function ambilKodeMataUang(nilai, bawaan) {
  if (nilai === null || nilai === '') return bawaan;           // kosong → pakai nilai bawaan
  return FORMAT_MATA_UANG.test(nilai) ? nilai.toUpperCase() : null; // 3 huruf → HURUF BESAR; salah → null
}

// Membulatkan ke 2 desimal
const bulatkan = angka => Math.round(angka * 100) / 100;

// ===== VERSIONING: bentuk data buku =====
// File books.json tetap satu bentuk. /v1 dan /v2 hanya berbeda cara menampilkan dan menerima data.
//   /v1: { id, title, category, price, currency, authorId }            (bentuk lama)
//   /v2: { id, title, category, harga: { nilai, mata_uang }, authorId } (BREAKING CHANGE)
function bentukBuku(buku, versi) {
  if (versi === 'v1') return buku;
  return {
    id: buku.id,
    title: buku.title,
    category: buku.category,
    harga: { nilai: buku.price, mata_uang: buku.currency },
    authorId: buku.authorId
  };
}

// Mengubah body /v2 ke bentuk penyimpanan, supaya validasiBuku yang sama tetap dipakai
function bodyV2KeBentukSimpan(data) {
  if (data.price !== undefined || data.currency !== undefined) {
    return { error: 'Pada /v2 gunakan objek harga: { nilai, mata_uang }, bukan price dan currency' };
  }
  if (data.harga === null || typeof data.harga !== 'object' || Array.isArray(data.harga)) {
    return { error: 'Field harga wajib berupa objek { nilai, mata_uang }' };
  }
  const { harga, ...lain } = data;
  return { nilai: { ...lain, price: harga.nilai, currency: harga.mata_uang } };
}

// Pesan error validasi memakai nama field /v2 agar tidak membingungkan klien
function pesanV2(pesan) {
  return pesan.replace(/\bprice\b/g, 'harga.nilai').replace(/\bcurrency\b/g, 'harga.mata_uang');
}

// Membaca body buku sesuai versi, lalu memvalidasinya. Hasil: { error } atau { nilai }
async function bacaBodyBuku(req, versi) {
  let data = parseObjekJson(await bacaBody(req));
  if (versi === 'v2') {
    const konversi = bodyV2KeBentukSimpan(data);
    if (konversi.error) return konversi;
    data = konversi.nilai;
  }
  const hasil = validasiBuku(data);
  if (hasil.error && versi === 'v2') hasil.error = pesanV2(hasil.error);
  return hasil;
}

//batas kode sabina

// =====================================================
// Handler endpoint
// =====================================================
// =====================================================
// Handler Registrasi dan Login
// =====================================================

// POST /auth/register
async function registrasi(req, res) {
  const data = parseObjekJson(await bacaBody(req));

  if (!adalahTeks(data.username)) {
    return kirimError(res, 400, 'Username wajib diisi');
  }

  if (!adalahTeks(data.password) || data.password.length < 8) {
    return kirimError(res, 400, 'Password minimal 8 karakter');
  }

  const users = await bacaPengguna();

  const username = data.username.trim();

  const sudahAda = users.some(
    user => user.username.toLowerCase() === username.toLowerCase()
  );

  if (sudahAda) {
    return kirimError(res, 409, 'Username sudah digunakan');
  }

  const id = Math.max(0, ...users.map(user => user.id)) + 1;
  const passwordHash = await buatHash(data.password);

  const penggunaBaru = {
    id,
    username,
    passwordHash,
    role: 'user'
  };

  users.push(penggunaBaru);
  await simpanPengguna(users);

  return kirimJson(res, 201, {
    message: 'Registrasi berhasil',
    data: {
      id: penggunaBaru.id,
      username: penggunaBaru.username,
      role: penggunaBaru.role
    }
  });
}

// POST /auth/login
async function login(req, res) {
  const data = parseObjekJson(await bacaBody(req));

  if (!adalahTeks(data.username) || !adalahTeks(data.password)) {
    return kirimError(res, 400, 'Username dan password wajib diisi');
  }

  const users = await bacaPengguna();

  const pengguna = users.find(
    user => user.username.toLowerCase() === data.username.trim().toLowerCase()
  );

  if (!pengguna) {
    return kirimError(res, 401, 'Username atau password salah');
  }

  const passwordBenar = await verifikasiPassword(
    data.password,
    pengguna.passwordHash
  );

  if (!passwordBenar) {
    return kirimError(res, 401, 'Username atau password salah');
  }

  const token = buatToken(
    {
      userId: pengguna.id,
      username: pengguna.username,
      role: pengguna.role
    },
    TOKEN_SECRET,
    TOKEN_EXPIRES_IN
  );

  return kirimJson(res, 200, {
    message: 'Login berhasil',
    token,
    tokenType: 'Bearer',
    expiresIn: TOKEN_EXPIRES_IN,
    user: {
      id: pengguna.id,
      username: pengguna.username,
      role: pengguna.role
    }
  });
}

async function daftarBuku(res, searchParams, versi) {
  let books = await bacaData();
  const category = searchParams.get('category');
  if (category) {
    books = books.filter(b => typeof b.category === 'string' && b.category.toLowerCase() === category.toLowerCase());
  }
  kirimJson(res, 200, books.map(b => bentukBuku(b, versi)));
}

async function tambahBuku(req, res, versi) {
  const hasil = await bacaBodyBuku(req, versi);
  if (hasil.error) return kirimError(res, 400, hasil.error);
  if (!(await penulisTersedia(hasil.nilai.authorId))) {
  return kirimError(res, 400, 'authorId tidak ditemukan dalam data penulis');
}

  const books = await bacaData();
  const newId = Math.max(0, ...books.map(b => b.id)) + 1; // id terbesar + 1 (id terakhir yang dihapus bisa dipakai lagi)
  const bukuBaru = { id: newId, ...hasil.nilai };
  books.push(bukuBaru);
  await tulisData(books);
  kirimJson(res, 201, bentukBuku(bukuBaru, versi), { Location: `/${versi}/books/${newId}` });
}

async function detailBuku(res, id, versi) {
  const book = (await bacaData()).find(b => b.id === id);
  if (!book) return kirimError(res, 404, `Buku dengan id ${id} tidak ditemukan`);
  kirimJson(res, 200, bentukBuku(book, versi));
}

async function ubahBuku(req, res, id, versi) {
  const hasil = await bacaBodyBuku(req, versi);
  if (hasil.error) return kirimError(res, 400, hasil.error);

  if (!(await penulisTersedia(hasil.nilai.authorId))) {
  return kirimError(res, 400, 'authorId tidak ditemukan dalam data penulis');
}

  const books = await bacaData();
  const index = books.findIndex(b => b.id === id);
  if (index === -1) return kirimError(res, 404, `Buku dengan id ${id} tidak ditemukan`);

  books[index] = { id, ...hasil.nilai };
  await tulisData(books);
  kirimJson(res, 200, bentukBuku(books[index], versi));
}

async function hapusBuku(res, id) {
  const books = await bacaData();
  const index = books.findIndex(b => b.id === id);
  if (index === -1) return kirimError(res, 404, `Buku dengan id ${id} tidak ditemukan`);
  books.splice(index, 1);
  await tulisData(books);
  res.writeHead(204);
  res.end();
}

// Menampilkan seluruh data penulis
async function daftarPenulis(req, res) {
  const authors = await bacaPenulis();
  kirimJson(res, 200, authors);
}

// Menampilkan data penulis berdasarkan ID
async function detailPenulis(req, res, id) {
  const authors = await bacaPenulis();

  const author = authors.find(a => a.id === id);

  if (!author) {
    return kirimError(res, 404, 'Penulis tidak ditemukan');
  }

  kirimJson(res, 200, author);
}

// Menambahkan data penulis baru
async function tambahPenulis(req, res) {
  const data = parseObjekJson(await bacaBody(req));

  if (!adalahTeks(data.name)) {
    return kirimError(res, 400, 'Field name harus berupa teks yang tidak kosong');
  }

  if (!adalahTeks(data.country)) {
    return kirimError(res, 400, 'Field country harus berupa teks yang tidak kosong');
  }

  const authors = await bacaPenulis();

  const newId = Math.max(0, ...authors.map(a => a.id)) + 1;

  const penulisBaru = {
    id: newId,
    name: data.name.trim(),
    country: data.country.trim()
  };

  authors.push(penulisBaru);

  await tulisPenulis(authors);

  kirimJson(res, 201, penulisBaru, {
    Location: `/v2/authors/${newId}`
  });
}

// Mengubah data penulis berdasarkan ID
async function ubahPenulis(req, res, id) {
  const data = parseObjekJson(await bacaBody(req));

  if (!adalahTeks(data.name)) {
    return kirimError(res, 400, 'Field name harus berupa teks yang tidak kosong');
  }

  if (!adalahTeks(data.country)) {
    return kirimError(res, 400, 'Field country harus berupa teks yang tidak kosong');
  }

  const authors = await bacaPenulis();

  const index = authors.findIndex(a => a.id === id);

  if (index === -1) {
    return kirimError(res, 404, 'Penulis tidak ditemukan');
  }

  authors[index] = {
    id,
    name: data.name.trim(),
    country: data.country.trim()
  };

  await tulisPenulis(authors);

  kirimJson(res, 200, authors[index]);
}

// Menghapus data penulis berdasarkan ID
async function hapusPenulis(res, id) {
  const authors = await bacaPenulis();

  const index = authors.findIndex(a => a.id === id);

  if (index === -1) {
    return kirimError(res, 404, 'Penulis tidak ditemukan');
  }

  // Memeriksa apakah penulis masih memiliki buku
  const books = await bacaData();

  const masihDigunakan = books.some(b => b.authorId === id);

  if (masihDigunakan) {
    return kirimError(
      res,
      409,
      'Penulis tidak dapat dihapus karena masih memiliki buku'
    );
  }

  authors.splice(index, 1);

  await tulisPenulis(authors);

  res.writeHead(204);
  res.end();
}

// GET /books/:id/konversi?ke=IDR  -> data lokal + kurs Frankfurter
async function konversiBuku(res, id, searchParams) {
  const ke = ambilKodeMataUang(searchParams.get('ke'), 'IDR');
  if (!ke) return kirimError(res, 400, 'Parameter ke harus berupa kode mata uang 3 huruf');

  const book = (await bacaData()).find(b => b.id === id);
  if (!book) return kirimError(res, 404, `Buku dengan id ${id} tidak ditemukan`);
  if (typeof book.currency !== 'string' || !FORMAT_MATA_UANG.test(book.currency)) {
    return kirimError(res, 422, `Buku dengan id ${id} belum memiliki data currency yang valid`);
  }

  try {
    const kurs = await ambilKurs(book.currency, ke); // ambil kurs 1 dari frankfurter untuk mengambil kurs spesifik
    kirimJson(res, 200, {
      id: book.id,
      title: book.title,
      category: book.category,
      harga_asal: { nilai: book.price, mata_uang: book.currency },
      kurs,
      harga_konversi: { nilai: bulatkan(book.price * kurs.nilai), mata_uang: ke }
    });
  } catch (err) {
    kirimErrorKurs(res, err);
  }
}

// GET /books/nilai-total?ke=IDR -> jumlah harga seluruh katalog
async function nilaiTotal(res, searchParams) {
  const ke = ambilKodeMataUang(searchParams.get('ke'), 'IDR');
  if (!ke) return kirimError(res, 400, 'Parameter ke harus berupa kode mata uang 3 huruf');

  const books = (await bacaData()).filter(b => typeof b.currency === 'string' && FORMAT_MATA_UANG.test(b.currency));

  // Kelompokkan per mata uang supaya Frankfurter dipanggil sekali per mata uang, bukan sekali per buku
  const perMataUang = {};
  for (const b of books) {
    perMataUang[b.currency] = (perMataUang[b.currency] || 0) + b.price;
  }

  try {
    const rincian = await Promise.all(
      Object.entries(perMataUang).map(async ([mataUang, jumlah]) => {
        const kurs = await ambilKurs(mataUang, ke); // ambil kurs 2  dari frankfurter untuk mengambil kurs per mata uang
        return {
          mata_uang_asal: mataUang,
          jumlah_asal: bulatkan(jumlah),
          kurs: kurs.nilai,
          tanggal_kurs: kurs.tanggal,
          sumber_kurs: kurs.sumber,
          jumlah_konversi: bulatkan(jumlah * kurs.nilai)
        };
      })
    );
    const total = bulatkan(rincian.reduce((sum, r) => sum + r.jumlah_konversi, 0));
    kirimJson(res, 200, { jumlah_buku: books.length, mata_uang_tujuan: ke, total, rincian });
  } catch (err) {
    kirimErrorKurs(res, err);
  }
}

// GET /kurs?dari=USD&ke=IDR
async function lihatKurs(res, searchParams) { 
  const dari = ambilKodeMataUang(searchParams.get('dari'), 'USD');
  const ke = ambilKodeMataUang(searchParams.get('ke'), 'IDR');
  if (!dari || !ke) return kirimError(res, 400, 'Parameter dari dan ke harus berupa kode mata uang 3 huruf');

  try {
    kirimJson(res, 200, await ambilKurs(dari, ke)); // ambil kurs 3 dari frankfurter untuk mengambil kurs langsung
  } catch (err) {
    kirimErrorKurs(res, err);
  }
}


// Mencari informasi buku dari Open Library
async function cariBukuOpenLibrary(res, searchParams) {
  const judul = searchParams.get('title');

  if (!judul || !judul.trim()) {
    return kirimError(
      res,
      400,
      'Parameter title wajib diisi'
    );
  }

  try {
    const { sumber, hasil } = await cariBuku(judul.trim());

    kirimJson(res, 200, {
      message: 'Pencarian Open Library berhasil',
      sumber, // 'openlibrary' (data terbaru) atau 'cache' (Open Library tidak dapat dihubungi)
      total: hasil.length,
      data: hasil
    });
  } catch (error) {
    console.error('Open Library Error:', error);

    kirimError(
      res,
      502,
      'Gagal mengambil data dari Open Library'
    );
  }
}

// Estimasi harga buku hasil Open Library.
// Open Library TIDAK menyediakan harga, jadi harga dihitung sendiri oleh server dari
// tahun terbit pertama (perkiraan kasar dalam USD), lalu dikonversi lewat Frankfurter.
// Hasilnya selalu diberi label "estimasi" dan rentang +/- 25%, bukan harga pasar.
function estimasiDasarUsd(tahun) {
  if (!Number.isInteger(tahun) || tahun < 1400) return 25; // tahun tidak diketahui
  if (tahun >= 2018) return 45;
  if (tahun >= 2005) return 38;
  if (tahun >= 1990) return 30;
  if (tahun >= 1970) return 24;
  return 18;
}

// GET /v2/openlibrary/estimasi?title=Clean+Code&ke=IDR
async function estimasiHargaOpenLibrary(res, searchParams) {
  const judul = searchParams.get('title');
  if (!judul || !judul.trim()) return kirimError(res, 400, 'Parameter title wajib diisi');

  const ke = ambilKodeMataUang(searchParams.get('ke'), 'IDR');
  if (!ke) return kirimError(res, 400, 'Parameter ke harus berupa kode mata uang 3 huruf');

  let pencarian;
  try {
    pencarian = await cariBuku(judul.trim()); // sudah punya timeout 5 detik dan cache cadangan
  } catch (error) {
    console.error('Open Library Error:', error);
    return kirimError(res, 502, 'Gagal mengambil data dari Open Library');
  }

  // Satu panggilan kurs USD -> mata uang tujuan untuk semua hasil.
  // Bila Frankfurter dan cache sama-sama gagal, server tetap menjawab (estimasi dalam USD saja).
  let kurs = null;
  if (ke === 'USD') {
    kurs = { dari: 'USD', ke: 'USD', nilai: 1, tanggal: null, sumber: 'lokal' };
  } else {
    try { kurs = await ambilKurs('USD', ke); } catch (err) { kurs = null; }
  }

  const data = pencarian.hasil.map(x => {
    const usd = estimasiDasarUsd(Number(x.firstPublishYear));
    return {
      ...x,
      estimasi: {
        dasar_usd: { nilai: usd, min: bulatkan(usd * 0.75), max: bulatkan(usd * 1.25) },
        konversi: kurs && {
          mata_uang: ke,
          nilai: bulatkan(usd * kurs.nilai),
          min: bulatkan(usd * 0.75 * kurs.nilai),
          max: bulatkan(usd * 1.25 * kurs.nilai)
        }
      }
    };
  });

  kirimJson(res, 200, {
    message: 'Estimasi harga dihitung dari data Open Library',
    catatan: 'Open Library tidak menyediakan harga. Nilai ini estimasi kasar berdasarkan tahun terbit, bukan harga pasar.',
    sumber: pencarian.sumber,
    mata_uang_tujuan: ke,
    kurs,
    total: data.length,
    data
  });
}

// Menangani permintaan GraphQL
async function tanganiGraphQL(req, res, pengguna) {
  try {
    const body = parseObjekJson(await bacaBody(req));

    if (!body.query) {
      return kirimError(res, 400, 'Query GraphQL wajib diisi');
    }

    // Otorisasi GraphQL: query boleh untuk semua pengguna login,
    // tetapi mutation (mengubah data) hanya untuk admin -> selain itu 403.
    let dokumen;
    try {
      dokumen = parse(body.query);
    } catch (e) {
      return kirimError(res, 400, 'Sintaks query GraphQL tidak valid: ' + e.message);
    }

    const adaMutation = dokumen.definitions.some(
      d => d.kind === 'OperationDefinition' && d.operation === 'mutation'
    );

    if (adaMutation && !periksaRole(pengguna, res, ['admin'])) {
      return;
    }

    const hasil = await graphql({
      schema,
      source: body.query,
      rootValue: root,
      variableValues: body.variables,
      operationName: body.operationName
    });

    kirimJson(res, 200, hasil);

  } catch (error) {
    console.error('GraphQL Error:', error);
    kirimError(res, 400, error.message);
  }
}

// =====================================================
// Routing
// =====================================================
// ===== TAMPILAN WEB =====
// Melayani file di folder public/ (hanya method GET). Mengembalikan true jika file ditemukan dan dikirim.
// Halaman web tidak berisi data sensitif; semua DATA tetap diambil lewat API yang dijaga API key dan token.
async function sajikanFileStatis(pathname, res) {
  let relatif;
  try {
    relatif = decodeURIComponent(pathname);
  } catch (e) {
    return false;
  }
  if (relatif === '/') relatif = '/index.html';

  // Cegah path traversal ("../"): alamat akhir wajib tetap berada di dalam folder public
  const alamat = path.normalize(path.join(PUBLIC_DIR, relatif));
  if (alamat !== PUBLIC_DIR && !alamat.startsWith(PUBLIC_DIR + path.sep)) return false;

  const jenis = JENIS_FILE[path.extname(alamat).toLowerCase()];
  if (!jenis) return false; // hanya jenis file yang dikenal yang boleh disajikan

  try {
    const isi = await fs.readFile(alamat);
    res.writeHead(200, { 'Content-Type': jenis, 'Cache-Control': 'no-cache' });
    res.end(isi);
    return true;
  } catch (err) {
    return false;
  }
}

async function tanganiRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const segmen = url.pathname.split('/').filter(Boolean);
  const method = req.method;
  const query = url.searchParams;
  console.log(`[${new Date().toISOString()}] ${method} ${url.pathname}`);

  // TAMPILAN WEB (di luar pemeriksaan API key, karena browser tidak bisa mengirim header saat memuat halaman)
  if (method === 'GET' && !['v1', 'v2', 'auth', 'graphql'].includes(segmen[0])) {
    // /config.js: memberi tahu halaman web API key aplikasi. Nilainya dibaca dari .env, bukan ditulis di repository.
    if (url.pathname === '/config.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(`window.APP_CONFIG = ${JSON.stringify({ apiKey: API_KEY })};`);
    }
    if (await sajikanFileStatis(url.pathname, res)) return;
  }

// PEMERIKSAAN API KEY
if (!periksaApiKey(req, res)) {
  return;
}

// ROUTES AUTH
if (segmen[0] === 'auth' && segmen.length === 2) {

  if (segmen[1] === 'register') {
    if (method !== 'POST') {
      return metodeTidakDiizinkan(res, 'POST');
    }

    return registrasi(req, res);
  }

  if (segmen[1] === 'login') {
    if (method !== 'POST') {
      return metodeTidakDiizinkan(res, 'POST');
    }

    return login(req, res);
  }
}

  // ===== GERBANG KEAMANAN =====
  // Semua route di bawah ini wajib membawa token login (selain /auth/register dan /auth/login di atas).
  // Tanpa token / token rusak / kedaluwarsa -> 401.
  const pengguna = periksaToken(req, res);
  if (!pengguna) return;

  // Aturan role pada REST: role "user" hanya boleh membaca (GET).
  // Menambah/mengubah/menghapus (POST, PUT, DELETE) hanya role "admin" -> selain itu 403.
  // (GraphQL diperiksa terpisah di tanganiGraphQL, karena semua request-nya POST.)
  if (segmen[0] !== 'graphql' && method !== 'GET') {
    if (!periksaRole(pengguna, res, ['admin'])) return;
  }

  // ROUTE GRAPHQL
if (segmen[0] === 'graphql' && segmen.length === 1) {
  if (method !== 'POST') {
    return metodeTidakDiizinkan(res, 'POST');
  }

  return tanganiGraphQL(req, res, pengguna);
}

  // ===== VERSIONING =====
  // Semua resource wajib memakai awalan /v1 atau /v2. Setelah ini, segmen[0] adalah nama resource.
  let versi = null;
  if (segmen[0] === 'v1' || segmen[0] === 'v2') versi = segmen.shift();

  if (!versi) {
    return kirimError(res, 404, 'Endpoint tidak ditemukan. Gunakan awalan /v1 atau /v2, contoh: /v2/books');
  }

  if (versi === 'v1') {
    // /v1 sudah usang: hanya melayani GET (bentuk data lama) dan memberi tahu klien lewat header
    res.setHeader('Deprecation', 'true');
    res.setHeader('Sunset', SUNSET_V1);
    res.setHeader('Link', `<${url.pathname.replace(/^\/v1/, '/v2')}>; rel="successor-version"`);

    if (method !== 'GET') return metodeTidakDiizinkan(res, 'GET');
  }

    // ROUTES AUTHORS
  if (segmen[0] === 'authors') {

    // GET /authors dan POST /authors
    if (segmen.length === 1) {
      if (method === 'GET') return daftarPenulis(req, res);
      if (method === 'POST') return tambahPenulis(req, res);

      return metodeTidakDiizinkan(res, 'GET, POST');
    }

    // GET /authors/:id, PUT /authors/:id, DELETE /authors/:id
    if (segmen.length === 2) {
      const id = parseId(segmen[1]);

      if (id === null) {
        return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
      }

      if (method === 'GET') return detailPenulis(req, res, id);
      if (method === 'PUT') return ubahPenulis(req, res, id);
      if (method === 'DELETE') return hapusPenulis(res, id);

      return metodeTidakDiizinkan(res, 'GET, PUT, DELETE');
    }
  }


  // ROUTE ESTIMASI HARGA (Open Library + Frankfurter)
  if (segmen[0] === 'openlibrary' && segmen.length === 2 && segmen[1] === 'estimasi') {
    if (method !== 'GET') return metodeTidakDiizinkan(res, 'GET');
    return estimasiHargaOpenLibrary(res, query);
  }

  // ROUTE OPEN LIBRARY
  if (segmen[0] === 'openlibrary' && segmen.length === 1) {
    if (method === 'GET') {
      return cariBukuOpenLibrary(res, query);
    }

    return metodeTidakDiizinkan(res, 'GET');
  }


  // /kurs
  if (segmen[0] === 'kurs' && segmen.length === 1) {
    if (method !== 'GET') return metodeTidakDiizinkan(res, 'GET');
    return lihatKurs(res, query);
  }


  if (segmen[0] === 'books') {
    // /books
    if (segmen.length === 1) {
      if (method === 'GET') return daftarBuku(res, query, versi);
      if (method === 'POST') return tambahBuku(req, res, versi);
      return metodeTidakDiizinkan(res, 'GET, POST');
    }

    // /books/nilai-total  (harus dicek SEBELUM /books/:id agar tidak dibaca sebagai id)
    if (segmen.length === 2 && segmen[1] === 'nilai-total') {
      if (method !== 'GET') return metodeTidakDiizinkan(res, 'GET');
      return nilaiTotal(res, query);
    }

    // /books/:id
    if (segmen.length === 2) {
      if (!['GET', 'PUT', 'DELETE'].includes(method)) return metodeTidakDiizinkan(res, 'GET, PUT, DELETE');
      const id = parseId(segmen[1]);
      if (id === null) return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
      if (method === 'GET') return detailBuku(res, id, versi);
      if (method === 'PUT') return ubahBuku(req, res, id, versi);
      return hapusBuku(res, id);
    }

    // /books/:id/konversi
    if (segmen.length === 3 && segmen[2] === 'konversi') {
      if (method !== 'GET') return metodeTidakDiizinkan(res, 'GET');
      const id = parseId(segmen[1]);
      if (id === null) return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
      return konversiBuku(res, id, query);
    }
  }

  kirimError(res, 404, 'Endpoint tidak ditemukan');
}

// Pembungkus: error apa pun tidak boleh mematikan server
const server = http.createServer(async (req, res) => {
  try {
    await tanganiRequest(req, res);
  } catch (err) {
    if (res.headersSent) return;
    if (err.status) return kirimError(res, err.status, err.message); // 400/413 dari parsing body
    console.error(err);
    kirimError(res, 500, 'Kesalahan internal server');
  }
});

server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});