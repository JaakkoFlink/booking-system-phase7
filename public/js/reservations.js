// ===============================
// 0) Authorization
// ===============================

import { initAuthUI, getUserRole, requireAuthOrBlockPage, logout } from "./auth-ui.js";
initAuthUI();
if (!requireAuthOrBlockPage()) {
  throw new Error("Authentication required");
}

window.logout = logout;

// ===============================
// 1) DOM references
// ===============================
const actions = document.getElementById("reservationActions");
const reservationIdInput = document.getElementById("reservationId");
const reservationListEl = document.getElementById("reservationList");
const resourceSelect = document.getElementById("resourceSelect");
const userSelect = document.getElementById("userSelect");
const startTimeInput = document.getElementById("startTime");
const endTimeInput = document.getElementById("endTime");
const statusSelect = document.getElementById("statusSelect");
const noteInput = document.getElementById("note");
const reservationCountEl = document.getElementById("reservationCount");

const role = getUserRole();
let createButton = null;
let updateButton = null;
let deleteButton = null;
let clearButton = null;
let primaryActionButton = null;

let formMode = "create"; // "create" or "edit"
let reservationsCache = [];
let resourcesCache = [];
let usersCache = [];
let selectedReservationId = null;
let originalState = null;
let originalStateChanged = [false, false, false, false, false];

// ===============================
// 2) Button creation helpers
// ===============================

const BUTTON_BASE_CLASSES =
  "w-full rounded-2xl px-6 py-3 text-sm font-semibold transition-all duration-200 ease-out";

const BUTTON_ENABLED_CLASSES =
  "bg-brand-primary text-white hover:bg-brand-dark/80 shadow-soft";

const BUTTON_DISABLED_CLASSES =
  "cursor-not-allowed opacity-50";

function addButton({ label, type = "button", value, classes = "" }) {
  const btn = document.createElement("button");
  btn.type = type;
  btn.textContent = label;
  btn.name = "action";
  if (value) btn.value = value;

  btn.className = `${BUTTON_BASE_CLASSES} ${classes}`.trim();

  actions.appendChild(btn);
  return btn;
}

function setButtonEnabled(btn, enabled) {
  if (!btn) return;

  btn.disabled = !enabled;
  btn.classList.toggle("cursor-not-allowed", !enabled);
  btn.classList.toggle("opacity-50", !enabled);

  if (!enabled) {
    btn.classList.remove("hover:bg-brand-dark/80");
  } else {
    if (btn.value === "create" || btn.textContent === "Create") {
      btn.classList.add("hover:bg-brand-dark/80");
    }
  }
}

function renderActionButtons(currentRole) {
  actions.innerHTML = "";
  if (formMode === "create") {
    createButton = addButton({
      label: "Create",
      type: "submit",
      value: "create",
      classes: BUTTON_ENABLED_CLASSES,
    });

    clearButton = addButton({
      label: "Clear",
      type: "button",
      classes: BUTTON_ENABLED_CLASSES,
    });

    setButtonEnabled(createButton, false);
    primaryActionButton = createButton;
    setButtonEnabled(clearButton, true);
    clearButton.addEventListener("click", () => {
      clearReservationForm();
      clearFormMessage();
    });
  }

  if (formMode === "edit") {
    updateButton = addButton({
      label: "Update",
      type: "submit",
      value: "update",
      classes: BUTTON_ENABLED_CLASSES,
    });

    deleteButton = addButton({
      label: "Delete",
      type: "submit",
      value: "delete",
      classes: BUTTON_ENABLED_CLASSES,
    });
    setButtonEnabled(updateButton, false);
    primaryActionButton = updateButton;
    setButtonEnabled(deleteButton, true);
  }
}

function setCurrentReservationId(id) {
  if (!reservationIdInput) return;
  reservationIdInput.value = id ? String(id) : "";
}

// ===============================
// 3) Form validation and state
// ===============================

function isFormValid() {
  const resourceId = resourceSelect.value?.trim();
  const userId = userSelect.value?.trim();
  const startTime = startTimeInput.value?.trim();
  const endTime = endTimeInput.value?.trim();

  if (!resourceId || !userId || !startTime || !endTime) {
    return false;
  }

  // Validate end time is after start time
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();
  if (end <= start) {
    return false;
  }

  return true;
}

