// services/frankfurter.js
// Bertindak sebagai API CONSUMER: memanggil public API Frankfurter (kurs ECB).
// Hanya memakai fetch bawaan Node.js 18+ dan core module (fs, path).

const fs = require('fs').promises;
const path = require('path');

// Bisa diganti lewat environment variable (dipakai untuk pengujian dengan server tiruan)
const BASE_URL = process.env.FRANKFURTER_URL || 'https://api.frankfurter.dev/v1';
const TIMEOUT_MS = 5000;
const CACHE_FILE = path.join(__dirname, '..', 'data', 'kurs-cache.json');

// Error khusus supaya server bisa membedakan "input salah" (400) dan "layanan gagal" (502)
class KursError extends Error {
  constructor(kode, pesan) {
    super(pesan);
    this.name = 'KursError';
    this.kode = kode; // 'MATA_UANG_TIDAK_VALID' | 'LAYANAN_GAGAL'
  }
}

// ---------- Cache cadangan (kurs sukses terakhir) ----------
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

async function simpanCache(dari, ke, nilai, tanggal) {
  const data = await muatCache();
  data[`${dari}_${ke}`] = { nilai, tanggal, disimpan: new Date().toISOString() };
  try {
    await fs.writeFile(CACHE_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Gagal menyimpan cache kurs:', err.message);
  }
}

// ---------- Pemanggilan langsung ke Frankfurter ----------
async function panggilFrankfurter(dari, ke) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const url = `${BASE_URL}/latest?base=${encodeURIComponent(dari)}&symbols=${encodeURIComponent(ke)}`;
  console.log('URL Frankfurter:', url); // dicetak agar mudah disalin ke Postman untuk verifikasi silang

  let res;
  try {
    res = await fetch(url, { signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new KursError('LAYANAN_GAGAL', `Frankfurter tidak merespons dalam ${TIMEOUT_MS / 1000} detik`);
    }
    throw new KursError('LAYANAN_GAGAL', 'Tidak dapat menghubungi Frankfurter (periksa koneksi internet)');
  } finally {
    clearTimeout(timer);
  }

  // 404/422 dari Frankfurter berarti kode mata uang tidak dikenal
  if (res.status === 404 || res.status === 422) {
    throw new KursError('MATA_UANG_TIDAK_VALID', `Kode mata uang tidak dikenal: ${dari} atau ${ke}`);
  }
  if (!res.ok) {
    throw new KursError('LAYANAN_GAGAL', `Frankfurter merespons status ${res.status}`);
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    throw new KursError('LAYANAN_GAGAL', 'Respons Frankfurter bukan JSON yang valid');
  }

  if (!data.rates || typeof data.rates[ke] !== 'number') {
    throw new KursError('LAYANAN_GAGAL', `Kurs ${dari} ke ${ke} tidak tersedia pada respons Frankfurter`);
  }
  return { dari, ke, nilai: data.rates[ke], tanggal: data.date };
}

// ---------- Fungsi utama yang dipakai server ----------
async function ambilKurs(dari, ke) {
  // Mata uang sama: tidak perlu memanggil API luar
  if (dari === ke) {
    return { dari, ke, nilai: 1, tanggal: null, sumber: 'lokal' };
  }

  try {
    const kurs = await panggilFrankfurter(dari, ke);
    await simpanCache(dari, ke, kurs.nilai, kurs.tanggal);
    return { ...kurs, sumber: 'frankfurter' };
  } catch (err) {
    // Input salah tidak perlu dicarikan cadangan
    if (err instanceof KursError && err.kode === 'MATA_UANG_TIDAK_VALID') throw err;

    // Layanan gagal: pakai kurs sukses terakhir jika ada
    const tersimpan = (await muatCache())[`${dari}_${ke}`];
    if (tersimpan) {
      return { dari, ke, nilai: tersimpan.nilai, tanggal: tersimpan.tanggal, sumber: 'cache' };
    }
    throw err;
  }
}

module.exports = { ambilKurs, KursError };