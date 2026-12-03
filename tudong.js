const API_URLS = [
  "https://script.google.com/macros/s/AKfycbzgeZU6ik9YDR8_dmP8cqsjlWOVyW-lX9J_mMGVONdSZnzhr_tj7UoRlKJTMz-TQYSYfg/exec",
  "https://script.google.com/macros/s/AKfycbzyxJJF5pQisizrD5JF5z7ZnraKKvYO2NKzZj0uBGnyYTPUrBDYiSarE2UCoF9V1teu/exec",
  "https://script.google.com/macros/s/AKfycbw54ART8aXoeBKIhQxd2uiCQVFXf3IVblT9i7iGRBY62OjQ4inbLCs2lCMK8b0lI8P-/exec",
  "https://script.google.com/macros/s/AKfycbzWF3aaJ4dYyrkogkpHFC4qDVAovl2jp5BR7Ynuh6R-NLMU9p1xP5T5KccjZzTFEPqXQw/exec",
  "https://script.google.com/macros/s/AKfycbyEw-ViEXDCKCu1YuE2BrSKREtiseQNkQEwI0ncrm65W01CLTX_6_5YIthB0GNUalLW/exec",
  "https://script.google.com/macros/s/AKfycbxOpKY0KW-72Cq2uVTBYsNWaDyQXbM7GsChjh7aMQBLLnrnuxBKjUkroYUHNPhWAE6iHg/exec",
  "https://script.google.com/macros/s/AKfycbwq5A8V22DSE7amzgLK-Q2UNVDlig2E61uwaRXvwPArJVuYJhaAKyK4DGCiHXb5lXTylQ/exec",
  "https://script.google.com/macros/s/AKfycbxy2FdEmaHhDSYRZdIRKr-m-lKpPjRloAiK4xNV8yPLsDVh9z4wvsbhO_G4zxUz2h7e-w/exec",
  "https://script.google.com/macros/s/AKfycbz0UACCi_wfhyjPuCT8J0s-UKNRXxfB7UO_RB7Man_Dkw4UekGMM_3b2CCB5QTAq9sp/exec",
  "https://script.google.com/macros/s/AKfycbxwdgDe8EkfxYGlxv03cSCmSFmJ2cCb2OiJxv02vyDLOqYAm7NsSzFDtr8HDWA0LvXOOg/exec"
];

const WRITE_API_URL = API_URLS[0]; // Cố định API 1 cho các thao tác ghi để tránh xung đột
const API_KEY = "DINH_TRUONG_2K3";
const INTERVAL_MS = 1000; // 1 giây / API khi chạy tự động
const CLIENT_CACHE_TTL_MS = 30000; // Thời gian sống cache phía client: 30 giây
const STORAGE_PREFIX = "TUDONG_API_CACHE_V1:";

const DEFAULT_LOOP_PAYLOAD = {
  api_key: API_KEY,
  action: "get",
  sheet: "Sheet1"
};

const READ_ACTIONS = new Set(["get", "get_multiple", "check"]);
const SYSTEM_KEYS = new Set([
  "api_key", "action", "sheet", "sheets",
  "return_sheets", "return_data", "data", "row", "id"
]);

const memoryCache = new Map();
let currentReadIndex = 0;
let timerId = null;
let isRunning = false;

function hasLocalStorage() {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch (_) {
    return false;
  }
}

function getCacheKey(payload) {
  const action = payload.action || "add";
  const conds = {};

  Object.keys(payload)
    .filter((k) => !SYSTEM_KEYS.has(k))
    .sort()
    .forEach((k) => {
      conds[k.toUpperCase()] = payload[k];
    });

  return JSON.stringify({
    action,
    sheet: payload.sheet || "",
    sheets: Array.isArray(payload.sheets) ? [...payload.sheets].sort() : [],
    row: payload.row ?? "",
    id: payload.id ?? "",
    conds
  });
}

function readFromCache(cacheKey) {
  const now = Date.now();
  const memEntry = memoryCache.get(cacheKey);
  if (memEntry) {
    if (now - memEntry.timestamp < CLIENT_CACHE_TTL_MS) {
      return memEntry.data;
    }
    memoryCache.delete(cacheKey);
  }

  if (hasLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && now - parsed.timestamp < CLIENT_CACHE_TTL_MS) {
          memoryCache.set(cacheKey, parsed);
          return parsed.data;
        }
        window.localStorage.removeItem(STORAGE_PREFIX + cacheKey);
      }
    } catch (_) {}
  }

  return null;
}

function writeToCache(cacheKey, data) {
  const entry = { timestamp: Date.now(), data };
  memoryCache.set(cacheKey, entry);

  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + cacheKey, JSON.stringify(entry));
    } catch (_) {}
  }
}

function invalidateCache(sheetName = "") {
  if (!sheetName) {
    memoryCache.clear();
    if (hasLocalStorage()) {
      try {
        const keysToRemove = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(STORAGE_PREFIX)) keysToRemove.push(k);
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      } catch (_) {}
    }
    return;
  }

  const sheetToken = `"sheet":"${sheetName}"`;
  const multiToken = `"${sheetName}"`;

  for (const [key] of memoryCache.entries()) {
    if (key.includes(sheetToken) || key.includes(multiToken)) {
      memoryCache.delete(key);
    }
  }

  if (hasLocalStorage()) {
    try {
      const keysToRemove = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX) && (k.includes(sheetToken) || k.includes(multiToken))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch (_) {}
  }
}

