import base64
import hashlib
from cryptography.fernet import Fernet


def _make_fernet(secret: str) -> Fernet:
    """Derive a Fernet key from an arbitrary secret string via SHA-256."""
    key_bytes = hashlib.sha256(secret.encode()).digest()
    fernet_key = base64.urlsafe_b64encode(key_bytes)
    return Fernet(fernet_key)


def encrypt_key(plaintext: str, secret: str) -> bytes:
    """Encrypt a plaintext API key. Returns Fernet token bytes."""
    return _make_fernet(secret).encrypt(plaintext.encode())


def decrypt_key(token: bytes, secret: str) -> str:
    """Decrypt a Fernet token back to the plaintext API key."""
    return _make_fernet(secret).decrypt(token).decode()
