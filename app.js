const ACTIVITIES_KEY = "yucaapp_activities";
const LOTS_KEY = "yucaapp_lots";
const BASE_PLAN_KEY = "yucaapp_base_plan";
const DEFAULT_BASE_PLAN = [
  { id: "base-1", description: "Siembra", dayOffset: 0 },
  { id: "base-2", description: "Primer riego", dayOffset: 7 },
  { id: "base-3", description: "Fertilización inicial", dayOffset: 30 },
  { id: "base-4", description: "Control de plagas", dayOffset: 45 },
  { id: "base-5", description: "Revisión general", dayOffset: 60 },
];

const lotForm = document.getElementById("lot-form");
const lotNameInput = document.getElementById("lot-name");
const lotSelect = document.getElementById("lot-select");
const selectedLotInput = document.getElementById("selected-lot");
const lotSummary = document.getElementById("lot-summary");
const scheduleTable = document.getElementById("schedule-table");
const addScheduleTaskButton = document.getElementById("add-schedule-task");
const activityForm = document.getElementById("activity-form");
const activityTaskSelect = document.getElementById("activity-task-select");
const tableBody = document.getElementById("activity-table");
const filterText = document.getElementById("filter-text");
const historyLotFilter = document.getElementById("history-lot-filter");
const clearFilterButton = document.getElementById("clear-filter");
const clearAllButton = document.getElementById("clear-all");

function loadActivities() {
  const saved = localStorage.getItem(ACTIVITIES_KEY);
  return saved ? JSON.parse(saved) : [];
}

function saveActivities(activities) {
  localStorage.setItem(ACTIVITIES_KEY, JSON.stringify(activities));
}

function normalizeLot(lot) {
  const basePlan = loadBasePlan();
  const openDate = lot.openDate || (lot.createdAt ? lot.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10));

  const schedule = (lot.schedule || basePlan).map((task, index) => {
    const normalizedId = task.id || generateId();
    const description = task.description || (basePlan[index] && basePlan[index].description) || "Actividad";
    const dayOffset = task.dayOffset != null ? task.dayOffset : (basePlan.find((base) => base.description === description)?.dayOffset ?? index * 7);
    const dueDate = task.dueDate || formatDate(addDays(openDate, dayOffset));

    return {
      ...task,
      id: normalizedId,
      description,
      dayOffset,
      dueDate,
      done: Boolean(task.done),
    };
  });

  return {
    ...lot,
    openDate,
    schedule,
  };
}

function loadLots() {
  const saved = localStorage.getItem(LOTS_KEY);
  const loadedLots = saved ? JSON.parse(saved) : [];
  const normalizedLots = loadedLots.map(normalizeLot);

  if (JSON.stringify(normalizedLots) !== JSON.stringify(loadedLots)) {
    saveLots(normalizedLots);
  }

  return normalizedLots;
}

function saveLots(lots) {
  localStorage.setItem(LOTS_KEY, JSON.stringify(lots));
}

function generateId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadBasePlan() {
  const saved = localStorage.getItem(BASE_PLAN_KEY);
  return saved ? JSON.parse(saved) : DEFAULT_BASE_PLAN;
}

function saveBasePlan(tasks) {
  localStorage.setItem(BASE_PLAN_KEY, JSON.stringify(tasks));
}

function createDefaultSchedule(openDate) {
  const basePlan = loadBasePlan();
  return basePlan.map((task) => ({
    ...task,
    id: generateId(),
    dueDate: formatDate(addDays(openDate, task.dayOffset)),
    done: false,
  }));
}

function addDays(dateString, days) {
  const date = new Date(dateString);
  date.setDate(date.getDate() + days);
  return date;
}

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getActiveLot() {
  const selectedId = lotSelect.value;
  if (!selectedId) {
    return null;
  }

  return loadLots().find((lot) => lot.id === selectedId) || null;
}

