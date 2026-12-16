<template>
  <v-dialog
    :model-value="visible"
    @update:model-value="requestClose"
    :width="dialogWidth"
    :max-width="dialogMaxWidth"
    content-class="project-dialog-overlay-content"
  >
    <v-card class="project-dialog-card--fixed">
      <v-toolbar flat density="compact">
        <v-toolbar-title>{{ dialogTitle }}</v-toolbar-title>
        <v-spacer />
        <v-btn icon aria-label="Close" @click="requestClose"><v-icon>mdi-close</v-icon></v-btn>
      </v-toolbar>

      <div v-if="submitType === 'update'" class="panel-tabs-wrapper">
        <v-tabs density="compact" class="ma-0 pa-0" v-model="activePanel">
          <v-tab value="settings">SETTINGS</v-tab>
          <v-tab value="info">INFO</v-tab>
          <v-tab value="log">LOG</v-tab>
          <v-tab v-if="isProjectRunning || editorUrl !== null" value="editor">EDITOR</v-tab>
          <v-tab v-if="isProjectRunning" value="dashboard">DASHBOARD</v-tab>
        </v-tabs>
      </div>

      <v-card-text
        :class="{
          'project-dialog-body--fixed': submitType === 'update',
          'project-dialog-body--fill-panel': isPreviewPanel
        }"
      >
        <div
          v-if="submitType === 'update'"
          :class="{
            'project-dialog-panel-host': true,
            'project-dialog-panel-host--fill': isPreviewPanel
          }"
        >
          <!-- Only hidden on the other tabs: if it is removed, the flow changes in it are lost. -->
          <ProjectDialogPreviewPanel
            v-if="editorUrl !== null"
            v-show="activePanel === 'editor'"
            panel-type="editor"
            :url="editorUrl"
          />

          <ProjectDialogLog
            v-if="activePanel === 'log'"
            v-model:position="logPosition"
            class="project-dialog-log-fill"
            :project-id="local.id"
          />

          <ProjectDialogPreviewPanel
            v-else-if="activePanel === 'dashboard' && isProjectRunning"
            panel-type="dashboard"
            :url="local.UrlDashboard"
          />

          <ProjectDialogInfo
            v-else-if="activePanel === 'info'"
            :projects-status="local.projectsStatus || workerStatus([])"
            @open-action="onButtonOpenEditor"
            @confirm-delete="emit('delete')"
            @open-shortcut="shortcutDialog = true"
          />

          <ProjectDialogSettings
            v-else-if="activePanel === 'settings'"
            :local="local"
            :errors="errors"
            :submit-type="submitType"
          />
        </div>

        <ProjectDialogSettings v-else :local="local" :errors="errors" :submit-type="submitType" />
      </v-card-text>

      <v-card-actions v-if="!isPreviewPanel" class="project-dialog-actions">
        <v-spacer />
        <v-btn variant="text" color="grey" @click="requestClose">Cancel</v-btn>
        <v-btn color="success" @click="onSave">{{ submitLabel }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="closeWarning" max-width="420">
    <v-card>
      <v-card-title class="text-h6">
        Close the editor?
      </v-card-title>

      <v-card-text>
        Changes that you did not deploy will be lost.
      </v-card-text>

      <v-card-actions>
        <v-spacer />

        <v-btn color="grey" @click="closeWarning = false">
          Keep open
        </v-btn>

        <v-btn color="red" @click="onClose">
          Close editor
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <ProjectShortcutDialog
    v-model="shortcutDialog"
    :project-id="local.id"
    :project-name="local.name"
    :project-description="local.description"
  />
</template>

<script setup>
import { reactive, watch, ref, toRaw, onUnmounted, computed } from "vue";
import { notify } from "@/utils/notify.js";
import { controlWorker, workerStatus } from "@/utils/worker.js";
import ProjectDialogSettings from "@/components/ProjectDialogSettings.vue";
import ProjectDialogInfo from "@/components/ProjectDialogInfo.vue";
import ProjectDialogLog from "@/components/ProjectDialogLog.vue";
import ProjectDialogPreviewPanel from "@/components/ProjectDialogPreviewPanel.vue";
import ProjectShortcutDialog from "@/components/ProjectShortcutDialog.vue";

const props = defineProps({
  modelValue: Boolean,
  project: Object,
  title: String,
  submitLabel: String,
  submitType: String
});

const dialogTitle = computed(() => {
  const baseTitle = props.title || "";
  if (props.submitType === "update" && local.name) {
    return `${baseTitle} - ${local.name}`;
  }
  return baseTitle;
});
const isProjectRunning = computed(() => local.projectsStatus?.text === "running");
const isPreviewPanel = computed(
  () => props.submitType === "update" && ["log", "editor", "dashboard"].includes(activePanel.value)
);
// Dialog is always wide in update mode; only log/editor/dashboard go full-height
const dialogWidth = computed(() => (props.submitType === "update" ? "calc(100vw - 32px)" : null));
const dialogMaxWidth = computed(() => (props.submitType === "update" ? "calc(100vw - 32px)" : 980));

const emit = defineEmits(["update:modelValue", "delete"]);

const visible = ref(props.modelValue);
const activePanel = ref("settings");
// Set at the first use of the EDITOR tab. A copy, because an edit of the URL in the form must not reload the editor.
const editorUrl = ref(null);
const closeWarning = ref(false);
const logPosition = ref(null);

const errors = reactive({
  name: [],
  version: [],
  uiPort: [],
  httpAdminRoot: [],
  httpNodeRoot: [],
  flowFile: [],
  StaticFolder: [],
  adminTitle: [],
  UrlAdmin: [],
  UrlDashboard: [],
  httpsKey: [],
  httpsCert: [],
  user: [],
  password: []
});

// The defaults of a new project.
const local = reactive({
  id: null,
  name: "",
  uiPort: null,
  autoStart: false,
  autoRestart: true,
  UrlAdmin: "",
  UrlDashboard: "",
  adminAuth: false,
  description: "",
  version: "0.0.1",
  projectsStatus: null,
  gitFolder: "",
  git: {}, // the result of "Open Git folder" for a new project
  settings: {
    flowFile: "flows.json",
    httpAdminRoot: "/red/admin",
    httpNodeRoot: "/",
    editorTheme: { page: { title: "" }, projects: { enabled: false } },
    adminAuth: { users: [{ username: "", password: "", permissions: "*" }] },
    StaticFolder: "static",
    https: { enabled: false, key: "", cert: "" }
  }
});

const emptyProject = JSON.stringify(local);

let statusTimer = null;

// The main process shows the warning (will-prevent-unload).
function onBeforeUnload(event) {
  if (editorUrl.value !== null) event.preventDefault();
}
window.addEventListener("beforeunload", onBeforeUnload);

onUnmounted(() => {
  window.removeEventListener("beforeunload", onBeforeUnload);
  stopStatusPolling();
});

watch(() => props.modelValue, (v) => v ? (visible.value = true) : onClose());
watch(() => visible.value, (v) => emit("update:modelValue", v));

watch(
  () => props.project,
  (p) => {
    if (!p) return;
    // Start from the defaults, or values from the last project opened would carry over.
    Object.assign(local, JSON.parse(emptyProject), JSON.parse(JSON.stringify(p)));
    if (!local.settings.adminAuth?.users?.length) local.settings.adminAuth = JSON.parse(emptyProject).settings.adminAuth;
    if (!p.settings) local.settings.editorTheme.page.title = p.name; // a new project
    activePanel.value = "settings";
    logPosition.value = null;
  },
  { immediate: true }
);

watch(
  () => visible.value,
  (v) => {
    if (v && props.submitType === "update") {
      startStatusPolling();
    } else {
      stopStatusPolling();
    }
  },
  { immediate: true }
);

watch(
  () => activePanel.value,
  (panel) => {
    if (panel === "editor") editorUrl.value ??= local.UrlAdmin;
  }
);

watch(
  () => isProjectRunning.value,
  (running) => {
    if (!running && activePanel.value === "dashboard") {
      activePanel.value = "settings";
    }
  }
);

function validate() {
  Object.keys(errors).forEach((k) => (errors[k] = []));

  const check = (valid, field, message) => { if (!valid) errors[field].push(message); };
  const { settings } = local;
  const url = /^(https?:\/\/)[^\s/$.?#].[^\s]*$/i;

  check(local.name.trim(), "name", "Name cannot be empty.");
  check(local.version?.trim(), "version", "Version cannot be empty.");
  check(local.uiPort > 0, "uiPort", "Invalid port.");
  check(url.test(local.UrlAdmin), "UrlAdmin", "Invalid Admin URL.");
  check(url.test(local.UrlDashboard), "UrlDashboard", "Invalid Dashboard URL.");
  check(/^\//.test(settings.httpAdminRoot), "httpAdminRoot", "Must start with '/'.");
  check(/^\//.test(settings.httpNodeRoot), "httpNodeRoot", "Must start with '/'.");
  check(local.gitFolder || /^[\w\-. ]+$/.test(settings.flowFile), "flowFile", "Invalid file name.");
  check(settings.StaticFolder?.trim(), "StaticFolder", "Static folder cannot be empty.");
  check(settings.editorTheme.page.title.trim(), "adminTitle", "Title cannot be empty.");

  if (settings.https.enabled) {
    check(settings.https.key?.trim(), "httpsKey", "Key file is required when HTTPS is enabled.");
    check(settings.https.cert?.trim(), "httpsCert", "Cert file is required when HTTPS is enabled.");
  }

  if (local.adminAuth) {
    const names = settings.adminAuth.users.map((user) => String(user.username ?? "").trim().toLowerCase());
    settings.adminAuth.users.forEach((user, index) => {
      const name = names[index];
      check(name, "user", `User ${index + 1} cannot be empty.`);
      check(!name || names.filter((other) => other === name).length === 1, "user", `User ${index + 1} has a duplicate username.`);
      check(user.password?.trim(), "password", `Password ${index + 1} cannot be empty.`);
    });
  }

  const ok = Object.values(errors).every((messages) => !messages.length);
  if (!ok) notify.error("There are errors in the form. Check the fields.");
  return ok;
}

function onButtonOpenEditor(action, fullscreen = false) {
  const worker = action.match(/^(start|stop|restart)_project$/);
  if (worker) return controlWorker(worker[1], local);

  window.api.post("/ctl_project_windows_openEditor", { action, id: local.id, fullscreen });
}

const shortcutDialog = ref(false);

async function onSave() {
  if (!validate()) return;

  const result = props.submitType === "new"
    ? await window.api.post("/ctl_project_addProject", toRaw(local))
    : await window.api.put("/ctl_project_updateProject", toRaw(local));

  if (!result.status) {
    if (result.field) errors[result.field] = [result.message];
    notify.error(result.message);
    return;
  }
  notify.success("Project saved successfully");
  requestClose();
}

function requestClose() {
  if (editorUrl.value === null) onClose();
  else closeWarning.value = true;
}

function onClose() {
  closeWarning.value = false;
  editorUrl.value = null;
  activePanel.value = "settings";
  visible.value = false;
}

function startStatusPolling() {
  stopStatusPolling();
  const refresh = async () => {
    const { id } = local;
    if (!id || document.hidden) return;
    const list = await window.api.get("/ctl_project_getStatus");
    if (id === local.id) local.projectsStatus = workerStatus(list, id);
  };
  refresh();
  statusTimer = setInterval(refresh, 1000);
}

function stopStatusPolling() {
  clearInterval(statusTimer);
}
</script>

<style scoped>
:deep(.project-dialog-overlay-content) {
  margin: 0;
  height: 100vh;
  max-height: 100vh;
}

.project-dialog-card--fixed {
  width: 100%;
  max-width: 100%;
  height: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
}

.project-dialog-body--fixed {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.project-dialog-body--fill-panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.project-dialog-actions {
  flex-shrink: 0;
}

.project-dialog-log-fill {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
}

.project-dialog-panel-host {
  width: 100%;
}

.project-dialog-panel-host--fill {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
}

.panel-tabs-wrapper {
  width: 100%;
}
</style>
