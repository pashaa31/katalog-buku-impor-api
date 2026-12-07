// middleware/autentikasi.js
// Tugas: memastikan request membawa token login yang sah.
// Hasil gagal -> 401 Unauthorized ("kamu belum/tidak terbukti siapa").

const { TOKEN_SECRET } = require('../config');
const { verifikasiToken } = require('../auth/token');

function kirim401(res, pesan) {
  res.writeHead(401, {
    'Content-Type': 'application/json; charset=utf-8',
    'WWW-Authenticate': 'Bearer'
  });
  res.end(JSON.stringify({ error: pesan }));
}

// Mengembalikan payload token (userId, username, role) jika sah.
// Mengembalikan null (dan sudah mengirim 401) jika tidak sah.
function periksaToken(req, res) {
  const header = req.headers['authorization'];

  if (!header || !header.startsWith('Bearer ')) {
    kirim401(res, 'Token tidak ditemukan. Login dahulu, lalu kirim header Authorization: Bearer <token>');
    return null;
  }

  const token = header.slice('Bearer '.length).trim();

  try {
    const payload = verifikasiToken(token, TOKEN_SECRET);

    if (typeof payload.role !== 'string') {
      kirim401(res, 'Isi token tidak valid');
      return null;
    }

    return payload;
  } catch (err) {
    // tanda tangan salah, format rusak, atau sudah kedaluwarsa
    kirim401(res, 'Token tidak valid atau sudah kedaluwarsa');
    return null;
  }
}

module.exports = { periksaToken };
