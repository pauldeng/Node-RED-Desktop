<template>
  <v-card class="pa-4 project-card">
    <div class="table-actions">
      <v-btn size="small" class="action-btn" color="grey" prepend-icon="mdi-plus" @click="openNewProject">
        New Project
      </v-btn>
    </div>

    <div class="table-actions sticky-actions">
      <v-btn size="small" class="action-btn" color="green" prepend-icon="mdi-play"
        :disabled="!selectedProjects.length" @click="controlSelected('start')">
        start
      </v-btn>

      <v-btn size="small" class="action-btn" color="red" prepend-icon="mdi-stop"
        :disabled="!selectedProjects.length" @click="controlSelected('stop')">
        stop
      </v-btn>

      <v-text-field v-model="search" label="search" density="compact" variant="outlined" hide-details clearable
        class="search-field" />
    </div>

    <div class="table-wrapper">
      <v-data-table
        v-model="selected"
        show-select
        :items="projects"
        :headers="headers"
        :search="search"
        :row-props="getRowProps"
        class="elevation-1 fixed-table"
        item-value="id"
        :items-per-page="-1"
        hide-default-footer
      >

        <template #item.name="{ item }">
          <v-chip
            size="small"
            class="ma-0 name-chip"
            text-color="white"
            :color="item.projectsStatus.color"
            @mousedown="onNameMouseDown($event, item)"
            @click="onNameClick(item)"
            @contextmenu.prevent="openContextMenu($event, item)"
          >
            <v-icon v-if="item.adminAuth" size="16" class="mr-1 name-icon"
              title="Security enabled">mdi-shield-lock</v-icon>
            <v-icon v-if="item.autoStart" size="16" class="mr-1 name-icon" title="Auto start">mdi-play</v-icon>
            <v-icon v-if="item.autoRestart" size="16" class="mr-1 name-icon" title="Auto restart">mdi-restart</v-icon>
            <v-icon v-if="item.settings?.https?.enabled" size="16" class="mr-1 name-icon"
              title="HTTPS enabled">mdi-lock</v-icon>
            <v-icon v-if="item.settings?.editorTheme?.projects?.enabled" size="16" class="mr-1 name-icon"
              title="Projects enabled">mdi-git</v-icon>
            <v-icon v-if="item.settings?.telemetry?.enabled" size="16" class="mr-1 name-icon"
              title="Telemetry enabled">mdi-chart-line</v-icon>
            {{ item.name }}
          </v-chip>
          <div class="state text-caption" :class="`text-${item.projectsStatus.color}`">{{ item.projectsStatus.text }}</div>
        </template>

        <template #item.description="{ item }">
          <div class="text-truncate" :title="item.description">{{ item.description }}</div>
          <div v-if="item.projectsStatus.lastError" class="reason text-caption text-error" :title="item.projectsStatus.lastError">
            {{ item.projectsStatus.lastError }}
          </div>
        </template>

        <template #item.actions="{ item }">
          <div class="row-actions">
            <v-btn size="small" variant="tonal" prepend-icon="mdi-monitor"
              :disabled="item.projectsStatus.text !== 'running'" @click="openProjectAction('open_editor', item)">
              Open editor
            </v-btn>
            <v-btn v-if="['stopped', 'failed'].includes(item.projectsStatus.text)" size="small" class="row-toggle" color="green"
              prepend-icon="mdi-play" @click="controlWorker('start', item)">
              Start
            </v-btn>
            <v-btn v-else size="small" class="row-toggle" color="red" prepend-icon="mdi-stop"
              :disabled="item.projectsStatus.text === 'stopping'" @click="controlWorker('stop', item)">
              Stop
            </v-btn>
          </div>
        </template>

      </v-data-table>
    </div>

  </v-card>

  <ProjectDialog v-model:model-value="dialog" :project="selectedProject" :title="dialogTitle"
    :submitLabel="dialogSubmitLabel" :submitType="dialogSubmitType" @delete="confirmDelete(selectedProject)" />

  <ProjectContextMenu
    v-model="contextMenuVisible"
    :x="contextMenuX"
    :y="contextMenuY"
    :project="contextMenuProject"
    @action="handleContextMenuAction"
  />

  <v-dialog v-model="deleteDialog" max-width="520">
    <v-card class="pa-4">
      <v-card-title class="text-h6 font-weight-bold">
        Confirm Deletion
      </v-card-title>
      <v-card-text>
        <p>Are you sure you want to delete the project <strong>{{ selectedToDelete?.name }}</strong>?</p>
        <p v-if="selectedToDelete?.gitFolder" class="mt-3">
          Your Git folder and its flows stay: {{ selectedToDelete.gitFolder }}. This deletes only the other files of the project. You cannot undo this. The folder is:
        </p>
        <p v-else class="mt-3">This also deletes all its files and flows. You cannot undo this. The folder is:</p>
        <p class="delete-folder">{{ selectedToDelete?.settings.userDir }}</p>
        <p v-if="!selectedToDelete?.gitFolder && selectedToDelete?.settings.editorTheme?.projects?.enabled" class="mt-3">
          It contains the Git clones that you made in the editor, with the work that you did not push.
        </p>
      </v-card-text>
      <v-card-actions class="justify-end">
        <v-btn color="grey" @click="deleteDialog = false">
          Cancel
        </v-btn>
        <v-btn color="red" @click="confirmDeleteYes">
          Delete
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- The name that follows the mouse during a drag -->
  <div
    v-if="isDragging && draggedItem"
    class="drag-preview-ghost"
    :style="{ top: `${dragMouseY + 12}px`, left: `${dragMouseX + 12}px` }"
  >
    <v-chip
      small
      text-color="white"
      :color="draggedItem.projectsStatus?.color || 'grey'"
      elevation="6"
    >
      <v-icon size="16" class="mr-1">mdi-drag</v-icon>
      {{ draggedItem.name }}
    </v-chip>
  </div>

