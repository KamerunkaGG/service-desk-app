(() => {
  "use strict";

  const inlineAssetVersion = document.currentScript
    ? new URL(document.currentScript.src).searchParams.get("v") || ""
    : "";

  const fieldLabels = [
    "Пультовый\\s*(?:номер|№)", "Номер\\s+объекта", "Объект", "Адрес(?:\\s+объекта)?",
    "Телефоны?", "Директор", "Руководитель", "Менеджер", "Ответственный",
    "Примечани(?:е|я)", "Заметка", "Пароль", "Район", "Тип\\s+сигн\\.?",
    "Техник", "Мастер", "Монтажник", "Название", "Наименование",
    "Пульт", "Отключения", "Посл\\.?\\s*тест", "Последн(?:ий|яя)\\s+тест",
    "Дополнительно", "Замены", "Напоминания", "Оборудование"
  ];
  const nextLabelPattern = fieldLabels.join("|");
  const roleLabels = [
    { pattern: "Директор", position: "Директор" },
    { pattern: "Руководитель", position: "Директор" },
    { pattern: "Менеджер", position: "Менеджер" },
    { pattern: "Ответственный", position: "Ответственный" }
  ];

  function findLabelLine(lines, labelPattern) {
    const expression = new RegExp("(?:^|[\\s|])(" + labelPattern + ")(?=$|[\\s:：№#])", "i");
    for (let index = 0; index < lines.length; index += 1) {
      const match = expression.exec(lines[index]);
      if (match) {
        return { index, start: match.index + match[0].length, label: match[1] };
      }
    }
    return null;
  }

  function cutAtNextLabel(value) {
    const expression = new RegExp("\\s+(?=" + nextLabelPattern + "(?=$|[\\s:：№#]))", "i");
    const match = expression.exec(value);
    return (match ? value.slice(0, match.index) : value).trim().replace(/^[.:：№#-]+\s*/, "").trim();
  }

  function extractField(text, labelPattern, multiline = false) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    const found = findLabelLine(lines, labelPattern);
    if (!found) return { found: false, value: "", label: "" };

    const first = cutAtNextLabel(lines[found.index].slice(found.start));
    if (!multiline) {
      if (first) return { found: true, value: first, label: found.label };
      for (let index = found.index + 1; index < Math.min(lines.length, found.index + 4); index += 1) {
        const candidate = lines[index].trim();
        if (!candidate) continue;
        if (findLabelLine([candidate], nextLabelPattern)) break;
        return { found: true, value: cutAtNextLabel(candidate), label: found.label };
      }
      return { found: true, value: "", label: found.label };
    }

    const content = [];
    if (first) content.push(first);
    for (let index = found.index + 1; index < lines.length && content.length < 12; index += 1) {
      const candidate = lines[index].trim();
      if (!candidate) {
        if (content.length) break;
        continue;
      }
      if (findLabelLine([candidate], nextLabelPattern)) break;
      content.push(cutAtNextLabel(candidate));
    }
    return { found: true, value: content.join("\n").trim(), label: found.label };
  }

  function phoneCandidates(value) {
    const matches = String(value || "").match(/\+?\d[\d\s().-]*\d/g) || [];
    const result = [];
    for (const candidate of matches) {
      const digits = candidate.replace(/\D/g, "");
      if (digits.length >= 10 && digits.length <= 12) {
        result.push({ phone: candidate.trim().replace(/\s+/g, " "), digits });
      }
    }
    return result;
  }

  function uniqueContacts(contacts) {
    const output = [];
    for (const contact of contacts) {
      if (!contact.phone) {
        if (contact.name || contact.position) output.push(contact);
        continue;
      }
      const key = contact.phone.replace(/\D/g, "");
      const existing = output.find(item => item.phone.replace(/\D/g, "") === key);
      if (!existing) {
        output.push(contact);
        continue;
      }
      if (!existing.name && contact.name) existing.name = contact.name;
      if (!existing.position && contact.position) existing.position = contact.position;
      else if (contact.position && existing.position !== contact.position && !existing.position.split(/\s*[,;/]\s*/).includes(contact.position)) existing.position += ", " + contact.position;
    }
    return output;
  }

  function extractNote(text) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    let found = null;
    const expression = /(?:^|[\s|])(Примечани(?:е|я)|Заметка)(?=$|[\s:：№#])/i;
    for (let index = 0; index < lines.length; index += 1) {
      const match = expression.exec(lines[index]);
      if (!match) continue;
      const rest = lines[index].slice(match.index + match[0].length);
      const inline = cutAtNextLabel(rest);
      const exactLabel = /^\s*(?:Примечани(?:е|я)|Заметка)\s*[:：]?\s*$/i.test(lines[index]);
      if (inline || exactLabel) found = { index, inline };
    }
    if (!found) return "";

    const content = [];
    if (found.inline) content.push(found.inline);
    for (let index = found.index + 1; index < lines.length && content.length < 12; index += 1) {
      const candidate = lines[index].trim();
      if (!candidate) {
        if (content.length) break;
        continue;
      }
      if (findLabelLine([candidate], nextLabelPattern)) break;
      const value = cutAtNextLabel(candidate);
      if (value) content.push(value);
    }
    return content.join("\n").trim();
  }

  function parseScreenshotText(text) {
    const panelField = extractField(text, "Пультовый\\s*(?:номер|№)|Номер\\s+объекта|Объект");
    let panel = (panelField.value.match(/^[^\s,;|]+/) || [""])[0].replace(/[.:]+$/, "");
    panel = panel.replace(/^[мm]\s*[\\/]\s*(?=\d)/i, "W");
    const address = extractField(text, "Адрес(?:\\s+объекта)?").value;
    const generalPhones = phoneCandidates(extractField(text, "Телефоны?").value)
      .map(item => ({ phone: item.phone, name: "", position: "" }));
    const contacts = [...generalPhones];

    for (const role of roleLabels) {
      const field = extractField(text, role.pattern);
      if (!field.found || !field.value) continue;
      const phones = phoneCandidates(field.value);
      if (!phones.length) {
        const name = cutAtNextLabel(field.value).replace(/[,:;|—-]+$/, "").trim();
        if (name) contacts.push({ phone: "", name, position: role.position });
        continue;
      }
      const phone = phones[0];
      const phoneIndex = field.value.indexOf(phone.phone);
      const before = field.value.slice(0, phoneIndex).trim();
      const name = before.replace(/[,:;|—-]+$/, "").trim();
      contacts.push({ phone: phone.phone, name, position: role.position });
    }

    return {
      panel,
      address,
      note: extractNote(text),
      contacts: uniqueContacts(contacts),
      text: String(text || "").trim()
    };
  }

  function prepareImage(file, forceCanvas = false) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        const longest = Math.max(image.naturalWidth, image.naturalHeight);
        const scale = longest > 2800 ? 2800 / longest : longest < 1100 ? Math.min(1.7, 1500 / longest) : 1;
        if (scale === 1 && !forceCanvas) {
          resolve(file);
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          reject(new Error("Не удалось подготовить изображение для распознавания."));
          return;
        }
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Не удалось открыть выбранное изображение."));
      };
      image.src = url;
    });
  }

  async function recognize(file, onProgress = () => {}) {
    if (!file || !/^image\//i.test(file.type)) throw new Error("Выберите изображение в формате JPG, PNG или WebP.");
    if (file.size > 30 * 1024 * 1024) throw new Error("Размер изображения превышает 30 МБ.");
    if (location.protocol === "file:") return recognizeInline(file, onProgress);
    if (!window.Tesseract || typeof window.Tesseract.createWorker !== "function") throw new Error("Локальный модуль распознавания не загрузился. Перезапустите приложение и попробуйте ещё раз.");

    const root = new URL("./assets/ocr/", document.baseURI);
    const worker = await window.Tesseract.createWorker("rus+eng", 1, {
      workerPath: new URL("worker.min.js", root).href,
      corePath: new URL("tesseract-core-lstm.wasm.js", root).href,
      langPath: new URL("tessdata", root).href,
      gzip: true,
      logger: message => onProgress(message)
    });
    try {
      await worker.setParameters({ preserve_interword_spaces: "1" });
      const prepared = await prepareImage(file);
      const { data } = await worker.recognize(prepared, {}, { text: true });
      return { ...parseScreenshotText(data.text), confidence: data.confidence };
    } finally {
      await worker.terminate();
    }
  }

  let inlineAssetsPromise = null;
  function loadInlineScript(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const source = new URL(name, new URL("./assets/ocr/", document.baseURI));
      if (inlineAssetVersion) source.searchParams.set("v", inlineAssetVersion);
      script.src = source.href;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Не удалось загрузить локальный OCR-компонент " + name + ". Проверьте, что папка assets/ocr целиком находится рядом с index.html."));
      document.head.appendChild(script);
    });
  }
  async function loadInlineAssets() {
    if (!inlineAssetsPromise) {
      inlineAssetsPromise = (async () => {
        await loadInlineScript("sync-data.js");
        await loadInlineScript("sync-runtime.js");
        if (!window.SmenaOCRInlineData || !window.SmenaOCR) throw new Error("Не удалось подготовить локальный движок распознавания.");
        if (typeof DecompressionStream !== "function") throw new Error("В этой версии браузера нет встроенного распаковщика данных OCR. Обновите браузер и повторите попытку.");
      })().catch(error => {
        inlineAssetsPromise = null;
        throw error;
      });
    }
    return inlineAssetsPromise;
  }
  function bytesFromBase64(value) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  async function gunzip(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function recognizeInline(file, onProgress) {
    await loadInlineAssets();
    const canvas = await prepareImage(file, true);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Не удалось подготовить изображение для распознавания.");
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = window.SmenaOCRInlineData;
    const wasm = bytesFromBase64(window.SmenaOCR.supportsFastBuild() ? data.wasmFast : data.wasmFallback);
    const model = await gunzip(bytesFromBase64(data.rusGzip));
    onProgress({ status: "loading tesseract core", progress: 0.1 });
    const engine = await window.SmenaOCR.createOCREngine({ wasmBinary: wasm });
    try {
      onProgress({ status: "loading language traineddata", progress: 0.5 });
      engine.loadModel(model);
      engine.loadImage(imageData);
      onProgress({ status: "recognizing text", progress: 0 });
      await new Promise(resolve => setTimeout(resolve, 25));
      const text = engine.getText(progress => onProgress({ status: "recognizing text", progress: Math.max(0, Math.min(1, progress / 10000)) }));
      const words = engine.getTextBoxes("word");
      const confidence = words.length ? words.reduce((sum, word) => sum + word.confidence, 0) / words.length * 100 : 0;
      return { ...parseScreenshotText(text), confidence };
    } finally {
      engine.destroy();
    }
  }

  window.SmenaScreenshotImport = Object.freeze({ parse: parseScreenshotText, phoneCandidates, recognize });
})();
