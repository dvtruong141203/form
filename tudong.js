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

const DELETE_API_URL = API_URLS[0]; // Cố định 1 API cho lệnh delete để an toàn chỉ số dòng
const API_KEY = "DINH_TRUONG_2K3";
const INTERVAL_MS = 1000; // 1 giây / API khi chạy get_multiple liên tục
const CLIENT_CACHE_TTL_MS = 30000; // Cache 30s phía client
const STORAGE_PREFIX = "TUDONG_API_CACHE_V2:";
const DEFAULT_SHEETS = ["Thanh toán", "Ngân hàng", "TaiKhoan"];

// Các lệnh chọn ngẫu nhiên 1 trong 10 API
const RANDOM_API_ACTIONS = new Set(["add", "edit", "check", "add_id"]);
const CACHEABLE_ACTIONS = new Set(["get", "get_multiple"]);
const SYSTEM_KEYS = new Set([
  "api_key", "action", "sheet", "sheets",
  "return_sheets", "return_data", "data", "row", "id"
]);

const memoryCache = new Map();
let currentLoopIndex = 0;
let timerId = null;
let isRunning = false;
let activeSheets = [...DEFAULT_SHEETS];
let onSyncCallback = null;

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

function pickRandomApi() {
  const idx = Math.floor(Math.random() * API_URLS.length);
  return {
    url: API_URLS[idx],
    apiNumber: idx + 1
  };
}

function pickNextLoopApi() {
  const apiNumber = currentLoopIndex + 1;
  const url = API_URLS[currentLoopIndex];
  currentLoopIndex = (currentLoopIndex + 1) % API_URLS.length;
  return { url, apiNumber };
}

function pickApiForAction(action, forcedApi = null) {
  if (forcedApi) {
    return forcedApi;
  }
  if (action === "get_multiple") {
    return pickNextLoopApi();
  }
  if (RANDOM_API_ACTIONS.has(action)) {
    return pickRandomApi();
  }
  if (action === "delete") {
    const delIdx = API_URLS.indexOf(DELETE_API_URL);
    return {
      url: DELETE_API_URL,
      apiNumber: delIdx >= 0 ? delIdx + 1 : 1
    };
  }
  return pickRandomApi();
}

