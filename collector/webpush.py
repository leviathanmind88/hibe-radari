"""Web Push gönderimi (RFC 8291 şifreleme + RFC 8292 VAPID), yalnızca `cryptography` ile.

VAPID anahtarı ayrı bir sır olarak tutulmaz: SUPABASE_SECRET_KEY'den türetilir. Böylece kurulumda yeni bir
GitHub sırrı gerekmez. Supabase gizli anahtarı değiştirilirse VAPID anahtarı da değişir ve cihazlarda
bildirimlerin yeniden açılması gerekir (uygulama bunu kendisi fark edip ister).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import struct
import time
import urllib.error
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

P256_N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
SUBJECT = "https://leviathanmind88.github.io/hibe-radari/"


def b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def unb64u(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def raw_public(key: ec.EllipticCurvePrivateKey | ec.EllipticCurvePublicKey) -> bytes:
    pub = key.public_key() if isinstance(key, ec.EllipticCurvePrivateKey) else key
    return pub.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def vapid_key(seed: str) -> ec.EllipticCurvePrivateKey:
    d = int.from_bytes(hmac.new(seed.encode(), b"hibe-radari vapid v1", hashlib.sha256).digest(), "big")
    return ec.derive_private_key(d % (P256_N - 1) + 1, ec.SECP256R1())


def vapid_public(seed: str) -> str:
    return b64u(raw_public(vapid_key(seed)))


def _hmac(key: bytes, msg: bytes) -> bytes:
    return hmac.new(key, msg, hashlib.sha256).digest()


def encrypt(payload: bytes, ua_public: bytes, auth_secret: bytes,
            as_private: ec.EllipticCurvePrivateKey | None = None, salt: bytes | None = None) -> bytes:
    """RFC 8291 aes128gcm gövdesi (tek kayıt)."""
    as_private = as_private or ec.generate_private_key(ec.SECP256R1())
    salt = salt or os.urandom(16)
    as_public = raw_public(as_private)
    ua_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_public)
    ecdh = as_private.exchange(ec.ECDH(), ua_key)
    prk_key = _hmac(auth_secret, ecdh)
    ikm = _hmac(prk_key, b"WebPush: info\x00" + ua_public + as_public + b"\x01")
    prk = _hmac(salt, ikm)
    cek = _hmac(prk, b"Content-Encoding: aes128gcm\x00\x01")[:16]
    nonce = _hmac(prk, b"Content-Encoding: nonce\x00\x01")[:12]
    rs = 4096
    ct = AESGCM(cek).encrypt(nonce, payload + b"\x02", None)
    return salt + struct.pack("!I", rs) + bytes([len(as_public)]) + as_public + ct


def vapid_header(endpoint: str, key: ec.EllipticCurvePrivateKey) -> str:
    u = urllib.parse.urlparse(endpoint)
    head = b64u(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
    claims = b64u(json.dumps({"aud": f"{u.scheme}://{u.netloc}", "exp": int(time.time()) + 12 * 3600,
                              "sub": SUBJECT}, separators=(",", ":")).encode())
    r, s = decode_dss_signature(key.sign(f"{head}.{claims}".encode(), ec.ECDSA(hashes.SHA256())))
    sig = b64u(r.to_bytes(32, "big") + s.to_bytes(32, "big"))
    return f"vapid t={head}.{claims}.{sig}, k={b64u(raw_public(key))}"


def send(sub: dict, data: dict, key: ec.EllipticCurvePrivateKey, ttl: int = 12 * 3600) -> int:
    """Bildirimi gönderir; HTTP durum kodunu döndürür (201 = iletildi, 404/410 = abonelik artık geçersiz)."""
    endpoint = sub["endpoint"]
    if not urllib.parse.urlparse(endpoint).scheme == "https":
        return 0
    body = encrypt(json.dumps(data, ensure_ascii=False).encode(),
                   unb64u(sub["keys"]["p256dh"]), unb64u(sub["keys"]["auth"]))
    req = urllib.request.Request(endpoint, data=body, method="POST", headers={
        "TTL": str(ttl), "Urgency": "normal", "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream", "Authorization": vapid_header(endpoint, key)})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
