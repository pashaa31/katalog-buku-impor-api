const crypto = require('crypto');
const { promisify } = require('util');

const scryptAsync = promisify(crypto.scrypt);

// Membuat hash password
async function buatHash(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Password harus berupa teks minimal 8 karakter');
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scryptAsync(password, salt, 64);

  return `scrypt:${salt}:${hash.toString('hex')}`;
}

// Memeriksa password dengan hash yang tersimpan
async function verifikasiPassword(password, hashTersimpan) {
  if (typeof password !== 'string' || typeof hashTersimpan !== 'string') {
    return false;
  }

  const bagian = hashTersimpan.split(':');

  if (bagian.length !== 3 || bagian[0] !== 'scrypt') {
    return false;
  }

  const salt = bagian[1];
  const hashAsli = bagian[2];

  if (!/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(hashAsli)) {
    return false;
  }

  const hashBaru = await scryptAsync(password, salt, 64);
  const hashLama = Buffer.from(hashAsli, 'hex');

  return crypto.timingSafeEqual(hashBaru, hashLama);
}

module.exports = {
  buatHash,
  verifikasiPassword
};