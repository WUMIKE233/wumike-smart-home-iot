(function () {
  "use strict";

  /**
   * Desktop Pet rewritten for Ameath.
   *
   * Expected project structure:
   * index.html
   * assets/
   *   pet.js
   *   pet/
   *     pet.json
   *     spritesheet.webp
   *
   * The json only describes the pet and the sprite file name. Frame data is inferred
   * from the provided 1536 x 1872 spritesheet: 8 columns x 9 rows = 192 x 208 per frame.
   */

  var DEFAULT_PET_JSON = {
    id: "ameath",
    displayName: "爱弥斯 / Ameath",
    description: "A compact chibi Codex pet inspired by Ameath.",
    spritesheetPath: "spritesheet.webp",
    kind: "person",
    source: "codex-pets.net",
    sourceId: "ameath"
  };

  var CONFIG = {
    cols: 8,
    rows: 9,
    scale: 0.82,
    frameMs: 140,
    storageKey: "wumike-desktop-pet-position",
    zIndex: 9999
  };

  function range(row, startCol, endCol) {
    var frames = [];
    for (var col = startCol; col <= endCol; col += 1) {
      frames.push({ row: row, col: col });
    }
    return frames;
  }

  var ANIMATIONS = {
    // 精灵图实际是 8 列 x 9 行。只播放有内容的格子，避免闪空帧。
    idle: range(0, 0, 5),
    walkRight: range(1, 0, 7),
    walkLeft: range(2, 0, 7),
    happy: range(3, 0, 3),
    blink: range(5, 0, 7),
    sit: range(7, 0, 5),
    magic: range(8, 0, 5)
  };

  var state = {
    petData: DEFAULT_PET_JSON,
    jsonUrl: null,
    spriteUrl: "",
    naturalWidth: 1536,
    naturalHeight: 1872,
    frameWidth: 128,
    frameHeight: 144,
    rootEl: null,
    spriteEl: null,
    timer: null,
    temporaryAnimationTimer: null,
    animation: "idle",
    frameIndex: 0,
    dragging: false,
    movedDuringPointer: false,
    activePointerId: null,
    dragOffsetX: 0,
    dragOffsetY: 0,
    lastPointerX: 0,
    reducedMotion: false
  };

  function getScriptBaseUrl() {
    var scripts = document.getElementsByTagName("script");
    var current = document.currentScript || scripts[scripts.length - 1];
    return new URL(".", current && current.src ? current.src : window.location.href);
  }

  var SCRIPT_BASE_URL = getScriptBaseUrl();

  function uniqueUrls(urls) {
    var seen = Object.create(null);
    return urls.filter(function (url) {
      var key = String(url);
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function jsonCandidateUrls() {
    return uniqueUrls([
      new URL("pet/pet.json", SCRIPT_BASE_URL),    // 推荐：assets/pet/pet.json
      new URL("pet.json", SCRIPT_BASE_URL),        // 兼容：assets/pet.json
      new URL("../pet.json", SCRIPT_BASE_URL),     // 兼容：项目根目录 pet.json
      new URL("pet.json", document.baseURI)        // 兼容：当前页面同目录 pet.json
    ]);
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-cache" }).then(function (response) {
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      return response.json();
    });
  }

  function loadPetJson() {
    var urls = jsonCandidateUrls();
    var index = 0;

    function tryNext() {
      if (index >= urls.length) {
        state.petData = DEFAULT_PET_JSON;
        state.jsonUrl = new URL("pet/pet.json", SCRIPT_BASE_URL);
        return Promise.resolve(state.petData);
      }

      var url = urls[index];
      index += 1;
      return fetchJson(url)
        .then(function (data) {
          state.petData = Object.assign({}, DEFAULT_PET_JSON, data || {});
          state.jsonUrl = url;
          return state.petData;
        })
        .catch(tryNext);
    }

    return tryNext();
  }

  function spriteCandidateUrls() {
    var filename = state.petData && state.petData.spritesheetPath
      ? state.petData.spritesheetPath
      : DEFAULT_PET_JSON.spritesheetPath;

    var jsonBase = state.jsonUrl ? new URL(".", state.jsonUrl) : new URL("pet/", SCRIPT_BASE_URL);

    return uniqueUrls([
      new URL(filename, jsonBase),                  // 按 JSON 文件所在目录解析
      new URL("pet/" + filename, SCRIPT_BASE_URL), // 推荐：assets/pet/spritesheet.webp
      new URL(filename, SCRIPT_BASE_URL),           // 兼容：assets/spritesheet.webp
      new URL(filename, document.baseURI)           // 兼容：页面同目录 spritesheet.webp
    ]);
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("image load failed: " + url)); };
      img.src = url;
    });
  }

  function loadSprite() {
    var urls = spriteCandidateUrls();
    var index = 0;

    function tryNext() {
      if (index >= urls.length) {
        throw new Error("无法加载桌宠精灵图，请检查 spritesheet.webp 路径");
      }

      var url = urls[index];
      index += 1;
      return loadImage(url)
        .then(function (img) {
          state.spriteUrl = String(url);
          state.naturalWidth = img.naturalWidth;
          state.naturalHeight = img.naturalHeight;
          state.frameWidth = Math.floor(img.naturalWidth / CONFIG.cols);
          state.frameHeight = Math.floor(img.naturalHeight / CONFIG.rows);
          return img;
        })
        .catch(tryNext);
    }

    return tryNext();
  }

  function injectStyle() {
    if (document.getElementById("desktop-pet-runtime-style")) return;

    var style = document.createElement("style");
    style.id = "desktop-pet-runtime-style";
    style.textContent = "\n" +
      "#desktop-pet.desktop-pet {\n" +
      "  --pet-frame-w: 192px;\n" +
      "  --pet-frame-h: 208px;\n" +
      "  --pet-scale: 0.82;\n" +
      "  position: fixed;\n" +
      "  left: 0;\n" +
      "  top: 0;\n" +
      "  width: calc(var(--pet-frame-w) * var(--pet-scale));\n" +
      "  height: calc(var(--pet-frame-h) * var(--pet-scale));\n" +
      "  z-index: 9999;\n" +
      "  cursor: grab;\n" +
      "  pointer-events: auto;\n" +
      "  user-select: none;\n" +
      "  -webkit-user-select: none;\n" +
      "  touch-action: none;\n" +
      "  background: transparent !important;\n" +
      "  transform: none !important;\n" +
      "  transition: filter 160ms ease;\n" +
      "  filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.46));\n" +
      "}\n" +
      "#desktop-pet.desktop-pet .desktop-pet-sprite {\n" +
      "  width: var(--pet-frame-w);\n" +
      "  height: var(--pet-frame-h);\n" +
      "  overflow: hidden;\n" +
      "  background-repeat: no-repeat;\n" +
      "  background-position: 0 0;\n" +
      "  image-rendering: pixelated;\n" +
      "  image-rendering: crisp-edges;\n" +
      "  transform: scale(var(--pet-scale));\n" +
      "  transform-origin: top left;\n" +
      "  will-change: background-position;\n" +
      "}\n" +
      "#desktop-pet.desktop-pet.is-dragging {\n" +
      "  cursor: grabbing;\n" +
      "  filter: drop-shadow(0 12px 30px rgba(0, 0, 0, 0.58)) brightness(1.06);\n" +
      "}\n" +
      "#desktop-pet.desktop-pet:hover {\n" +
      "  filter: drop-shadow(0 10px 24px rgba(0, 0, 0, 0.52)) brightness(1.04);\n" +
      "}\n";
    document.head.appendChild(style);
  }

  function setCssVariables() {
    state.rootEl.style.setProperty("--pet-frame-w", state.frameWidth + "px");
    state.rootEl.style.setProperty("--pet-frame-h", state.frameHeight + "px");
    state.rootEl.style.setProperty("--pet-scale", String(CONFIG.scale));
    state.rootEl.style.zIndex = String(CONFIG.zIndex);

    state.spriteEl.style.backgroundImage = "url(\"" + state.spriteUrl + "\")";
    state.spriteEl.style.backgroundSize = state.naturalWidth + "px " + state.naturalHeight + "px";
  }

  function createPetElement() {
    var old = document.getElementById("desktop-pet");
    if (old && old.parentNode) {
      old.parentNode.removeChild(old);
    }

    var root = document.createElement("div");
    root.id = "desktop-pet";
    root.className = "desktop-pet";
    root.title = state.petData.displayName || "桌宠";
    root.setAttribute("role", "img");
    root.setAttribute("aria-label", state.petData.displayName || "桌宠");

    var sprite = document.createElement("div");
    sprite.className = "desktop-pet-sprite";
    sprite.setAttribute("aria-hidden", "true");

    root.appendChild(sprite);
    document.body.appendChild(root);

    state.rootEl = root;
    state.spriteEl = sprite;
    setCssVariables();
  }

  function getScaledWidth() {
    return state.frameWidth * CONFIG.scale;
  }

  function getScaledHeight() {
    return state.frameHeight * CONFIG.scale;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function clampPosition(x, y) {
    var maxX = Math.max(0, window.innerWidth - getScaledWidth());
    var maxY = Math.max(0, window.innerHeight - getScaledHeight());
    return {
      x: clamp(x, 0, maxX),
      y: clamp(y, 0, maxY)
    };
  }

  function setPosition(x, y, save) {
    if (!state.rootEl) return;
    var point = clampPosition(x, y);
    state.rootEl.style.left = Math.round(point.x) + "px";
    state.rootEl.style.top = Math.round(point.y) + "px";

    if (save) {
      try {
        localStorage.setItem(CONFIG.storageKey, JSON.stringify(point));
      } catch (error) {
        // localStorage 可能被浏览器禁用，忽略即可。
      }
    }
  }

  function restorePosition() {
    var fallbackX = window.innerWidth - getScaledWidth() - 28;
    var fallbackY = window.innerHeight - getScaledHeight() - 28;

    try {
      var raw = localStorage.getItem(CONFIG.storageKey);
      if (raw) {
        var point = JSON.parse(raw);
        if (Number.isFinite(point.x) && Number.isFinite(point.y)) {
          setPosition(point.x, point.y, false);
          return;
        }
      }
    } catch (error) {
      // 使用默认位置。
    }

    setPosition(fallbackX, fallbackY, false);
  }

  function currentFrames() {
    return ANIMATIONS[state.animation] || ANIMATIONS.idle;
  }

  function normalizeFrame(frame) {
    if (!frame) return null;
    var row = Math.max(0, Math.min(CONFIG.rows - 1, frame.row));
    var col = Math.max(0, Math.min(CONFIG.cols - 1, frame.col));
    return { row: row, col: col };
  }

  function applyFrame(frame) {
    if (!state.spriteEl || !frame) return;
    var safeFrame = normalizeFrame(frame);
    if (!safeFrame) return;
    var x = -safeFrame.col * state.frameWidth;
    var y = -safeFrame.row * state.frameHeight;
    state.spriteEl.style.backgroundPosition = x + "px " + y + "px";
  }

  function setAnimation(name, reset) {
    if (!ANIMATIONS[name]) name = "idle";
    if (state.animation !== name || reset) {
      state.animation = name;
      state.frameIndex = 0;
      applyFrame(currentFrames()[0]);
    }
  }

  function tick() {
    if (state.reducedMotion && !state.dragging) return;
    var frames = currentFrames();
    if (!frames.length) return;
    state.frameIndex = (state.frameIndex + 1) % frames.length;
    applyFrame(frames[state.frameIndex]);
  }

  function startTimer() {
    stopTimer();
    state.timer = window.setInterval(tick, CONFIG.frameMs);
  }

  function stopTimer() {
    if (state.timer) {
      window.clearInterval(state.timer);
      state.timer = null;
    }
  }

  function onPointerDown(event) {
    if (!state.rootEl) return;
    event.preventDefault();

    state.dragging = true;
    state.movedDuringPointer = false;
    state.activePointerId = event.pointerId;
    state.rootEl.classList.add("is-dragging");

    var rect = state.rootEl.getBoundingClientRect();
    state.dragOffsetX = event.clientX - rect.left;
    state.dragOffsetY = event.clientY - rect.top;
    state.lastPointerX = event.clientX;

    try {
      state.rootEl.setPointerCapture(event.pointerId);
    } catch (error) {
      // 某些浏览器环境不支持，忽略即可。
    }
  }

  function onPointerMove(event) {
    if (!state.dragging || event.pointerId !== state.activePointerId) return;
    event.preventDefault();

    var deltaX = event.clientX - state.lastPointerX;
    if (Math.abs(deltaX) > 1) {
      setAnimation(deltaX > 0 ? "walkRight" : "walkLeft", false);
    }

    state.lastPointerX = event.clientX;
    state.movedDuringPointer = true;

    setPosition(event.clientX - state.dragOffsetX, event.clientY - state.dragOffsetY, false);
  }

  function onPointerUp(event) {
    if (!state.dragging || event.pointerId !== state.activePointerId) return;
    event.preventDefault();

    state.dragging = false;
    state.activePointerId = null;
    state.rootEl.classList.remove("is-dragging");

    var rect = state.rootEl.getBoundingClientRect();
    setPosition(rect.left, rect.top, true);
    setAnimation("idle", true);

    try {
      state.rootEl.releasePointerCapture(event.pointerId);
    } catch (error) {
      // 忽略。
    }
  }

  function playTemporaryAnimation(name, durationMs) {
    if (state.dragging) return;
    if (state.temporaryAnimationTimer) {
      window.clearTimeout(state.temporaryAnimationTimer);
      state.temporaryAnimationTimer = null;
    }
    setAnimation(name, true);
    state.temporaryAnimationTimer = window.setTimeout(function () {
      state.temporaryAnimationTimer = null;
      if (!state.dragging) setAnimation("idle", true);
    }, durationMs || 1600);
  }

  function bindEvents() {
    state.rootEl.addEventListener("pointerdown", onPointerDown);
    state.rootEl.addEventListener("pointermove", onPointerMove);
    state.rootEl.addEventListener("pointerup", onPointerUp);
    state.rootEl.addEventListener("pointercancel", onPointerUp);

    state.rootEl.addEventListener("dblclick", function (event) {
      event.preventDefault();
      playTemporaryAnimation("happy", 1800);
    });

    window.addEventListener("resize", function () {
      if (!state.rootEl) return;
      var rect = state.rootEl.getBoundingClientRect();
      setPosition(rect.left, rect.top, true);
    });

    window.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && state.dragging) {
        state.dragging = false;
        state.activePointerId = null;
        state.rootEl.classList.remove("is-dragging");
        setAnimation("idle", true);
      }
    });
  }

  function init() {
    state.reducedMotion = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    injectStyle();

    loadPetJson()
      .then(loadSprite)
      .then(function () {
        createPetElement();
        restorePosition();
        bindEvents();
        setAnimation("idle", true);
        startTimer();
      })
      .catch(function (error) {
        console.error("桌宠初始化失败：", error);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
