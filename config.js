const fs = require('fs');
const path = require('path');

function muatEnv() {
  const envPath = path.join(__dirname, '.env');

  if (!fs.existsSync(envPath)) {
    throw new Error('File .env tidak ditemukan');
  }

  const isi = fs.readFileSync(envPath, 'utf8');

  for (const baris of isi.split(/\r?\n/)) {
    const teks = baris.trim();

    if (!teks || teks.startsWith('#')) continue;

    const posisi = teks.indexOf('=');

    if (posisi === -1) continue;

    const nama = teks.slice(0, posisi).trim();
    const nilai = teks.slice(posisi + 1).trim();

    if (nama && process.env[nama] === undefined) {
      process.env[nama] = nilai;
    }
  }
}

muatEnv();

if (!process.env.API_KEY || !process.env.TOKEN_SECRET) {
  throw new Error('API_KEY dan TOKEN_SECRET wajib dikonfigurasi');
}

module.exports = {
  PORT: process.env.PORT || 3000,
  API_KEY: process.env.API_KEY,
  TOKEN_SECRET: process.env.TOKEN_SECRET,
  TOKEN_EXPIRES_IN: Number(process.env.TOKEN_EXPIRES_IN || 3600)
};