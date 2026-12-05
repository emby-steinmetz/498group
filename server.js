'use strict';

const http = require('node:http');
const db = require('./database');
const { handleWordbankSync } = require('./wordbank-sync');

// Keep the team's current Tailscale address as the default.
// Environment overrides also allow local testing or a different server.
const HOST = process.env.WORDBANK_HOST || '100.87.150.51';
const PORT = Number(process.env.WORDBANK_PORT || 3000);

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    return sendJSON(res, 400, { error: 'Invalid URL' });
  }

  // Google-authenticated sync of whole wordbanks. The companion
  // wordbank-sync.js accepts the new objects without a URL field.
  if (pathname === '/wordbank') {
    void handleWordbankSync(req, res);
    return;
  }

  // Older individual-token endpoints are retained for compatibility.
  if (req.method === 'GET' && pathname === '/tokens') {
    const tokens = db.prepare(
      'SELECT * FROM tokens ORDER BY id DESC'
    ).all();
    return sendJSON(res, 200, tokens);
  }

  if (req.method === 'GET' && pathname === '/translations') {
    const translations = db.prepare(
      'SELECT * FROM translations ORDER BY id DESC'
    ).all();
    return sendJSON(res, 200, translations);
  }

  if (req.method === 'POST' &&
      (pathname === '/tokens' || pathname === '/translations')) {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', chunk => {
      size += chunk.length;
      if (size > 16000) {
        tooLarge = true;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });

    req.on('end', () => {
      if (tooLarge) {
        return sendJSON(res, 413, {
          error: 'Request body is too large'
        });
      }

      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return sendJSON(res, 400, { error: 'Invalid JSON' });
      }

      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return sendJSON(res, 400, {
          error: 'Expected a JSON object'
        });
      }

      if (pathname === '/tokens') {
        // A token needs text and source language, but not source_url.
        const { text, source_language } = data;

        if (typeof text !== 'string' || !text.trim() ||
            typeof source_language !== 'string' ||
            !source_language.trim()) {
          return sendJSON(res, 400, {
            error: 'Invalid token data'
          });
        }

        const result = db.prepare(`
          INSERT INTO tokens (text, source_language)
          VALUES (?, ?)
        `).run(text, source_language);

        return sendJSON(res, 201, {
          message: 'Token saved!',
          id: Number(result.lastInsertRowid)
        });
      }

      const { token_id, target_language, translated_text } = data;

      if (!Number.isSafeInteger(token_id) || token_id < 1 ||
          typeof target_language !== 'string' ||
          !target_language.trim() ||
          typeof translated_text !== 'string' ||
          !translated_text.trim()) {
        return sendJSON(res, 400, {
          error: 'Invalid translation data'
        });
      }

      try {
        const result = db.prepare(`
          INSERT INTO translations
            (token_id, target_language, translated_text)
          VALUES (?, ?, ?)
        `).run(token_id, target_language, translated_text);

        return sendJSON(res, 201, {
          message: 'Translation saved!',
          id: Number(result.lastInsertRowid)
        });
      } catch {
        return sendJSON(res, 400, {
          error: 'Could not save translation. Check token_id.'
        });
      }
    });

    req.on('error', error => {
      console.error('Request error:', error.message);
      if (!res.headersSent) {
        sendJSON(res, 400, {
          error: 'Could not read request body'
        });
      }
    });

    return;
  }

  if (req.method === 'GET' && pathname === '/') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8'
    });

    return res.end(`
      <h1>Welcome to Wordbank!</h1>
      <p>Our translation database is connected!</p>
    `);
  }

  return sendJSON(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`Wordbank running at http://${HOST}:${PORT}`);
});