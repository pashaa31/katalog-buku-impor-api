// seed-admin.js
// Membuat (atau menaikkan) akun admin secara LOKAL. Registrasi lewat API
// sengaja hanya menghasilkan role "user", jadi admin hanya bisa dibuat di sini.
//
// Pemakaian:  node seed-admin.js <username> <password-minimal-8-karakter>

const fs = require('fs').promises;
const path = require('path');
const { buatHash } = require('./auth/password');

const USERS_FILE = path.join(__dirname, 'data', 'users.json');

async function main() {
  const [, , username, password] = process.argv;

  if (!username || !password) {
    console.error('Pemakaian: node seed-admin.js <username> <password>');
    process.exit(1);
  }

  let users = [];
  try {
    users = JSON.parse(await fs.readFile(USERS_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const ada = users.find(u => u.username.toLowerCase() === username.toLowerCase());

  if (ada) {
    ada.role = 'admin'; // pengguna sudah ada: naikkan role, password tidak diubah
    console.log(`Pengguna "${ada.username}" sekarang berrole admin.`);
  } else {
    const id = Math.max(0, ...users.map(u => u.id)) + 1;
    users.push({ id, username, passwordHash: await buatHash(password), role: 'admin' });
    console.log(`Admin "${username}" berhasil dibuat.`);
  }

  await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

main().catch(err => {
  console.error('Gagal:', err.message);
  process.exit(1);
});