function attachFormValidation() {
  const inputs = [resourceSelect, userSelect, startTimeInput, endTimeInput];
  inputs.forEach(input => {
    input.addEventListener("change", refreshPrimaryButtonState);
    input.addEventListener("input", refreshPrimaryButtonState);
  });
}

function refreshPrimaryButtonState() {
  const valid = isFormValid();
  
  if (formMode === "create") {
    setButtonEnabled(primaryActionButton, valid);
  } else {
    const hasChanged = originalStateChanged.includes(true);
    setButtonEnabled(primaryActionButton, valid && hasChanged);
  }
}

function attachStateListeners() {
  const listeners = [
    {
      index: 0,
      element: resourceSelect,
      getValue: el => el.value,
      original: originalState?.resource_id
    },
    {
      index: 1,
      element: userSelect,
      getValue: el => el.value,
      original: originalState?.user_id
    },
    {
      index: 2,
      element: startTimeInput,
      getValue: el => el.value,
      original: originalState?.start_time
    },
    {
      index: 3,
      element: endTimeInput,
      getValue: el => el.value,
      original: originalState?.end_time
    },
    {
      index: 4,
      element: statusSelect,
      getValue: el => el.value,
      original: originalState?.status
    }
  ];

  listeners.forEach(item => {
    if (!item.element) return;
    item.element.addEventListener("change", (e) => {
      updateChangeState(
        item.index,
        item.getValue(item.element),
        item.original
      );
    });
  });
}

function updateChangeState(index, currentValue, originalValue) {
  originalStateChanged[index] = String(currentValue) !== String(originalValue);
  if (originalStateChanged.includes(true)) {
    refreshPrimaryButtonState();
  }
}

// ===============================
// 4) Form clearing and data loading
// ===============================

function clearReservationForm() {
  originalStateChanged.fill(false);
  setCurrentReservationId(null);
  selectedReservationId = null;
  resourceSelect.value = "";
  userSelect.value = "";
  startTimeInput.value = "";
  endTimeInput.value = "";
  statusSelect.value = "active";
  noteInput.value = "";
  setButtonEnabled(createButton, false);
}

function clearFormMessage() {
  const formMsg = document.getElementById("formMessage");
  if (!formMsg) return;
  formMsg.textContent = "";
  formMsg.classList.add("hidden");
}

function showFormMessage(type, message) {
  const el = document.getElementById("formMessage");
  if (!el) return;

  el.className = "mt-6 rounded-2xl border px-4 py-3 text-sm whitespace-pre-line";
  el.classList.remove("hidden");

  if (type === "success") {
    el.classList.add("border-emerald-200", "bg-emerald-50", "text-emerald-900");
  } else if (type === "info") {
    el.classList.add("border-amber-200", "bg-amber-50", "text-amber-900");
  } else {
    el.classList.add("border-rose-200", "bg-rose-50", "text-rose-900");
  }

  el.textContent = message;
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function convertToLocalDateTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function selectReservation(reservation) {
  originalState = { ...reservation };
  selectedReservationId = Number(reservation.id);
  setCurrentReservationId(reservation.id);

  resourceSelect.value = String(reservation.resource_id) || "";
  userSelect.value = String(reservation.user_id) || "";
  startTimeInput.value = convertToLocalDateTime(reservation.start_time) || "";
  endTimeInput.value = convertToLocalDateTime(reservation.end_time) || "";
  statusSelect.value = reservation.status || "active";
  noteInput.value = reservation.note || "";

  originalStateChanged.fill(false);
  formMode = "edit";
  renderActionButtons(role);
  highlightSelectedReservation(reservation.id);
  attachStateListeners();
  refreshPrimaryButtonState();
}

function highlightSelectedReservation(id) {
  if (!reservationListEl) return;
  const items = reservationListEl.querySelectorAll("[data-reservation-id]");
  items.forEach((el) => {
    const thisId = Number(el.dataset.reservationId);
    const isSelected = id && thisId === Number(id);
    el.classList.toggle("ring-2", isSelected);
    el.classList.toggle("ring-brand-blue/40", isSelected);
    el.classList.toggle("bg-brand-blue/5", isSelected);
  });
}

// ===============================
// 5) Data loading
// ===============================

async function loadResources() {
  try {
    const res = await fetch("/api/resources");
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error("Failed to load resources:", res.status, body);
      resourcesCache = [];
      return;
    }

    resourcesCache = Array.isArray(body.data) ? body.data : [];
    renderResourceDropdown();
  } catch (err) {
    console.error("Failed to load resources:", err);
    resourcesCache = [];
  }
}

