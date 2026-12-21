// Import existing browser sessions from the host's Chrome profile into the
// Electron session, so OAuth providers (GitHub etc.) recognize the user and no
// email/password form appears. Everything stays local: host Chrome cookies →
// this app's own profile. Linux Chrome cookies are AES-128-CBC encrypted with a
// key derived (PBKDF2-SHA1, salt "saltysalt", 1 iteration) from the "Chrome Safe
// Storage" password in the user's keyring (secret-tool).
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');

const DOMAINS = [
  '.github.com', 'github.com',
  '.ai.lounge.ai', 'ai.lounge.ai', 'auth.lounge.ai',
  '.accounts.google.com', 'accounts.google.com', '.google.com',
  '.linkedin.com', 'www.linkedin.com',
];

function spawnHost(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile('flatpak-spawn', ['--host', cmd, ...args], { maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${cmd}: ${stderr || err.message}`));
      else resolve(stdout);
    });
    if (input !== undefined) { child.stdin.write(input); child.stdin.end(); }
  });
}

// Host-side extraction: copy the (possibly locked) Cookies DB, read matching
// rows with python3 stdlib sqlite3, print JSON. No decryption on the host.
const PY_EXTRACT = `
import json, os, shutil, sqlite3, sys, tempfile
domains = json.loads(sys.argv[1])
bases = [os.path.expanduser(p) for p in ('~/.config/google-chrome', '~/.var/app/com.google.Chrome/config/google-chrome', '~/.config/chromium')]
rows = []
for base in bases:
    if not os.path.isdir(base):
        continue
    profiles = ['Default'] + [d for d in os.listdir(base) if d.startswith('Profile ')]
    for prof in profiles:
        src = os.path.join(base, prof, 'Cookies')
        if not os.path.exists(src):
            continue
        tmp = tempfile.mkdtemp()
        dst = os.path.join(tmp, 'Cookies')
        shutil.copy(src, dst)
        for ext in ('-wal', '-shm'):
            if os.path.exists(src + ext):
                shutil.copy(src + ext, dst + ext)
        try:
            con = sqlite3.connect(dst)
            q = 'SELECT host_key, name, hex(encrypted_value), path, expires_utc, is_secure, is_httponly FROM cookies WHERE ' + ' OR '.join(['host_key = ?'] * len(domains))
            for r in con.execute(q, domains):
                rows.append({'host': r[0], 'name': r[1], 'enc': r[2], 'path': r[3], 'expires': r[4], 'secure': bool(r[5]), 'httpOnly': bool(r[6])})
            con.close()
        except Exception as e:
            print('warn: ' + str(e), file=sys.stderr)
        shutil.rmtree(tmp, ignore_errors=True)
print(json.dumps(rows))
`;

// Flatpak-Chrome legt sein OSCrypt-Secret über das Secret-Portal im Keyring ab
// (Schema org.freedesktop.Secret.Generic, Attribut app_id) – binär, nicht als
// klassisches "Chrome Safe Storage"-Passwort.
const PY_PORTAL_SECRET = `
import gi
gi.require_version('Secret', '1')
from gi.repository import Secret
schema = Secret.Schema.new('org.freedesktop.Secret.Generic', Secret.SchemaFlags.NONE, {})
items = Secret.password_search_sync(schema, {}, Secret.SearchFlags.ALL | Secret.SearchFlags.UNLOCK, None)
for item in items:
    a = item.get_attributes()
    if a.get('app_id') in ('com.google.Chrome', 'org.chromium.Chromium'):
        print(item.retrieve_secret_sync(None).get().hex())
        break
`;

function deriveKey(password) {
  // Buffer direkt verwenden (binäre Portal-Secrets dürfen nicht UTF-8-encodiert werden)
  const pw = Buffer.isBuffer(password) ? password : Buffer.from(password, 'utf8');
  return crypto.pbkdf2Sync(pw, 'saltysalt', 1, 16, 'sha1');
}

function decryptValue(encHex, key) {
  const buf = Buffer.from(encHex, 'hex');
  if (buf.length === 0) return '';
  const prefix = buf.slice(0, 3).toString('latin1');
  if (prefix !== 'v10' && prefix !== 'v11') return buf.toString('utf8'); // unencrypted legacy
  const iv = Buffer.alloc(16, 0x20);
  const d = crypto.createDecipheriv('aes-128-cbc', key, iv);
  let out = Buffer.concat([d.update(buf.slice(3)), d.final()]);
  // newer Chrome on Linux prefixes a 32-byte domain hash after decryption
  const asText = out.toString('utf8');
  if (out.length > 32 && /[\x00-\x08\x0e-\x1f]/.test(asText.slice(0, 32))) {
    out = out.slice(32);
  }
  return out.toString('utf8');
}

async function importChromeCookies(session) {
  let key;
  try {
    const password = (await spawnHost('secret-tool', ['lookup', 'application', 'chrome'])).trim();
    if (password) key = deriveKey(password);
  } catch { /* kein natives Chrome-Safe-Storage */ }
  if (!key) {
    const hex = (await spawnHost('python3', ['-c', PY_PORTAL_SECRET])).trim();
    if (!hex) throw new Error('kein Chrome-OSCrypt-Secret im Keyring gefunden');
    key = deriveKey(Buffer.from(hex, 'hex'));
  }
  const raw = await spawnHost('python3', ['-c', PY_EXTRACT, JSON.stringify(DOMAINS)]);
  const rows = JSON.parse(raw);
  let imported = 0;
  for (const r of rows) {
    try {
      const value = decryptValue(r.enc, key);
      if (!value) continue;
      const host = r.host.replace(/^\./, '');
      const url = `${r.secure ? 'https' : 'http'}://${host}${r.path || '/'}`;
      const cookie = {
        url, name: r.name, value,
        domain: r.host, path: r.path || '/',
        secure: r.secure, httpOnly: r.httpOnly,
      };
      if (r.expires > 0) {
        const unix = r.expires / 1e6 - 11644473600;
        if (unix > Date.now() / 1000) cookie.expirationDate = unix;
      }
      await session.cookies.set(cookie);
      imported++;
    } catch { /* skip malformed/expired rows */ }
  }
  return { found: rows.length, imported };
}

module.exports = { importChromeCookies, deriveKey, decryptValue };