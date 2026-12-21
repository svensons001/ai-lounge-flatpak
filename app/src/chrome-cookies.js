// Import existing browser sessions from the host's Chrome profile into the
// Electron session, so OAuth providers (GitHub etc.) recognize the user and no
// email/password form appears. Everything stays local: host Chrome cookies →
// this app's own profile. Secret material and cookie values are never logged.
//
// Linux OSCrypt (verified against Chromium source + Sven's desktop 2026-12-21):
//  - v10/v11: AES-128-CBC, fixed IV = 16×0x20. Key = PBKDF2-HMAC-SHA1(password,
//    "saltysalt", 1 iteration, 16 bytes). Password comes from the keyring item
//    "Chrome Safe Storage" (schema chrome_libsecret_os_crypt_password_v2,
//    attribute application=chrome/chromium) — a Base64 text used AS-IS.
//    v10 fallback without keyring: password "peanuts".
//    Flatpak-Chrome with --talk-name=org.freedesktop.secrets uses THIS path.
//  - v12: AES-256-GCM. Key = HKDF-SHA256(portal-secret, salt
//    "fdo_portal_secret_salt", info "HKDF-SHA-256 AES-256-GCM", 32 bytes).
//    Layout: "v12"(3) + nonce(12) + ciphertext + tag(16). The portal secret
//    (schema org.freedesktop.Secret.Generic, attribute app_id=com.google.Chrome)
//    is ONLY correct for v12 — using it for v11 was the v0.4.0 silent-fail bug.
//  - newer Chrome prefixes 32 bytes of domain hash to the CBC plaintext.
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
// Each row is tagged with its source browser so the matching key is used.
const PY_EXTRACT = `
import json, os, shutil, sqlite3, sys, tempfile
domains = json.loads(sys.argv[1])
bases = [
    ('chrome', os.path.expanduser('~/.config/google-chrome')),
    ('chrome', os.path.expanduser('~/.var/app/com.google.Chrome/config/google-chrome')),
    ('chromium', os.path.expanduser('~/.config/chromium')),
    ('chromium', os.path.expanduser('~/.var/app/org.chromium.Chromium/config/chromium')),
]
rows = []
for browser, base in bases:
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
                rows.append({'host': r[0], 'name': r[1], 'enc': r[2], 'path': r[3], 'expires': r[4], 'secure': bool(r[5]), 'httpOnly': bool(r[6]), 'browser': browser})
            con.close()
        except Exception as e:
            print('warn: ' + str(e), file=sys.stderr)
        shutil.rmtree(tmp, ignore_errors=True)
print(json.dumps(rows))
`;

// "Chrome Safe Storage" keyring items (v10/v11 password). Targeted search by
// application attribute — a generic empty-schema search does NOT reliably
// return these items. Prints JSON {browser: password-text}; never logged.
const PY_SAFE_STORAGE = `
import json, sys
import gi
gi.require_version('Secret', '1')
from gi.repository import Secret
out = {}
for app in ('chrome', 'chromium'):
    schema = Secret.Schema.new('chrome_libsecret_os_crypt_password_v2', Secret.SchemaFlags.NONE,
                               {'application': Secret.SchemaAttributeType.STRING})
    try:
        items = Secret.password_search_sync(schema, {'application': app},
                                            Secret.SearchFlags.ALL | Secret.SearchFlags.UNLOCK, None)
        for item in items:
            sec = item.retrieve_secret_sync(None).get()
            out[app] = sec.decode('utf-8', 'replace')
            break
    except Exception as e:
        print('warn: ' + str(e), file=sys.stderr)
print(json.dumps(out))
`;

// Portal secrets (v12 only): schema org.freedesktop.Secret.Generic, app_id.
// Prints JSON {browser: secret-hex}; never logged.
const PY_PORTAL_SECRET = `
import json, sys
import gi
gi.require_version('Secret', '1')
from gi.repository import Secret
schema = Secret.Schema.new('org.freedesktop.Secret.Generic', Secret.SchemaFlags.NONE, {})
out = {}
try:
    items = Secret.password_search_sync(schema, {}, Secret.SearchFlags.ALL | Secret.SearchFlags.UNLOCK, None)
    for item in items:
        a = item.get_attributes()
        app = {'com.google.Chrome': 'chrome', 'org.chromium.Chromium': 'chromium'}.get(a.get('app_id'))
        if app and app not in out:
            out[app] = item.retrieve_secret_sync(None).get().hex()
except Exception as e:
    print('warn: ' + str(e), file=sys.stderr)
print(json.dumps(out))
`;

function deriveKey(password) {
  // Buffer direkt verwenden (binäre Secrets dürfen nicht UTF-8-encodiert werden);
  // das Safe-Storage-Passwort ist Base64-TEXT und wird wie gespeichert benutzt.
  const pw = Buffer.isBuffer(password) ? password : Buffer.from(password, 'utf8');
  return crypto.pbkdf2Sync(pw, 'saltysalt', 1, 16, 'sha1');
}

