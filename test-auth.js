const {
  buatHash,
  verifikasiPassword
} = require('./auth/password');

const {
  buatToken,
  verifikasiToken
} = require('./auth/token');

async function jalankanPengujian() {
  console.log('===== PENGUJIAN PASSWORD =====');

  const password = 'PasswordAman123';

  // Membuat hash
  const hash = await buatHash(password);

  console.log('1. Password berhasil di-hash:', hash !== password);

  // Memeriksa password benar
  const benar = await verifikasiPassword(password, hash);

  console.log('2. Password benar:', benar);

  // Memeriksa password salah
  const salah = await verifikasiPassword('PasswordSalah', hash);

  console.log('3. Password salah:', salah);

  console.log('\n===== PENGUJIAN TOKEN =====');

  const secret = 'secret-pengujian-sementara-123456789';

  // Membuat token
  const token = buatToken(
    { userId: 1, role: 'admin' },
    secret,
    3600
  );

  console.log('4. Token berhasil dibuat:', token.split('.').length === 3);

  // Memverifikasi token
  const payload = verifikasiToken(token, secret);

  console.log('5. Token valid:', payload.userId === 1);
  console.log('6. Role pengguna:', payload.role);

  // Menguji token dengan secret berbeda
  try {
    verifikasiToken(token, 'secret-yang-berbeda');
    console.log('7. Token salah: GAGAL');
  } catch (error) {
    console.log('7. Token salah ditolak: BERHASIL');
  }
}

jalankanPengujian().catch(error => {
  console.error('Pengujian gagal:', error.message);
});