function renderLotSelect() {
  const lots = loadLots();
  const previousSelection = lotSelect.value;
  lotSelect.innerHTML = "";

  const emptyOption = document.createElement("option");
  emptyOption.value = "";
  emptyOption.textContent = lots.length ? "Selecciona un lote" : "No hay lotes";
  lotSelect.appendChild(emptyOption);

  lots.forEach((lot) => {
    const option = document.createElement("option");
    option.value = lot.id;
    option.textContent = lot.name;
    lotSelect.appendChild(option);
  });

  if (previousSelection && lots.some((lot) => lot.id === previousSelection)) {
    lotSelect.value = previousSelection;
  } else if (lots.length) {
    lotSelect.value = lots[0].id;
  }
}

function renderHistoryLotFilter() {
  const lots = loadLots();
  const selectedValue = historyLotFilter.value;
  historyLotFilter.innerHTML = "";

  const allOption = document.createElement("option");
  allOption.value = "";
  allOption.textContent = "Todos";
  historyLotFilter.appendChild(allOption);

  lots.forEach((lot) => {
    const option = document.createElement("option");
    option.value = lot.id;
    option.textContent = lot.name;
    historyLotFilter.appendChild(option);
  });

  if (selectedValue && lots.some((lot) => lot.id === selectedValue)) {
    historyLotFilter.value = selectedValue;
  }
}

function renderSelectedLot() {
  const activeLot = getActiveLot();
  selectedLotInput.value = activeLot ? activeLot.name : "";
  selectedLotInput.placeholder = activeLot ? "" : "Selecciona un lote primero";
  renderLotSummary();
  renderScheduleTasks();
  renderActivityTaskOptions();
}

function renderActivityTaskOptions() {
  const activeLot = getActiveLot();
  activityTaskSelect.innerHTML = "";

  const emptyOption = document.createElement("option");
  emptyOption.value = "";
  emptyOption.textContent = activeLot ? "Selecciona una tarea del plan" : "Selecciona un lote primero";
  activityTaskSelect.appendChild(emptyOption);

  if (!activeLot) {
    activityTaskSelect.disabled = true;
    return;
  }

  activeLot.schedule.forEach((task) => {
    const option = document.createElement("option");
    option.value = task.id;
    option.textContent = `${task.description} (${task.dayOffset} días)`;
    if (task.done) {
      option.textContent += " — completada";
    }
    activityTaskSelect.appendChild(option);
  });

  activityTaskSelect.disabled = false;
}

function renderLotSummary() {
  const activeLot = getActiveLot();

  if (!activeLot) {
    lotSummary.innerHTML = `
      <p class="helper-text">Crea un lote para ver su cronograma y registrar actividades.</p>
    `;
    return;
  }

  const doneCount = activeLot.schedule.filter((task) => task.done).length;
  const pendingCount = activeLot.schedule.length - doneCount;

  lotSummary.innerHTML = `
    <div class="lot-summary-grid">
      <div><strong>Lote:</strong> ${activeLot.name}</div>
      <div><strong>Creación:</strong> ${new Date(activeLot.createdAt).toLocaleDateString()}</div>
      <div><strong>Tareas:</strong> ${activeLot.schedule.length}</div>
      <div><strong>Pendientes:</strong> ${pendingCount}</div>
    </div>
  `;
}

