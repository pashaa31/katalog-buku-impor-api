// middleware/otorisasi.js
// Tugas: memeriksa apakah role pengguna boleh melakukan aksi ini.
// Hasil gagal -> 403 Forbidden ("kamu dikenali, tetapi tidak berhak").

function periksaRole(pengguna, res, roleDiizinkan) {
  if (pengguna && roleDiizinkan.includes(pengguna.role)) {
    return true;
  }

  res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({
    error: `Akses ditolak: aksi ini hanya untuk role ${roleDiizinkan.join(' / ')}`
  }));

  return false;
}

module.exports = { periksaRole };
