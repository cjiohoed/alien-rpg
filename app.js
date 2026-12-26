(function () {
  "use strict";

  const APP_ID = "AlienRPG";
  const APP_VERSION = "1.4.0";
  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = "alienRpg.characterSheet";
  const INITIAL_WEAPON_ROWS = 5;
  const INITIAL_GEAR_ROWS = 10;
  const SAVE_DELAY = 350;
  const AVATAR_WIDTH = 320;
  const AVATAR_HEIGHT = 400;
  const AVATAR_QUALITY = 0.82;
  const AVATAR_MAX_ZOOM = 3;
  const AVATAR_MAX_SOURCE_BYTES = 25 * 1024 * 1024;
  const AVATAR_MAX_DATA_URL_LENGTH = 600000;
  const AVATAR_DATA_URL_PATTERN = /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/i;

  const TRACKS = {
    experience: { max: 10, output: "experience-value" },
    stress: { max: 10, output: "stress-value" },
    radiation: { max: 10, output: "radiation-value" },
    storyPoints: { max: 3, output: "story-points-value" }
  };

  const XP_KEYS = ["experience", "stress", "radiation", "storyPoints"];
  const ATTRIBUTE_KEYS = ["strength", "agility", "wits", "empathy"];
  const SKILL_KEYS = [
    "closeCombat",
    "mobility",
    "comtech",
    "command",
    "heavyMachinery",
    "piloting",
    "observation",
    "manipulation",
    "stamina",
    "rangedCombat",
    "survival",
    "medicalAid"
  ];
  const CONDITION_KEYS = ["starving", "exhausted", "dehydrated", "freezing"];
  const CONSUMABLE_KEYS = ["water", "food", "power", "air"];
  const PANEL_IDS = [
    "identity",
    "history",
    "experience",
    "stats",
    "weapons",
    "talents",
    "state",
    "vitals",
    "resources",
    "items",
    "gear"
  ];
  const IDENTITY_TEXT_KEYS = [
    "nameRank",
    "species",
    "homeworld",
    "career",
    "background",
    "appearance",
    "personalityTrauma",
    "personalAgenda",
    "buddy",
    "rival"
  ];
  const WEAPON_FIELDS = [
    { key: "name", label: "Название", kind: "text" },
    { key: "bonus", label: "Бонус", kind: "text" },
    { key: "damage", label: "Урон", kind: "int", numeric: true },
    { key: "range", label: "Дистанция", kind: "text" },
    { key: "reloads", label: "Перезарядки", kind: "int", numeric: true },
    { key: "notes", label: "Заметки", kind: "text" }
  ];

  const sheetEl = document.getElementById("sheet");
  const saveStatusEl = document.getElementById("save-status");
  const saveStateEl = saveStatusEl.closest(".save-state");
  const fileWarningEl = document.getElementById("file-warning");
  const weaponsRowsEl = document.getElementById("weapons-rows");
  const weaponsEmptyEl = document.getElementById("weapons-empty");
  const weaponsCountEl = document.getElementById("weapons-count");
  const weaponsAddEl = document.getElementById("add-weapon");
  const gearRowsEl = document.getElementById("gear-rows");
  const gearEmptyEl = document.getElementById("gear-empty");
  const gearCountEl = document.getElementById("gear-count");
  const gearAddEl = document.getElementById("add-gear");
  const exportBtn = document.getElementById("export-btn");
  const importBtn = document.getElementById("import-btn");
  const resetBtn = document.getElementById("reset-btn");
  const importFileEl = document.getElementById("import-file");
  const dialogEl = document.getElementById("confirm-dialog");
  const dialogTitleEl = document.getElementById("dialog-title");
  const dialogMessageEl = document.getElementById("dialog-message");
  const dialogConfirmEl = document.getElementById("dialog-confirm");
  const dialogCancelEl = document.getElementById("dialog-cancel");
  const dialogOverlineEl = document.getElementById("dialog-overline");
  const toastEl = document.getElementById("toast");
  const liteToggleEl = document.getElementById("lite-mode-toggle");
  const portraitCellEl = document.getElementById("portrait-cell");
  const portraitImageEl = document.getElementById("portrait-image");
  const portraitChooseEl = document.getElementById("portrait-choose");
  const portraitCameraEl = document.getElementById("portrait-camera");
  const portraitRemoveEl = document.getElementById("portrait-remove");
  const portraitFileEl = document.getElementById("portrait-file");
  const portraitCameraFileEl = document.getElementById("portrait-camera-file");
  const portraitStatusEl = document.getElementById("portrait-status");
  const cropDialogEl = document.getElementById("crop-dialog");
  const cropImageEl = document.getElementById("crop-image");
  const cropStageEl = document.getElementById("crop-stage");
  const cropZoomEl = document.getElementById("crop-zoom");
  const cropZoomValueEl = document.getElementById("crop-zoom-value");
  const cropCancelEl = document.getElementById("crop-cancel");
  const cropApplyEl = document.getElementById("crop-apply");

  let state = createEmptyState();
  let uiState = createDefaultUi();
  let cropSession = null;
  let saveTimer = null;
  let pendingSave = false;
  let toastTimer = null;
  let dialogResolve = null;
  let isInitialized = false;

  function isPlainObject(value) {
    return (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.prototype.toString.call(value) === "[object Object]"
    );
  }

  function blankWeapon() {
    return { name: "", bonus: "", damage: null, range: "", reloads: null, notes: "" };
  }

  function blankGear() {
    return { name: "", weight: null };
  }

  function createEmptyState() {
    const identity = {};
    for (const key of IDENTITY_TEXT_KEYS) identity[key] = "";
    identity.avatar = null;

    const attributes = {};
    for (const key of ATTRIBUTE_KEYS) attributes[key] = null;

    const skills = {};
    for (const key of SKILL_KEYS) skills[key] = null;

    const conditions = {};
    for (const key of CONDITION_KEYS) conditions[key] = false;

    const consumables = {};
    for (const key of CONSUMABLE_KEYS) consumables[key] = null;

    return {
      identity,
      player: "",
      attributes,
      skills,
      tracks: { experience: 0, stress: 0, radiation: 0, storyPoints: 0 },
      conditions,
      combat: { armor: "", armorRating: null, healthMax: null, damage: null, criticalInjury: "" },
      weapons: Array.from({ length: INITIAL_WEAPON_ROWS }, blankWeapon),
      talents: "",
      consumables,
      items: { signatureItem: "", tinyItems: "" },
      gear: Array.from({ length: INITIAL_GEAR_ROWS }, blankGear),
      finance: { cash: null },
      encumbrance: { maximum: null, current: null }
    };
  }

  function normalizeAvatar(rawAvatar) {
    if (rawAvatar === undefined || rawAvatar === null || rawAvatar === "") return null;

    const avatar = asObject(rawAvatar);
    const dataUrl = readText(avatar, "dataUrl");
    if (!AVATAR_DATA_URL_PATTERN.test(dataUrl)) {
      throw new Error("Портрет содержит повреждённое или неподдерживаемое изображение.");
    }
    if (dataUrl.length > AVATAR_MAX_DATA_URL_LENGTH) {
      throw new Error("Портрет слишком большой для импорта.");
    }

    const width = readNumber(avatar, "width", true);
    const height = readNumber(avatar, "height", true);
    if (width !== AVATAR_WIDTH || height !== AVATAR_HEIGHT) {
      throw new Error("Размер портрета не поддерживается этой версией приложения.");
    }
    return { width, height, dataUrl };
  }

  function asObject(value) {
    if (value === undefined || value === null) return {};
    if (!isPlainObject(value)) throw new Error("Повреждена структура данных листа.");
    return value;
  }

  function readText(group, key) {
    const value = group[key];
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw new Error("Текстовое поле содержит данные недопустимого типа.");
    return value;
  }

  function readNumber(group, key, integer) {
    const value = group[key];
    if (value === undefined || value === null || value === "") return null;

    let number = value;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed === "") return null;
      if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) throw new Error("Числовое поле содержит недопустимое значение.");
      number = Number(trimmed.replace(",", "."));
    }

    if (typeof number !== "number" || !Number.isFinite(number) || number < 0) {
      throw new Error("Числовое поле должно быть неотрицательным числом.");
    }
    if (integer && !Number.isInteger(number)) {
      throw new Error("Целочисленное поле содержит дробное значение.");
    }
    return number;
  }

  function readBoolean(group, key) {
    const value = group[key];
    if (value === undefined || value === null) return false;
    if (typeof value !== "boolean") throw new Error("Переключатель содержит недопустимое значение.");
    return value;
  }

  function readRows(value, fallbackLength) {
    if (value === undefined || value === null) return fallbackLength;
    if (!Array.isArray(value)) throw new Error("Список строк повреждён.");
    return value;
  }

  function normalizeState(raw) {
    if (!isPlainObject(raw)) throw new Error("Данные листа повреждены: ожидался объект.");

    const normalized = createEmptyState();

    const rawIdentity = asObject(raw.identity);
    for (const key of IDENTITY_TEXT_KEYS) {
      normalized.identity[key] = readText(rawIdentity, key);
    }
    normalized.identity.avatar = normalizeAvatar(rawIdentity.avatar);
    normalized.player = readText(raw, "player");

    const rawAttributes = asObject(raw.attributes);
    for (const key of ATTRIBUTE_KEYS) {
      normalized.attributes[key] = readNumber(rawAttributes, key, true);
    }

    const rawSkills = asObject(raw.skills);
    for (const key of SKILL_KEYS) {
      normalized.skills[key] = readNumber(rawSkills, key, true);
    }

    const rawTracks = asObject(raw.tracks);
    for (const key of XP_KEYS) {
      const value = rawTracks[key] === undefined || rawTracks[key] === null ? 0 : rawTracks[key];
      if (!Number.isInteger(value) || value < 0 || value > TRACKS[key].max) {
        throw new Error("Значение одного из трекеров вне допустимого диапазона.");
      }
      normalized.tracks[key] = value;
    }

    const rawConditions = asObject(raw.conditions);
    for (const key of CONDITION_KEYS) {
      normalized.conditions[key] = readBoolean(rawConditions, key);
    }

    const rawCombat = asObject(raw.combat);
    normalized.combat.armor = readText(rawCombat, "armor");
    normalized.combat.armorRating = readNumber(rawCombat, "armorRating", true);
    normalized.combat.healthMax = readNumber(rawCombat, "healthMax", true);
    normalized.combat.damage = readNumber(rawCombat, "damage", true);
    normalized.combat.criticalInjury = readText(rawCombat, "criticalInjury");

    const rawWeapons = readRows(raw.weapons, INITIAL_WEAPON_ROWS);
    if (rawWeapons !== INITIAL_WEAPON_ROWS) {
      normalized.weapons = rawWeapons.map(function (item) {
        const row = asObject(item);
        return {
          name: readText(row, "name"),
          bonus: readText(row, "bonus"),
          damage: readNumber(row, "damage", true),
          range: readText(row, "range"),
          reloads: readNumber(row, "reloads", true),
          notes: readText(row, "notes")
        };
      });
    }

    normalized.talents = readText(raw, "talents");

    const rawConsumables = asObject(raw.consumables);
    for (const key of CONSUMABLE_KEYS) {
      normalized.consumables[key] = readNumber(rawConsumables, key, true);
    }

    const rawItems = asObject(raw.items);
    normalized.items.signatureItem = readText(rawItems, "signatureItem");
    normalized.items.tinyItems = readText(rawItems, "tinyItems");

    const rawGear = readRows(raw.gear, INITIAL_GEAR_ROWS);
    if (rawGear !== INITIAL_GEAR_ROWS) {
      normalized.gear = rawGear.map(function (item) {
        const row = asObject(item);
        return { name: readText(row, "name"), weight: readNumber(row, "weight", false) };
      });
    }

    normalized.finance.cash = readNumber(asObject(raw.finance), "cash", false);
    const rawEncumbrance = asObject(raw.encumbrance);
    normalized.encumbrance.maximum = readNumber(rawEncumbrance, "maximum", false);
    normalized.encumbrance.current = readNumber(rawEncumbrance, "current", false);

    return normalized;
  }

  function createDefaultUi() {
    return { collapsedPanels: [], liteMode: false };
  }

  function normalizeUi(raw) {
    const normalized = createDefaultUi();
    if (!isPlainObject(raw)) return normalized;

    if (Array.isArray(raw.collapsedPanels)) {
      for (const id of raw.collapsedPanels) {
        if (typeof id === "string" && PANEL_IDS.includes(id) && !normalized.collapsedPanels.includes(id)) {
          normalized.collapsedPanels.push(id);
        }
      }
    }
    if (typeof raw.liteMode === "boolean") normalized.liteMode = raw.liteMode;
    return normalized;
  }

  function makeEnvelope() {
    return {
      app: APP_ID,
      appVersion: APP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      data: state,
      ui: {
        collapsedPanels: PANEL_IDS.filter(function (id) {
          return uiState.collapsedPanels.includes(id);
        }),
        liteMode: uiState.liteMode
      }
    };
  }

  function parseEnvelope(raw) {
    if (!isPlainObject(raw)) throw new Error("Файл не содержит объект данных листа.");
    if (raw.app !== APP_ID) throw new Error("Это не файл листа AlienRPG.");
    if (!Number.isInteger(raw.schemaVersion)) throw new Error("В файле отсутствует номер версии структуры данных.");
    if (raw.schemaVersion > SCHEMA_VERSION) {
      throw new Error("Данные созданы более новой версией приложения и не могут быть открыты в AlienRPG v1.4.0.");
    }
    if (raw.schemaVersion !== SCHEMA_VERSION) {
      throw new Error("Неподдерживаемая версия структуры данных.");
    }
    return normalizeState(raw.data);
  }

  function getByPath(root, path) {
    return path.split(".").reduce(function (value, key) {
      if (value === null || value === undefined) return undefined;
      return /^\d+$/.test(key) ? value[Number(key)] : value[key];
    }, root);
  }

  function setByPath(root, path, value) {
    const keys = path.split(".");
    let target = root;
    for (let i = 0; i < keys.length - 1; i += 1) {
      const key = /^\d+$/.test(keys[i]) ? Number(keys[i]) : keys[i];
      if (target[key] === null || target[key] === undefined) return;
      target = target[key];
    }
    const lastKey = /^\d+$/.test(keys[keys.length - 1]) ? Number(keys[keys.length - 1]) : keys[keys.length - 1];
    target[lastKey] = value;
  }

  function formatNumber(value, kind) {
    if (value === null || value === undefined) return "";
    return kind === "decimal" ? String(value).replace(".", ",") : String(value);
  }

  function sanitizeNumeric(raw, kind) {
    if (kind === "int") return raw.replace(/[^\d]/g, "");

    let result = "";
    let separatorSeen = false;
    for (const char of raw) {
      if (char >= "0" && char <= "9") {
        result += char;
      } else if ((char === "," || char === ".") && !separatorSeen) {
        result += char;
        separatorSeen = true;
      }
    }
    return result;
  }

  function parseNumeric(raw, kind) {
    if (raw === "") return null;
    const number = Number(raw.replace(",", "."));
    if (!Number.isFinite(number) || number < 0) return null;
    if (kind === "int" && !Number.isInteger(number)) return null;
    return number;
  }

  function handleNumericInput(input) {
    const kind = input.dataset.kind;
    const raw = input.value;
    const clean = sanitizeNumeric(raw, kind);

    if (clean !== raw) {
      const position = input.selectionStart === null ? raw.length : input.selectionStart;
      input.value = clean;
      if (typeof input.setSelectionRange === "function") {
        const newPosition = Math.max(0, Math.min(clean.length, position - (raw.length - clean.length)));
        input.setSelectionRange(newPosition, newPosition);
      }
    }
    return parseNumeric(input.value, kind);
  }

  function autoGrow(textarea) {
    if (!(textarea instanceof HTMLTextAreaElement)) return;
    textarea.style.height = "auto";
    const nextHeight = Math.max(textarea.scrollHeight, 64);
    textarea.style.height = nextHeight + "px";
  }

  function growAllTextareas() {
    document.querySelectorAll("textarea.textarea").forEach(autoGrow);
  }

  function pluralRows(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return count + " строка";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return count + " строки";
    return count + " строк";
  }

  function setSaveState(kind, text) {
    saveStateEl.dataset.state = kind;
    saveStatusEl.textContent = text;
  }

  function showToast(message, isError) {
    window.clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.toggle("is-error", Boolean(isError));
    toastEl.hidden = false;
    toastTimer = window.setTimeout(function () {
      toastEl.hidden = true;
    }, isError ? 5200 : 3200);
  }

  function openDialog(options) {
    return new Promise(function (resolve) {
      if (dialogEl.open) {
        dialogResolve = null;
        dialogEl.close("cancel");
      }

      dialogResolve = resolve;
      dialogOverlineEl.textContent = options.overline || "Подтверждение";
      dialogTitleEl.textContent = options.title;
      dialogMessageEl.textContent = options.message || "";
      dialogConfirmEl.textContent = options.confirmLabel || "Подтвердить";
      dialogCancelEl.textContent = options.cancelLabel || "Отмена";
      dialogCancelEl.hidden = Boolean(options.noticeOnly);
      dialogConfirmEl.classList.add("button--primary");
      dialogConfirmEl.classList.toggle("button--danger", Boolean(options.danger));
      dialogEl.returnValue = "";
      dialogEl.showModal();

      window.requestAnimationFrame(function () {
        if (options.noticeOnly) {
          dialogConfirmEl.focus();
        } else {
          dialogCancelEl.focus();
        }
      });
    });
  }

  function showNotice(title, message) {
    return openDialog({
      overline: "Уведомление",
      title: title,
      message: message,
      confirmLabel: "Понятно",
      noticeOnly: true
    });
  }

  function renderWeapons() {
    weaponsRowsEl.textContent = "";

    state.weapons.forEach(function (weapon, rowIndex) {
      const rowEl = document.createElement("div");
      rowEl.className = "weapon-row";
      rowEl.dataset.rowIndex = String(rowIndex);

      WEAPON_FIELDS.forEach(function (field) {
        const cell = document.createElement("label");
        cell.className = "cell";

        const caption = document.createElement("span");
        caption.className = "cell__label";
        caption.textContent = field.label;
        cell.appendChild(caption);

        const input = document.createElement("input");
        input.className = "input" + (field.numeric ? " input--num" : "");
        input.type = "text";
        input.autocomplete = "off";
        input.dataset.path = "weapons." + rowIndex + "." + field.key;
        input.setAttribute(
          "aria-label",
          "Оружие, строка " + (rowIndex + 1) + ": " + field.label.toLowerCase()
        );
        if (field.kind === "int") {
          input.dataset.kind = "int";
          input.inputMode = "numeric";
        }
        input.value = field.kind === "int" ? formatNumber(weapon[field.key], "int") : String(weapon[field.key] || "");
        if (field.kind !== "int" && input.value) input.title = input.value;
        cell.appendChild(input);
        rowEl.appendChild(cell);
      });

      const actions = document.createElement("div");
      actions.className = "cell cell--actions";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-button";
      remove.dataset.action = "remove-weapon";
      remove.dataset.index = String(rowIndex);
      remove.title = "Удалить строку";
      remove.setAttribute("aria-label", "Удалить оружие, строка " + (rowIndex + 1));
      remove.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg>';
      actions.appendChild(remove);
      rowEl.appendChild(actions);

      weaponsRowsEl.appendChild(rowEl);
    });

    const count = state.weapons.length;
    weaponsCountEl.textContent = pluralRows(count);
    weaponsEmptyEl.hidden = count !== 0;
  }

  function renderGear() {
    gearRowsEl.textContent = "";
    const count = state.gear.length;
    gearRowsEl.style.setProperty("--gear-rows", String(Math.max(1, Math.ceil(count / 2))));

    state.gear.forEach(function (item, rowIndex) {
      const rowEl = document.createElement("div");
      rowEl.className = "gear-row";

      const number = document.createElement("span");
      number.className = "gear-row__number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(rowIndex + 1) + ":";

      const nameLabel = document.createElement("label");
      nameLabel.className = "cell";
      const nameInput = document.createElement("input");
      nameInput.className = "input gear-row__name";
      nameInput.type = "text";
      nameInput.autocomplete = "off";
      nameInput.dataset.path = "gear." + rowIndex + ".name";
      nameInput.value = item.name || "";
      if (nameInput.value) nameInput.title = nameInput.value;
      nameInput.setAttribute("aria-label", "Снаряжение, строка " + (rowIndex + 1) + ": название");
      nameLabel.appendChild(nameInput);

      const weightLabel = document.createElement("label");
      weightLabel.className = "cell";
      const weightInput = document.createElement("input");
      weightInput.className = "input gear-row__weight";
      weightInput.type = "text";
      weightInput.autocomplete = "off";
      weightInput.inputMode = "decimal";
      weightInput.dataset.path = "gear." + rowIndex + ".weight";
      weightInput.dataset.kind = "decimal";
      weightInput.value = formatNumber(item.weight, "decimal");
      weightInput.setAttribute("aria-label", "Снаряжение, строка " + (rowIndex + 1) + ": вес");
      weightLabel.appendChild(weightInput);

      const actions = document.createElement("div");
      actions.className = "cell cell--actions";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-button";
      remove.dataset.action = "remove-gear";
      remove.dataset.index = String(rowIndex);
      remove.title = "Удалить строку";
      remove.setAttribute("aria-label", "Удалить снаряжение, строка " + (rowIndex + 1));
      remove.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#icon-close"></use></svg>';
      actions.appendChild(remove);

      rowEl.appendChild(number);
      rowEl.appendChild(nameLabel);
      rowEl.appendChild(weightLabel);
      rowEl.appendChild(actions);
      gearRowsEl.appendChild(rowEl);
    });

    gearCountEl.textContent = pluralRows(count);
    gearEmptyEl.hidden = count !== 0;
  }

  function updateTrack(key) {
    const track = TRACKS[key];
    const group = document.querySelector('.pips[data-track="' + key + '"]');
    if (!group || !track) return;

    const value = state.tracks[key];
    Array.from(group.children).forEach(function (pip, index) {
      pip.classList.toggle("is-on", index < value);
    });
    group.setAttribute("aria-valuenow", String(value));
    group.setAttribute("aria-valuetext", value + " из " + track.max);

    const output = document.getElementById(track.output);
    if (output) output.textContent = value + " / " + track.max;
  }

  function updateAllTracks() {
    XP_KEYS.forEach(updateTrack);
  }

  function populateStaticFields() {
    const controls = document.querySelectorAll("[data-path]");
    controls.forEach(function (control) {
      if (control.closest("#weapons-rows, #gear-rows")) return;
      const path = control.dataset.path;
      const value = getByPath(state, path);

      if (control instanceof HTMLInputElement && control.type === "checkbox") {
        control.checked = Boolean(value);
      } else if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
        if (control.dataset.kind) {
          control.value = formatNumber(value, control.dataset.kind);
        } else {
          control.value = value === null || value === undefined ? "" : String(value);
        }
      }
    });
  }

  function populateForm() {
    populateStaticFields();
    renderWeapons();
    renderGear();
    updateAllTracks();
    renderAvatar();
    growAllTextareas();
  }

  function renderAvatar() {
    const avatar = state.identity.avatar;
    const hasAvatar = Boolean(avatar && avatar.dataUrl);
    if (hasAvatar) {
      if (portraitImageEl.getAttribute("src") !== avatar.dataUrl) {
        portraitImageEl.src = avatar.dataUrl;
      }
      portraitImageEl.hidden = false;
      portraitChooseEl.textContent = "Заменить";
      portraitRemoveEl.hidden = false;
      portraitCellEl.classList.add("has-avatar");
      portraitStatusEl.textContent = "Портрет загружен";
    } else {
      portraitImageEl.hidden = true;
      portraitImageEl.removeAttribute("src");
      portraitChooseEl.textContent = "Выбрать фото";
      portraitRemoveEl.hidden = true;
      portraitCellEl.classList.remove("has-avatar");
      portraitStatusEl.textContent = "Портрет не выбран";
    }
  }

  function getCropMetrics(session) {
    const cover = Math.max(AVATAR_WIDTH / session.imageWidth, AVATAR_HEIGHT / session.imageHeight);
    const scale = cover * session.zoom;
    return {
      scale,
      drawWidth: session.imageWidth * scale,
      drawHeight: session.imageHeight * scale
    };
  }

  function clampCropOffsets(session) {
    const metrics = getCropMetrics(session);
    const maxX = Math.max(0, (metrics.drawWidth - AVATAR_WIDTH) / 2);
    const maxY = Math.max(0, (metrics.drawHeight - AVATAR_HEIGHT) / 2);
    session.offsetX = Math.max(-maxX, Math.min(maxX, session.offsetX));
    session.offsetY = Math.max(-maxY, Math.min(maxY, session.offsetY));
  }

  function drawCropPreview(session) {
    const metrics = getCropMetrics(session);
    cropImageEl.style.width = (metrics.drawWidth / AVATAR_WIDTH) * 100 + "%";
    cropImageEl.style.height = (metrics.drawHeight / AVATAR_HEIGHT) * 100 + "%";
    cropImageEl.style.left = 50 + (session.offsetX / AVATAR_WIDTH) * 100 + "%";
    cropImageEl.style.top = 50 + (session.offsetY / AVATAR_HEIGHT) * 100 + "%";
  }

  function updateCropZoomControls(session) {
    const percent = Math.round(session.zoom * 100) + "%";
    cropZoomEl.value = session.zoom.toFixed(2);
    cropZoomValueEl.textContent = percent;
    cropZoomEl.setAttribute("aria-valuetext", percent);
  }

  function setCropZoom(value) {
    if (!cropSession) return;
    const next = Number(value);
    if (!Number.isFinite(next)) return;
    cropSession.zoom = Math.max(1, Math.min(AVATAR_MAX_ZOOM, next));
    clampCropOffsets(cropSession);
    drawCropPreview(cropSession);
    updateCropZoomControls(cropSession);
  }

  function loadCropImage(url) {
    return new Promise(function (resolve, reject) {
      function cleanup() {
        cropImageEl.removeEventListener("load", onLoad);
        cropImageEl.removeEventListener("error", onError);
      }
      function onLoad() {
        cleanup();
        resolve();
      }
      function onError() {
        cleanup();
        reject(new Error("decode"));
      }
      cropImageEl.addEventListener("load", onLoad, { once: true });
      cropImageEl.addEventListener("error", onError, { once: true });
      cropImageEl.src = url;
      if (cropImageEl.complete && cropImageEl.naturalWidth > 0) {
        cleanup();
        resolve();
      }
    });
  }

  function handlePortraitChooseClick() {
    if (!portraitFileEl) return;
    portraitFileEl.value = "";
    portraitFileEl.click();
  }

  function handlePortraitCameraClick() {
    if (!portraitCameraFileEl) return;
    portraitCameraFileEl.value = "";
    portraitCameraFileEl.click();
  }

  async function handlePortraitFileChange(event) {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;

    if (file.type && !file.type.startsWith("image/")) {
      await showNotice(
        "Не удалось открыть изображение",
        "Выбранный файл не является изображением. Подойдут JPG, PNG или WebP. Текущий портрет не изменён."
      );
      return;
    }
    if (file.size > AVATAR_MAX_SOURCE_BYTES) {
      await showNotice(
        "Файл слишком большой",
        "Выберите изображение размером до 25 МБ. Оно будет уменьшено локально перед сохранением. Текущий портрет не изменён."
      );
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    [portraitChooseEl, portraitCameraEl].forEach(function (button) {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
    });
    portraitStatusEl.textContent = "Подготовка изображения…";
    let opened = false;
    try {
      cropImageEl.removeAttribute("style");
      await loadCropImage(objectUrl);
      if (!cropImageEl.naturalWidth || !cropImageEl.naturalHeight) {
        throw new Error("empty image");
      }
      cropSession = {
        objectUrl,
        imageWidth: cropImageEl.naturalWidth,
        imageHeight: cropImageEl.naturalHeight,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        pointers: new Map(),
        dragStart: null,
        pinchStart: null
      };
      cropStageEl.classList.remove("is-dragging");
      updateCropZoomControls(cropSession);
      drawCropPreview(cropSession);
      cropDialogEl.showModal();
      opened = true;
      portraitStatusEl.textContent = "Кадрирование портрета";
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      cropImageEl.removeAttribute("src");
      cropSession = null;
      await showNotice(
        "Не удалось открыть изображение",
        "Браузер не смог прочитать выбранный файл как изображение. Подойдут JPG, PNG или WebP. Текущий портрет не изменён."
      );
    } finally {
      [portraitChooseEl, portraitCameraEl].forEach(function (button) {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      });
      if (!opened) renderAvatar();
    }
  }

  function handlePortraitRemoveClick() {
    if (!state.identity.avatar) return;
    state.identity.avatar = null;
    renderAvatar();
    scheduleSave();
    portraitChooseEl.focus({ preventScroll: true });
    showToast("Портрет удалён.");
  }

  function handleCropZoomInput() {
    setCropZoom(cropZoomEl.value);
  }

  function handleCropPointerDown(event) {
    if (!cropSession) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    try {
      cropStageEl.setPointerCapture(event.pointerId);
    } catch (error) {}
    cropSession.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (cropSession.pointers.size === 1) {
      cropSession.dragStart = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        offsetX: cropSession.offsetX,
        offsetY: cropSession.offsetY
      };
      cropSession.pinchStart = null;
    } else if (cropSession.pointers.size === 2) {
      const points = Array.from(cropSession.pointers.values());
      cropSession.dragStart = null;
      cropSession.pinchStart = {
        distance: Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)),
        midX: (points[0].x + points[1].x) / 2,
        midY: (points[0].y + points[1].y) / 2,
        zoom: cropSession.zoom,
        offsetX: cropSession.offsetX,
        offsetY: cropSession.offsetY
      };
    }
    cropStageEl.classList.add("is-dragging");
  }

  function handleCropPointerMove(event) {
    if (!cropSession || !cropSession.pointers.has(event.pointerId)) return;
    event.preventDefault();
    const rect = cropStageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    if (cropSession.pointers.size === 1 && cropSession.dragStart && cropSession.dragStart.pointerId === event.pointerId) {
      const start = cropSession.dragStart;
      cropSession.offsetX = start.offsetX + ((event.clientX - start.x) * AVATAR_WIDTH) / rect.width;
      cropSession.offsetY = start.offsetY + ((event.clientY - start.y) * AVATAR_HEIGHT) / rect.height;
      clampCropOffsets(cropSession);
      drawCropPreview(cropSession);
    } else if (cropSession.pointers.size === 2 && cropSession.pinchStart) {
      cropSession.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const points = Array.from(cropSession.pointers.values());
      const midX = (points[0].x + points[1].x) / 2;
      const midY = (points[0].y + points[1].y) / 2;
      const distance = Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
      const start = cropSession.pinchStart;
      cropSession.zoom = Math.max(1, Math.min(AVATAR_MAX_ZOOM, start.zoom * (distance / start.distance)));
      cropSession.offsetX = start.offsetX + ((midX - start.midX) * AVATAR_WIDTH) / rect.width;
      cropSession.offsetY = start.offsetY + ((midY - start.midY) * AVATAR_HEIGHT) / rect.height;
      clampCropOffsets(cropSession);
      drawCropPreview(cropSession);
      updateCropZoomControls(cropSession);
    }
  }

  function handleCropPointerEnd(event) {
    if (!cropSession) return;
    if (!cropSession.pointers.delete(event.pointerId)) return;
    try {
      if (cropStageEl.hasPointerCapture(event.pointerId)) {
        cropStageEl.releasePointerCapture(event.pointerId);
      }
    } catch (error) {}

    if (cropSession.pointers.size === 1) {
      const remaining = Array.from(cropSession.pointers.entries())[0];
      cropSession.dragStart = {
        pointerId: remaining[0],
        x: remaining[1].x,
        y: remaining[1].y,
        offsetX: cropSession.offsetX,
        offsetY: cropSession.offsetY
      };
      cropSession.pinchStart = null;
    } else if (cropSession.pointers.size === 0) {
      cropSession.dragStart = null;
      cropSession.pinchStart = null;
      cropStageEl.classList.remove("is-dragging");
    }
  }

  function handleCropStageKeydown(event) {
    if (!cropSession || event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? 16 : 4;
    let dx = 0;
    let dy = 0;
    switch (event.key) {
      case "ArrowLeft": dx = -step; break;
      case "ArrowRight": dx = step; break;
      case "ArrowUp": dy = -step; break;
      case "ArrowDown": dy = step; break;
      default: return;
    }
    event.preventDefault();
    cropSession.offsetX += dx;
    cropSession.offsetY += dy;
    clampCropOffsets(cropSession);
    drawCropPreview(cropSession);
  }

  function renderCroppedAvatar(session) {
    const metrics = getCropMetrics(session);
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_WIDTH;
    canvas.height = AVATAR_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Браузер не поддерживает обработку изображения.");

    const sw = Math.min(session.imageWidth, AVATAR_WIDTH / metrics.scale);
    const sh = Math.min(session.imageHeight, AVATAR_HEIGHT / metrics.scale);
    const sx = Math.max(0, Math.min(((metrics.drawWidth - AVATAR_WIDTH) / 2 - session.offsetX) / metrics.scale, session.imageWidth - sw));
    const sy = Math.max(0, Math.min(((metrics.drawHeight - AVATAR_HEIGHT) / 2 - session.offsetY) / metrics.scale, session.imageHeight - sh));
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(cropImageEl, sx, sy, sw, sh, 0, 0, AVATAR_WIDTH, AVATAR_HEIGHT);

    const webp = canvas.toDataURL("image/webp", AVATAR_QUALITY);
    let dataUrl = webp.startsWith("data:image/webp;") ? webp : "";
    const jpeg = canvas.toDataURL("image/jpeg", AVATAR_QUALITY);
    if (!dataUrl || jpeg.length < dataUrl.length) dataUrl = jpeg;
    if (!AVATAR_DATA_URL_PATTERN.test(dataUrl)) {
      throw new Error("Не удалось подготовить портрет.");
    }
    if (dataUrl.length > AVATAR_MAX_DATA_URL_LENGTH) {
      throw new Error("Портрет получился слишком большим. Выберите другое фото.");
    }
    return dataUrl;
  }

  function handleCropApplyClick() {
    if (!cropSession) return;
    let dataUrl;
    try {
      dataUrl = renderCroppedAvatar(cropSession);
    } catch (error) {
      showToast(error && error.message ? error.message : "Не удалось сохранить портрет.", true);
      return;
    }
    state.identity.avatar = { width: AVATAR_WIDTH, height: AVATAR_HEIGHT, dataUrl };
    scheduleSave();
    cropDialogEl.close("confirm");
    renderAvatar();
    showToast("Портрет сохранён.");
  }

  function handleCropCancelClick() {
    if (cropDialogEl.open) cropDialogEl.close("cancel");
  }

  function cleanupCropSession() {
    if (cropSession && cropSession.objectUrl) {
      URL.revokeObjectURL(cropSession.objectUrl);
    }
    cropSession = null;
    cropImageEl.removeAttribute("src");
    cropImageEl.removeAttribute("style");
    cropStageEl.classList.remove("is-dragging");
    [portraitChooseEl, portraitCameraEl].forEach(function (button) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    });
    renderAvatar();
  }

  function updatePanelToggleState(panel) {
    const id = panel.dataset.panelId;
    const collapsed = uiState.collapsedPanels.includes(id);
    const toggle = panel.querySelector("[data-panel-toggle]");
    panel.classList.toggle("is-collapsed", collapsed);
    if (!toggle) return;

    const titleEl = panel.querySelector(".panel__title");
    const title = titleEl ? titleEl.textContent.trim() : "блок";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute("aria-label", (collapsed ? "Развернуть блок «" : "Свернуть блок «") + title + "»");
    toggle.title = collapsed ? "Развернуть блок" : "Свернуть блок";
  }

  function applyUiState() {
    document.documentElement.classList.toggle("lite-mode", uiState.liteMode);
    if (liteToggleEl) liteToggleEl.checked = uiState.liteMode;
    document.querySelectorAll(".panel[data-panel-id]").forEach(updatePanelToggleState);
  }

  function togglePanel(toggle) {
    const panel = toggle.closest(".panel[data-panel-id]");
    if (!panel) return;
    const id = panel.dataset.panelId;
    if (!PANEL_IDS.includes(id)) return;

    if (uiState.collapsedPanels.includes(id)) {
      uiState.collapsedPanels = uiState.collapsedPanels.filter(function (value) {
        return value !== id;
      });
    } else {
      uiState.collapsedPanels.push(id);
    }
    updatePanelToggleState(panel);

    if (!uiState.collapsedPanels.includes(id)) {
      panel.querySelectorAll("textarea.textarea").forEach(autoGrow);
    }
    scheduleSave();
  }

  function handleLiteModeChange() {
    uiState.liteMode = Boolean(liteToggleEl && liteToggleEl.checked);
    document.documentElement.classList.toggle("lite-mode", uiState.liteMode);
    scheduleSave();
  }

  function buildPipControls() {
    document.querySelectorAll(".pips").forEach(function (group) {
      const max = Number(group.dataset.max);
      const iconId = group.dataset.track === "stress"
        ? "icon-stress"
        : group.dataset.track === "radiation"
          ? "icon-radiation"
          : null;
      group.textContent = "";
      group.style.setProperty("--pip-count", String(max));
      for (let i = 1; i <= max; i += 1) {
        const pip = document.createElement("span");
        pip.className = "pip";
        pip.dataset.value = String(i);
        pip.setAttribute("aria-hidden", "true");
        if (iconId) {
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("class", "pip__icon");
          svg.setAttribute("aria-hidden", "true");
          svg.setAttribute("focusable", "false");
          const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
          use.setAttribute("href", "#" + iconId);
          svg.appendChild(use);
          pip.appendChild(svg);
        }
        group.appendChild(pip);
      }
    });
  }

  function saveNow() {
    window.clearTimeout(saveTimer);
    saveTimer = null;
    if (!pendingSave) return true;
    pendingSave = false;

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(makeEnvelope()));
      setSaveState("saved", "Сохранено локально");
      return true;
    } catch (error) {
      setSaveState("error", "Не удалось сохранить лист");
      showToast(
        "Браузер не позволил сохранить лист. Сделайте экспорт JSON, чтобы не потерять данные.",
        true
      );
      return false;
    }
  }

  function scheduleSave() {
    if (!isInitialized) return;
    pendingSave = true;
    setSaveState("saving", "Сохранение…");
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, SAVE_DELAY);
  }

  function flushPendingSave() {
    if (pendingSave) saveNow();
  }

  function handleInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) return;
    if (!target.dataset.path) return;

    if (target instanceof HTMLInputElement && target.type === "checkbox") {
      setByPath(state, target.dataset.path, target.checked);
      scheduleSave();
      return;
    }

    if (target.dataset.kind) {
      const parsed = handleNumericInput(target);
      setByPath(state, target.dataset.path, parsed);
    } else {
      setByPath(state, target.dataset.path, target.value);
    }

    if (target instanceof HTMLTextAreaElement) autoGrow(target);
    if (target.closest("#weapons-rows, #gear-rows") && !target.dataset.kind) {
      target.title = target.value;
    }
    scheduleSave();
  }

  function handleChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (!target.dataset.kind) return;
    const value = getByPath(state, target.dataset.path);
    target.value = formatNumber(value, target.dataset.kind);
  }

  function setTrackValue(key, value) {
    const max = TRACKS[key].max;
    const next = Math.max(0, Math.min(max, Math.round(value)));
    if (state.tracks[key] === next) return;
    state.tracks[key] = next;
    updateTrack(key);
    scheduleSave();
  }

  function handleSheetClick(event) {
    const pip = event.target.closest(".pip");
    if (pip) {
      const group = pip.closest(".pips");
      if (!group || !group.dataset.track) return;
      const key = group.dataset.track;
      const clicked = Number(pip.dataset.value);
      const next = state.tracks[key] === clicked ? clicked - 1 : clicked;
      setTrackValue(key, next);
      group.focus({ preventScroll: true });
      return;
    }

    const removeButton = event.target.closest("[data-action]");
    if (!removeButton) return;

    const index = Number(removeButton.dataset.index);
    if (removeButton.dataset.action === "remove-weapon") {
      if (!Number.isInteger(index) || index < 0 || index >= state.weapons.length) return;
      state.weapons.splice(index, 1);
      renderWeapons();
      scheduleSave();
      focusAfterRemove(weaponsRowsEl, weaponsAddEl, index, "weapon");
    } else if (removeButton.dataset.action === "remove-gear") {
      if (!Number.isInteger(index) || index < 0 || index >= state.gear.length) return;
      state.gear.splice(index, 1);
      renderGear();
      scheduleSave();
      focusAfterRemove(gearRowsEl, gearAddEl, index, "gear");
    }
  }

  function focusAfterRemove(rowsEl, addEl, removedIndex, kind) {
    const rows = rowsEl.querySelectorAll(kind === "weapon" ? ".weapon-row" : ".gear-row");
    if (rows.length === 0) {
      addEl.focus();
      return;
    }
    const nextRow = rows[Math.min(removedIndex, rows.length - 1)];
    const target = nextRow ? nextRow.querySelector(".icon-button") : null;
    (target || addEl).focus();
  }

  function handleTrackKeydown(event) {
    const group = event.currentTarget;
    const key = group.dataset.track;
    if (!key || !TRACKS[key]) return;
    const current = state.tracks[key];
    let next = null;

    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = current + 1;
        break;
      case "ArrowLeft":
      case "ArrowDown":
        next = current - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = TRACKS[key].max;
        break;
      default:
        return;
    }

    event.preventDefault();
    setTrackValue(key, next);
  }

  function addWeapon() {
    state.weapons.push(blankWeapon());
    renderWeapons();
    scheduleSave();
    const lastRow = weaponsRowsEl.querySelector(".weapon-row:last-child input");
    if (lastRow) lastRow.focus();
  }

  function addGear() {
    state.gear.push(blankGear());
    renderGear();
    scheduleSave();
    const lastRow = gearRowsEl.querySelector(".gear-row:last-child .gear-row__name");
    if (lastRow) lastRow.focus();
  }

  function localDateStamp() {
    const now = new Date();
    const pad = function (value) {
      return String(value).padStart(2, "0");
    };
    return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  }

  function exportJson() {
    try {
      flushPendingSave();
      const json = JSON.stringify(makeEnvelope(), null, 2) + "\n";
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "AlienRPG-лист-" + localDateStamp() + ".json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1200);
      showToast("JSON-файл сохраняется в загрузки браузера.");
    } catch (error) {
      showToast("Не удалось подготовить JSON-файл.", true);
    }
  }

  async function handleImportFile(event) {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;

    let importedState;
    let importedUi;
    try {
      const text = await file.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        throw new Error("Файл не является корректным JSON.");
      }
      importedState = parseEnvelope(parsed);
      importedUi = normalizeUi(parsed.ui);
    } catch (error) {
      await showNotice(
        "Не удалось импортировать файл",
        (error && error.message ? error.message : "Файл повреждён или не подходит.") +
          "\n\nТекущий лист не изменён."
      );
      return;
    }

    const confirmed = await openDialog({
      overline: "Импорт JSON",
      title: "Заменить текущий лист?",
      message:
        "Файл «" +
        file.name +
        "» содержит данные листа. Текущие записи будут заменены.\n\nЕсли они нужны, сначала отмените импорт и сделайте экспорт JSON.",
      confirmLabel: "Заменить лист",
      cancelLabel: "Отмена",
      danger: true
    });
    if (!confirmed) return;

    window.clearTimeout(saveTimer);
    saveTimer = null;
    state = importedState;
    uiState = importedUi;
    pendingSave = false;
    applyUiState();
    populateForm();
    pendingSave = true;
    if (saveNow()) {
      showToast("Лист импортирован из JSON.");
    }
  }

  async function resetSheet() {
    const confirmed = await openDialog({
      overline: "Очистка",
      title: "Сбросить лист?",
      message:
        "Все введённые данные и сохранение в этом браузере будут удалены. Это действие нельзя отменить.\n\nЕсли лист нужен, сначала выберите «Отмена» и сделайте экспорт JSON.",
      confirmLabel: "Сбросить лист",
      cancelLabel: "Оставить как есть",
      danger: true
    });
    if (!confirmed) return;

    window.clearTimeout(saveTimer);
    saveTimer = null;
    pendingSave = false;
    state = createEmptyState();
    uiState = createDefaultUi();
    applyUiState();
    populateForm();

    try {
      window.localStorage.removeItem(STORAGE_KEY);
      setSaveState("ready", "Лист очищен");
      showToast("Лист очищен.");
    } catch (error) {
      setSaveState("error", "Не удалось очистить сохранение");
      showToast("Лист очищен в памяти, но браузер не позволил удалить сохранение.", true);
    }

    const firstField = document.getElementById("name-rank");
    if (firstField) firstField.focus();
  }

  function attachEvents() {
    sheetEl.addEventListener("input", handleInput);
    sheetEl.addEventListener("change", handleChange);
    sheetEl.addEventListener("click", handleSheetClick);
    sheetEl.addEventListener("click", function (event) {
      if (!(event.target instanceof Element)) return;
      const toggle = event.target.closest("[data-panel-toggle]");
      if (toggle) togglePanel(toggle);
    });
    if (liteToggleEl) liteToggleEl.addEventListener("change", handleLiteModeChange);
    document.querySelectorAll(".pips").forEach(function (group) {
      group.addEventListener("keydown", handleTrackKeydown);
    });

    weaponsAddEl.addEventListener("click", addWeapon);
    gearAddEl.addEventListener("click", addGear);
    exportBtn.addEventListener("click", exportJson);
    importBtn.addEventListener("click", function () {
      importFileEl.click();
    });
    resetBtn.addEventListener("click", resetSheet);
    importFileEl.addEventListener("change", handleImportFile);

    portraitChooseEl.addEventListener("click", handlePortraitChooseClick);
    portraitCameraEl.addEventListener("click", handlePortraitCameraClick);
    portraitFileEl.addEventListener("change", handlePortraitFileChange);
    portraitCameraFileEl.addEventListener("change", handlePortraitFileChange);
    portraitRemoveEl.addEventListener("click", handlePortraitRemoveClick);
    cropZoomEl.addEventListener("input", handleCropZoomInput);
    cropStageEl.addEventListener("pointerdown", handleCropPointerDown);
    cropStageEl.addEventListener("pointermove", handleCropPointerMove);
    cropStageEl.addEventListener("pointerup", handleCropPointerEnd);
    cropStageEl.addEventListener("pointercancel", handleCropPointerEnd);
    cropStageEl.addEventListener("keydown", handleCropStageKeydown);
    cropApplyEl.addEventListener("click", handleCropApplyClick);
    cropCancelEl.addEventListener("click", handleCropCancelClick);
    cropDialogEl.addEventListener("close", cleanupCropSession);
    cropDialogEl.addEventListener("click", function (event) {
      if (event.target === cropDialogEl) cropDialogEl.close("cancel");
    });

    dialogEl.addEventListener("close", function () {
      const resolve = dialogResolve;
      dialogResolve = null;
      if (resolve) resolve(dialogEl.returnValue === "confirm");
    });
    dialogEl.addEventListener("click", function (event) {
      if (event.target === dialogEl) dialogEl.close("cancel");
    });

    window.addEventListener("pagehide", flushPendingSave);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") flushPendingSave();
    });

    let growTimer = null;
    window.addEventListener("resize", function () {
      window.clearTimeout(growTimer);
      growTimer = window.setTimeout(growAllTextareas, 120);
    });
  }

  function initialize() {
    buildPipControls();

    let startupError = null;
    let restored = false;
    let savedAt = null;

    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        state = parseEnvelope(parsed);
        uiState = normalizeUi(parsed.ui);
        restored = true;
        savedAt = parsed && typeof parsed.savedAt === "string" ? parsed.savedAt : null;
      }
    } catch (error) {
      state = createEmptyState();
      uiState = createDefaultUi();
      startupError = error;
    }

    applyUiState();
    populateForm();
    attachEvents();
    isInitialized = true;

    if (window.location.protocol === "file:") {
      fileWarningEl.hidden = false;
    }

    if (startupError) {
      setSaveState("error", "Сохранение не прочитано");
      const message =
        (startupError && startupError.message ? startupError.message : "Не удалось прочитать сохранение.") +
        "\n\nПоказан пустой лист. При вводе новые данные заменят повреждённое сохранение.";
      window.setTimeout(function () {
        showNotice("Сохранённый лист не восстановлен", message);
      }, 120);
    } else if (restored) {
      setSaveState("saved", "Лист восстановлен из браузера");
      if (savedAt) saveStateEl.title = "Сохранено: " + savedAt;
    } else {
      setSaveState("ready", "Готово к заполнению");
    }

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        growAllTextareas();
      });
    }
  }

  initialize();
})();
