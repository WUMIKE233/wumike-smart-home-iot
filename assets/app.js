const STUDENT_ID = "WUMIKE";
const API_BASE = "/api/student/" + STUDENT_ID;
const APP_VERSION = "20260611-alpha-logo-particles";

window.WUMIKE_APP_VERSION = APP_VERSION;

const SENSOR_META = {
  temperature: { unit: "°C", label: "温度" },
  humidity: { unit: "%", label: "湿度" },
  light: { unit: "lux", label: "光照" },
  air_quality: { unit: "AQI", label: "空气质量" },
};
const SENSOR_CHART_COLORS = {
  temperature: "#c86f4e",
  humidity: "#7f8f5b",
  light: "#d39a3f",
  air_quality: "#a9573f",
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
const SECTION_LOCK_MS = 760;
const SECTION_WHEEL_THRESHOLD = 52;
const SECTION_TOUCH_THRESHOLD = 54;
const DATA_MODES = {
  MQTT: "mqtt",
  DEMO: "demo",
};
const HERO_RECURSIVE_DURATION_MS = 18000;
const HERO_RECURSIVE_SHAPES = [
  [
    "...........x.........",
    "..........xxx........",
    ".........xxxxx.......",
    "........xxxxxxx......",
    ".......xxxx.xxxx.....",
    "......xxxx...xxxx....",
    ".....xxxx.....xxxx...",
    "....xxxxxxxxxxxxxxx..",
    "....xxx..xxx..xxx....",
    "....xxx..xxx..xxx....",
    "....xxx..xxxxx.xxx...",
    "....xxx..xxxxx.xxx...",
    "....xxx..xxxxx.xxx...",
    "....xxxxxxxxxxxxxx...",
    ".......xx.....xx.....",
  ],
  [
    "..........x..........",
    ".......x..x..x.......",
    "....x..xxxxxxx..x....",
    "......xxxxxxxxx......",
    "...x.xxxxxxxxxxx.x...",
    ".....xxxx...xxxx.....",
    "....xxxx..x..xxxx....",
    "...xxxx...x...xxxx...",
    "....xxxx..x..xxxx....",
    ".....xxxx...xxxx.....",
    "...x.xxxxxxxxxxx.x...",
    "......xxxxxxxxx......",
    "....x..xxxxxxx..x....",
    ".......x..x..x.......",
    "..........x..........",
  ],
  [
    "...xxx.........xxx...",
    "...xxx.........xxx...",
    "....xx.........xx....",
    ".....xx.......xx.....",
    "......xx.....xx......",
    ".......xxxxxxx.......",
    "......xxxxxxxxx......",
    ".....xxxxxxxxxxx.....",
    "......xxxxxxxxx......",
    ".......xxxxxxx.......",
    "......xx.....xx......",
    ".....xx.......xx.....",
    "....xx.........xx....",
    "...xxx.........xxx...",
    "...xxx.........xxx...",
  ],
  [
    "...xxxxxxxxxxxxxxx...",
    "...x.............x...",
    "...x.xxx..xxx.xxx...",
    "...x.xxx..xxx.xxx...",
    "...x.............x...",
    "...x..xx....xxx..x...",
    "...x.x..x..x...x.x...",
    "...x....xxxx....x...",
    "...x.............x...",
    "...xxxxxxxxxxxxxxx...",
    "........xxxxx........",
    ".......xxxxxxx.......",
    "......xxx...xxx......",
    ".....xxx.....xxx.....",
    "....xxx.......xxx....",
  ],
];
const HERO_RECURSIVE_SPARK_POINTS = [
  [-6.5, -3.8],
  [-4.4, -5.3],
  [-2.5, -4.8],
  [2.5, -5.6],
  [5.6, -4.1],
  [7.1, -0.2],
  [6.0, 1.1],
  [3.9, 4.3],
  [0.2, 5.6],
  [-3.4, 4.1],
  [-6.0, 2.1],
  [-7.2, 0.0],
];
const DEMO_SENSOR_CONFIG = {
  temperature: { initial: 24.5, min: 21.5, max: 28.8, ease: 0.045, damping: 0.62, jitter: 0.03 },
  humidity: { initial: 47.5, min: 34, max: 68, ease: 0.05, damping: 0.64, jitter: 0.08 },
  light: { initial: 285, min: 80, max: 540, ease: 0.055, damping: 0.58, jitter: 1.6 },
  air_quality: { initial: 38, min: 12, max: 92, ease: 0.05, damping: 0.64, jitter: 0.12 },
};

const uiState = {
  chart: null,
  charts: {},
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
  pager: null,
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
  const audio = qs("bgm-audio");
  const hasAudioSource = Boolean(audio?.getAttribute("src"));
  if (!hasAudioSource) {
    button.classList.add("paused");
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-disabled", "true");
    button.innerHTML = '<i class="fas fa-volume-xmark"></i><span>BGM 可选</span>';
    return;
  }
  button.classList.toggle("paused", !uiState.bgmEnabled);
  button.setAttribute("aria-pressed", uiState.bgmEnabled ? "true" : "false");
  button.removeAttribute("aria-disabled");
  button.innerHTML = uiState.bgmEnabled
    ? '<i class="fas fa-volume-high"></i><span>BGM 开启</span>'
    : '<i class="fas fa-volume-xmark"></i><span>BGM 关闭</span>';
}

async function resolveOptionalBgmSource(audio) {
  if (!audio) {
    return false;
  }
  if (audio.getAttribute("src")) {
    return true;
  }
  const optionalSource = audio.dataset.bgmSrc;
  if (!optionalSource) {
    return false;
  }
  try {
    const response = await fetch(optionalSource, { method: "HEAD", cache: "no-store" });
    if (!response.ok) {
      return false;
    }
    audio.setAttribute("src", optionalSource);
    audio.load();
    return true;
  } catch (error) {
    return false;
  }
}

async function playBgm() {
  const audio = qs("bgm-audio");
  if (!audio || !audio.getAttribute("src") || !uiState.bgmEnabled) {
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

async function bindBgmControls() {
  const button = qs("bgm-toggle");
  const audio = qs("bgm-audio");
  if (!button || !audio) {
    return;
  }

  if (!audio.getAttribute("src")) {
    uiState.bgmEnabled = false;
    updateBgmButton();
    button.addEventListener("click", async () => {
      const hasAudioSource = await resolveOptionalBgmSource(audio);
      if (!hasAudioSource) {
        showToast("开源版未内置 BGM 音频，可自行放置 assets/bgm-night.mp3 后启用", "info");
        return;
      }
      uiState.bgmEnabled = true;
      saveBgmPreference(true);
      updateBgmButton();
      playBgm();
      showToast("BGM 已开启", "info");
    });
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

function makeTrendChart(sensorType) {
  const canvas = qs(`history-chart-${sensorType}`);
  if (!canvas) {
    return null;
  }

  const color = SENSOR_CHART_COLORS[sensorType] || "#d96f61";
  const meta = SENSOR_META[sensorType];
  return new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      datasets: [{
        label: meta.label,
        sensorType,
        data: [],
        borderColor: color,
        backgroundColor: `${color}22`,
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 3,
        tension: 0.35,
        fill: true,
        spanGaps: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        mode: "nearest",
        intersect: false,
      },
      plugins: {
        legend: {
          display: false,
          labels: {
            color: "#4b453d",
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
          label(item, data) {
            const dataset = data?.datasets?.[item.datasetIndex] || {};
            return formatTooltipLabel({ ...item, dataset });
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          ticks: {
            color: "#7a7066",
            maxTicksLimit: 8,
            callback(value) {
              return formatChartLabel(Number(value));
            },
          },
          grid: {
            color: "rgba(92,70,54,0.1)",
          },
        },
        y: {
          ticks: {
            color: "#7a7066",
          },
          grid: {
            color: "rgba(92,70,54,0.1)",
          },
        },
      },
    },
  });
}

function ensureCharts() {
  Object.keys(SENSOR_META).forEach((sensorType) => {
    if (!uiState.charts[sensorType]) {
      const chart = makeTrendChart(sensorType);
      if (chart) {
        uiState.charts[sensorType] = chart;
      }
    }
  });
  uiState.chart = uiState.charts.temperature || Object.values(uiState.charts)[0] || null;
  return uiState.charts;
}

function ensureChart() {
  ensureCharts();
  return uiState.chart;
}

function scheduleChartUpdate() {
  const charts = ensureCharts();
  if (uiState.chartUpdateQueued) {
    return charts;
  }
  uiState.chartUpdateQueued = true;
  window.requestAnimationFrame(() => {
    uiState.chartUpdateQueued = false;
    Object.values(charts).forEach((chart) => chart.update("none"));
  });
  return charts;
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
  const charts = ensureCharts();
  const bounds = getChartWindowBounds(referenceTimestamp);
  Object.values(charts).forEach((chart) => {
    chart.options.scales.x.min = bounds.min;
    chart.options.scales.x.max = bounds.max;
  });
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
  const charts = ensureCharts();
  Object.entries(charts).forEach(([sensorType, chart]) => {
    chart.data.datasets[0].data = uiState.chartBuckets.map((bucket) => (
      bucket.values[sensorType] === undefined
        ? { x: Number(bucket.key), y: null }
        : { x: Number(bucket.key), y: bucket.values[sensorType] }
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

function updateRoomPreview(statuses = getCurrentDeviceStatuses()) {
  const room = qs("room-preview");
  if (!room) {
    return;
  }

  const statusMap = new Map(statuses.map((device) => [device.device_id, device]));
  const getDevice = (deviceId) => statusMap.get(deviceId) || uiState.deviceStatus[deviceId] || buildDeviceStatus(deviceId);
  const isActualOn = (deviceId) => getDevice(deviceId).actual_state === "on";
  const pendingDevices = DEVICE_IDS.filter((deviceId) => getDevice(deviceId).command_status === "pending");
  const runningDevices = DEVICE_IDS.filter((deviceId) => isActualOn(deviceId));

  const lampOn = isActualOn("lamp");
  const fanOn = isActualOn("fan");
  const humidifierOn = isActualOn("humidifier");

  room.dataset.lamp = lampOn ? "on" : "off";
  room.dataset.fan = fanOn ? "on" : "off";
  room.dataset.humidifier = humidifierOn ? "on" : "off";
  room.classList.toggle("is-lamp-on", lampOn);
  room.classList.toggle("is-fan-on", fanOn);
  room.classList.toggle("is-humidifier-on", humidifierOn);
  room.classList.toggle("has-pending", pendingDevices.length > 0);

  const stateText = (deviceId) => getDevice(deviceId).actual_state || "off";
  qs("room-lamp-state").textContent = stateText("lamp");
  qs("room-fan-state").textContent = stateText("fan");
  qs("room-humidifier-state").textContent = stateText("humidifier");

  const note = qs("room-pending-note");
  if (pendingDevices.length) {
    note.textContent = `等待回执：${pendingDevices.map((deviceId) => DEVICE_LABELS[deviceId]).join("、")}`;
  } else if (runningDevices.length) {
    note.textContent = `运行中：${runningDevices.map((deviceId) => DEVICE_LABELS[deviceId]).join("、")}`;
  } else {
    note.textContent = "设备处于待机状态";
  }

  const previewNote = qs("room-preview-note");
  previewNote.textContent = uiState.isDemoMode
    ? "演示模式：房间效果由本地模拟设备状态驱动"
    : "MQTT 实时模式：房间效果跟随设备 actual_state 回执";
}

function applyDeviceStatuses(statuses) {
  statuses.forEach((device) => {
    uiState.deviceStatus[device.device_id] = device;
    updateDeviceCard(device);
  });
  updateDeviceOnlineCount(statuses);
  updatePendingCount(statuses);
  updateRoomPreview(statuses);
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
    dotRadius: 1.28,
    mouseRadius: 82,
    repelStrength: 6,
    returnSpeed: 0.035,
    friction: 0.86,
    trailLifetime: 460,
    shapeScale: 0.66,
    logoScale: 1.04,
    shapeInterval: 6200,
    maxParticles: window.innerWidth < 768 ? 360 : 820,
  };
  const IOT_PARTICLE_MOTIFS = ["smartHome", "telemetry", "legacyLogo", "controlLoop", "dashboard"];
  const LOGO_MASK_SOURCES = ["assets/rhodes-logo.png", "public/rhodes-logo.png", "rhodes-logo.png"];
  const particles = [];
  const pointerTrail = [];
  const state = {
    width: 0,
    height: 0,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    animationId: 0,
    shellRect: null,
    motifIndex: 0,
    lastShapeSwitchAt: 0,
    logoPoints: [],
    logoMaskReady: false,
  };
  canvas.dataset.logoMaskReady = "loading";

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

  function sampleArc(component, local) {
    const angle = component.start + (component.end - component.start) * local;
    return {
      x: component.cx + Math.cos(angle) * component.r,
      y: component.cy + Math.sin(angle) * component.r,
    };
  }

  function sampleCircleFill(component, local) {
    const rings = Math.max(2, Math.round(component.r / (component.step || 10)));
    const total = rings * 12;
    const index = Math.min(total - 1, Math.floor(local * total));
    const ring = Math.floor(index / 12) + 1;
    const position = index % 12;
    const radius = (ring / rings) * component.r;
    const angle = (position / 12) * Math.PI * 2 + ring * 0.22;
    return {
      x: component.cx + Math.cos(angle) * radius,
      y: component.cy + Math.sin(angle) * radius,
    };
  }

  function normalizeLogoMaskPoints(points) {
    if (!points.length) {
      return [];
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const point of points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }

    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    const side = Math.max(width, height);
    const centerX = minX + width / 2;
    const centerY = minY + height / 2;

    return points
      .map((point) => ({
        x: (point.x - centerX) / side,
        y: (point.y - centerY) / side,
      }))
      .sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
  }

  function getPixel(data, width, x, y) {
    const safeX = Math.max(0, Math.min(width - 1, Math.round(x)));
    const safeY = Math.max(0, Math.round(y));
    const index = (safeY * width + safeX) * 4;
    return {
      r: data[index],
      g: data[index + 1],
      b: data[index + 2],
      a: data[index + 3],
    };
  }

  function getBackgroundColor(data, width, height) {
    const samples = [
      getPixel(data, width, 0, 0),
      getPixel(data, width, width - 1, 0),
      getPixel(data, width, 0, height - 1),
      getPixel(data, width, width - 1, height - 1),
    ];
    return samples.reduce((acc, pixel) => ({
      r: acc.r + pixel.r / samples.length,
      g: acc.g + pixel.g / samples.length,
      b: acc.b + pixel.b / samples.length,
    }), { r: 0, g: 0, b: 0 });
  }

  function colorDistance(data, index, background) {
    const dr = data[index] - background.r;
    const dg = data[index + 1] - background.g;
    const db = data[index + 2] - background.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  function sampleLogoMask(image) {
    const maskCanvas = document.createElement("canvas");
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (!maskCtx || !image.naturalWidth || !image.naturalHeight) {
      return [];
    }

    maskCanvas.width = image.naturalWidth;
    maskCanvas.height = image.naturalHeight;
    maskCtx.drawImage(image, 0, 0);

    const { width, height } = maskCanvas;
    const imageData = maskCtx.getImageData(0, 0, width, height);
    const { data } = imageData;
    const background = getBackgroundColor(data, width, height);
    let hasTransparentPixels = false;
    let hasVisiblePixels = false;
    let maxDistance = 0;

    for (let index = 0; index < data.length; index += 4) {
      const alpha = data[index + 3];
      hasTransparentPixels = hasTransparentPixels || alpha <= 20;
      hasVisiblePixels = hasVisiblePixels || alpha > 20;
      if (alpha > 20) {
        maxDistance = Math.max(maxDistance, colorDistance(data, index, background));
      }
    }

    // 深色 Logo 不能按亮度判断；透明图优先按 alpha 作为 mask，暗底图再退回到背景色差。
    const useAlphaMask = hasTransparentPixels && hasVisiblePixels;
    const fallbackThreshold = Math.max(5, Math.min(36, maxDistance * 0.18));
    const maskPoints = [];

    for (let y = 0; y < height; y += CONFIG.gap) {
      for (let x = 0; x < width; x += CONFIG.gap) {
        const index = (y * width + x) * 4;
        const alpha = data[index + 3];
        const isLogoPixel = useAlphaMask
          ? alpha > 20
          : alpha > 20 && colorDistance(data, index, background) > fallbackThreshold;
        if (isLogoPixel) {
          maskPoints.push({ x, y });
        }
      }
    }

    return normalizeLogoMaskPoints(maskPoints);
  }

  function loadLogoMask() {
    let sourceIndex = 0;

    return new Promise((resolve) => {
      const tryNextSource = () => {
        const source = LOGO_MASK_SOURCES[sourceIndex];
        if (!source) {
          resolve([]);
          return;
        }

        const image = new Image();
        image.decoding = "async";
        image.onload = () => {
          const points = sampleLogoMask(image);
          if (points.length) {
            resolve(points);
            return;
          }
          sourceIndex += 1;
          tryNextSource();
        };
        image.onerror = () => {
          sourceIndex += 1;
          tryNextSource();
        };
        image.src = `${source}?v=${APP_VERSION}`;
      };

      tryNextSource();
    });
  }

  function pointFromLogoMask(localProgress, layout) {
    if (!state.logoPoints.length) {
      return null;
    }

    const points = state.logoPoints;
    const index = Math.min(points.length - 1, Math.floor(Math.max(0, Math.min(0.9999, localProgress)) * points.length));
    const point = points[index];
    const scale = layout.unit * CONFIG.shapeScale * CONFIG.logoScale;
    return {
      x: layout.centerX + point.x * scale,
      y: layout.centerY + point.y * scale,
    };
  }

  function getSideLayouts() {
    const unit = Math.min(state.width, state.height) * (state.width < 900 ? 0.38 : 0.52);
    const visibleHalf = unit * CONFIG.shapeScale * 0.54;
    const sideInset = Math.max(26, Math.min(76, state.width * 0.035));
    const leftX = visibleHalf + sideInset;
    const rightX = state.width - visibleHalf - sideInset;
    const centerY = state.height * 0.54;
    return [
      { centerX: leftX, centerY, unit: unit * 0.86 },
      { centerX: rightX, centerY, unit },
    ];
  }

  function buildSmartHomeComponents(layout) {
    const centerX = layout.centerX;
    const centerY = layout.centerY;
    const unit = layout.unit;
    const roofY = centerY - unit * 0.2;
    const floorY = centerY + unit * 0.25;
    const left = centerX - unit * 0.28;
    const right = centerX + unit * 0.28;
    const roofApex = centerY - unit * 0.43;

    return [
      { type: "line", weight: 0.95, x1: left, y1: roofY, x2: centerX, y2: roofApex },
      { type: "line", weight: 0.95, x1: centerX, y1: roofApex, x2: right, y2: roofY },
      { type: "line", weight: 0.62, x1: left + unit * 0.04, y1: roofY, x2: left + unit * 0.04, y2: floorY },
      { type: "line", weight: 0.62, x1: right - unit * 0.04, y1: roofY, x2: right - unit * 0.04, y2: floorY },
      { type: "line", weight: 0.68, x1: left + unit * 0.02, y1: floorY, x2: right - unit * 0.02, y2: floorY },
      { type: "rectFill", weight: 0.42, x: centerX - unit * 0.055, y: centerY + unit * 0.04, w: unit * 0.11, h: unit * 0.21, step: 10 },
      { type: "rectFill", weight: 0.34, x: centerX - unit * 0.19, y: centerY - unit * 0.09, w: unit * 0.09, h: unit * 0.09, step: 9 },
      { type: "rectFill", weight: 0.34, x: centerX + unit * 0.1, y: centerY - unit * 0.09, w: unit * 0.09, h: unit * 0.09, step: 9 },
      { type: "line", weight: 0.24, x1: centerX + unit * 0.17, y1: roofY - unit * 0.06, x2: centerX + unit * 0.17, y2: roofY - unit * 0.2 },
      { type: "line", weight: 0.16, x1: centerX + unit * 0.17, y1: roofY - unit * 0.2, x2: centerX + unit * 0.24, y2: roofY - unit * 0.2 },
      { type: "arc", weight: 0.5, cx: centerX, cy: roofApex - unit * 0.02, r: unit * 0.16, start: -2.55, end: -0.58 },
      { type: "arc", weight: 0.42, cx: centerX, cy: roofApex - unit * 0.02, r: unit * 0.25, start: -2.55, end: -0.58 },
      { type: "arc", weight: 0.34, cx: centerX, cy: roofApex - unit * 0.02, r: unit * 0.34, start: -2.55, end: -0.58 },
      { type: "circleFill", weight: 0.2, cx: centerX, cy: roofApex - unit * 0.02, r: unit * 0.026, step: 7 },
    ];
  }

  function buildTelemetryComponents(layout) {
    const centerX = layout.centerX;
    const centerY = layout.centerY;
    const unit = layout.unit;
    const cardW = unit * 0.17;
    const cardH = unit * 0.1;
    const hubR = unit * 0.08;
    const nodes = [
      [centerX - unit * 0.32, centerY - unit * 0.25],
      [centerX + unit * 0.32, centerY - unit * 0.25],
      [centerX - unit * 0.33, centerY + unit * 0.26],
      [centerX + unit * 0.33, centerY + unit * 0.26],
    ];

    return [
      { type: "circleFill", weight: 0.58, cx: centerX, cy: centerY, r: hubR, step: 9 },
      { type: "arc", weight: 0.34, cx: centerX, cy: centerY, r: unit * 0.18, start: -2.95, end: 0.18 },
      { type: "arc", weight: 0.34, cx: centerX, cy: centerY, r: unit * 0.3, start: -2.95, end: 0.18 },
      { type: "arc", weight: 0.34, cx: centerX, cy: centerY, r: unit * 0.42, start: -2.95, end: 0.18 },
      ...nodes.map(([x, y]) => ({ type: "line", weight: 0.22, x1: centerX, y1: centerY, x2: x, y2: y })),
      ...nodes.map(([x, y]) => ({ type: "rectFill", weight: 0.36, x: x - cardW / 2, y: y - cardH / 2, w: cardW, h: cardH, step: 10 })),
      { type: "line", weight: 0.16, x1: centerX - unit * 0.2, y1: centerY + unit * 0.42, x2: centerX - unit * 0.08, y2: centerY + unit * 0.36 },
      { type: "line", weight: 0.16, x1: centerX - unit * 0.08, y1: centerY + unit * 0.36, x2: centerX + unit * 0.06, y2: centerY + unit * 0.44 },
      { type: "line", weight: 0.16, x1: centerX + unit * 0.06, y1: centerY + unit * 0.44, x2: centerX + unit * 0.22, y2: centerY + unit * 0.31 },
    ];
  }

  function buildControlLoopComponents(layout) {
    const centerX = layout.centerX;
    const centerY = layout.centerY;
    const unit = layout.unit;
    const devices = [
      { x: centerX - unit * 0.3, y: centerY - unit * 0.18, r: unit * 0.055 },
      { x: centerX + unit * 0.34, y: centerY - unit * 0.08, r: unit * 0.055 },
      { x: centerX - unit * 0.08, y: centerY + unit * 0.33, r: unit * 0.055 },
    ];

    return [
      { type: "rectFill", weight: 0.56, x: centerX - unit * 0.12, y: centerY - unit * 0.1, w: unit * 0.24, h: unit * 0.2, step: 10 },
      { type: "circleFill", weight: 0.22, cx: centerX, cy: centerY, r: unit * 0.04, step: 7 },
      { type: "arc", weight: 0.7, cx: centerX, cy: centerY, r: unit * 0.41, start: -2.2, end: 1.05 },
      { type: "arc", weight: 0.44, cx: centerX, cy: centerY, r: unit * 0.31, start: 0.85, end: 4.45 },
      ...devices.map((device) => ({ type: "line", weight: 0.22, x1: centerX, y1: centerY, x2: device.x, y2: device.y })),
      ...devices.map((device) => ({ type: "circleFill", weight: 0.28, cx: device.x, cy: device.y, r: device.r, step: 8 })),
      { type: "line", weight: 0.16, x1: centerX + unit * 0.22, y1: centerY + unit * 0.26, x2: centerX + unit * 0.36, y2: centerY + unit * 0.26 },
      { type: "circleFill", weight: 0.12, cx: centerX + unit * 0.4, cy: centerY + unit * 0.26, r: unit * 0.025, step: 6 },
    ];
  }

  function buildDashboardComponents(layout) {
    const centerX = layout.centerX;
    const centerY = layout.centerY;
    const unit = layout.unit;
    const left = centerX - unit * 0.34;
    const top = centerY - unit * 0.27;
    const width = unit * 0.68;
    const height = unit * 0.46;

    return [
      { type: "line", weight: 0.44, x1: left, y1: top, x2: left + width, y2: top },
      { type: "line", weight: 0.44, x1: left + width, y1: top, x2: left + width, y2: top + height },
      { type: "line", weight: 0.44, x1: left + width, y1: top + height, x2: left, y2: top + height },
      { type: "line", weight: 0.44, x1: left, y1: top + height, x2: left, y2: top },
      { type: "rectFill", weight: 0.2, x: left + unit * 0.06, y: top + unit * 0.07, w: unit * 0.13, h: unit * 0.1, step: 9 },
      { type: "rectFill", weight: 0.2, x: left + unit * 0.25, y: top + unit * 0.07, w: unit * 0.13, h: unit * 0.1, step: 9 },
      { type: "rectFill", weight: 0.2, x: left + unit * 0.44, y: top + unit * 0.07, w: unit * 0.13, h: unit * 0.1, step: 9 },
      { type: "line", weight: 0.22, x1: left + unit * 0.08, y1: top + unit * 0.36, x2: left + unit * 0.2, y2: top + unit * 0.32 },
      { type: "line", weight: 0.22, x1: left + unit * 0.2, y1: top + unit * 0.32, x2: left + unit * 0.34, y2: top + unit * 0.38 },
      { type: "line", weight: 0.22, x1: left + unit * 0.34, y1: top + unit * 0.38, x2: left + unit * 0.48, y2: top + unit * 0.24 },
      { type: "line", weight: 0.22, x1: left + unit * 0.48, y1: top + unit * 0.24, x2: left + unit * 0.62, y2: top + unit * 0.29 },
      { type: "line", weight: 0.28, x1: centerX - unit * 0.09, y1: top + height, x2: centerX + unit * 0.09, y2: top + height + unit * 0.14 },
      { type: "line", weight: 0.28, x1: centerX + unit * 0.09, y1: top + height + unit * 0.14, x2: centerX - unit * 0.09, y2: top + height + unit * 0.14 },
    ];
  }

  function buildLegacyLogoComponents(layout) {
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

  function buildMotifComponents(layout, motifName) {
    if (motifName === "telemetry") {
      return buildTelemetryComponents(layout);
    }
    if (motifName === "legacyLogo") {
      return buildLegacyLogoComponents(layout);
    }
    if (motifName === "controlLoop") {
      return buildControlLoopComponents(layout);
    }
    if (motifName === "dashboard") {
      return buildDashboardComponents(layout);
    }
    return buildSmartHomeComponents(layout);
  }

  function sampleComponent(component, local) {
    if (component.type === "rectFill") {
      return sampleRectFill(component, local);
    }
    if (component.type === "circleFill") {
      return sampleCircleFill(component, local);
    }
    if (component.type === "arc") {
      return sampleArc(component, local);
    }
    return sampleLine(component, local);
  }

  function pointOnShape(progress) {
    const layouts = getSideLayouts();
    const layoutIndex = progress < 0.45 ? 0 : 1;
    const layout = layouts[layoutIndex];
    const localProgress = layoutIndex === 0 ? progress / 0.45 : (progress - 0.45) / 0.55;
    const motifName = IOT_PARTICLE_MOTIFS[(state.motifIndex + layoutIndex) % IOT_PARTICLE_MOTIFS.length];
    if (motifName === "legacyLogo") {
      const logoPoint = pointFromLogoMask(localProgress, layout);
      if (logoPoint) {
        return logoPoint;
      }
    }
    const components = buildMotifComponents(layout, motifName);
    const totalWeight = components.reduce((sum, component) => sum + component.weight, 0);
    let cursor = Math.max(0, Math.min(0.9999, localProgress)) * totalWeight;

    for (const component of components) {
      if (cursor <= component.weight) {
        const local = component.weight <= 0 ? 0 : cursor / component.weight;
        return sampleComponent(component, local);
      }
      cursor -= component.weight;
    }

    const fallback = components[components.length - 1];
    return sampleComponent(fallback, 1);
  }

  function assignTargets(immediate = false) {
    for (let i = 0; i < particles.length; i += 1) {
      const progress = i / particles.length;
      const point = pointOnShape(progress);
      const particle = particles[i];
      const dx = point.x - particle.x;
      const dy = point.y - particle.y;
      particle.targetX = point.x;
      particle.targetY = point.y;
      particle.originX = point.x;
      particle.originY = point.y;
      if (immediate) {
        particle.x = point.x;
        particle.y = point.y;
        particle.vx = 0;
        particle.vy = 0;
      } else {
        const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const phase = (i / Math.max(1, particles.length)) * Math.PI * 2 + state.motifIndex * 0.8;
        const swirl = Math.min(distance, 180) * 0.0048;
        particle.vx += dx * 0.012 - (dy / distance) * swirl + Math.cos(phase) * 0.32;
        particle.vy += dy * 0.012 + (dx / distance) * swirl + Math.sin(phase) * 0.32;
      }
    }
  }

  function seedParticles() {
    particles.length = 0;
    const particleCount = Math.min(CONFIG.maxParticles, window.innerWidth < 768 ? 300 : 700);
    for (let i = 0; i < particleCount; i += 1) {
      particles.push({
        x: Math.random() * state.width,
        y: Math.random() * state.height,
        vx: 0,
        vy: 0,
        targetX: 0,
        targetY: 0,
        originX: 0,
        originY: 0,
        radius: CONFIG.dotRadius * (0.78 + Math.random() * 0.42),
        alpha: 0.42 + Math.random() * 0.42,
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
    if (!state.lastShapeSwitchAt) {
      state.lastShapeSwitchAt = now;
    }
    if (now - state.lastShapeSwitchAt > CONFIG.shapeInterval) {
      state.lastShapeSwitchAt = now;
      state.motifIndex = (state.motifIndex + 1) % IOT_PARTICLE_MOTIFS.length;
      canvas.dataset.motifIndex = String(state.motifIndex);
      canvas.dataset.motifName = IOT_PARTICLE_MOTIFS[state.motifIndex] || "";
      assignTargets(false);
    }

    while (pointerTrail.length && now - pointerTrail[pointerTrail.length - 1].time > CONFIG.trailLifetime) {
      pointerTrail.pop();
    }

    for (const particle of particles) {
      const targetX = particle.originX ?? particle.targetX;
      const targetY = particle.originY ?? particle.targetY;
      const targetForceX = (targetX - particle.x) * CONFIG.returnSpeed;
      const targetForceY = (targetY - particle.y) * CONFIG.returnSpeed;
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
      gradient.addColorStop(0, `rgba(92, 70, 54, ${particle.alpha * 0.32})`);
      gradient.addColorStop(0.55, `rgba(92, 70, 54, ${particle.alpha * 0.12})`);
      gradient.addColorStop(1, "rgba(92, 70, 54, 0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "rgba(92, 70, 54, 0.43)";
    for (const particle of particles) {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      ctx.fill();
    }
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
  canvas.dataset.motifIndex = String(state.motifIndex);
  canvas.dataset.motifName = IOT_PARTICLE_MOTIFS[state.motifIndex] || "";
  loadLogoMask().then((points) => {
    state.logoPoints = points;
    state.logoMaskReady = points.length > 0;
    canvas.dataset.logoMaskReady = state.logoMaskReady ? "true" : "fallback";
    canvas.dataset.logoMaskPoints = String(points.length);
    if (state.logoMaskReady) {
      assignTargets(false);
    }
  });
  state.animationId = window.requestAnimationFrame(frame);
}

function createPagerPage(id, title, eyebrow, panels, extraClass = "") {
  const page = document.createElement("section");
  page.id = id;
  page.className = `pager-section pager-generated-section ${extraClass}`.trim();
  page.dataset.pagerTitle = title;
  page.dataset.pagerEyebrow = eyebrow;

  const inner = document.createElement("div");
  inner.className = "pager-section-inner shell";

  const head = document.createElement("div");
  head.className = "pager-section-head";
  head.innerHTML = `
    <span>${eyebrow}</span>
    <h2>${title}</h2>
  `;
  inner.appendChild(head);

  const grid = document.createElement("div");
  grid.className = "main-grid pager-section-grid";
  panels.filter(Boolean).forEach((panel) => grid.appendChild(panel));
  inner.appendChild(grid);
  page.appendChild(inner);
  return page;
}

function normalizePagerSection(section, title, extraClass = "") {
  section.classList.add("pager-section");
  if (extraClass) {
    section.classList.add(extraClass);
  }
  section.dataset.pagerTitle = title;
  return section;
}

function getHashValue() {
  return decodeURIComponent(window.location.hash.replace(/^#/, ""));
}

function parseHeroRecursiveShape(rows) {
  const columns = Math.max(...rows.map((row) => row.length));
  const rowCenter = (rows.length - 1) / 2;
  const columnCenter = (columns - 1) / 2;
  const points = [];

  rows.forEach((row, rowIndex) => {
    row.padEnd(columns, ".").split("").forEach((cell, columnIndex) => {
      if (cell === ".") {
        return;
      }
      points.push({
        x: columnIndex - columnCenter,
        y: rowIndex - rowCenter,
      });
    });
  });

  points.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  return points;
}

function seededUnit(index, salt = 0) {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function easeInOutCubic(value) {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function getHeroRecursivePoint(points, index, fallbackPoints) {
  if (points[index]) {
    return {
      x: points[index].x,
      y: points[index].y,
      visible: 1,
    };
  }

  const base = fallbackPoints[index % fallbackPoints.length] || { x: 0, y: 0 };
  const angle = seededUnit(index, 1) * Math.PI * 2;
  const radius = 2.4 + seededUnit(index, 2) * 5.2;
  return {
    x: base.x + Math.cos(angle) * radius,
    y: base.y + Math.sin(angle) * radius,
    visible: 0,
  };
}

function createHeroRecursiveShapes() {
  return HERO_RECURSIVE_SHAPES.map(parseHeroRecursiveShape);
}

function getHeroRecursiveSegment(progress, shapeCount) {
  const segments = [
    [1, 0, 0, 0.24],
    [0, 2, 0.24, 0.48],
    [2, 3, 0.48, 0.68],
    [3, 0, 0.68, 0.82],
    [0, 1, 0.82, 1],
  ];
  const segment = segments.find((item) => progress >= item[2] && progress <= item[3]) || segments[0];
  const span = Math.max(segment[3] - segment[2], 0.001);
  return {
    from: segment[0] % shapeCount,
    to: segment[1] % shapeCount,
    local: easeInOutCubic((progress - segment[2]) / span),
  };
}

function renderHeroRecursiveStatic(root, shapes, tiles, unit) {
  const finalPoints = shapes[0];
  root.classList.add("is-static");
  tiles.forEach((tile, index) => {
    const point = finalPoints[index];
    if (!point) {
      tile.style.opacity = "0";
      return;
    }
    tile.style.opacity = "0.92";
    tile.style.transform = `translate3d(${point.x * unit}px, ${point.y * unit}px, 0) scale(1)`;
  });
}

function initHeroRecursiveAnimation() {
  const root = qs("hero-recursive-animation");
  if (!root || root.dataset.ready) {
    return;
  }
  root.dataset.ready = "true";

  const tileLayer = root.querySelector(".recursive-hero-tiles");
  const sparkLayer = root.querySelector(".recursive-hero-sparks");
  if (!tileLayer || !sparkLayer) {
    return;
  }

  const shapes = createHeroRecursiveShapes();
  const maxTiles = Math.max(...shapes.map((shape) => shape.length));
  const tiles = Array.from({ length: maxTiles }, (_, index) => {
    const tile = document.createElement("span");
    tile.className = "recursive-hero-tile";
    tile.style.setProperty("--tile-delay", `${Math.min(index * 14, 680)}ms`);
    tileLayer.appendChild(tile);
    return tile;
  });

  const sparks = HERO_RECURSIVE_SPARK_POINTS.map((point, index) => {
    const spark = document.createElement("span");
    spark.className = "recursive-hero-spark";
    spark.style.animationDelay = `${index * 0.31}s`;
    sparkLayer.appendChild(spark);
    return { element: spark, point };
  });

  let unit = 24;
  let animationFrame = 0;
  let startedAt = performance.now();
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  function measure() {
    const width = root.clientWidth || 620;
    const height = root.clientHeight || 520;
    unit = Math.min(width / 25, height / 19, 34);
    root.style.setProperty("--recursive-unit", `${unit}px`);
    sparks.forEach(({ element, point }) => {
      element.style.transform = `translate3d(${point[0] * unit}px, ${point[1] * unit}px, 0)`;
    });
  }

  function draw(now) {
    const progress = ((now - startedAt) % HERO_RECURSIVE_DURATION_MS) / HERO_RECURSIVE_DURATION_MS;
    const segment = getHeroRecursiveSegment(progress, shapes.length);
    const fromPoints = shapes[segment.from];
    const toPoints = shapes[segment.to];
    const fallback = toPoints.length >= fromPoints.length ? toPoints : fromPoints;

    tiles.forEach((tile, index) => {
      const from = getHeroRecursivePoint(fromPoints, index, fallback);
      const to = getHeroRecursivePoint(toPoints, index, fallback);
      const x = lerp(from.x, to.x, segment.local) * unit;
      const y = lerp(from.y, to.y, segment.local) * unit;
      const presence = lerp(from.visible, to.visible, segment.local);
      const float = Math.sin(now / 760 + index * 0.19) * 0.045;
      const pulse = 0.94 + Math.sin(now / 1160 + index * 0.13) * 0.06;
      const scale = Math.max(0.35, pulse * (0.72 + presence * 0.28) + float);
      const opacity = clamp(0.08 + presence * 0.84 + Math.sin(now / 1380 + index) * 0.035, 0.05, 0.96);

      tile.style.opacity = opacity.toFixed(3);
      tile.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
    });

    animationFrame = window.requestAnimationFrame(draw);
  }

  measure();
  window.addEventListener("resize", measure, { passive: true });

  if (reducedMotion) {
    renderHeroRecursiveStatic(root, shapes, tiles, unit);
    return;
  }

  window.setTimeout(() => {
    root.classList.add("is-running");
    startedAt = performance.now();
    animationFrame = window.requestAnimationFrame(draw);
  }, 120);

  root.addEventListener("wumike:stop", () => {
    if (animationFrame) {
      window.cancelAnimationFrame(animationFrame);
    }
  }, { once: true });
}

function buildPagerLayout() {
  const cover = qs("cover");
  const product = qs("product");
  const architecture = qs("architecture");
  const dashboard = qs("dashboard");
  if (!cover || !product || !architecture || !dashboard || qs("section-pager")) {
    return null;
  }

  const mainGrid = dashboard.querySelector(".main-grid");
  const sensorPanel = qs("value-temperature")?.closest(".panel");
  const summaryPanel = qs("comfort-score")?.closest(".panel");
  const roomPanel = qs("room-preview-section");
  const chartPanel = qs("history-trends-panel");
  const endpointPanel = document.querySelector(".endpoint-list")?.closest(".panel");
  const devicePanel = qs("device-grid")?.closest(".panel");
  const commandPanel = qs("command-feed")?.closest(".panel");
  const demoPanel = qs("mqtt-demo-section");
  const infoPanel = document.querySelector(".info-panel");
  const reportPage = qs("technical-report");

  if (!mainGrid || !sensorPanel || !summaryPanel || !roomPanel || !chartPanel || !devicePanel || !reportPage) {
    return null;
  }

  const pager = document.createElement("div");
  pager.id = "section-pager";
  pager.className = "section-pager";
  pager.setAttribute("aria-label", "全屏分屏浏览");

  const track = document.createElement("div");
  track.className = "section-pager-track";
  pager.appendChild(track);
  cover.parentNode.insertBefore(pager, cover);

  normalizePagerSection(cover, "概览", "pager-cover");
  normalizePagerSection(product, "项目亮点", "pager-info-page");
  normalizePagerSection(architecture, "系统架构", "pager-info-page");
  normalizePagerSection(dashboard, "实时仪表盘", "pager-dashboard-page");
  normalizePagerSection(reportPage, "课程报告", "pager-report-page");

  mainGrid.append(sensorPanel, summaryPanel);
  roomPanel.classList.add("room-twin-panel");
  devicePanel.classList.add("room-control-panel");
  if (commandPanel) {
    commandPanel.classList.add("room-command-panel");
  }
  chartPanel.classList.add("telemetry-trends-panel");
  if (endpointPanel) {
    endpointPanel.classList.add("telemetry-endpoint-panel");
  }

  const roomPage = createPagerPage(
    "room",
    "房间数字孪生与硬件开关",
    "ROOM DIGITAL TWIN + CONTROL",
    [roomPanel, devicePanel, commandPanel],
    "pager-room-page"
  );
  const telemetryPage = createPagerPage("telemetry", "实时趋势与接口", "TELEMETRY WINDOW", [chartPanel, endpointPanel], "pager-telemetry-page");
  const demoPage = createPagerPage("demo", "演示与项目说明", "LIVE DEMO", [demoPanel, infoPanel], "pager-demo-page");

  [
    cover,
    product,
    architecture,
    dashboard,
    roomPage,
    telemetryPage,
    demoPage,
    reportPage,
  ].forEach((section) => track.appendChild(section));

  const links = document.querySelector(".showcase-links");
  if (links) {
    links.innerHTML = [
      ["#cover", "概览"],
      ["#product", "亮点"],
      ["#architecture", "架构"],
      ["#dashboard", "仪表盘"],
      ["#room", "房间/设备"],
      ["#telemetry", "趋势"],
      ["#demo", "演示"],
      ["#technical-report", "报告"],
    ].map(([href, label]) => `<a href="${href}">${label}</a>`).join("");
  }

  return {
    pager,
    track,
    sections: Array.from(track.children),
  };
}

function createPagerControls(pagerState) {
  const sideNav = document.createElement("nav");
  sideNav.id = "section-pager-nav";
  sideNav.className = "section-pager-nav";
  sideNav.setAttribute("aria-label", "分屏模块导航");
  sideNav.innerHTML = pagerState.sections.map((section, index) => `
    <button type="button" data-section-index="${index}">
      <span>${String(index + 1).padStart(2, "0")}</span>
      <strong>${section.dataset.pagerTitle || section.id}</strong>
    </button>
  `).join("");

  const counter = document.createElement("div");
  counter.id = "section-pager-counter";
  counter.className = "section-pager-counter";
  counter.innerHTML = `
    <span id="section-current">01</span>
    <i></i>
    <span>${String(pagerState.sections.length).padStart(2, "0")}</span>
  `;

  const cue = document.createElement("div");
  cue.id = "section-scroll-cue";
  cue.className = "section-scroll-cue";
  cue.innerHTML = `
    <span>SCROLL</span>
    <i></i>
  `;

  document.body.append(sideNav, counter, cue);
  sideNav.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      goToSection(Number(button.dataset.sectionIndex), { source: "nav" });
    });
  });
}

function escapeSelectorId(value) {
  if (window.CSS && typeof window.CSS.escape === "function") {
    return window.CSS.escape(value);
  }
  return String(value).replace(/([ #.;?%&,.+*~':"!^$[\]()=>|/@])/g, "\\$1");
}

function findSectionIndexFromHash(hashValue, sections) {
  if (!hashValue) {
    return 0;
  }
  const aliases = {
    world: "cover",
    overview: "cover",
    home: "cover",
    evolution: "cover",
    recursive: "cover",
    "room-preview-section": "room",
    devices: "room",
    "device-control": "room",
    "mqtt-demo-section": "demo",
    report: "technical-report",
  };
  const normalized = aliases[hashValue] || hashValue;
  const direct = sections.findIndex((section) => section.id === normalized);
  if (direct >= 0) {
    return direct;
  }
  return sections.findIndex((section) => Boolean(section.querySelector(`#${escapeSelectorId(normalized)}`)));
}

function updatePagerVisualState(pagerState) {
  const index = pagerState.activeIndex;
  pagerState.track.style.setProperty("--pager-offset", `calc(${index} * -100dvh)`);
  pagerState.pager.dataset.activeIndex = String(index);

  pagerState.sections.forEach((section, sectionIndex) => {
    section.classList.toggle("is-active", sectionIndex === index);
    section.classList.toggle("is-previous", sectionIndex < index);
    section.classList.toggle("is-next", sectionIndex > index);
  });

  document.querySelectorAll(".showcase-links a").forEach((link) => {
    const targetIndex = findSectionIndexFromHash(link.hash.replace(/^#/, ""), pagerState.sections);
    link.classList.toggle("active", targetIndex === index);
  });

  document.querySelectorAll(".section-pager-nav button").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.sectionIndex) === index);
  });

  const current = qs("section-current");
  if (current) {
    current.textContent = String(index + 1).padStart(2, "0");
  }

  const activeSection = pagerState.sections[index];
  if (activeSection) {
    document.body.dataset.activeSection = activeSection.id;
  }
}

function setSectionHash(section, replace = true) {
  const nextHash = `#${section.id}`;
  if (window.location.hash === nextHash) {
    return;
  }
  const method = replace ? "replaceState" : "pushState";
  window.history[method](null, "", nextHash);
}

function goToSection(index, options = {}) {
  const pagerState = uiState.pager;
  if (!pagerState) {
    return;
  }
  const nextIndex = clamp(index, 0, pagerState.sections.length - 1);
  if (nextIndex === pagerState.activeIndex) {
    return;
  }

  pagerState.activeIndex = nextIndex;
  pagerState.lastSwitchAt = performance.now();
  updatePagerVisualState(pagerState);

  const activeSection = pagerState.sections[nextIndex];
  if (activeSection) {
    window.scrollTo(0, 0);
    activeSection.focus({ preventScroll: true });
    setSectionHash(activeSection, options.replace !== false);
  }
}

function findScrollableAncestor(target, activeSection) {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const canScroll = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 2;
    if (canScroll) {
      return node;
    }
    if (node === activeSection) {
      break;
    }
    node = node.parentElement;
  }
  return null;
}

function shouldLetInnerScroll(event, deltaY) {
  const pagerState = uiState.pager;
  if (!pagerState) {
    return false;
  }
  const activeSection = pagerState.sections[pagerState.activeIndex];
  const scrollable = findScrollableAncestor(event.target, activeSection);
  if (!scrollable) {
    return false;
  }

  const maxScroll = scrollable.scrollHeight - scrollable.clientHeight;
  if (deltaY > 0 && scrollable.scrollTop < maxScroll - 2) {
    return true;
  }
  if (deltaY < 0 && scrollable.scrollTop > 2) {
    return true;
  }
  return false;
}

function canSwitchSection() {
  const pagerState = uiState.pager;
  return pagerState && performance.now() - pagerState.lastSwitchAt > SECTION_LOCK_MS;
}

function handleSectionWheel(event) {
  const pagerState = uiState.pager;
  if (!pagerState || event.ctrlKey || event.metaKey || Math.abs(event.deltaY) < SECTION_WHEEL_THRESHOLD) {
    return;
  }
  if (shouldLetInnerScroll(event, event.deltaY)) {
    return;
  }
  event.preventDefault();
  if (!canSwitchSection()) {
    return;
  }
  goToSection(pagerState.activeIndex + (event.deltaY > 0 ? 1 : -1), { source: "wheel" });
}

function handleSectionKeydown(event) {
  const pagerState = uiState.pager;
  if (!pagerState) {
    return;
  }
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) {
    return;
  }

  const keyMap = {
    ArrowDown: 1,
    ArrowRight: 1,
    PageDown: 1,
    " ": 1,
    ArrowUp: -1,
    ArrowLeft: -1,
    PageUp: -1,
  };

  if (event.key === "Home") {
    event.preventDefault();
    goToSection(0, { source: "keyboard" });
    return;
  }
  if (event.key === "End") {
    event.preventDefault();
    goToSection(pagerState.sections.length - 1, { source: "keyboard" });
    return;
  }
  if (keyMap[event.key]) {
    event.preventDefault();
    if (canSwitchSection()) {
      goToSection(pagerState.activeIndex + keyMap[event.key], { source: "keyboard" });
    }
  }
}

function handlePagerAnchorClick(event) {
  const link = event.target.closest?.("a[href^='#']");
  const pagerState = uiState.pager;
  if (!link || !pagerState) {
    return;
  }
  const targetIndex = findSectionIndexFromHash(link.hash.replace(/^#/, ""), pagerState.sections);
  if (targetIndex < 0) {
    return;
  }
  event.preventDefault();
  goToSection(targetIndex, { source: "anchor", replace: false });
}

function bindPagerTouch(pagerState) {
  let touchStartY = 0;
  let touchStartTarget = null;

  window.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    touchStartY = touch.clientY;
    touchStartTarget = event.target;
  }, { passive: true });

  window.addEventListener("touchend", (event) => {
    if (!touchStartY || !touchStartTarget || !pagerState) {
      return;
    }
    const touch = event.changedTouches[0];
    if (!touch) {
      return;
    }
    const deltaY = touchStartY - touch.clientY;
    if (Math.abs(deltaY) < SECTION_TOUCH_THRESHOLD) {
      return;
    }
    const syntheticEvent = { target: touchStartTarget };
    if (shouldLetInnerScroll(syntheticEvent, deltaY)) {
      return;
    }
    if (canSwitchSection()) {
      goToSection(pagerState.activeIndex + (deltaY > 0 ? 1 : -1), { source: "touch" });
    }
    touchStartY = 0;
    touchStartTarget = null;
  }, { passive: true });
}

function initSectionPager() {
  const layout = buildPagerLayout();
  if (!layout) {
    return;
  }

  const pagerState = {
    ...layout,
    activeIndex: 0,
    lastSwitchAt: 0,
  };
  uiState.pager = pagerState;
  document.documentElement.classList.add("fullpage-ready");
  document.body.classList.add("fullpage-ready");

  pagerState.sections.forEach((section) => {
    section.tabIndex = -1;
  });
  createPagerControls(pagerState);

  const initialIndex = findSectionIndexFromHash(getHashValue(), pagerState.sections);
  pagerState.activeIndex = initialIndex >= 0 ? initialIndex : 0;
  pagerState.track.classList.add("is-initializing");
  resetDocumentScroll();
  updatePagerVisualState(pagerState);
  setSectionHash(pagerState.sections[pagerState.activeIndex]);
  window.requestAnimationFrame(() => {
    resetDocumentScroll();
    pagerState.track.classList.remove("is-initializing");
  });
  window.setTimeout(resetDocumentScroll, 120);

  window.addEventListener("wheel", handleSectionWheel, { passive: false });
  window.addEventListener("keydown", handleSectionKeydown);
  window.addEventListener("resize", () => updatePagerVisualState(pagerState));
  window.addEventListener("hashchange", () => {
    const nextIndex = findSectionIndexFromHash(getHashValue(), pagerState.sections);
    if (nextIndex >= 0) {
      goToSection(nextIndex, { source: "hash" });
    }
  });
  document.addEventListener("click", handlePagerAnchorClick);
  bindPagerTouch(pagerState);
}

function resetDocumentScroll() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function initLandingShowcase() {
  const wave = document.getElementById("landing-wave-bars");
  if (wave && !wave.dataset.ready) {
    wave.dataset.ready = "true";
    const totalBars = 44;
    for (let index = 0; index < totalBars; index += 1) {
      const bar = document.createElement("span");
      const centerDistance = Math.abs(index - totalBars / 2) / (totalBars / 2);
      const height = 22 + (1 - centerDistance) * 118 + Math.random() * 24;
      bar.style.setProperty("--wave-height", `${Math.round(height)}px`);
      bar.style.animationDelay = `${index * 0.035}s`;
      bar.style.animationDuration = `${0.82 + Math.random() * 0.46}s`;
      wave.appendChild(bar);
    }
  }

  const counted = new WeakSet();
  function animateCount(element) {
    if (counted.has(element)) {
      return;
    }
    counted.add(element);
    const target = Number(element.dataset.countTarget || "0");
    const startedAt = performance.now();
    const duration = 1350;

    function step(now) {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      element.textContent = String(Math.round(target * eased));
      if (progress < 1) {
        window.requestAnimationFrame(step);
      } else {
        element.textContent = String(target);
      }
    }

    window.requestAnimationFrame(step);
  }

  const revealItems = document.querySelectorAll(".showcase-reveal");
  if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        entry.target.classList.add("in");
        entry.target.querySelectorAll(".count-up").forEach(animateCount);
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.18 });
    revealItems.forEach((item) => revealObserver.observe(item));
  } else {
    revealItems.forEach((item) => {
      item.classList.add("in");
      item.querySelectorAll(".count-up").forEach(animateCount);
    });
  }

  const coverStats = document.querySelector(".cover-stats");
  if (coverStats) {
    window.setTimeout(() => {
      coverStats.classList.add("in");
      coverStats.querySelectorAll(".count-up").forEach(animateCount);
    }, 480);
  }

  const navLinks = Array.from(document.querySelectorAll(".showcase-links a"));
  const sections = navLinks
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);
  if ("IntersectionObserver" in window && navLinks.length && sections.length) {
    const navObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }
        const targetHash = `#${entry.target.id}`;
        navLinks.forEach((link) => {
          link.classList.toggle("active", link.getAttribute("href") === targetHash);
        });
      });
    }, { threshold: 0.32 });
    sections.forEach((section) => navObserver.observe(section));
  }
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
  initSectionPager();
  initLandingShowcase();
  initHeroRecursiveAnimation();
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
