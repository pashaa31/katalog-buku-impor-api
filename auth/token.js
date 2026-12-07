const crypto = require('crypto');

const HEADER = {
  alg: 'HS256',
  typ: 'JWT'
};

// Membuat token bertanda tangan
function buatToken(payload, secret, masaBerlaku = 3600) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('Token secret belum dikonfigurasi');
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Payload token harus berupa objek');
  }

  if (!Number.isInteger(masaBerlaku) || masaBerlaku <= 0) {
    throw new Error('Masa berlaku token tidak valid');
  }

  const sekarang = Math.floor(Date.now() / 1000);

  const isiToken = {
    ...payload,
    iat: sekarang,
    exp: sekarang + masaBerlaku
  };

  const bagianHeader = Buffer
    .from(JSON.stringify(HEADER))
    .toString('base64url');

  const bagianPayload = Buffer
    .from(JSON.stringify(isiToken))
    .toString('base64url');

  const dataTandaTangan = `${bagianHeader}.${bagianPayload}`;

  const tandaTangan = crypto
    .createHmac('sha256', secret)
    .update(dataTandaTangan)
    .digest('base64url');

  return `${dataTandaTangan}.${tandaTangan}`;
}

// Memeriksa tanda tangan dan masa berlaku token
function verifikasiToken(token, secret) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('Token secret belum dikonfigurasi');
  }

  if (typeof token !== 'string') {
    throw new Error('Token tidak valid');
  }

  const bagian = token.split('.');

  if (bagian.length !== 3) {
    throw new Error('Format token tidak valid');
  }

  const [bagianHeader, bagianPayload, tandaTangan] = bagian;

  const dataTandaTangan = `${bagianHeader}.${bagianPayload}`;

  const tandaTanganBenar = crypto
    .createHmac('sha256', secret)
    .update(dataTandaTangan)
    .digest();

  let tandaTanganDiterima;

  try {
    tandaTanganDiterima = Buffer.from(tandaTangan, 'base64url');
  } catch {
    throw new Error('Tanda tangan token tidak valid');
  }

  if (
    tandaTanganDiterima.length !== tandaTanganBenar.length ||
    !crypto.timingSafeEqual(tandaTanganDiterima, tandaTanganBenar)
  ) {
    throw new Error('Tanda tangan token tidak valid');
  }

  let header;
  let payload;

  try {
    header = JSON.parse(
      Buffer.from(bagianHeader, 'base64url').toString('utf8')
    );

    payload = JSON.parse(
      Buffer.from(bagianPayload, 'base64url').toString('utf8')
    );
  } catch {
    throw new Error('Isi token tidak valid');
  }

  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new Error('Algoritma token tidak valid');
  }

  const sekarang = Math.floor(Date.now() / 1000);

  if (!Number.isInteger(payload.exp) || payload.exp <= sekarang) {
    throw new Error('Token sudah kedaluwarsa atau tidak memiliki masa berlaku');
  }

  return payload;
}

module.exports = {
  buatToken,
  verifikasiToken
};