function derivePortalKey(secret) {
  // Chromium SecretPortalKeyProvider: HKDF-SHA256 → 32-Byte AES-256-GCM-Key.
  const buf = Buffer.isBuffer(secret) ? secret : Buffer.from(secret, 'hex');
  return Buffer.from(crypto.hkdfSync('sha256', buf, Buffer.from('fdo_portal_secret_salt'),
    Buffer.from('HKDF-SHA-256 AES-256-GCM'), 32));
}

const PEANUTS_KEY = deriveKey('peanuts');

function stripDomainHash(out) {
  // newer Chrome on Linux prefixes a 32-byte domain hash after decryption
  if (out.length > 32 && /[\x00-\x08\x0e-\x1f]/.test(out.toString('utf8').slice(0, 32))) {
    return out.slice(32);
  }
  return out;
}

function decryptCbc(buf, key) {
  const iv = Buffer.alloc(16, 0x20);
  const d = crypto.createDecipheriv('aes-128-cbc', key, iv);
  const out = Buffer.concat([d.update(buf.slice(3)), d.final()]);
  return stripDomainHash(out).toString('utf8');
}

function decryptGcm(buf, key) {
  // Layout: prefix(3) + nonce(12) + ciphertext + tag(16)
  if (buf.length < 3 + 12 + 16) throw new Error('v12 ciphertext too short');
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.slice(3, 15));
  d.setAuthTag(buf.slice(buf.length - 16));
  return Buffer.concat([d.update(buf.slice(15, buf.length - 16)), d.final()]).toString('utf8');
}

// keys: { chrome: {cbc, gcm}, chromium: {cbc, gcm} } — each optional.
function decryptValue(encHex, keys, browser) {
  const buf = Buffer.from(encHex, 'hex');
  if (buf.length === 0) return '';
  const prefix = buf.slice(0, 3).toString('latin1');
  const k = (keys && keys[browser]) || {};
  if (prefix === 'v12') {
    if (!k.gcm) throw new Error('kein Portal-Secret für v12');
    return decryptGcm(buf, k.gcm);
  }
  if (prefix === 'v10' || prefix === 'v11') {
    if (k.cbc) {
      try { return decryptCbc(buf, k.cbc); } catch (e) {
        if (prefix === 'v11') throw e; // v11 zwingend Keyring-Key
      }
    }
    if (prefix === 'v10') return decryptCbc(buf, PEANUTS_KEY);
    throw new Error('kein Safe-Storage-Key für ' + prefix);
  }
  return buf.toString('utf8'); // unencrypted legacy
}

async function importChromeCookies(session) {
  // Schlüssel und Cookies parallel vom Host holen (flatpak-spawn --host).
  const [safeRaw, portalRaw, raw] = await Promise.all([
    spawnHost('python3', ['-c', PY_SAFE_STORAGE]).catch(() => '{}'),
    spawnHost('python3', ['-c', PY_PORTAL_SECRET]).catch(() => '{}'),
    spawnHost('python3', ['-c', PY_EXTRACT, JSON.stringify(DOMAINS)]),
  ]);
  const safe = JSON.parse(safeRaw || '{}');
  const portal = JSON.parse(portalRaw || '{}');
  const keys = {};
  const keySources = [];
  for (const browser of ['chrome', 'chromium']) {
    keys[browser] = {};
    if (safe[browser]) { keys[browser].cbc = deriveKey(safe[browser]); keySources.push(browser + ':safe-storage'); }
    if (portal[browser]) { keys[browser].gcm = derivePortalKey(portal[browser]); keySources.push(browser + ':portal'); }
  }
  const rows = JSON.parse(raw);
  let imported = 0, failed = 0;
  const failReasons = {};
  for (const r of rows) {
    try {
      const value = decryptValue(r.enc, keys, r.browser);
      if (!value) continue;
      const host = r.host.replace(/^\./, '');
      const url = `${r.secure ? 'https' : 'http'}://${host}${r.path || '/'}`;
      const cookie = {
        url, name: r.name, value,
        path: r.path || '/',
        secure: r.secure, httpOnly: r.httpOnly,
      };
      // __Host- Prefix verlangt secure + path=/ + OHNE domain; __Secure- verlangt secure.
      if (r.name.startsWith('__Host-')) {
        cookie.secure = true;
        cookie.path = '/';
        cookie.url = `https://${host}/`;
      } else {
        cookie.domain = r.host;
        if (r.name.startsWith('__Secure-')) cookie.secure = true;
      }
      if (r.expires > 0) {
        const unix = r.expires / 1e6 - 11644473600;
        if (unix > Date.now() / 1000) cookie.expirationDate = unix;
      }
      await session.cookies.set(cookie);
      imported++;
    } catch (e) {
      failed++;
      const reason = String(e.message).slice(0, 80);
      failReasons[reason] = (failReasons[reason] || 0) + 1;
    }
  }
  return { found: rows.length, imported, failed, keySources, failReasons };
}

module.exports = { importChromeCookies, deriveKey, derivePortalKey, decryptValue };