async function loadUsers() {
  try {
    const res = await fetch("/api/auth/users");
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error("Failed to load users:", res.status, body);
      usersCache = [];
      return;
    }

    usersCache = Array.isArray(body.data) ? body.data : [];
    renderUserDropdown();
  } catch (err) {
    console.error("Failed to load users:", err);
    usersCache = [];
  }
}

async function loadReservations() {
  try {
    const res = await fetch("/api/reservations");
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error("Failed to load reservations:", res.status, body);
      renderReservationList([]);
      return;
    }

    reservationsCache = Array.isArray(body.data) ? body.data : [];
    renderReservationList(reservationsCache);
    updateReservationCount();

    // Keep selection if still valid
    const idNow = reservationIdInput?.value ? Number(reservationIdInput.value) : null;
    if (idNow && formMode === "edit") {
      const found = reservationsCache.find((x) => Number(x.id) === idNow);
      if (found) selectReservation(found);
    }
  } catch (err) {
    console.error("Failed to load reservations:", err);
    renderReservationList([]);
  }
}

// ===============================
// 6) Rendering dropdowns and lists
// ===============================

function renderResourceDropdown() {
  resourceSelect.innerHTML = '<option value="">-- Select a resource --</option>';
  resourcesCache.forEach(resource => {
    const option = document.createElement("option");
    option.value = String(resource.id);
    option.textContent = `${resource.id} - ${resource.name || "(unnamed)"}`;
    resourceSelect.appendChild(option);
  });
}

function renderUserDropdown() {
  userSelect.innerHTML = '<option value="">-- Select a user --</option>';
  usersCache.forEach(user => {
    const option = document.createElement("option");
    option.value = String(user.id);
    option.textContent = `${user.id} - ${user.email || "(no email)"}`;
    userSelect.appendChild(option);
  });
}

function renderReservationList(reservations) {
  if (!reservationListEl) return;
  
  if (reservations.length === 0) {
    reservationListEl.innerHTML = '<p class="text-xs text-black/50 py-4">No reservations yet.</p>';
    return;
  }

  reservationListEl.innerHTML = reservations
    .map((r) => {
      const startDate = r.start_time ? new Date(r.start_time).toLocaleString() : "N/A";
      const resourceName = r.resource_name || `Resource ${r.resource_id}`;
      const userEmail = r.user_email || `User ${r.user_id}`;
      
      return `
        <button
          type="button"
          data-reservation-id="${r.id}"
          class="w-full text-left rounded-2xl border border-black/10 bg-white px-4 py-3 transition hover:bg-black/5"
          title="Select reservation"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="font-semibold truncate">${resourceName}</div>
              <div class="text-xs text-black/60 truncate">${userEmail}</div>
              <div class="text-xs text-black/50 mt-1">${startDate}</div>
            </div>
            <span class="inline-flex items-center rounded-full px-2 py-1 text-xs font-semibold ${
              r.status === 'active' ? 'bg-emerald-100 text-emerald-900' :
              r.status === 'cancelled' ? 'bg-rose-100 text-rose-900' :
              'bg-amber-100 text-amber-900'
            }">
              ${r.status}
            </span>
          </div>
        </button>
      `;
    })
    .join("");

  reservationListEl.querySelectorAll("[data-reservation-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      clearFormMessage();
      const id = Number(btn.dataset.reservationId);
      const reservation = reservationsCache.find((x) => Number(x.id) === id);
      if (!reservation) return;
      selectReservation(reservation);
    });
  });
}