async function callApi(rawPayload = {}, options = {}) {
  const {
    forceRefresh = false,
    forcedApi = null,
    skipCache = false
  } = options;

  const payload = {
    api_key: API_KEY,
    ...rawPayload
  };
  const action = payload.action || "add";
  const isCacheable = CACHEABLE_ACTIONS.has(action) && !skipCache;
  const cacheKey = getCacheKey(payload);

  if (isCacheable && !forceRefresh) {
    const cachedData = readFromCache(cacheKey);
    if (cachedData !== null) {
      return {
        data: cachedData,
        fromCache: true,
        apiNumber: null,
        action,
        elapsedMs: 0
      };
    }
  }

  const { url, apiNumber } = pickApiForAction(action, forcedApi);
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
    if (isCacheable) {
      writeToCache(cacheKey, data);
    } else if (action === "add" || action === "add_id" || action === "edit" || action === "delete") {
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

function getMultipleSheets(sheets = activeSheets, options = {}) {
  return callApi({ action: "get_multiple", sheets }, options);
}

// check: luôn chọn ngẫu nhiên 1/10 API
function checkRows(sheet, conditions = {}, options = {}) {
  return callApi({ action: "check", sheet, ...conditions }, { ...options, skipCache: true });
}

// add: luôn chọn ngẫu nhiên 1/10 API
function addRow(sheet, rowData, extra = {}, options = {}) {
  return callApi({ action: "add", sheet, ...rowData, ...extra }, { ...options, forceRefresh: true });
}

// add_id: luôn chọn ngẫu nhiên 1/10 API
function addIdRow(sheet, rowData, extra = {}, options = {}) {
  return callApi({ action: "add_id", sheet, ...rowData, ...extra }, { ...options, forceRefresh: true });
}

// edit: luôn chọn ngẫu nhiên 1/10 API
function editRow(sheet, target, updates = {}, extra = {}, options = {}) {
  return callApi({ action: "edit", sheet, ...target, ...updates, ...extra }, { ...options, forceRefresh: true });
}

// delete: giữ cố định 1 API để an toàn khi xóa dòng
function deleteRow(sheet, target, extra = {}, options = {}) {
  return callApi({ action: "delete", sheet, ...target, ...extra }, { ...options, forceRefresh: true });
}

// ==========================================
// VÒNG LẶP get_multiple LIÊN TỤC 1s/API
// ==========================================
async function runMultipleLoopTick() {
  if (isRunning) {
    console.warn("[tudong.js] Bỏ qua lượt get_multiple do request trước chưa xong.");
    return;
  }

  isRunning = true;
  const start = Date.now();
  const targetApi = pickNextLoopApi();

  try {
    const result = await callApi(
      { action: "get_multiple", sheets: activeSheets },
      { forcedApi: targetApi, skipCache: true }
    );

    if (result.data && result.data.status === "success" && result.data.all_data) {
      // Cập nhật cache từng sheet đơn lẻ để getSheet() dùng lại được ngay
      Object.keys(result.data.all_data).forEach((sName) => {
        const singleKey = getCacheKey({ action: "get", sheet: sName });
        writeToCache(singleKey, {
          status: "success",
          message: "OK",
          all_data: { [sName]: result.data.all_data[sName] }
        });
      });

      const multiKey = getCacheKey({ action: "get_multiple", sheets: activeSheets });
      writeToCache(multiKey, result.data);
    }

    const totalMs = Date.now() - start;
    console.log(
      `[get_multiple -> API ${targetApi.apiNumber}] (${totalMs}ms) sheets=${activeSheets.join(", ")}`
    );

    if (typeof onSyncCallback === "function") {
      onSyncCallback(result);
    }
  } catch (err) {
    console.error(`[Lỗi get_multiple API ${targetApi.apiNumber}] (${Date.now() - start}ms):`, err.message || err);
    if (typeof onSyncCallback === "function") {
      onSyncCallback({ error: err, apiNumber: targetApi.apiNumber, elapsedMs: Date.now() - start });
    }
  } finally {
    isRunning = false;
  }
}

function startMultipleLoop(sheets = DEFAULT_SHEETS, onSync = null) {
  if (Array.isArray(sheets) && sheets.length > 0) {
    activeSheets = [...sheets];
  }
  if (typeof onSync === "function") {
    onSyncCallback = onSync;
  }
  if (timerId !== null) return;

  console.log(`[tudong.js] Bắt đầu get_multiple liên tục (${INTERVAL_MS}ms/API) cho: ${activeSheets.join(", ")}`);
  runMultipleLoopTick();
  timerId = setInterval(runMultipleLoopTick, INTERVAL_MS);
}

function stopMultipleLoop() {
  if (timerId === null) return;
  clearInterval(timerId);
  timerId = null;
  console.log("[tudong.js] Đã dừng vòng lặp get_multiple.");
}

// Tự động chạy get_multiple liên tục 1s/API cho 3 sheet
startMultipleLoop(DEFAULT_SHEETS);

if (typeof window !== "undefined") {
  window.TuDongAPI = {
    API_URLS,
    DELETE_API_URL,
    DEFAULT_SHEETS,
    callApi,
    getSheet,
    getMultipleSheets,
    checkRows,
    addRow,
    addIdRow,
    editRow,
    deleteRow,
    invalidateCache,
    startMultipleLoop,
    stopMultipleLoop
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    API_URLS,
    DELETE_API_URL,
    DEFAULT_SHEETS,
    callApi,
    getSheet,
    getMultipleSheets,
    checkRows,
    addRow,
    addIdRow,
    editRow,
    deleteRow,
    invalidateCache,
    startMultipleLoop,
    stopMultipleLoop
  };
}