function renderScheduleTasks() {
  const activeLot = getActiveLot();
  scheduleTable.innerHTML = "";

  if (!activeLot) {
    scheduleTable.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 16px; color: #6b7280;">Selecciona o crea un lote para ver su cronograma.</td>
      </tr>
    `;
    addScheduleTaskButton.disabled = true;
    return;
  }

  addScheduleTaskButton.disabled = false;

  if (activeLot.schedule.length === 0) {
    scheduleTable.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 16px; color: #6b7280;">No hay tareas en el cronograma. Agrega una tarea para mantener el plan.</td>
      </tr>
    `;
    return;
  }

  activeLot.schedule.forEach((task) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${task.description}</td>
      <td>${task.dayOffset != null ? `${task.dayOffset} días` : "-"}</td>
      <td>${task.dueDate || "-"}</td>
      <td><span class="status-pill ${task.done ? "done" : "pending"}">${task.done ? "Completada" : "Pendiente"}</span></td>
      <td class="task-actions">
        <button type="button" class="small" data-action="toggle">${task.done ? "Desmarcar" : "Completar"}</button>
        <button type="button" class="small" data-action="edit">Editar</button>
        <button type="button" class="small danger" data-action="delete">Eliminar</button>
      </td>
    `;

    row.querySelector("[data-action='toggle']").addEventListener("click", () => {
      toggleScheduleTask(task.id);
    });

    row.querySelector("[data-action='edit']").addEventListener("click", () => {
      editScheduleTask(task.id);
    });

    row.querySelector("[data-action='delete']").addEventListener("click", () => {
      deleteScheduleTask(task.id);
    });

    scheduleTable.appendChild(row);
  });
}

function saveLot(updatedLot) {
  const lots = loadLots().map((lot) => (lot.id === updatedLot.id ? updatedLot : lot));
  saveLots(lots);
  renderLotSelect();
  lotSelect.value = updatedLot.id;
  renderSelectedLot();
  renderHistoryLotFilter();
}

function renderBasePlan() {
  const basePlan = loadBasePlan();
  const table = document.getElementById("base-plan-table");
  table.innerHTML = "";

  if (basePlan.length === 0) {
    table.innerHTML = `
      <tr>
        <td colspan="3" style="text-align:center; padding: 16px; color: #6b7280;">No hay tareas base definidas. Agrega una tarea base para que cada lote tenga un plan inicial.</td>
      </tr>
    `;
    return;
  }

  basePlan.forEach((task) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${task.description}</td>
      <td>${task.dayOffset} días</td>
      <td class="task-actions">
        <button type="button" class="small" data-action="edit-base" data-id="${task.id}">Editar</button>
        <button type="button" class="small danger" data-action="delete-base" data-id="${task.id}">Eliminar</button>
      </td>
    `;

    row.querySelector("[data-action='edit-base']").addEventListener("click", () => {
      editBaseTask(task.id);
    });
    row.querySelector("[data-action='delete-base']").addEventListener("click", () => {
      deleteBaseTask(task.id);
    });

    table.appendChild(row);
  });
}

function addBaseTask() {
  const description = prompt("Nombre de la tarea base:", "" );
  if (!description) {
    return;
  }

  const dayOffsetInput = prompt("Días desde la apertura del lote:", "0");
  const dayOffset = dayOffsetInput != null ? parseInt(dayOffsetInput, 10) : null;
  if (!Number.isInteger(dayOffset) || dayOffset < 0) {
    alert("Ingresa un número válido de días.");
    return;
  }

  const basePlan = loadBasePlan();
  basePlan.push({
    id: generateId(),
    description: description.trim(),
    dayOffset,
  });

  saveBasePlan(basePlan);
  renderBasePlan();
}

function editBaseTask(taskId) {
  const basePlan = loadBasePlan();
  const task = basePlan.find((item) => item.id === taskId);
  if (!task) {
    return;
  }

  const description = prompt("Editar nombre de tarea base:", task.description);
  if (!description) {
    return;
  }

  const dayOffsetInput = prompt("Días desde la apertura del lote:", String(task.dayOffset));
  const dayOffset = dayOffsetInput != null ? parseInt(dayOffsetInput, 10) : null;
  if (!Number.isInteger(dayOffset) || dayOffset < 0) {
    alert("Ingresa un número válido de días.");
    return;
  }

  const updatedPlan = basePlan.map((item) =>
    item.id === taskId ? { ...item, description: description.trim(), dayOffset } : item
  );

  saveBasePlan(updatedPlan);
  renderBasePlan();
}