</template>

<script setup>
import { computed, ref, watch, onMounted, onUnmounted } from "vue";
import { notify } from "@/utils/notify.js";
import { controlWorker, workerStatus } from "@/utils/worker.js";
import ProjectDialog from "@/components/ProjectDialog.vue";
import ProjectContextMenu from "@/components/ProjectContextMenu.vue";

const headers = [
  { title: "Name", key: "name" },
  { title: "Description", key: "description", width: "100%", cellProps: { class: "description-cell" } },
  { title: "Port", key: "uiPort" },
  { title: "", key: "actions", sortable: false },
];

var projects = ref([]);
const selected = ref([]);
const selectedProjects = computed(() => projects.value.filter(p => selected.value.includes(p.id)));
const search = ref("");
// ---------- DRAG & DROP REORDERING ----------
const isDragging = ref(false);
const draggedItem = ref(null);
const dragOverItem = ref(null);
const dragMouseX = ref(0);
const dragMouseY = ref(0);
let activeDragCleanup = null;

function getRowProps({ item }) {
  const { id } = item;
  return {
    "data-project-id": id,
    class: { "is-dragging": draggedItem.value?.id === id, "drag-over-row": dragOverItem.value?.id === id }
  };
}

function onNameMouseDown(event, item) {
  if (event.button !== 0) return; // Only left mouse button

  const startX = event.clientX;
  const startY = event.clientY;
  function onKeyDown(e) {
    if (e.key === "Escape") cleanup();
  }

  function onMouseMove(e) {
    dragMouseX.value = e.clientX;
    dragMouseY.value = e.clientY;

    if (!isDragging.value && Math.max(Math.abs(e.clientX - startX), Math.abs(e.clientY - startY)) > 3) {
      isDragging.value = true;
      draggedItem.value = item;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
    }

    if (isDragging.value) {
      // Find element under cursor
      const row = document.elementFromPoint(e.clientX, e.clientY)?.closest("tr[data-project-id]");
      const found = projects.value.find(p => p.id === row?.dataset.projectId);
      if (found && found.id !== item.id) dragOverItem.value = found;

      // Auto-scroll when cursor is near top/bottom edge of window
      const threshold = 90;
      const viewportHeight = window.innerHeight;
      if (e.clientY < threshold) {
        const speed = -Math.max(4, Math.floor((threshold - Math.max(0, e.clientY)) / 3));
        window.scrollBy(0, speed);
      } else if (e.clientY > viewportHeight - threshold) {
        const speed = Math.max(4, Math.floor((e.clientY - (viewportHeight - threshold)) / 3));
        window.scrollBy(0, speed);
      }
    }
  }

  function cleanup() {
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("keydown", onKeyDown);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    activeDragCleanup = null;

    setTimeout(() => {
      isDragging.value = false;
      draggedItem.value = null;
      dragOverItem.value = null;
    }, 50);
  }

  function onMouseUp() {
    if (dragOverItem.value) {
      const index = target => projects.value.findIndex(p => p.id === target.id);
      moveProject(index(item), index(dragOverItem.value));
    }
    cleanup();
  }

  activeDragCleanup = cleanup;
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("keydown", onKeyDown);
}

function onNameClick(item) {
  if (isDragging.value) return;
  openEditDialog(item);
}

async function moveProject(fromIndex, toIndex) {
  const updatedProjects = [...projects.value];
  const [moved] = updatedProjects.splice(fromIndex, 1);
  updatedProjects.splice(toIndex, 0, moved);

  projects.value = updatedProjects;

  const result = await window.api.put("/ctl_project_reorderProjects", { orderedIds: updatedProjects.map(p => p.id) });
  if (!result.status) notify.error(result.message);
  lastTable = ""; // show the saved order, also if the save failed
}

let renderTimer = null;

onMounted(() => {
  renderTable();
  renderTimer = setInterval(renderTable, 1000);
  document.addEventListener("visibilitychange", renderTable);
});

onUnmounted(() => {
  document.removeEventListener("visibilitychange", renderTable);
  clearInterval(renderTimer);
  activeDragCleanup?.();
});

