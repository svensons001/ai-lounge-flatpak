#!/usr/bin/env python3
"""Diagnose Chrome cookie encryption on the host (read-only).

Reports cookie metadata and tests OSCrypt key-derivation variants against the
user's keyring secrets. NEVER prints cookie values or secret material — only
variant names, success counts and plausibility metadata.

Usage: python3 diagnose-chrome-cookies.py [--profile PATH]
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile

DOMAINS = ['.github.com', 'github.com', '.accounts.google.com', 'accounts.google.com',
           '.google.com', '.ai.lounge.ai', 'ai.lounge.ai', 'auth.lounge.ai']

BASES = [
    '~/.var/app/com.google.Chrome/config/google-chrome',
    '~/.config/google-chrome',
    '~/.var/app/org.chromium.Chromium/config/chromium',
    '~/.config/chromium',
]


def find_cookies(profile=None):
    out = []
    bases = [profile] if profile else [os.path.expanduser(b) for b in BASES]
    for base in bases:
        if not base or not os.path.isdir(base):
            continue
        profs = ['Default'] + [d for d in os.listdir(base) if d.startswith('Profile ')]
        for p in profs:
            src = os.path.join(base, p, 'Cookies')
            if os.path.exists(src):
                out.append(src)
    return out


def read_rows(src):
    tmp = tempfile.mkdtemp()
    dst = os.path.join(tmp, 'Cookies')
    shutil.copy(src, dst)
    for ext in ('-wal', '-shm'):
        if os.path.exists(src + ext):
            shutil.copy(src + ext, dst + ext)
    rows = []
    try:
        con = sqlite3.connect(dst)
        q = ('SELECT host_key, name, encrypted_value, value, path, expires_utc '
             'FROM cookies WHERE ' + ' OR '.join(['host_key = ?'] * len(DOMAINS)))
        for r in con.execute(q, DOMAINS):
            rows.append({'host': r[0], 'name': r[1], 'enc': bytes(r[2] or b''),
                         'plain': bool(r[3]), 'path': r[4], 'expires': r[5]})
        con.close()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return rows


def keyring_secrets():
    """Return list of (label, attrs, secret_bytes). Secrets stay in memory."""
    try:
        import gi
        gi.require_version('Secret', '1')
        from gi.repository import Secret
    except Exception as e:
        print('keyring: gi/Secret nicht verfügbar:', e)
        return []
    schema = Secret.Schema.new('org.freedesktop.Secret.Generic', Secret.SchemaFlags.NONE, {})
    try:
        items = Secret.password_search_sync(schema, {}, Secret.SearchFlags.ALL | Secret.SearchFlags.UNLOCK, None)
    except Exception as e:
        print('keyring: Suche fehlgeschlagen:', e)
        return []
    out = []
    for item in items:
        a = item.get_attributes()
        try:
            sec = item.retrieve_secret_sync(None).get()
        except Exception as e:
            print('keyring: Item nicht lesbar:', a.get('app_id') or a.get('xdg:schema'), e)
            continue
        out.append((item.get_label(), a, bytes(sec)))
    # Gezielte Suche: Chrome/Chromium "Safe Storage" (v10/v11, application-Attribut).
    # Die leere Schema-Suche oben findet diese Items nicht zuverlässig.
    for app in ('chrome', 'chromium'):
        schema = Secret.Schema.new('chrome_libsecret_os_crypt_password_v2',
                                   Secret.SchemaFlags.NONE,
                                   {'application': Secret.SchemaAttributeType.STRING})
        try:
            for item in Secret.password_search_sync(schema, {'application': app},
                                                    Secret.SearchFlags.ALL | Secret.SearchFlags.UNLOCK, None):
                try:
                    sec = item.retrieve_secret_sync(None).get()
                except Exception as e:
                    print(f'keyring: {app} Safe Storage nicht lesbar:', e)
                    continue
                out.append((item.get_label(), item.get_attributes(), bytes(sec)))
        except Exception as e:
            print(f'keyring: Suche application={app} fehlgeschlagen:', e)
    return out


def pbkdf2(pw, salt, iters, dklen, hashname):
    return hashlib.pbkdf2_hmac(hashname, pw, salt, iters, dklen)


def try_cbc(buf, key):
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    body = buf[3:]
    if len(body) == 0 or len(body) % 16:
        return None
    iv = b' ' * 16
    try:
        d = Cipher(algorithms.AES(key), modes.CBC(iv)).decryptor()
        out = d.update(body) + d.finalize()
    except Exception:
        return None
    # PKCS7 padding prüfen
    if not out:
        return None
    pad = out[-1]
    if pad < 1 or pad > 16 or out[-pad:] != bytes([pad]) * pad:
        return None
    out = out[:-pad]
    # neuere Chrome-Versionen: 32-Byte Domain-Hash voran
    if len(out) > 32 and any(b < 0x20 or b > 0x7e for b in out[:32]):
        out = out[32:]
    return out


def try_gcm(buf, key):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    # Windows-Layout: prefix(3) + nonce(12) + ciphertext+tag
    if len(buf) < 3 + 12 + 16:
        return None
    try:
        return AESGCM(key).decrypt(buf[3:15], buf[15:], None)
    except Exception:
        return None


def plausible(out):
    return out is not None and len(out) > 0 and all(0x20 <= b <= 0x7e for b in out)


def variants(secret):
    """Yield (name, key, mode) candidates for one keyring secret."""
    s = secret
    # ggf. ist das Secret hex- oder base64-Text
    candidates = [('raw', s)]
    try:
        txt = s.decode('ascii')
        if re.fullmatch(r'[0-9a-fA-F]+', txt) and len(txt) % 2 == 0:
            candidates.append(('hex-decoded', bytes.fromhex(txt)))
    except Exception:
        pass
    for cname, pw in candidates:
        for hashname in ('sha1', 'sha256'):
            for dklen in (16, 32):
                for iters in (1, 1003):
                    key = pbkdf2(pw, b'saltysalt', iters, dklen, hashname)
                    yield (f'{cname}/pbkdf2-{hashname}/i{iters}/len{dklen}/cbc', key, 'cbc')
                    if dklen in (16, 32):
                        yield (f'{cname}/pbkdf2-{hashname}/i{iters}/len{dklen}/gcm', key, 'gcm')
        for dklen in (16, 32):
            if len(pw) >= dklen:
                yield (f'{cname}/direct{dklen}/cbc', pw[:dklen], 'cbc')
                yield (f'{cname}/direct{dklen}/gcm', pw[:dklen], 'gcm')
    # klassischer Fallback ohne Keyring
    for pw in (b'peanuts',):
        yield ('peanuts/pbkdf2-sha1/i1/len16/cbc', pbkdf2(pw, b'saltysalt', 1, 16, 'sha1'), 'cbc')
    # v12 (Secret-Portal): HKDF-SHA256 → AES-256-GCM (Chromium SecretPortalKeyProvider)
    try:
        from cryptography.hazmat.primitives.kdf.hkdf import HKDF
        from cryptography.hazmat.primitives import hashes
        key = HKDF(algorithm=hashes.SHA256(), length=32,
                   salt=b'fdo_portal_secret_salt',
                   info=b'HKDF-SHA-256 AES-256-GCM').derive(s)
        yield ('raw/hkdf-sha256/fdo_portal/len32/gcm', key, 'gcm')
    except Exception:
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--profile')
    args = ap.parse_args()

    dbs = find_cookies(args.profile)
    if not dbs:
        print('keine Chrome-Cookies-DB gefunden')
        return 1
    all_rows = []
    for src in dbs:
        rows = read_rows(src)
        print(f'DB: {src} → {len(rows)} passende Cookies')
        prefixes = {}
        for r in rows:
            p = r['enc'][:3].decode('latin1') if r['enc'] else ('PLAINTEXT' if r['plain'] else 'EMPTY')
            prefixes[p] = prefixes.get(p, 0) + 1
        print('  Prefix-Verteilung:', json.dumps(prefixes))
        gh = [r for r in rows if 'github' in r['host']]
        print('  GitHub-Cookies:', len(gh), '| Namen:', sorted({r['name'] for r in gh}))
        all_rows.extend(rows)

    # Testkandidaten: GitHub-Cookies mit v10/v11-Präfix
    samples = [r for r in all_rows if 'github' in r['host'] and r['enc'][:3] in (b'v10', b'v11')][:6]
    if not samples:
        samples = [r for r in all_rows if r['enc'][:3] in (b'v10', b'v11')][:6]
    if not samples:
        print('keine verschlüsselten Test-Cookies gefunden')
        return 0

    secrets = keyring_secrets()
    print(f'Keyring-Items: {len(secrets)}')
    for label, a, sec in secrets:
        print(f'  - label={label!r} attrs={json.dumps(a)} secret_len={len(sec)} '
              f'printable={all(0x20 <= b <= 0x7e for b in sec)}')

    results = {}
    for label, a, sec in secrets:
        aid = a.get('app_id') or a.get('application') or label or '?'
        for name, key, mode in variants(sec):
            ok = 0
            lens = []
            for r in samples:
                out = try_cbc(r['enc'], key) if mode == 'cbc' else try_gcm(r['enc'], key)
                if plausible(out):
                    ok += 1
                    lens.append(len(out))
            if ok:
                results[f'{aid} :: {name}'] = (ok, len(samples), lens)
    # peanuts-Fallback einmal global
    for name, key, mode in variants(b'peanuts'):
        if not name.startswith('peanuts'):
            continue
        ok = sum(1 for r in samples if plausible(try_cbc(r['enc'], key)))
        if ok:
            results[f'(fallback) :: {name}'] = (ok, len(samples), [])

    print('\n=== Entschlüsselungs-Ergebnisse (nur Metadaten, keine Werte) ===')
    if not results:
        print('KEINE Variante erfolgreich — KDF/Secret-Matching offen')
    for name, (ok, total, lens) in sorted(results.items(), key=lambda kv: -kv[1][0]):
        print(f'  {name}: {ok}/{total} plausibel, Längen={lens}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