function deleteBaseTask(taskId) {
  if (!confirm("¿Eliminar esta tarea del plan base?")) {
    return;
  }

  const basePlan = loadBasePlan().filter((item) => item.id !== taskId);
  saveBasePlan(basePlan);
  renderBasePlan();
}

function restoreBasePlanForActiveLot() {
  const activeLot = getActiveLot();
  if (!activeLot) {
    alert("Selecciona un lote primero.");
    return;
  }

  if (!confirm("¿Restaurar el cronograma base para este lote? Las tareas existentes se reemplazarán.")) {
    return;
  }

  const updatedLot = {
    ...activeLot,
    schedule: createDefaultSchedule(activeLot.openDate),
  };

  saveLot(updatedLot);
}

function addLot(name) {
  const trimmedName = name.trim();
  if (!trimmedName) {
    return;
  }

  const lots = loadLots();
  if (lots.some((lot) => lot.name.toLowerCase() === trimmedName.toLowerCase())) {
    alert("Ya existe un lote con ese nombre.");
    return;
  }

  const openDate = new Date().toISOString().slice(0, 10);
  const newLot = {
    id: generateId(),
    name: trimmedName,
    createdAt: new Date().toISOString(),
    openDate,
    schedule: createDefaultSchedule(openDate),
  };

  lots.unshift(newLot);
  saveLots(lots);
  renderLotSelect();
  lotSelect.value = newLot.id;
  renderSelectedLot();
  renderHistoryLotFilter();
}

function calculateDueDate(openDate, dayOffset) {
  if (dayOffset == null || Number.isNaN(dayOffset)) {
    return "";
  }
  return formatDate(addDays(openDate, dayOffset));
}

function addScheduleTask() {
  const activeLot = getActiveLot();
  if (!activeLot) {
    return;
  }

  const description = prompt("Nombre de la tarea:", "" );
  if (!description) {
    return;
  }

  const dayOffsetInput = prompt("Días desde la apertura del lote:", "0");
  const dayOffset = dayOffsetInput != null ? parseInt(dayOffsetInput, 10) : null;

  activeLot.schedule.push({
    id: generateId(),
    description: description.trim(),
    dayOffset: Number.isInteger(dayOffset) ? dayOffset : null,
    dueDate: Number.isInteger(dayOffset) ? calculateDueDate(activeLot.openDate, dayOffset) : "",
    done: false,
  });

  saveLot(activeLot);
}

function toggleScheduleTask(taskId) {
  const activeLot = getActiveLot();
  if (!activeLot) {
    return;
  }

  const updatedSchedule = activeLot.schedule.map((task) =>
    task.id === taskId ? { ...task, done: !task.done } : task
  );

  saveLot({ ...activeLot, schedule: updatedSchedule });
}

function editScheduleTask(taskId) {
  const activeLot = getActiveLot();
  if (!activeLot) {
    return;
  }

  const task = activeLot.schedule.find((item) => item.id === taskId);
  if (!task) {
    return;
  }

  const description = prompt("Editar nombre de tarea:", task.description);
  if (!description) {
    return;
  }

  const dayOffsetInput = prompt("Días desde la apertura del lote:", task.dayOffset != null ? String(task.dayOffset) : "");
  const dayOffset = dayOffsetInput != null ? parseInt(dayOffsetInput, 10) : null;
  const dueDate = Number.isInteger(dayOffset)
    ? calculateDueDate(activeLot.openDate, dayOffset)
    : task.dueDate || "";

  const updatedSchedule = activeLot.schedule.map((item) =>
    item.id === taskId
      ? {
          ...item,
          description: description.trim(),
          dayOffset: Number.isInteger(dayOffset) ? dayOffset : item.dayOffset,
          dueDate,
        }
      : item
  );

  saveLot({ ...activeLot, schedule: updatedSchedule });
}

