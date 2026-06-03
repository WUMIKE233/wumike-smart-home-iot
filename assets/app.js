const STUDENT_ID = "WUMIKE";
const API_BASE = "/api/student/" + STUDENT_ID;
const APP_VERSION = "20260603-open";

window.WUMIKE_APP_VERSION = APP_VERSION;

const SENSOR_META = {
  temperature: { unit: "°C", label: "温度" },
  humidity: { unit: "%", label: "湿度" },
  light: { unit: "lux", label: "光照" },
  air_quality: { unit: "AQI", label: "空气质量" },
};

const DEVICE_IDS = ["lamp", "fan", "humidifier"];
const DEVICE_LABELS = {
  lamp: "主灯照明",
  fan: "空气循环风扇",
  humidifier: "智能加湿器",
};

const POLL_INTERVAL_MS = 3000;
const HISTORY_REFRESH_MS = 15000;
const CONTROL_REFRESH_MS = 5000;
const COMMAND_HISTORY_REFRESH_MS = 8000;
const WS_RECONNECT_DELAY_MS = 5000;
const MAX_POLL_FAILURES = 3;
const API_FRESH_WINDOW_MS = 15000;
const MAX_CHART_POINTS = 50;
const CHART_WINDOW_MS = 10 * 60 * 1000;
const CHART_GAP_BREAK_MS = 60 * 1000;
const HISTORY_FETCH_LIMIT = 200;
const DEMO_COMMAND_DELAY_MS = 900;
const MODE_STORAGE_KEY = "wumike-data-mode";
const BGM_STORAGE_KEY = "wumike-bgm-enabled";
const DATA_MODES = {
  MQTT: "mqtt",
  DEMO: "demo",
};
const DEMO_SENSOR_CONFIG = {
  temperature: { initial: 24.5, min: 21.5, max: 28.8, ease: 0.045, damping: 0.62, jitter: 0.03 },
  humidity: { initial: 47.5, min: 34, max: 68, ease: 0.05, damping: 0.64, jitter: 0.08 },
  light: { initial: 285, min: 80, max: 540, ease: 0.055, damping: 0.58, jitter: 1.6 },
  air_quality: { initial: 38, min: 12, max: 92, ease: 0.05, damping: 0.64, jitter: 0.12 },
};

const uiState = {
  chart: null,
  historyPoints: new Map(),
  ws: null,
  selectedDataMode: DATA_MODES.MQTT,
  isDemoMode: false,
  hasRealTelemetry: false,
  hasHydratedHistory: false,
  demoInterval: null,
  realtimeTimers: [],
  demoCommandTimers: [],
  latestTimestamps: {},
  deviceStatus: {},
  demoState: null,
  demoCommandHistory: [],
  chartBuckets: [],
  chartUpdateQueued: false,
  wsConnected: false,
  wsReconnectTimer: null,
  allowWsReconnect: false,
  pollFailureCount: 0,
  lastApiSuccessAt: 0,
  bgmEnabled: true,
  bgmStarted: false,
};

function qs(id) {
  return document.getElementById(id);
}

function initHistoryStore() {
  uiState.historyPoints = new Map();
  Object.keys(SENSOR_META).forEach((sensorType) => {
    uiState.historyPoints.set(sensorType, []);
  });
  uiState.chartBuckets = [];
}

function showToast(message, type = "info") {
  const stack = qs("toast-stack");
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.textContent = message;
  stack.appendChild(node);
  window.setTimeout(() => {
    node.remove();
  }, 3200);
}

function safeJson(response) {
  return response.json().catch(() => ({}));
}