function pickTargetApi(isReadAction) {
  if (isReadAction) {
    const apiNumber = currentReadIndex + 1;
    const url = API_URLS[currentReadIndex];
    currentReadIndex = (currentReadIndex + 1) % API_URLS.length;
    return { url, apiNumber };
  }
  const writeIndex = API_URLS.indexOf(WRITE_API_URL);
  return {
    url: WRITE_API_URL,
    apiNumber: writeIndex >= 0 ? writeIndex + 1 : 1
  };
}

async function callApi(rawPayload = {}, { forceRefresh = false } = {}) {
  const payload = {
    api_key: API_KEY,
    ...rawPayload
  };
  const action = payload.action || "add";
  const isReadAction = READ_ACTIONS.has(action);
  const cacheKey = getCacheKey(payload);

  if (isReadAction && !forceRefresh) {
    const cachedData = readFromCache(cacheKey);
    if (cachedData !== null) {
      return {
        data: cachedData,
        fromCache: true,
        apiNumber: null,
        action
      };
    }
  }

  const { url, apiNumber } = pickTargetApi(isReadAction);
  const startTime = Date.now();

  const res = await fetch(url, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} từ API ${apiNumber}`);
  }

  const data = await res.json();
  const elapsedMs = Date.now() - startTime;

  if (data && data.status === "success") {
    if (isReadAction) {
      writeToCache(cacheKey, data);
    } else {
      invalidateCache(payload.sheet || "");
      if (Array.isArray(payload.return_sheets)) {
        payload.return_sheets.forEach((s) => invalidateCache(s));
      }
    }
  }

  return {
    data,
    fromCache: false,
    apiNumber,
    action,
    elapsedMs
  };
}

// ==========================================
// CÁC HÀM GỌI NHANH THEO NGHIỆP VỤ
// ==========================================
function getSheet(sheet, options = {}) {
  return callApi({ action: "get", sheet }, options);
}

function getMultipleSheets(sheets, options = {}) {
  return callApi({ action: "get_multiple", sheets }, options);
}

function checkRows(sheet, conditions = {}, options = {}) {
  return callApi({ action: "check", sheet, ...conditions }, options);
}

function addRow(sheet, rowData, extra = {}) {
  return callApi({ action: "add", sheet, ...rowData, ...extra }, { forceRefresh: true });
}

function addIdRow(sheet, rowData, extra = {}) {
  return callApi({ action: "add_id", sheet, ...rowData, ...extra }, { forceRefresh: true });
}

function editRow(sheet, target, updates = {}, extra = {}) {
  return callApi({ action: "edit", sheet, ...target, ...updates, ...extra }, { forceRefresh: true });
}

function deleteRow(sheet, target, extra = {}) {
  return callApi({ action: "delete", sheet, ...target, ...extra }, { forceRefresh: true });
}

// ==========================================
// VÒNG LẶP CHẠY LUÂN PHIÊN 10 API (1s/API)
// ==========================================
async function tick() {
  if (isRunning) {
    console.warn("[tudong.js] Bỏ qua lượt do request trước chưa phản hồi xong.");
    return;
  }

  isRunning = true;
  const start = Date.now();

  try {
    const result = await callApi(DEFAULT_LOOP_PAYLOAD);
    const totalMs = Date.now() - start;

    if (result.fromCache) {
      console.log(`[Cache] (${totalMs}ms) action=${result.action} sheet=${DEFAULT_LOOP_PAYLOAD.sheet}`);
    } else {
      console.log(`[API ${result.apiNumber}] (${result.elapsedMs}ms) status=${result.data.status}`);
    }
  } catch (err) {
    console.error(`[Lỗi API] (${Date.now() - start}ms):`, err.message || err);
  } finally {
    isRunning = false;
  }
}

function startRotation(customPayload = null) {
  if (customPayload && typeof customPayload === "object") {
    Object.assign(DEFAULT_LOOP_PAYLOAD, customPayload);
  }
  if (timerId !== null) return;
  console.log(`[tudong.js] Bắt đầu xoay vòng ${API_URLS.length} API (${INTERVAL_MS}ms/lượt)...`);
  tick();
  timerId = setInterval(tick, INTERVAL_MS);
}

function stopRotation() {
  if (timerId === null) return;
  clearInterval(timerId);
  timerId = null;
  console.log("[tudong.js] Đã dừng vòng lặp tự động.");
}

// Khởi chạy tự động
startRotation();

if (typeof window !== "undefined") {
  window.TuDongAPI = {
    API_URLS,
    WRITE_API_URL,
    callApi,
    getSheet,
    getMultipleSheets,
    checkRows,
    addRow,
    addIdRow,
    editRow,
    deleteRow,
    invalidateCache,
    startRotation,
    stopRotation
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    API_URLS,
    WRITE_API_URL,
    callApi,
    getSheet,
    getMultipleSheets,
    checkRows,
    addRow,
    addIdRow,
    editRow,
    deleteRow,
    invalidateCache,
    startRotation,
    stopRotation
  };
}