const deleteDialog = ref(false);
const selectedToDelete = ref(null);

function confirmDelete(item) {
  selectedToDelete.value = item;
  deleteDialog.value = true;
}

async function confirmDeleteYes() {
  const { id } = selectedToDelete.value;
  dialog.value = false;
  deleteDialog.value = false;
  const result = await window.api.delete("/ctl_project_deleteProject", { id });
  if (!result.status) notify.error(result.message);
}

let refreshing = false;
let lastTable = "";

async function renderTable() {
  if (refreshing || isDragging.value || document.hidden) return;
  refreshing = true;
  try {
    const [{ projects: list }, statuses] = await Promise.all([
      window.api.get("/checkSettings"),
      window.api.get("/ctl_project_getStatus"),
    ]);
    for (const project of list) {
      // Without CPU and RAM: they change each second, and only the dialog shows them.
      const { text, color, lastError } = workerStatus(statuses, project.id);
      project.projectsStatus = { text, color, lastError };
    }

    // Only a change makes the table again.
    const table = JSON.stringify(list);
    if (table === lastTable) return;
    lastTable = table;
    projects.value = list;
  } finally {
    refreshing = false;
  }
}

const dialog = ref(false);
watch(dialog, (open) => { if (!open) renderTable(); }); // a project that opens again shows what was saved
const selectedProject = ref(null);

const dialogTitle = ref("Update");
const dialogSubmitLabel = ref("Update");
const dialogSubmitType = ref("update");

function openEditDialog(item) {
  selectedProject.value = { ...item };
  dialogTitle.value = "Update";
  dialogSubmitLabel.value = "Update";
  dialogSubmitType.value = "update";
  dialog.value = true;
}

function openNewProject() {
  const number = projects.value.length;
  const uiPort = 1880 + number;
  const url = `http://localhost:${uiPort}/red/admin`;
  selectedProject.value = { name: `Project${number}`, uiPort, UrlAdmin: url, UrlDashboard: url };

  dialogTitle.value = "New project";
  dialogSubmitLabel.value = "Save";
  dialogSubmitType.value = "new";
  dialog.value = true;
}

function controlSelected(action) {
  for (const project of selectedProjects.value) controlWorker(action, project);
}

const contextMenuVisible = ref(false);
const contextMenuX = ref(0);
const contextMenuY = ref(0);
const contextMenuProject = ref(null);

function openContextMenu(event, item) {
  event.preventDefault();
  contextMenuX.value = event.clientX;
  contextMenuY.value = event.clientY;
  contextMenuProject.value = item;
  contextMenuVisible.value = true;
}

function handleContextMenuAction({ action, project }) {
  if (action === "delete") confirmDelete(project);
  else if (["start", "stop", "restart"].includes(action)) controlWorker(action, project);
  else openProjectAction(action, project);
}

function openProjectAction(action, { id }) {
  window.api.post("/ctl_project_windows_openEditor", { action, id });
}
</script>

<style scoped>
.table-wrapper {
  overflow-x: auto;
  width: 100%;
}

/* The column takes the remaining width, and its text does not make it wider. */
:deep(.description-cell) {
  max-width: 0;
}

.state {
  text-transform: capitalize;
}

.reason {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.row-actions {
  display: flex;
  gap: 8px;
}

.row-toggle {
  width: 88px;
}

.delete-folder {
  overflow-wrap: anywhere;
  font-family: monospace;
}

.name-chip {
  cursor: pointer;
  user-select: none;
}

.name-chip:active {
  cursor: grabbing;
}

.action-btn {
  width: 160px;
  justify-content: start !important;
}

.table-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.search-field {
  max-width: 280px;
}

.project-card {
  overflow: visible !important;
}

.sticky-actions {
  position: sticky;
  top: 48px; /* Sticks right below the compact v-tabs top menu */
  z-index: 10;
  background: rgb(var(--v-theme-surface));
  /* Extend to cover card padding margins so table content scrolls behind it cleanly */
  margin-left: -16px;
  margin-right: -16px;
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 12px;
  padding-bottom: 12px;
  margin-top: -12px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

:deep(tr.is-dragging) {
  opacity: 0.35 !important;
  background-color: rgba(var(--v-theme-primary), 0.12) !important;
}

:deep(tr.drag-over-row) {
  border-top: 3px solid rgb(var(--v-theme-primary)) !important;
  border-bottom: 3px solid rgb(var(--v-theme-primary)) !important;
  background-color: rgba(var(--v-theme-primary), 0.18) !important;
}

:deep(tr.drag-over-row td) {
  background-color: rgba(var(--v-theme-primary), 0.18) !important;
}

.drag-preview-ghost {
  position: fixed;
  z-index: 99999;
  pointer-events: none;
  opacity: 0.92;
  user-select: none;
  transform: translate(0, 0);
  filter: drop-shadow(0px 4px 12px rgba(0, 0, 0, 0.4));
}
</style>
