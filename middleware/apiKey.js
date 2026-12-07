const { API_KEY } = require('../config');

function periksaApiKey(req, res) {
  const apiKey = req.headers['x-api-key'];

  if (!apiKey || apiKey !== API_KEY) {
    res.writeHead(401, {
      'Content-Type': 'application/json'
    });

    res.end(JSON.stringify({
      error: 'API Key tidak valid atau tidak ditemukan'
    }));

    return false;
  }

  return true;
}

module.exports = { periksaApiKey };