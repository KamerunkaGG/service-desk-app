(() => {
  "use strict";

  const LEGACY_KEY = "smena.dispatch.v1";
  const ENCRYPTED_KEY = "smena.dispatch.encrypted.v1";
  const SESSION_KEY = "smena.auth.session.v1";
  const LOGOUT_SIGNAL_KEY = "smena.auth.logoutSignal.v1";
  const BACKUP_FORMAT = "smena.encrypted-backup";
  const DATA_FORMAT = "smena.encrypted-data";
  const KDF_NAME = "PBKDF2-HMAC-SHA-256";
  const ALGORITHM = "AES-GCM";
  const ITERATIONS = 600000;
  const SALT_HEX = "1baa4a9dfb5d6e29c475280fe2ec40eb";
  const CHECK_IV_HEX = "9017c805b25ac72d0502f31b";
  const CHECK_CIPHERTEXT_HEX = "c792739eab47cb195a39803a54f478724ed1292197d2bbbdafbf8a9bd4e986fc479842";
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
    const sessionToken = toBase64(raw);
    const key = await crypto.subtle.importKey("raw", raw, { name: ALGORITHM }, false, ["encrypt", "decrypt"]);
    raw.fill(0);
    return { key, sessionToken };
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

  async function verifyKey(key) {
    let check;
    try {
      check = await crypto.subtle.decrypt(
        { name: ALGORITHM, iv: hexBytes(CHECK_IV_HEX) },
        key,
        hexBytes(CHECK_CIPHERTEXT_HEX)
      );
    } catch {
      throw new Error("Неверный пароль.");
    }
    if (decoder.decode(check) !== "smena-lock-check-v1") throw new Error("Неверный пароль.");
  }

  async function readDatabase(key) {
    const encryptedRaw = localStorage.getItem(ENCRYPTED_KEY);
    if (encryptedRaw !== null) {
      let envelope;
      try { envelope = JSON.parse(encryptedRaw); }
      catch { throw new Error("Зашифрованное хранилище повреждено. Данные не изменены."); }
      let data;
      try { data = await decryptValue(envelope, key, DATA_FORMAT); }
      catch { throw new Error("Не удалось расшифровать хранилище. Данные не изменены."); }
      return data;
    }

    const legacyRaw = localStorage.getItem(LEGACY_KEY);
    if (legacyRaw !== null) {
      let data;
      try { data = JSON.parse(legacyRaw); }
      catch { throw new Error("Старые данные повреждены. Исходная копия не изменена."); }
      return data;
    }
    return null;
  }

  async function open(password) {
    if (!globalThis.crypto?.subtle) throw new Error("В этом режиме браузера недоступно шифрование. Откройте проект через локальный сервер.");
    const derived = await deriveKey(password);
    await verifyKey(derived.key);
    const data = await readDatabase(derived.key);
    return { key: derived.key, data, sessionToken: derived.sessionToken };
  }

  function rememberSession(token) {
    try { sessionStorage.setItem(SESSION_KEY, token); return true; }
    catch { return false; }
  }

  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); }
    catch {}
  }

  async function openRememberedSession() {
    if (!globalThis.crypto?.subtle) return null;
    let token;
    try { token = sessionStorage.getItem(SESSION_KEY); }
    catch { return null; }
    if (!token) return null;
    let key;
    try {
      const raw = fromBase64(token);
      if (raw.length !== 32) throw new Error("Invalid session key");
      key = await crypto.subtle.importKey("raw", raw, { name: ALGORITHM }, false, ["encrypt", "decrypt"]);
      raw.fill(0);
      await verifyKey(key);
    } catch {
      clearSession();
      return null;
    }
    return { key, data: await readDatabase(key) };
  }

  async function saveDatabase(data, key) {
    const envelope = await encryptValue(data, key, DATA_FORMAT);
    localStorage.setItem(ENCRYPTED_KEY, JSON.stringify(envelope));
    if (localStorage.getItem(LEGACY_KEY) !== null) {
      localStorage.removeItem(LEGACY_KEY);
      if (localStorage.getItem(LEGACY_KEY) !== null) {
        throw new Error("Старые незашифрованные данные остались в хранилище.");
      }
    }
  }

  async function encryptBackup(value, key) {
    return encryptValue(value, key, BACKUP_FORMAT);
  }

  async function decryptBackup(value, key) {
    if (value?.format !== BACKUP_FORMAT) return value;
    return decryptValue(value, key, BACKUP_FORMAT);
  }

  globalThis.SmenaSecureStore = Object.freeze({
    open,
    openRememberedSession,
    rememberSession,
    clearSession,
    saveDatabase,
    encryptBackup,
    decryptBackup,
    encryptedKey: ENCRYPTED_KEY,
    legacyKey: LEGACY_KEY,
    logoutSignalKey: LOGOUT_SIGNAL_KEY
  });
})();
