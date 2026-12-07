// services/openlibrary.js
// Bertindak sebagai API CONSUMER: memanggil public API Open Library (pencarian buku).
// Sama seperti frankfurter.js: ada timeout dan cache cadangan, sehingga server
// TIDAK ikut gagal ketika Open Library lambat atau tidak dapat dihubungi.
// Sumber data: Open Library (https://openlibrary.org), wajib dicantumkan sebagai sumber.

const fs = require('fs').promises;
const path = require('path');

// Bisa diganti lewat environment variable (dipakai untuk pengujian dengan server tiruan)
const BASE_URL = process.env.OPENLIBRARY_URL || 'https://openlibrary.org';
const TIMEOUT_MS = 5000;
const CACHE_FILE = path.join(__dirname, '..', 'data', 'openlibrary-cache.json');

class OpenLibraryError extends Error {
  constructor(pesan) {
    super(pesan);
    this.name = 'OpenLibraryError';
  }
}

// ---------- Cache cadangan (hasil sukses terakhir per judul) ----------
let cache = null;

async function muatCache() {
  if (cache) return cache;
  try {
    cache = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8'));
  } catch (err) {
    cache = {};
  }
  return cache;
}

async function simpanCache(kunci, hasil) {
  const data = await muatCache();
  data[kunci] = { hasil, disimpan: new Date().toISOString() };
  try {
    await fs.writeFile(CACHE_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Gagal menyimpan cache Open Library:', err.message);
  }
}

// ---------- Pemanggilan langsung ke Open Library ----------
async function panggilOpenLibrary(judul) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const url = `${BASE_URL}/search.json?title=${encodeURIComponent(judul)}&limit=5`;

  let res;
  try {
    res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'KatalogBukuImpor/1.0 (tugas kuliah Rekayasa API Untad)' }
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new OpenLibraryError(`Open Library tidak merespons dalam ${TIMEOUT_MS / 1000} detik`);
    }
    throw new OpenLibraryError('Tidak dapat menghubungi Open Library (periksa koneksi internet)');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new OpenLibraryError(`Open Library merespons status ${res.status}`);
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new OpenLibraryError('Respons Open Library bukan JSON yang valid');
  }

  if (!data || !Array.isArray(data.docs)) {
    throw new OpenLibraryError('Format respons Open Library tidak dikenali');
  }

  return data.docs.map(item => ({
    title: item.title || 'Tidak diketahui',
    author: item.author_name?.[0] || 'Tidak diketahui',
    firstPublishYear: item.first_publish_year || null,
    isbn: item.isbn?.[0] || null,
    openLibraryKey: item.key || null
  }));
}

// ---------- Fungsi utama yang dipakai server ----------
// Hasil: { sumber: 'openlibrary' | 'cache', hasil: [...] }
async function cariBuku(judul) {
  const kunci = judul.trim().toLowerCase();

  try {
    const hasil = await panggilOpenLibrary(judul);
    await simpanCache(kunci, hasil);
    return { sumber: 'openlibrary', hasil };
  } catch (err) {
    // Layanan gagal: pakai hasil sukses terakhir untuk judul yang sama, jika ada
    const tersimpan = (await muatCache())[kunci];
    if (tersimpan) return { sumber: 'cache', hasil: tersimpan.hasil };
    throw err;
  }
}

module.exports = { cariBuku, OpenLibraryError };