function formatTime(value) {
  if (!value) {
    return "--";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatChartLabel(value) {
  if (!value) {
    return "--";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatTooltipTitle(items) {
  const item = items && items[0];
  if (!item) {
    return "";
  }
  const rawX = item.raw && typeof item.raw === "object" ? item.raw.x : undefined;
  const value = rawX ?? item.parsed?.x ?? item.xLabel ?? item.label;
  if (typeof value === "number") {
    return formatChartLabel(value);
  }
  const numericValue = Number(value);
  if (Number.isFinite(numericValue) && String(value).trim() !== "") {
    return formatChartLabel(numericValue);
  }
  return formatChartLabel(value);
}

function formatTooltipLabel(item) {
  const dataset = item.dataset || {};
  const sensorType = dataset.sensorType;
  const unit = SENSOR_META[sensorType]?.unit || "";
  const value = item.parsed?.y ?? item.yLabel;
  if (value === null || value === undefined) {
    return `${dataset.label || "数据"}: --`;
  }
  return `${dataset.label || "数据"}: ${formatValue(sensorType, value)}${unit ? ` ${unit}` : ""}`;
}

function getPointTimestamp(point) {
  return point?.timestamp || point?.time || "";
}

function makeTelemetryPoint(sensorType, record) {
  if (!SENSOR_META[sensorType] || !record) {
    return null;
  }
  const value = Number(record.value);
  if (!Number.isFinite(value)) {
    return null;
  }
  return {
    sensor_type: sensorType,
    value,
    unit: record.unit || SENSOR_META[sensorType].unit,
    timestamp: record.timestamp || record.time || new Date().toISOString(),
    device_name: record.device_name || "homehub",
  };
}

function isNewTelemetryPoint(sensorType, point) {
  const points = uiState.historyPoints.get(sensorType) || [];
  const lastPoint = points[points.length - 1];
  if (!lastPoint) {
    return true;
  }
  const lastKey = getChartTimestampKey(getPointTimestamp(lastPoint));
  const nextKey = getChartTimestampKey(point.timestamp);
  return lastKey !== nextKey || Number(lastPoint.value) !== Number(point.value);
}

function ingestRealtimePoint(sensorType, record, options = {}) {
  const point = makeTelemetryPoint(sensorType, record);
  if (!point) {
    return false;
  }

  if (options.updateCard !== false) {
    updateSensorCard(sensorType, {
      value: point.value,
      unit: point.unit,
      time: point.timestamp,
    });
  }

  if (!isNewTelemetryPoint(sensorType, point)) {
    return false;
  }

  appendHistoryPoint(sensorType, point);
  appendChartSnapshot({ [sensorType]: point.value }, point.timestamp);
  return true;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function updateConnectionStatus(kind, text) {
  const chip = qs("connection-status");
  chip.className = `status-chip ${kind}`;
  chip.innerHTML = `<i class="fas fa-circle"></i><span>${text}</span>`;
}

function updateModeBanner(mode, text) {
  const banner = qs("mode-banner");
  banner.className = `mode-banner ${mode}`;
  banner.innerHTML = `<i class="fas fa-satellite-dish"></i><span>${text}</span>`;
}

function setDataModeLabel(text) {
  qs("data-mode-label").textContent = text;
}

function loadBgmPreference() {
  try {
    return window.localStorage.getItem(BGM_STORAGE_KEY) !== "off";
  } catch (error) {
    return true;
  }
}

function saveBgmPreference(enabled) {
  try {
    window.localStorage.setItem(BGM_STORAGE_KEY, enabled ? "on" : "off");
  } catch (error) {
    console.warn("bgm preference save failed", error);
  }
}

function updateBgmButton() {
  const button = qs("bgm-toggle");
  if (!button) {
    return;
  }
  button.classList.toggle("paused", !uiState.bgmEnabled);
  button.setAttribute("aria-pressed", uiState.bgmEnabled ? "true" : "false");
  button.innerHTML = uiState.bgmEnabled
    ? '<i class="fas fa-volume-high"></i><span>BGM 开启</span>'
    : '<i class="fas fa-volume-xmark"></i><span>BGM 关闭</span>';
}

async function playBgm() {
  const audio = qs("bgm-audio");
  if (!audio || !uiState.bgmEnabled) {
    return false;
  }
  audio.volume = 0.28;
  try {
    await audio.play();
    uiState.bgmStarted = true;
    updateBgmButton();
    return true;
  } catch (error) {
    uiState.bgmStarted = false;
    updateBgmButton();
    return false;
  }
}

function pauseBgm() {
  const audio = qs("bgm-audio");
  if (audio) {
    audio.pause();
  }
  uiState.bgmStarted = false;
  updateBgmButton();
}

function bindBgmControls() {
  const button = qs("bgm-toggle");
  const audio = qs("bgm-audio");
  if (!button || !audio) {
    return;
  }
  uiState.bgmEnabled = loadBgmPreference();
  updateBgmButton();

  button.addEventListener("click", () => {
    uiState.bgmEnabled = !uiState.bgmEnabled;
    saveBgmPreference(uiState.bgmEnabled);
    if (uiState.bgmEnabled) {
      playBgm();
      showToast("BGM 已开启", "info");
    } else {
      pauseBgm();
      showToast("BGM 已关闭", "info");
    }
  });

  if (uiState.bgmEnabled) {
    playBgm();
  }

  const resumeOnGesture = () => {
    if (uiState.bgmEnabled && audio.paused) {
      playBgm();
    }
  };
  window.addEventListener("pointerdown", resumeOnGesture, { once: true });
  window.addEventListener("keydown", resumeOnGesture, { once: true });
}

function isMqttMode() {
  return uiState.selectedDataMode === DATA_MODES.MQTT;
}

function isDemoSelected() {
  return uiState.selectedDataMode === DATA_MODES.DEMO;
}

function loadSelectedDataMode() {
  try {
    const stored = window.localStorage.getItem(MODE_STORAGE_KEY);
    return stored === DATA_MODES.DEMO ? DATA_MODES.DEMO : DATA_MODES.MQTT;
  } catch (error) {
    return DATA_MODES.MQTT;
  }
}

function persistSelectedDataMode(mode) {
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch (error) {
    console.warn("mode preference save failed", error);
  }
}

function updateModeSwitch() {
  document.querySelectorAll(".mode-switch-btn").forEach((button) => {
    const active = button.dataset.mode === uiState.selectedDataMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function hasFreshApiData() {
  return Date.now() - uiState.lastApiSuccessAt < API_FRESH_WINDOW_MS;
}

function syncConnectionStatus() {
  if (isDemoSelected()) {
    updateConnectionStatus("demo", "演示模式运行中");
    return;
  }
  if (uiState.wsConnected) {
    updateConnectionStatus("online", "API 轮询中 / WebSocket 已连接");
    return;
  }
  if (hasFreshApiData()) {
    updateConnectionStatus("online", "API 轮询中 / WebSocket 断开");
    return;
  }
  if (uiState.pollFailureCount >= MAX_POLL_FAILURES) {
    updateConnectionStatus("offline", "API 轮询失败，正在重试");
    return;
  }
  updateConnectionStatus("offline", "等待 MQTT / API 数据");
}

function markApiSuccess() {
  uiState.lastApiSuccessAt = Date.now();
  uiState.pollFailureCount = 0;
  syncConnectionStatus();
}

function markApiFailure() {
  uiState.pollFailureCount += 1;
  syncConnectionStatus();
}

function formatValue(sensorType, value) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }
  if (typeof value === "number") {
    if (sensorType === "light") {
      return String(Math.round(value));
    }
    return Number(value).toFixed(1).replace(/\.0$/, "");
  }
  return String(value);
}

function updateSensorCard(sensorType, payload) {
  const meta = SENSOR_META[sensorType];
  if (!meta) {
    return;
  }
  const valueEl = qs(`value-${sensorType}`);
  const unitEl = qs(`unit-${sensorType}`);
  const timeEl = qs(`time-${sensorType}`);
  valueEl.textContent = formatValue(sensorType, payload.value);
  unitEl.textContent = payload.unit || meta.unit;
  timeEl.textContent = payload.time ? `更新时间 ${formatTime(payload.time)}` : "暂无数据";
  if (payload.time) {
    uiState.latestTimestamps[sensorType] = payload.time;
    qs("last-sample-time").textContent = formatTime(payload.time);
  }
}

function ensureChart() {
  if (uiState.chart) {
    return uiState.chart;
  }

  const ctx = qs("history-chart").getContext("2d");
  uiState.chart = new Chart(ctx, {
    type: "line",
    data: {
      datasets: Object.keys(SENSOR_META).map((sensorType, index) => {
        const palette = ["#ff8ea1", "#53c8ff", "#f7b955", "#33d09e"];
        return {
          label: SENSOR_META[sensorType].label,
          sensorType,
          data: [],
          borderColor: palette[index],
          backgroundColor: `${palette[index]}22`,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 3,
          tension: 0.35,
          fill: true,
          spanGaps: false,
        };
      }),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        mode: "index",
        intersect: false,
      },
      plugins: {
        legend: {
          labels: {
            color: "#dce7f5",
            boxWidth: 12,
            usePointStyle: true,
            pointStyle: "line",
          },
        },
        tooltip: {
          callbacks: {
            title(items) {
              return formatTooltipTitle(items);
            },
            label(item) {
              return formatTooltipLabel(item);
            },
          },
        },
      },
      tooltips: {
        callbacks: {
          title(items) {
            return formatTooltipTitle(items);
          },
          label(item) {
            const dataset = uiState.chart?.data?.datasets?.[item.datasetIndex] || {};
            return formatTooltipLabel({ ...item, dataset });
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          ticks: {
            color: "#7f93ad",
            maxTicksLimit: 8,
            callback(value) {
              return formatChartLabel(Number(value));
            },
          },
          grid: {
            color: "rgba(255,255,255,0.05)",
          },
        },
        y: {
          ticks: {
            color: "#7f93ad",
          },
          grid: {
            color: "rgba(255,255,255,0.05)",
          },
        },
      },
    },
  });
  return uiState.chart;
}

function scheduleChartUpdate() {
  const chart = ensureChart();
  if (uiState.chartUpdateQueued) {
    return chart;
  }
  uiState.chartUpdateQueued = true;
  window.requestAnimationFrame(() => {
    uiState.chartUpdateQueued = false;
    chart.update("none");
  });
  return chart;
}

function getTimestampMs(value) {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function getChartWindowBounds(referenceTimestamp) {
  const fallback = uiState.chartBuckets.length
    ? Number(uiState.chartBuckets[uiState.chartBuckets.length - 1].key)
    : Date.now();
  const max = getTimestampMs(referenceTimestamp) || fallback;
  return {
    min: max - CHART_WINDOW_MS,
    max,
  };
}

function updateChartXAxis(referenceTimestamp) {
  const chart = ensureChart();
  const bounds = getChartWindowBounds(referenceTimestamp);
  chart.options.scales.x.min = bounds.min;
  chart.options.scales.x.max = bounds.max;
}

function trimChartBuckets(referenceTimestamp) {
  if (!uiState.chartBuckets.length) {
    updateChartXAxis(referenceTimestamp);
    return;
  }
  const bounds = getChartWindowBounds(referenceTimestamp || uiState.chartBuckets[uiState.chartBuckets.length - 1].timestamp);
  uiState.chartBuckets = uiState.chartBuckets
    .filter((bucket) => Number(bucket.key) >= bounds.min && Number(bucket.key) <= bounds.max)
    .slice(-MAX_CHART_POINTS);
  updateChartXAxis(bounds.max);
}

function getChartTimestampKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return String(Math.floor(date.getTime() / 1000) * 1000);
}

function buildBucket(timestamp, previousValues = {}, nextValues = {}) {
  return {
    key: getChartTimestampKey(timestamp),
    timestamp,
    values: {
      ...previousValues,
      ...nextValues,
    },
  };
}

function rebuildChartFromBuckets() {
  const chart = ensureChart();
  chart.data.datasets.forEach((dataset) => {
    dataset.data = uiState.chartBuckets.map((bucket) => (
      bucket.values[dataset.sensorType] === undefined
        ? { x: Number(bucket.key), y: null }
        : { x: Number(bucket.key), y: bucket.values[dataset.sensorType] }
    ));
  });
  updateChartXAxis(uiState.chartBuckets.length ? uiState.chartBuckets[uiState.chartBuckets.length - 1].timestamp : undefined);
  scheduleChartUpdate();
}

function appendHistoryPoint(sensorType, point) {
  if (!SENSOR_META[sensorType]) {
    return false;
  }
  if (!uiState.historyPoints.has(sensorType)) {
    uiState.historyPoints.set(sensorType, []);
  }
  const points = uiState.historyPoints.get(sensorType);
  const pointKey = getChartTimestampKey(getPointTimestamp(point));
  const existingIndex = points.findIndex((item) => getChartTimestampKey(getPointTimestamp(item)) === pointKey);
  let changed = true;

  if (existingIndex >= 0) {
    const previous = points[existingIndex];
    changed = Number(previous.value) !== Number(point.value)
      || previous.unit !== point.unit
      || previous.device_name !== point.device_name
      || getPointTimestamp(previous) !== getPointTimestamp(point);
    points[existingIndex] = {
      ...previous,
      ...point,
    };
  } else {
    points.push(point);
  }

  points.sort((a, b) => new Date(getPointTimestamp(a)).getTime() - new Date(getPointTimestamp(b)).getTime());
  if (points.length > 50) {
    points.splice(0, points.length - 50);
  }
  return changed;
}

function getStoredHistoryRows() {
  const rows = [];
  uiState.historyPoints.forEach((points) => {
    points.forEach((point) => rows.push(point));
  });
  return rows.sort((a, b) => new Date(getPointTimestamp(a)).getTime() - new Date(getPointTimestamp(b)).getTime());
}

function trimStoredHistory(referenceTimestamp) {
  const rows = getStoredHistoryRows();
  if (!rows.length) {
    return;
  }
  const newestTime = getTimestampMs(referenceTimestamp || getPointTimestamp(rows[rows.length - 1]));
  if (!newestTime) {
    return;
  }
  const minTime = newestTime - CHART_WINDOW_MS;
  uiState.historyPoints.forEach((points, sensorType) => {
    uiState.historyPoints.set(
      sensorType,
      points.filter((point) => {
        const pointTime = getTimestampMs(getPointTimestamp(point));
        return pointTime !== null && pointTime >= minTime && pointTime <= newestTime;
      }).slice(-MAX_CHART_POINTS)
    );
  });
}

function mergeHistoryRows(rows) {
  let changed = false;
  rows.forEach((row) => {
    if (!SENSOR_META[row.sensor_type]) {
      return;
    }
    const point = makeTelemetryPoint(row.sensor_type, row);
    if (!point) {
      return;
    }
    changed = appendHistoryPoint(row.sensor_type, point) || changed;
  });
  trimStoredHistory();
  setChartFromRows(getStoredHistoryRows());
  return changed;
}

function setChartFromRows(rows) {
  const sorted = [...rows].sort((a, b) => new Date(getPointTimestamp(a)).getTime() - new Date(getPointTimestamp(b)).getTime());
  const buckets = [];

  sorted.forEach((row) => {
    const timestamp = getPointTimestamp(row);
    const key = getChartTimestampKey(timestamp);
    const lastBucket = buckets[buckets.length - 1];
    if (!lastBucket || lastBucket.key !== key) {
      const isContinuous = lastBucket && Number(key) - Number(lastBucket.key) <= CHART_GAP_BREAK_MS;
      buckets.push(buildBucket(
        timestamp,
        isContinuous ? lastBucket.values : {},
        { [row.sensor_type]: row.value }
      ));
      return;
    }

    lastBucket.timestamp = timestamp;
    lastBucket.values[row.sensor_type] = row.value;
  });

  uiState.chartBuckets = buckets.slice(-MAX_CHART_POINTS);
  trimChartBuckets(uiState.chartBuckets.length ? uiState.chartBuckets[uiState.chartBuckets.length - 1].timestamp : undefined);
  rebuildChartFromBuckets();
}

function appendChartSnapshot(snapshot, timestamp) {
  const key = getChartTimestampKey(timestamp);
  const lastBucket = uiState.chartBuckets[uiState.chartBuckets.length - 1];

  if (lastBucket && lastBucket.key === key) {
    lastBucket.timestamp = timestamp;
    Object.assign(lastBucket.values, snapshot);
  } else {
    const isContinuous = lastBucket && Number(key) - Number(lastBucket.key) <= CHART_GAP_BREAK_MS;
    uiState.chartBuckets.push(buildBucket(
      timestamp,
      isContinuous ? lastBucket.values : {},
      snapshot
    ));
  }

  trimChartBuckets(timestamp);

  rebuildChartFromBuckets();
}

function clearDemoCommandTimers() {
  uiState.demoCommandTimers.forEach((timerId) => window.clearTimeout(timerId));
  uiState.demoCommandTimers = [];
}

function setDeviceButtonsDisabled(deviceId, disabled) {
  document.querySelectorAll(`.control-btn[data-device-id="${deviceId}"]`).forEach((node) => {
    node.disabled = disabled;
  });
}

function stopDemoMode() {
  if (uiState.demoInterval) {
    window.clearInterval(uiState.demoInterval);
    uiState.demoInterval = null;
  }
  clearDemoCommandTimers();
  DEVICE_IDS.forEach((deviceId) => setDeviceButtonsDisabled(deviceId, false));
  uiState.isDemoMode = false;
  uiState.demoState = null;
  uiState.demoCommandHistory = [];
}

function clearRealtimeTimers() {
  uiState.realtimeTimers.forEach((timerId) => window.clearInterval(timerId));
  uiState.realtimeTimers = [];
}

function closeRealtimeSocket() {
  uiState.allowWsReconnect = false;
  if (uiState.wsReconnectTimer) {
    window.clearTimeout(uiState.wsReconnectTimer);
    uiState.wsReconnectTimer = null;
  }
  if (uiState.ws) {
    uiState.ws.onopen = null;
    uiState.ws.onmessage = null;
    uiState.ws.onerror = null;
    uiState.ws.onclose = null;
    try {
      uiState.ws.close();
    } catch (error) {
      console.warn("websocket close failed", error);
    }
    uiState.ws = null;
  }
  uiState.wsConnected = false;
}

function stopRealtimeMode() {
  clearRealtimeTimers();
  closeRealtimeSocket();
}

function resetRealtimeView() {
  uiState.hasRealTelemetry = false;
  uiState.hasHydratedHistory = false;
  uiState.latestTimestamps = {};
  uiState.deviceStatus = {};
  uiState.pollFailureCount = 0;
  uiState.lastApiSuccessAt = 0;
  initHistoryStore();
  rebuildChartFromBuckets();

  Object.entries(SENSOR_META).forEach(([sensorType, meta]) => {
    updateSensorCard(sensorType, { value: null, unit: meta.unit, time: "" });
  });
  applyDeviceStatuses(DEVICE_IDS.map((deviceId) => buildDeviceStatus(deviceId)));
  renderCommandHistory([]);
  updateEnvironmentSummary();
}

function markRealDataMode() {
  if (!isMqttMode()) {
    return;
  }
  const wasDemo = uiState.isDemoMode;
  uiState.hasRealTelemetry = true;
  syncConnectionStatus();
  stopDemoMode();
  updateModeBanner("live", "实时 MQTT / API 数据");
  setDataModeLabel("真实数据");
  if (wasDemo) {
    fetchControlStatus();
    fetchControlHistory();
  }
}

function getLatestSensorSnapshot() {
  const latest = {};
  Object.keys(SENSOR_META).forEach((sensorType) => {
    const points = uiState.historyPoints.get(sensorType) || [];
    if (points.length) {
      latest[sensorType] = points[points.length - 1].value;
    }
  });
  return latest;
}

function updateEnvironmentSummary() {
  const latest = getLatestSensorSnapshot();
  if (Object.keys(latest).length === 0) {
    qs("comfort-score").textContent = "--";
    qs("air-quality-text").textContent = "待分析";
    qs("automation-hint").textContent = "等待传感器输入";
    return;
  }

  let score = 100;
  if (latest.temperature !== undefined) {
    score -= Math.min(Math.abs(latest.temperature - 24) * 3, 18);
  }
  if (latest.humidity !== undefined) {
    score -= Math.min(Math.abs(latest.humidity - 50) * 0.8, 14);
  }
  if (latest.air_quality !== undefined) {
    score -= Math.min(latest.air_quality * 0.35, 20);
  }
  if (latest.light !== undefined && latest.light < 180) {
    score -= 6;
  }

  const comfort = Math.max(52, Math.round(score));
  qs("comfort-score").textContent = `${comfort} / 100`;

  if (latest.air_quality === undefined) {
    qs("air-quality-text").textContent = "数据不足";
  } else if (latest.air_quality <= 35) {
    qs("air-quality-text").textContent = "优";
  } else if (latest.air_quality <= 75) {
    qs("air-quality-text").textContent = "良";
  } else {
    qs("air-quality-text").textContent = "需处理";
  }

  let hint = "保持当前联动策略";
  if (uiState.isDemoMode) {
    const lampOn = uiState.deviceStatus.lamp?.actual_state === "on";
    const fanOn = uiState.deviceStatus.fan?.actual_state === "on";
    const humidifierOn = uiState.deviceStatus.humidifier?.actual_state === "on";
    if (humidifierOn && latest.humidity < 48) {
      hint = "加湿器正在补湿，湿度将逐步回升";
    } else if (fanOn && latest.temperature > 24.5) {
      hint = "风扇运行中，温度与空气质量将逐步改善";
    } else if (lampOn && latest.light < 320) {
      hint = "照明已开启，室内亮度正在上升";
    } else if (latest.humidity !== undefined && latest.humidity < 42) {
      hint = "湿度偏低，建议开启加湿器";
    } else if (latest.temperature !== undefined && latest.temperature > 27) {
      hint = "温度偏高，建议开启风扇";
    } else if (latest.light !== undefined && latest.light < 180) {
      hint = "环境偏暗，建议打开照明";
    } else if (latest.air_quality !== undefined && latest.air_quality > 75) {
      hint = "空气质量下降，建议开启风扇换气";
    }
  } else {
    if (latest.humidity !== undefined && latest.humidity < 42) {
      hint = "湿度偏低，建议开启加湿器";
    } else if (latest.temperature !== undefined && latest.temperature > 27) {
      hint = "温度偏高，建议开启风扇";
    } else if (latest.light !== undefined && latest.light < 180) {
      hint = "环境偏暗，建议打开照明";
    } else if (latest.air_quality !== undefined && latest.air_quality > 75) {
      hint = "空气质量下降，建议开启风扇换气";
    }
  }
  qs("automation-hint").textContent = hint;
}

function statusTextForCommand(status, simulated = false) {
  if (status === "pending") {
    return simulated ? "模拟执行中" : "待执行";
  }
  if (status === "executed") {
    return simulated ? "模拟已执行" : "已执行";
  }
  if (status === "failed") {
    return simulated ? "模拟失败" : "失败";
  }
  return simulated ? "模拟待机" : "待机";
}

function buildDeviceStatus(deviceId, overrides = {}) {
  return {
    device_id: deviceId,
    device_name: DEVICE_LABELS[deviceId],
    desired_state: "off",
    actual_state: "off",
    command_status: "idle",
    updated_at: "",
    last_seen: "",
    last_command_id: null,
    simulated: false,
    ...overrides,
  };
}

function getCurrentDeviceStatuses() {
  return DEVICE_IDS.map((deviceId) => uiState.deviceStatus[deviceId] || buildDeviceStatus(deviceId));
}

function updateDeviceCard(device) {
  qs(`desired-${device.device_id}`).textContent = device.desired_state || "off";
  qs(`actual-${device.device_id}`).textContent = device.actual_state || "off";

  const statusNode = qs(`command-status-${device.device_id}`);
  const commandStatus = device.command_status || "idle";
  statusNode.className = "command-status";
  if (commandStatus === "pending" || commandStatus === "executed" || commandStatus === "failed") {
    statusNode.classList.add(commandStatus);
  }
  const suffix = device.updated_at ? ` · ${formatTime(device.updated_at)}` : "";
  statusNode.textContent = `${statusTextForCommand(commandStatus, Boolean(device.simulated))}${suffix}`;

  document.querySelectorAll(`.control-btn[data-device-id="${device.device_id}"]`).forEach((button) => {
    button.classList.toggle("active", button.dataset.state === device.desired_state);
  });
}

function updateDeviceOnlineCount(statuses) {
  const online = statuses.filter((device) => Boolean(device.last_seen)).length;
  qs("device-online-count").textContent = `${online} / ${DEVICE_IDS.length}`;
}

function updatePendingCount(statuses) {
  const pending = statuses.filter((device) => device.command_status === "pending").length;
  qs("pending-command-count").textContent = String(pending);
}

function applyDeviceStatuses(statuses) {
  statuses.forEach((device) => {
    uiState.deviceStatus[device.device_id] = device;
    updateDeviceCard(device);
  });
  updateDeviceOnlineCount(statuses);
  updatePendingCount(statuses);
}

function renderCommandHistory(items) {
  const feed = qs("command-feed");
  if (!items.length) {
    feed.innerHTML = '<p class="empty-state">暂无控制记录</p>';
    return;
  }

  feed.innerHTML = items.map((item) => {
    const deviceLabel = DEVICE_LABELS[item.device_id] || item.device_id;
    const acknowledged = item.acknowledged_at ? ` · 回执 ${formatTime(item.acknowledged_at)}` : "";
    const statusLabel = statusTextForCommand(item.status, Boolean(item.simulated));
    const message = item.error_message
      ? `错误信息：${item.error_message}`
      : `目标状态 ${item.target_state}，实际状态 ${item.actual_state || "待确认"}`;
    return `
      <article class="feed-item">
        <div class="feed-item-head">
          <div>
            <strong>${deviceLabel}</strong>
            <span>${formatTime(item.requested_at)}</span>
          </div>
          <span class="feed-status ${item.status}">${statusLabel}</span>
        </div>
        <p>${item.simulated ? "模拟指令" : `命令 #${item.command_id}`}${acknowledged}<br>${message}</p>
      </article>
    `;
  }).join("");
}

function createDemoState() {
  const sensors = {};
  Object.entries(DEMO_SENSOR_CONFIG).forEach(([sensorType, config]) => {
    sensors[sensorType] = {
      value: config.initial,
      velocity: 0,
    };
  });

  return {
    tick: 0,
    nextCommandId: 1,
    sensors,
    devices: {
      lamp: "off",
      fan: "off",
      humidifier: "off",
    },
  };
}

function computeDemoTarget(sensorType, demoState) {
  const t = demoState.tick;
  const lampOn = demoState.devices.lamp === "on";
  const fanOn = demoState.devices.fan === "on";
  const humidifierOn = demoState.devices.humidifier === "on";
  const daylight = (Math.sin(t / 6) + 1) / 2;

  if (sensorType === "temperature") {
    return 24.2 + Math.sin(t / 7) * 0.55 + (lampOn ? 0.35 : 0) - (fanOn ? 0.95 : 0);
  }
  if (sensorType === "humidity") {
    return 47 + Math.sin(t / 8 + 0.6) * 2.2 + (humidifierOn ? 9.5 : 0) - (fanOn ? 1.8 : 0);
  }
  if (sensorType === "light") {
    return 135 + daylight * 105 + (lampOn ? 205 : 0);
  }
  if (sensorType === "air_quality") {
    return 42 + Math.sin(t / 9 + 0.8) * 4 - (fanOn ? 11 : 0) - (humidifierOn ? 3 : 0);
  }
  return 0;
}

function advanceDemoTelemetry() {
  const demoState = uiState.demoState;
  demoState.tick += 1;
  const snapshot = {};

  Object.entries(DEMO_SENSOR_CONFIG).forEach(([sensorType, config]) => {
    const sensor = demoState.sensors[sensorType];
    const target = computeDemoTarget(sensorType, demoState);
    const acceleration = (target - sensor.value) * config.ease;
    const jitter = (Math.random() - 0.5) * config.jitter;
    sensor.velocity = sensor.velocity * config.damping + acceleration;
    sensor.value = clamp(sensor.value + sensor.velocity + jitter, config.min, config.max);
    snapshot[sensorType] = Number(
      sensorType === "light" ? sensor.value.toFixed(0) : sensor.value.toFixed(1)
    );
  });

  return snapshot;
}

function runDemoTick() {
  if (!uiState.isDemoMode || !uiState.demoState) {
    return;
  }

  const timestamp = new Date().toISOString();
  const snapshot = advanceDemoTelemetry();

  Object.entries(snapshot).forEach(([sensorType, value]) => {
    appendHistoryPoint(sensorType, {
      sensor_type: sensorType,
      value,
      unit: SENSOR_META[sensorType].unit,
      timestamp,
      device_name: "demo-homehub",
    });
    updateSensorCard(sensorType, {
      value,
      unit: SENSOR_META[sensorType].unit,
      time: timestamp,
    });
  });

  appendChartSnapshot(snapshot, timestamp);
  updateEnvironmentSummary();
}

function seedDemoData() {
  stopDemoMode();
  uiState.isDemoMode = true;
  uiState.hasRealTelemetry = false;
  uiState.hasHydratedHistory = false;
  uiState.demoState = createDemoState();
  setDataModeLabel("演示模式");
  updateModeBanner("demo", "演示模式：本地模拟设备与数据");
  initHistoryStore();

  const seededRows = [];
  for (let i = 11; i >= 0; i -= 1) {
    const snapshot = advanceDemoTelemetry();
    const timestamp = new Date(Date.now() - i * 60 * 1000).toISOString();
    Object.entries(snapshot).forEach(([sensorType, value]) => {
      const row = {
        sensor_type: sensorType,
        value,
        unit: SENSOR_META[sensorType].unit,
        timestamp,
        device_name: "demo-homehub",
      };
      appendHistoryPoint(sensorType, row);
      seededRows.push(row);
    });
  }

  setChartFromRows(seededRows);
  const latest = getLatestSensorSnapshot();
  Object.entries(latest).forEach(([sensorType, value]) => {
    const points = uiState.historyPoints.get(sensorType) || [];
    const point = points[points.length - 1];
    updateSensorCard(sensorType, {
      value,
      unit: SENSOR_META[sensorType].unit,
      time: point?.timestamp || "",
    });
  });

  const now = new Date().toISOString();
  applyDeviceStatuses(
    DEVICE_IDS.map((deviceId) =>
      buildDeviceStatus(deviceId, {
        desired_state: "off",
        actual_state: "off",
        command_status: "idle",
        updated_at: now,
        last_seen: now,
        simulated: true,
      })
    )
  );
  renderCommandHistory([]);
  updateEnvironmentSummary();

  uiState.demoInterval = window.setInterval(() => {
    runDemoTick();
  }, 4500);
}

async function activateMqttMode(options = {}) {
  const switching = uiState.selectedDataMode !== DATA_MODES.MQTT || uiState.isDemoMode || !uiState.realtimeTimers.length;
  uiState.selectedDataMode = DATA_MODES.MQTT;
  if (options.persist !== false) {
    persistSelectedDataMode(DATA_MODES.MQTT);
  }
  updateModeSwitch();

  if (!switching) {
    return;
  }

  stopDemoMode();
  stopRealtimeMode();
  resetRealtimeView();
  setDataModeLabel("等待真实数据");
  updateModeBanner("neutral", "等待 MQTT / API 数据");
  syncConnectionStatus();
  startRealtimeEnhancer();
  startRealtimePolling();
  await refreshAll();
}

function activateDemoMode(options = {}) {
  uiState.selectedDataMode = DATA_MODES.DEMO;
  if (options.persist !== false) {
    persistSelectedDataMode(DATA_MODES.DEMO);
  }
  updateModeSwitch();
  stopRealtimeMode();
  seedDemoData();
  syncConnectionStatus();
}

async function fetchInfo() {
  if (!isMqttMode()) {
    return;
  }
  try {
    const response = await fetch(API_BASE + "/info");
    if (!response.ok) {
      return;
    }
    await response.json();
  } catch (error) {
    console.error("info fetch failed", error);
  }
}

async function fetchLatest() {
  if (!isMqttMode()) {
    return;
  }
  try {
    const response = await fetch(API_BASE + "/latest");
    const payload = await safeJson(response);
    if (!isMqttMode()) {
      return;
    }
    if (!response.ok || typeof payload !== "object" || !payload) {
      markApiFailure();
      return;
    }

    let sawReal = false;
    Object.entries(SENSOR_META).forEach(([sensorType]) => {
      const record = payload[sensorType];
      const recordTime = record?.time || record?.timestamp;
      if (record && record.value !== null && record.value !== undefined && recordTime) {
        sawReal = true;
      }
    });

    if (!sawReal && uiState.isDemoMode) {
      markApiSuccess();
      return;
    }

    if (sawReal) {
      markApiSuccess();
      markRealDataMode();
      Object.entries(SENSOR_META).forEach(([sensorType]) => {
        const record = payload[sensorType];
        const recordTime = record?.time || record?.timestamp;
        if (record && record.value !== null && record.value !== undefined && recordTime) {
          ingestRealtimePoint(sensorType, record);
        }
      });
      updateEnvironmentSummary();
      return;
    }

    Object.entries(SENSOR_META).forEach(([sensorType, meta]) => {
      const record = payload[sensorType];
      if (!record) {
        updateSensorCard(sensorType, { value: null, unit: meta.unit, time: "" });
        return;
      }
      updateSensorCard(sensorType, record);
    });

    markApiSuccess();
  } catch (error) {
    console.error("latest fetch failed", error);
    markApiFailure();
  }
}

async function fetchHistory() {
  if (!isMqttMode()) {
    return;
  }
  try {
    const response = await fetch(`${API_BASE}/history?limit=${HISTORY_FETCH_LIMIT}`);
    const records = await safeJson(response);
    if (!isMqttMode()) {
      return;
    }
    if (!response.ok || !Array.isArray(records)) {
      markApiFailure();
      return;
    }

    if (!records.length && uiState.isDemoMode) {
      markApiSuccess();
      return;
    }

    if (records.length) {
      markApiSuccess();
      mergeHistoryRows(records);
      uiState.hasHydratedHistory = true;
      markRealDataMode();
      updateEnvironmentSummary();
    } else {
      markApiSuccess();
      uiState.hasHydratedHistory = uiState.chartBuckets.length > 0;
    }
  } catch (error) {
    console.error("history fetch failed", error);
    markApiFailure();
  }
}

async function fetchControlStatus() {
  if (!isMqttMode() || uiState.isDemoMode) {
    return;
  }
  try {
    const response = await fetch(API_BASE + "/controls/status");
    const payload = await safeJson(response);
    if (!isMqttMode()) {
      return;
    }
    if (!response.ok || !payload.devices || !Array.isArray(payload.devices)) {
      markApiFailure();
      return;
    }
    markApiSuccess();
    const statuses = payload.devices.map((device) => buildDeviceStatus(device.device_id, device));
    applyDeviceStatuses(statuses);
  } catch (error) {
    console.error("control status fetch failed", error);
    markApiFailure();
  }
}

async function fetchControlHistory() {
  if (!isMqttMode() || uiState.isDemoMode) {
    return;
  }
  try {
    const response = await fetch(API_BASE + "/controls/history?limit=8");
    const payload = await safeJson(response);
    if (!isMqttMode()) {
      return;
    }
    if (!response.ok || !Array.isArray(payload.commands)) {
      markApiFailure();
      return;
    }
    markApiSuccess();
    renderCommandHistory(payload.commands);
  } catch (error) {
    console.error("control history fetch failed", error);
    markApiFailure();
  }
}

function simulateDemoCommand(deviceId, targetState) {
  if (!uiState.isDemoMode || !uiState.demoState) {
    return;
  }

  setDeviceButtonsDisabled(deviceId, true);
  const now = new Date().toISOString();
  const currentStatus = uiState.deviceStatus[deviceId] || buildDeviceStatus(deviceId, { simulated: true });
  const commandId = `demo-${uiState.demoState.nextCommandId}`;
  uiState.demoState.nextCommandId += 1;

  const pendingStatus = buildDeviceStatus(deviceId, {
    ...currentStatus,
    desired_state: targetState,
    actual_state: currentStatus.actual_state || uiState.demoState.devices[deviceId],
    command_status: "pending",
    updated_at: now,
    last_seen: now,
    last_command_id: commandId,
    simulated: true,
  });

  applyDeviceStatuses(
    DEVICE_IDS.map((id) => {
      if (id === deviceId) {
        return pendingStatus;
      }
      return uiState.deviceStatus[id] || buildDeviceStatus(id, { simulated: true, last_seen: now, updated_at: now });
    })
  );

  const commandEntry = {
    command_id: commandId,
    device_id: deviceId,
    target_state: targetState,
    status: "pending",
    actual_state: pendingStatus.actual_state,
    requested_at: now,
    acknowledged_at: null,
    error_message: null,
    simulated: true,
  };

  uiState.demoCommandHistory = [commandEntry, ...uiState.demoCommandHistory].slice(0, 8);
  renderCommandHistory(uiState.demoCommandHistory);
  showToast(`${DEVICE_LABELS[deviceId]}已切换到模拟控制`, "success");

  const timer = window.setTimeout(() => {
    if (!uiState.isDemoMode || !uiState.demoState) {
      return;
    }
    const ackTime = new Date().toISOString();
    uiState.demoState.devices[deviceId] = targetState;
    const executedStatus = buildDeviceStatus(deviceId, {
      ...pendingStatus,
      desired_state: targetState,
      actual_state: targetState,
      command_status: "executed",
      updated_at: ackTime,
      last_seen: ackTime,
      simulated: true,
    });

    applyDeviceStatuses(
      DEVICE_IDS.map((id) => {
        if (id === deviceId) {
          return executedStatus;
        }
        return uiState.deviceStatus[id] || buildDeviceStatus(id, { simulated: true, last_seen: ackTime, updated_at: ackTime });
      })
    );

    commandEntry.status = "executed";
    commandEntry.actual_state = targetState;
    commandEntry.acknowledged_at = ackTime;
    renderCommandHistory(uiState.demoCommandHistory);
    setDeviceButtonsDisabled(deviceId, false);
    runDemoTick();
  }, DEMO_COMMAND_DELAY_MS);

  uiState.demoCommandTimers.push(timer);
}

async function sendControlCommand(deviceId, targetState, button) {
  if (uiState.isDemoMode) {
    simulateDemoCommand(deviceId, targetState);
    if (button) {
      button.blur();
    }
    return;
  }

  try {
    setDeviceButtonsDisabled(deviceId, true);
    const response = await fetch(API_BASE + "/controls/command", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        device_id: deviceId,
        target_state: targetState,
      }),
    });

    const payload = await safeJson(response);
    if (!response.ok) {
      showToast(payload.detail || "命令提交失败", "error");
      return;
    }

    showToast(`${DEVICE_LABELS[deviceId]}命令已进入队列`, "success");
    const device = payload.device_status;
    if (device) {
      applyDeviceStatuses(
        DEVICE_IDS.map((id) => {
          if (id === device.device_id) {
            return buildDeviceStatus(id, device);
          }
          return uiState.deviceStatus[id] || buildDeviceStatus(id);
        })
      );
    }
    await fetchControlHistory();
    await fetchControlStatus();
  } catch (error) {
    console.error("send command failed", error);
    showToast("网络错误，命令未送达", "error");
  } finally {
    setDeviceButtonsDisabled(deviceId, false);
    if (button) {
      button.blur();
    }
  }
}

function normalizeWsPayload(raw) {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  if (raw.sensor_type && raw.value !== undefined) {
    return {
      sensor_type: raw.sensor_type,
      value: raw.value,
      unit: raw.unit || SENSOR_META[raw.sensor_type]?.unit || "",
      timestamp: raw.timestamp || new Date().toISOString(),
      device_name: raw.device_name || "homehub",
    };
  }
  if (raw.topic && raw.payload && typeof raw.payload === "object" && raw.payload.value !== undefined) {
    const parts = String(raw.topic).split("/");
    return {
      sensor_type: parts[parts.length - 1],
      value: raw.payload.value,
      unit: raw.payload.unit || SENSOR_META[parts[parts.length - 1]]?.unit || "",
      timestamp: raw.timestamp || new Date().toISOString(),
      device_name: parts[2] || "homehub",
    };
  }
  return null;
}

function handleRealtimeTelemetry(data) {
  if (!isMqttMode()) {
    return;
  }
  const payload = normalizeWsPayload(data);
  if (!payload || !SENSOR_META[payload.sensor_type]) {
    return;
  }

  markRealDataMode();
  ingestRealtimePoint(payload.sensor_type, payload);
  updateEnvironmentSummary();
}

function connectWebSocket() {
  if (!isMqttMode()) {
    return;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${protocol}//${window.location.host}/ws/mqtt/${STUDENT_ID}`;
  const ws = new WebSocket(url);
  uiState.ws = ws;

  ws.onopen = () => {
    updateConnectionStatus("online", "WebSocket 已连接");
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      handleRealtimeTelemetry(data);
    } catch (error) {
      console.error("ws parse error", error);
    }
  };

  ws.onerror = () => {
    updateConnectionStatus("offline", "连接异常");
  };

  ws.onclose = () => {
    updateConnectionStatus("offline", "已断开，重连中");
    if (isMqttMode()) {
      window.setTimeout(connectWebSocket, 5000);
    }
  };
}

function startRealtimeEnhancer() {
  if (!isMqttMode()) {
    return;
  }
  if (uiState.wsReconnectTimer) {
    window.clearTimeout(uiState.wsReconnectTimer);
    uiState.wsReconnectTimer = null;
  }
  if (uiState.ws) {
    closeRealtimeSocket();
  }
  uiState.allowWsReconnect = true;

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${protocol}//${window.location.host}/ws/mqtt/${STUDENT_ID}`;
  const ws = new WebSocket(url);
  uiState.ws = ws;
  uiState.wsConnected = false;
  syncConnectionStatus();

  ws.onopen = () => {
    if (!isMqttMode()) {
      return;
    }
    uiState.wsConnected = true;
    syncConnectionStatus();
  };

  ws.onmessage = (event) => {
    if (!isMqttMode()) {
      return;
    }
    try {
      const data = JSON.parse(event.data);
      handleRealtimeTelemetry(data);
    } catch (error) {
      console.error("ws parse error", error);
    }
  };

  ws.onerror = () => {
    uiState.wsConnected = false;
    syncConnectionStatus();
  };

  ws.onclose = () => {
    uiState.wsConnected = false;
    syncConnectionStatus();
    uiState.ws = null;
    if (uiState.allowWsReconnect && isMqttMode()) {
      uiState.wsReconnectTimer = window.setTimeout(startRealtimeEnhancer, WS_RECONNECT_DELAY_MS);
    }
  };
}

function startRealtimePolling() {
  if (!isMqttMode()) {
    return;
  }
  clearRealtimeTimers();
  uiState.realtimeTimers = [
    window.setInterval(fetchLatest, POLL_INTERVAL_MS),
    window.setInterval(fetchHistory, HISTORY_REFRESH_MS),
    window.setInterval(fetchControlStatus, CONTROL_REFRESH_MS),
    window.setInterval(fetchControlHistory, COMMAND_HISTORY_REFRESH_MS),
  ];
}

function bindControls() {
  document.querySelectorAll(".control-btn").forEach((button) => {
    button.addEventListener("click", () => {
      sendControlCommand(button.dataset.deviceId, button.dataset.state, button);
    });
  });
}

function bindModeControls() {
  document.querySelectorAll(".mode-switch-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.mode === DATA_MODES.DEMO ? DATA_MODES.DEMO : DATA_MODES.MQTT;
      if (mode === uiState.selectedDataMode) {
        return;
      }
      if (mode === DATA_MODES.DEMO) {
        activateDemoMode();
        showToast("已切换到演示模式，本地模拟设备与数据", "info");
      } else {
        activateMqttMode();
        showToast("已切换到 MQTT 实时模式，等待真实数据", "info");
      }
    });
  });
}

function initParticleField() {
  const canvas = qs("particle-field");
  if (!canvas) {
    return;
  }

  const ctx = canvas.getContext("2d");
  const CONFIG = {
    gap: 5,
    dotRadius: 1.15,
    mouseRadius: 82,
    repelStrength: 6,
    returnSpeed: 0.035,
    friction: 0.86,
    trailLifetime: 460,
    logoScale: 0.66,
    maxParticles: window.innerWidth < 768 ? 260 : 760,
  };
  const logoSources = [
    "assets/rhodes-logo.png",
    "public/rhodes-logo.png",
    "rhodes-logo.png",
  ];
  const particles = [];
  const pointerTrail = [];
  const state = {
    width: 0,
    height: 0,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    animationId: 0,
    shellRect: null,
    sourcePoints: [],
    imageMaskReady: false,
  };

  function setCanvasSize() {
    const shell = document.querySelector(".shell");
    state.shellRect = shell ? shell.getBoundingClientRect() : null;
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(state.width * state.dpr);
    canvas.height = Math.round(state.height * state.dpr);
    canvas.style.width = `${state.width}px`;
    canvas.style.height = `${state.height}px`;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    assignTargets(particles.length === 0);
  }

  function lerp(start, end, amount) {
    return start + (end - start) * amount;
  }

  function sampleLine(component, local) {
    return {
      x: lerp(component.x1, component.x2, local),
      y: lerp(component.y1, component.y2, local),
    };
  }

  function sampleRectFill(component, local) {
    const cols = Math.max(2, Math.round(component.w / (component.step || 12)));
    const rows = Math.max(2, Math.round(component.h / (component.step || 12)));
    const total = cols * rows;
    const index = Math.min(total - 1, Math.floor(local * total));
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      x: component.x + (cols === 1 ? component.w / 2 : (col / (cols - 1)) * component.w),
      y: component.y + (rows === 1 ? component.h / 2 : (row / (rows - 1)) * component.h),
    };
  }

  function getSideLayouts() {
    const shellRect = state.shellRect;
    const leftX = shellRect ? Math.max(96, shellRect.left * 0.58) : state.width * 0.12;
    const rightX = shellRect
      ? shellRect.right + Math.max(96, (state.width - shellRect.right) * 0.42)
      : state.width * 0.88;
    const unit = Math.min(state.width, state.height) * (state.width < 900 ? 0.42 : 0.56);
    const centerY = state.height * 0.54;
    return [
      { centerX: leftX, centerY, unit: unit * 0.86 },
      { centerX: rightX, centerY, unit },
    ];
  }

  function transformSourcePoint(point, layout) {
    return {
      x: layout.centerX + point.x * layout.unit * CONFIG.logoScale,
      y: layout.centerY + point.y * layout.unit * CONFIG.logoScale,
    };
  }

  function pointFromImageMask(progress) {
    if (!state.sourcePoints.length) {
      return null;
    }
    const layouts = getSideLayouts();
    const layoutIndex = progress < 0.45 ? 0 : 1;
    const localProgress = layoutIndex === 0 ? progress / 0.45 : (progress - 0.45) / 0.55;
    const index = Math.min(
      state.sourcePoints.length - 1,
      Math.floor(Math.max(0, Math.min(0.9999, localProgress)) * state.sourcePoints.length)
    );
    return transformSourcePoint(state.sourcePoints[index], layouts[layoutIndex]);
  }

  function buildMotifComponents(layout) {
    const centerX = layout.centerX;
    const centerY = layout.centerY;
    const unit = layout.unit;
    const outerHalfBase = unit * 0.41;
    const apexY = centerY - unit * 0.39;
    const baseY = centerY + unit * 0.44;
    const towerHalf = unit * 0.078;
    const towerCoreTopY = centerY - unit * 0.02;
    const towerShoulderTopY = centerY - unit * 0.11;
    const towerMidY = centerY + unit * 0.085;
    const towerBaseY = centerY + unit * 0.245;
    const towerCapHalf = unit * 0.048;
    const towerNotchHalf = unit * 0.024;
    const shoulderOuter = unit * 0.13;
    const lowerShoulder = unit * 0.24;
    const platformHalf = unit * 0.29;
    const sideBlockWidth = unit * 0.11;
    const sideBlockHeight = unit * 0.085;
    const lowerFillHalf = unit * 0.07;
    const lowerFillTop = centerY + unit * 0.17;
    const lowerFillBottom = centerY + unit * 0.39;

    return [
      { type: "line", weight: 1.1, x1: centerX - outerHalfBase, y1: baseY, x2: centerX, y2: apexY },
      { type: "line", weight: 1.1, x1: centerX + outerHalfBase, y1: baseY, x2: centerX, y2: apexY },
      { type: "line", weight: 0.72, x1: centerX - outerHalfBase * 0.93, y1: baseY, x2: centerX + outerHalfBase * 0.93, y2: baseY },
      { type: "line", weight: 0.34, x1: centerX - platformHalf, y1: towerBaseY, x2: centerX + platformHalf, y2: towerBaseY },
      { type: "line", weight: 0.24, x1: centerX - lowerShoulder, y1: towerBaseY, x2: centerX - shoulderOuter, y2: towerMidY },
      { type: "line", weight: 0.24, x1: centerX + lowerShoulder, y1: towerBaseY, x2: centerX + shoulderOuter, y2: towerMidY },
      { type: "rectFill", weight: 0.95, x: centerX - towerHalf, y: towerMidY, w: towerHalf * 2, h: towerBaseY - towerMidY, step: 10 },
      { type: "rectFill", weight: 0.62, x: centerX - towerHalf * 1.26, y: towerShoulderTopY, w: towerHalf * 2.52, h: towerMidY - towerShoulderTopY, step: 10 },
      { type: "rectFill", weight: 0.16, x: centerX - towerCapHalf, y: apexY + unit * 0.11, w: towerCapHalf * 2, h: unit * 0.052, step: 9 },
      { type: "line", weight: 0.2, x1: centerX - towerHalf * 1.25, y1: towerShoulderTopY, x2: centerX - towerCapHalf * 0.95, y2: apexY + unit * 0.11 },
      { type: "line", weight: 0.2, x1: centerX + towerHalf * 1.25, y1: towerShoulderTopY, x2: centerX + towerCapHalf * 0.95, y2: apexY + unit * 0.11 },
      { type: "line", weight: 0.11, x1: centerX - towerCapHalf * 0.95, y1: apexY + unit * 0.11, x2: centerX, y2: apexY },
      { type: "line", weight: 0.11, x1: centerX + towerCapHalf * 0.95, y1: apexY + unit * 0.11, x2: centerX, y2: apexY },
      { type: "rectFill", weight: 0.32, x: centerX - lowerFillHalf, y: lowerFillTop, w: lowerFillHalf * 2, h: lowerFillBottom - lowerFillTop, step: 10 },
      { type: "line", weight: 0.08, x1: centerX - towerNotchHalf, y1: towerCoreTopY, x2: centerX - towerNotchHalf, y2: towerBaseY },
      { type: "line", weight: 0.08, x1: centerX + towerNotchHalf, y1: towerCoreTopY, x2: centerX + towerNotchHalf, y2: towerBaseY },
      { type: "rectFill", weight: 0.21, x: centerX - platformHalf - sideBlockWidth * 0.68, y: towerBaseY + unit * 0.11, w: sideBlockWidth, h: sideBlockHeight, step: 11 },
      { type: "rectFill", weight: 0.21, x: centerX + platformHalf - sideBlockWidth * 0.32, y: towerBaseY + unit * 0.11, w: sideBlockWidth, h: sideBlockHeight, step: 11 },
      { type: "line", weight: 0.13, x1: centerX - outerHalfBase * 0.62, y1: baseY - unit * 0.03, x2: centerX - outerHalfBase * 0.42, y2: baseY - unit * 0.12 },
      { type: "line", weight: 0.13, x1: centerX + outerHalfBase * 0.62, y1: baseY - unit * 0.03, x2: centerX + outerHalfBase * 0.42, y2: baseY - unit * 0.12 },
    ];
  }

  function pointOnShape(progress) {
    const maskPoint = pointFromImageMask(progress);
    if (maskPoint) {
      return maskPoint;
    }

    const layouts = getSideLayouts();
    const layoutIndex = progress < 0.45 ? 0 : 1;
    const layout = layouts[layoutIndex];
    const localProgress = layoutIndex === 0 ? progress / 0.45 : (progress - 0.45) / 0.55;
    const components = buildMotifComponents(layout);
    const totalWeight = components.reduce((sum, component) => sum + component.weight, 0);
    let cursor = Math.max(0, Math.min(0.9999, localProgress)) * totalWeight;

    for (const component of components) {
      if (cursor <= component.weight) {
        const local = component.weight <= 0 ? 0 : cursor / component.weight;
        if (component.type === "rectFill") {
          return sampleRectFill(component, local);
        }
        return sampleLine(component, local);
      }
      cursor -= component.weight;
    }

    const fallback = components[components.length - 1];
    return fallback.type === "rectFill" ? sampleRectFill(fallback, 1) : sampleLine(fallback, 1);
  }

  function assignTargets(immediate = false) {
    for (let i = 0; i < particles.length; i += 1) {
      const progress = i / particles.length;
      const point = pointOnShape(progress);
      particles[i].targetX = point.x;
      particles[i].targetY = point.y;
      if (immediate) {
        particles[i].x = point.x;
        particles[i].y = point.y;
      }
    }
  }

  function seedParticles() {
    particles.length = 0;
    const particleCount = state.sourcePoints.length
      ? Math.min(CONFIG.maxParticles, state.sourcePoints.length * 2)
      : Math.min(CONFIG.maxParticles, window.innerWidth < 768 ? 180 : 340);
    for (let i = 0; i < particleCount; i += 1) {
      particles.push({
        x: Math.random() * state.width,
        y: Math.random() * state.height,
        vx: 0,
        vy: 0,
        targetX: 0,
        targetY: 0,
        radius: CONFIG.dotRadius * (0.78 + Math.random() * 0.42),
        alpha: 0.34 + Math.random() * 0.38,
      });
    }
    assignTargets(true);
  }

  function pushPointer(x, y) {
    pointerTrail.unshift({ x, y, time: performance.now() });
    if (pointerTrail.length > 10) {
      pointerTrail.length = 10;
    }
  }

  function updateParticles(now) {
    while (pointerTrail.length && now - pointerTrail[pointerTrail.length - 1].time > CONFIG.trailLifetime) {
      pointerTrail.pop();
    }

    for (const particle of particles) {
      const targetForceX = (particle.targetX - particle.x) * CONFIG.returnSpeed;
      const targetForceY = (particle.targetY - particle.y) * CONFIG.returnSpeed;
      particle.vx += targetForceX;
      particle.vy += targetForceY;

      for (const trailPoint of pointerTrail) {
        const dx = particle.x - trailPoint.x;
        const dy = particle.y - trailPoint.y;
        const distanceSq = dx * dx + dy * dy;
        const radius = CONFIG.mouseRadius;
        if (distanceSq > 0 && distanceSq < radius * radius) {
          const distance = Math.sqrt(distanceSq);
          const age = Math.max(0, Math.min(1, 1 - (now - trailPoint.time) / CONFIG.trailLifetime));
          const force = (1 - distance / radius) * CONFIG.repelStrength * age * 0.38;
          particle.vx += (dx / distance) * force;
          particle.vy += (dy / distance) * force;
        }
      }

      particle.vx *= CONFIG.friction;
      particle.vy *= CONFIG.friction;
      particle.x += particle.vx;
      particle.y += particle.vy;
    }
  }

  function drawParticles() {
    ctx.clearRect(0, 0, state.width, state.height);

    for (const particle of particles) {
      const gradient = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, particle.radius * 2.2);
      gradient.addColorStop(0, `rgba(255, 255, 255, ${particle.alpha * 0.42})`);
      gradient.addColorStop(0.55, `rgba(191, 238, 255, ${particle.alpha * 0.22})`);
      gradient.addColorStop(1, "rgba(83, 200, 255, 0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "rgba(240, 245, 255, 0.78)";
    for (const particle of particles) {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function normalizeMaskPoints(points, imageWidth, imageHeight) {
    if (!points.length) {
      return [];
    }
    const minX = Math.min(...points.map((point) => point.x));
    const maxX = Math.max(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    const maxY = Math.max(...points.map((point) => point.y));
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    const scale = 1 / Math.max(width, height);
    const centerX = minX + width / 2;
    const centerY = minY + height / 2;
    return points
      .map((point) => ({
        x: (point.x - centerX) * scale,
        y: (point.y - centerY) * scale,
      }))
      .sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
  }

  function colorDistance(data, index, background) {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    return Math.abs(red - background.red)
      + Math.abs(green - background.green)
      + Math.abs(blue - background.blue);
  }

  function shouldUsePixel(data, index, background, useAlphaMask, threshold) {
    const alpha = data[index + 3];

    if (useAlphaMask) {
      return alpha > 20;
    }

    return alpha > 0 && colorDistance(data, index, background) > threshold;
  }

  function sampleImageMask(image) {
    const sampleCanvas = document.createElement("canvas");
    const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
    sampleCanvas.width = image.naturalWidth || image.width;
    sampleCanvas.height = image.naturalHeight || image.height;
    sampleCtx.drawImage(image, 0, 0, sampleCanvas.width, sampleCanvas.height);

    const imageData = sampleCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
    const data = imageData.data;
    const cornerIndexes = [
      0,
      (sampleCanvas.width - 1) * 4,
      ((sampleCanvas.height - 1) * sampleCanvas.width) * 4,
      ((sampleCanvas.height - 1) * sampleCanvas.width + sampleCanvas.width - 1) * 4,
    ];
    const background = {
      red: Math.round(cornerIndexes.reduce((sum, index) => sum + data[index], 0) / cornerIndexes.length),
      green: Math.round(cornerIndexes.reduce((sum, index) => sum + data[index + 1], 0) / cornerIndexes.length),
      blue: Math.round(cornerIndexes.reduce((sum, index) => sum + data[index + 2], 0) / cornerIndexes.length),
    };
    let hasTransparentPixels = false;
    let hasSolidPixels = false;
    let maxDistance = 0;

    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] <= 20) {
        hasTransparentPixels = true;
      } else {
        hasSolidPixels = true;
      }
      maxDistance = Math.max(maxDistance, colorDistance(data, index, background));
    }

    const useAlphaMask = hasTransparentPixels && hasSolidPixels;
    const fallbackThreshold = Math.max(6, Math.min(34, maxDistance * 0.18));
    const points = [];

    for (let y = 0; y < sampleCanvas.height; y += CONFIG.gap) {
      for (let x = 0; x < sampleCanvas.width; x += CONFIG.gap) {
        const index = (y * sampleCanvas.width + x) * 4;
        if (shouldUsePixel(data, index, background, useAlphaMask, fallbackThreshold)) {
          points.push({ x, y });
        }
      }
    }

    return normalizeMaskPoints(points, sampleCanvas.width, sampleCanvas.height);
  }

  function loadLogoImage() {
    return new Promise((resolve) => {
      let sourceIndex = 0;

      function tryNextSource() {
        if (sourceIndex >= logoSources.length) {
          resolve([]);
          return;
        }

        const image = new Image();
        image.onload = () => {
          try {
            resolve(sampleImageMask(image));
          } catch (error) {
            console.warn("logo mask sampling failed", error);
            sourceIndex += 1;
            tryNextSource();
          }
        };
        image.onerror = () => {
          sourceIndex += 1;
          tryNextSource();
        };
        image.src = logoSources[sourceIndex];
      }

      tryNextSource();
    });
  }

  function frame(now) {
    updateParticles(now);
    drawParticles();
    state.animationId = window.requestAnimationFrame(frame);
  }

  window.addEventListener("resize", setCanvasSize);
  window.addEventListener("mousemove", (event) => {
    pushPointer(event.clientX, event.clientY);
  }, { passive: true });
  window.addEventListener("touchmove", (event) => {
    const touch = event.touches[0];
    if (touch) {
      pushPointer(touch.clientX, touch.clientY);
    }
  }, { passive: true });

  setCanvasSize();
  seedParticles();
  state.animationId = window.requestAnimationFrame(frame);

  loadLogoImage().then((sourcePoints) => {
    if (!sourcePoints.length) {
      return;
    }
    state.sourcePoints = sourcePoints;
    state.imageMaskReady = true;
    seedParticles();
  });
}

async function refreshAll() {
  await Promise.all([
    fetchLatest(),
    fetchHistory(),
    fetchControlStatus(),
    fetchControlHistory(),
    fetchInfo(),
  ]);
}

document.addEventListener("DOMContentLoaded", async () => {
  initParticleField();
  initHistoryStore();
  ensureChart();
  bindControls();
  bindModeControls();
  bindBgmControls();
  uiState.selectedDataMode = loadSelectedDataMode();
  updateModeSwitch();
  syncConnectionStatus();

  if (isDemoSelected()) {
    activateDemoMode({ persist: false });
  } else {
    await activateMqttMode({ persist: false });
  }
});
