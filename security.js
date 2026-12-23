(() => {
  "use strict";

  const LEGACY_KEY = "smena.dispatch.v1";
  const ENCRYPTED_KEY = "smena.dispatch.encrypted.v1";
  const LOGOUT_SIGNAL_KEY = "smena.auth.logoutSignal.v1";
  const BACKUP_FORMAT = "smena.encrypted-backup";
  const DATA_FORMAT = "smena.encrypted-data";
  const KDF_NAME = "PBKDF2-HMAC-SHA-256";
  const ALGORITHM = "AES-GCM";
  const ITERATIONS = 600000;
  const SALT_HEX = "1baa4a9dfb5d6e29c475280fe2ec40eb";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const hexBytes = (hex) => Uint8Array.from(hex.match(/.{2}/g) || [], (part) => parseInt(part, 16));
  const toBase64 = (bytes) => {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
    }
    return btoa(binary);
  };
  const fromBase64 = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

  async function deriveKey(password) {
    const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: hexBytes(SALT_HEX), iterations: ITERATIONS, hash: "SHA-256" },
      material,
      256
    ));
    
    const key = await crypto.subtle.importKey("raw", raw, { name: ALGORITHM }, false, ["encrypt", "decrypt"]);
    raw.fill(0);
    return { key };
  }

  async function encryptValue(value, key, format) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: ALGORITHM, iv },
      key,
      encoder.encode(JSON.stringify(value))
    );
    return {
      format,
      version: 1,
      kdf: KDF_NAME,
      iterations: ITERATIONS,
      salt: SALT_HEX,
      algorithm: ALGORITHM,
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext))
    };
  }

  async function decryptValue(envelope, key, expectedFormat) {
    if (!envelope || envelope.format !== expectedFormat || envelope.version !== 1 ||
        envelope.kdf !== KDF_NAME || envelope.iterations !== ITERATIONS || envelope.salt !== SALT_HEX ||
        envelope.algorithm !== ALGORITHM || typeof envelope.iv !== "string" || typeof envelope.ciphertext !== "string") {
      throw new Error("Формат зашифрованных данных не поддерживается.");
    }
    const clear = await crypto.subtle.decrypt(
      { name: ALGORITHM, iv: fromBase64(envelope.iv) },
      key,
      fromBase64(envelope.ciphertext)
    );
    return JSON.parse(decoder.decode(clear));
  }

  async function encryptBackup(value, key) {
    return encryptValue(value, key, BACKUP_FORMAT);
  }

  async function decryptBackup(value, key) {
    if (value?.format !== BACKUP_FORMAT) return value;
    return decryptValue(value, key, BACKUP_FORMAT);
  }

  globalThis.SmenaSecureStore = Object.freeze({
    deriveKey,
    decodeSource: async (value,password)=>decryptValue(value,(await deriveKey(password)).key,DATA_FORMAT),
    encryptBackup,
    decryptBackup,
    encryptedKey: ENCRYPTED_KEY,
    legacyKey: LEGACY_KEY,
    logoutSignalKey: LOGOUT_SIGNAL_KEY
  });
})();