function updateReservationCount() {
  if (reservationCountEl) {
    reservationCountEl.textContent = reservationsCache.length;
  }
}

// ===============================
// 7) Form submission
// ===============================

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("reservationForm");
  if (!form) return;
  form.addEventListener("submit", onFormSubmit);
});

async function readResponseBody(response) {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return { ok: false, error: "Invalid JSON response" };
    }
  }

  const text = await response.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: "Non-JSON response", raw: text };
  }
}

function buildGenericErrorMessage(status, body) {
  const details = body?.details ? `\n\nDetails: ${body.details}` : "";
  const error = body?.error ? body.error : "Request failed";
  return `Server returned an error (${status}).\n\nReason: ${error}${details}`;
}

function getPayloadFromForm() {
  return {
    reservationId: reservationIdInput?.value ?? "",
    resourceId: resourceSelect.value,
    userId: userSelect.value,
    startTime: startTimeInput.value,
    endTime: endTimeInput.value,
    status: statusSelect.value || "active",
    note: noteInput.value || null,
  };
}

async function onFormSubmit(event) {
  event.preventDefault();
  const submitter = event.submitter;
  const actionValue = submitter?.value || "create";

  const payload = getPayloadFromForm();

  try {
    clearFormMessage();

    let method = "POST";
    let url = "/api/reservations";
    let body = null;

    if (actionValue === "create") {
      method = "POST";
      url = "/api/reservations";
      body = JSON.stringify({
        resourceId: Number(payload.resourceId),
        userId: Number(payload.userId),
        startTime: new Date(payload.startTime).toISOString(),
        endTime: new Date(payload.endTime).toISOString(),
        status: payload.status || "active",
        note: payload.note
      });
    } else if (actionValue === "update") {
      if (!payload.reservationId) {
        showFormMessage("error", "Update failed: missing reservation ID. Select a reservation first.");
        return;
      }
      method = "PUT";
      url = `/api/reservations/${payload.reservationId}`;
      body = JSON.stringify({
        resourceId: Number(payload.resourceId),
        userId: Number(payload.userId),
        startTime: new Date(payload.startTime).toISOString(),
        endTime: new Date(payload.endTime).toISOString(),
        status: payload.status || "active",
        note: payload.note
      });
    } else if (actionValue === "delete") {
      if (!payload.reservationId) {
        showFormMessage("error", "Delete failed: missing reservation ID. Select a reservation first.");
        return;
      }
      method = "DELETE";
      url = `/api/reservations/${payload.reservationId}`;
      body = null;
    } else {
      showFormMessage("error", `Unknown action: ${actionValue}`);
      return;
    }

    const response = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body,
    });

    const responseBody = response.status === 204 ? null : await readResponseBody(response);

    if (!response.ok) {
      if (response.status === 400) {
        showFormMessage("error", "Validation failed. Please check your input fields.");
        return;
      }

      if (response.status === 404) {
        showFormMessage("error", "Not found (404):\n\nThe reservation no longer exists. Refresh the list and try again.");
        return;
      }

      showFormMessage("error", buildGenericErrorMessage(response.status, responseBody));
      return;
    }

    // Success
    if (actionValue === "delete") {
      showFormMessage("success", `👍 Reservation successfully deleted! 🥳`);
    } else if (actionValue === "create") {
      showFormMessage("success", `👍 Reservation successfully created! 🥳`);
    } else if (actionValue === "update") {
      showFormMessage("success", `👍 Reservation successfully updated! 🥳`);
    }

    // Reset UI
    setCurrentReservationId(null);
    selectedReservationId = null;
    formMode = "create";
    clearReservationForm();
    await loadReservations();
    renderActionButtons(role);
    attachFormValidation();
  } catch (err) {
    console.error("Fetch error:", err);
    showFormMessage(
      "error",
      "Network error: Could not reach the server. Check your environment and try again."
    );
  }
}

// ===============================
// 8) Initialization
// ===============================

async function initialize() {
  renderActionButtons(role);
  attachFormValidation();
  
  await loadResources();
  await loadUsers();
  await loadReservations();
}

initialize();