function deleteScheduleTask(taskId) {
  const activeLot = getActiveLot();
  if (!activeLot) {
    return;
  }

  if (!confirm("¿Eliminar esta tarea del cronograma?")) {
    return;
  }

  const updatedSchedule = activeLot.schedule.filter((task) => task.id !== taskId);
  saveLot({ ...activeLot, schedule: updatedSchedule });
}

function renderActivities() {
  const activities = loadActivities();
  const filterValue = filterText.value.trim().toLowerCase();
  const lotFilterValue = historyLotFilter.value;

  const visible = activities.filter((item) => {
    const textMatches =
      !filterValue ||
      item.activity.toLowerCase().includes(filterValue) ||
      item.notes.toLowerCase().includes(filterValue);
    const lotMatches = !lotFilterValue || item.lotId === lotFilterValue;
    return textMatches && lotMatches;
  });

  tableBody.innerHTML = "";

  if (visible.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 16px; color: #6b7280;">No hay actividades registradas.</td>
      </tr>
    `;
    return;
  }

  visible.forEach((activity) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${activity.date}</td>
      <td>${activity.activity}</td>
      <td>${activity.lotName}</td>
      <td>${activity.notes}</td>
      <td><button type="button" data-id="${activity.id}">Eliminar</button></td>
    `;

    row.querySelector("button").addEventListener("click", () => {
      deleteActivity(activity.id);
    });

    tableBody.appendChild(row);
  });
}

function addActivity(activity) {
  const activities = loadActivities();
  activities.unshift(activity);
  saveActivities(activities);
  renderActivities();
}

function deleteActivity(id) {
  const activities = loadActivities().filter((activity) => activity.id !== id);
  saveActivities(activities);
  renderActivities();
}

lotForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addLot(lotNameInput.value);
  lotForm.reset();
});

lotSelect.addEventListener("change", renderSelectedLot);
addScheduleTaskButton.addEventListener("click", addScheduleTask);
const addBaseTaskButton = document.getElementById("add-base-task");
const restoreBasePlanButton = document.getElementById("restore-base-plan");
addBaseTaskButton.addEventListener("click", addBaseTask);
restoreBasePlanButton.addEventListener("click", restoreBasePlanForActiveLot);

activityForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const activeLot = getActiveLot();
  if (!activeLot) {
    alert("Selecciona un lote antes de registrar una actividad.");
    return;
  }

  const selectedTaskId = activityTaskSelect.value;
  const selectedTask = activeLot.schedule.find((task) => task.id === selectedTaskId);
  if (!selectedTask) {
    alert("Selecciona una tarea planificada para registrar la actividad.");
    return;
  }

  const activity = {
    id: generateId(),
    date: document.getElementById("date").value,
    activity: selectedTask.description,
    taskId: selectedTask.id,
    lotId: activeLot.id,
    lotName: activeLot.name,
    notes: document.getElementById("notes").value.trim(),
  };

  if (!activity.date) {
    return;
  }

  const updatedSchedule = activeLot.schedule.map((task) =>
    task.id === selectedTaskId ? { ...task, done: true } : task
  );

  saveLot({ ...activeLot, schedule: updatedSchedule });
  addActivity(activity);
  activityForm.reset();
  renderSelectedLot();
});

filterText.addEventListener("input", renderActivities);
historyLotFilter.addEventListener("change", renderActivities);
clearFilterButton.addEventListener("click", () => {
  filterText.value = "";
  historyLotFilter.value = "";
  renderActivities();
});
clearAllButton.addEventListener("click", () => {
  if (!confirm("¿Borrar todas las actividades? Esta acción no se puede deshacer.")) {
    return;
  }
  saveActivities([]);
  renderActivities();
});

renderLotSelect();
renderHistoryLotFilter();
renderSelectedLot();
renderBasePlan();
renderActivities();
