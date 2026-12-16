<template>
  <v-card class="settings-card pa-4">
          <h3 class="subheading">Project start window</h3>

          <v-row class="mt-4 align-center">
            <v-checkbox v-model="settingsJson.app.startupProjectWindow.enabled" density="compact" label="enabled" />
          </v-row>

          <v-row class="align-center">
            <v-checkbox v-model="settingsJson.app.startupProjectWindow.fullscreen" density="compact" label="full screen" />
          </v-row>

          <!-- SELECT PROJECT -->
          <div class="field-label">Select Project</div>
          <v-select class="mb-4" :items="projects" item-title="name" item-value="id"
            v-model="settingsJson.app.startupProjectWindow.id" @update:model-value="fillUrl" density="comfortable" hide-details="auto"
            :error="errors.project.length > 0" :error-messages="errors.project" />

          <div class="field-label">initial url</div>
          <v-text-field v-model="settingsJson.app.startupProjectWindow.url" hide-details="auto" class="mb-6"
            :error="errors.url.length > 0" :error-messages="errors.url" />

          <h3 class="subheading">Redudancy</h3>

          <v-row class="mb-2 align-center">
            <v-checkbox v-model="settingsJson.redundancy.enabled" label="Enabled redudancy" />
          </v-row>

          <div class="muted small">Application-level redundancy</div>

          <v-select class="mb-4 mt-2" :items="['primary', 'secondary']" v-model="settingsJson.redundancy.type"
            density="comfortable" hide-details />

          <div class="field-label">IP server</div>
          <v-text-field v-model="settingsJson.redundancy.ip" hide-details="auto" class="mb-1" :error="errors.ip.length > 0"
            :error-messages="errors.ip" />
          <div class="muted small mb-4">Primary→secondary IP. secondary→primary IP.</div>

          <div class="field-label">PORT UDP</div>
          <v-text-field type="number" v-model="settingsJson.redundancy.port" hide-details="auto" class="mb-6"
            :error="errors.port.length > 0" :error-messages="errors.port" />

          <v-checkbox v-model="settingsJson.app.keepAwake" label="Keep this PC awake while the app runs" persistent-hint
            hint="The screen can still turn off. If you close the lid or select Sleep, the PC can still sleep." />
          <v-checkbox v-if="isWindows && isPortable" v-model="settingsJson.app.openAtLogin" label="Start when I sign in to Windows" />

          <div class="field-label">Theme</div>
          <v-select class="mb-6" :items="themeOptions" item-title="title" item-value="value"
            v-model="settingsJson.app.theme" density="comfortable" hide-details />

          <v-checkbox v-if="isPortable" class="mb-6" v-model="settingsJson.app.checkVersions" label="Check for new versions at the start" persistent-hint
            hint="The app asks GitHub, and GitHub sees your IP address." />

          <div v-if="isWindows">
            <h3 class="subheading mt-8">Windows service</h3>

            <div class="field-label mt-4">Service Name / ID</div>
            <v-text-field v-model="settingsJson.app.service.name" hide-details="auto" class="mb-4"
              :error="errors.serviceName.length > 0" :error-messages="errors.serviceName" />

            <div class="field-label">Description</div>
            <v-text-field v-model="settingsJson.app.service.description" hide-details="auto" class="mb-4"
              :error="errors.serviceDescription.length > 0" :error-messages="errors.serviceDescription" />

            <div class="field-label">Startup Mode</div>
            <v-select class="mb-4" :items="['Automatic', 'Manual', 'Disabled', 'Delayed']"
              v-model="settingsJson.app.service.startMode" density="comfortable" hide-details />

            <div class="field-label">On Failure Action</div>
            <v-select class="mb-4" :items="['restart', 'reboot', 'none']"
              v-model="settingsJson.app.service.onFailureAction" density="comfortable" hide-details />

            <div class="field-label">On Failure Delay</div>
            <v-text-field v-model="settingsJson.app.service.onFailureDelay" hide-details="auto" class="mb-4"
              placeholder="e.g. 5 sec" :error="errors.serviceOnFailureDelay.length > 0" :error-messages="errors.serviceOnFailureDelay" />

            <div class="field-label">Log Mode</div>
            <v-select class="mb-4" :items="['roll', 'roll-by-size', 'none', 'append', 'reset']"
              v-model="settingsJson.app.service.logMode" density="comfortable" hide-details />

            <div v-if="settingsJson.app.service.logMode === 'roll-by-size'">
              <div class="field-label">Log Size Threshold (KB)</div>
              <v-text-field type="number" v-model.number="settingsJson.app.service.logSizeThreshold" hide-details="auto" class="mb-1"
                placeholder="10240" :error="errors.serviceLogSizeThreshold.length > 0" :error-messages="errors.serviceLogSizeThreshold" />
              <div class="muted small mb-4">Size threshold in KB before rolling (default: 10240 KB = 10 MB).</div>

              <div class="field-label">Keep Files</div>
              <v-text-field type="number" v-model.number="settingsJson.app.service.logKeepFiles" hide-details="auto" class="mb-4"
                placeholder="5" :error="errors.serviceLogKeepFiles.length > 0" :error-messages="errors.serviceLogKeepFiles" />
            </div>

            <v-row class="mt-3" gap="3">
              <v-col cols="auto">
                <v-btn size="small" class="action-btn" color="grey" prepend-icon="mdi-plus" @click="service('install')">
                  Install service
                </v-btn>
              </v-col>
              <v-col cols="auto">
                <v-btn size="small" class="action-btn" color="grey" prepend-icon="mdi-delete" @click="service('delete')">
                  Delete service
                </v-btn>
              </v-col>
            </v-row>
          </div>

          <v-row class="mt-6">
            <v-col cols="auto">
              <v-btn size="small" class="action-btn" color="grey" prepend-icon="mdi-content-save" @click="save">Save</v-btn>
            </v-col>
          </v-row>


          <v-divider class="my-6"></v-divider>
          <div class="text-center text-caption text-grey">
            Version: {{ appVersion }}
          </div>
  </v-card>
</template>

<script setup>
import { reactive, onMounted, ref } from "vue";
import { useTheme } from "vuetify";
import { notify } from "@/utils/notify.js";

const theme = useTheme();

const isWindows = window.api?.isWindows ? window.api.isWindows() : false;
const appVersion = ref("");
const isPortable = ref(false);

// JSON base
const settingsJson = reactive({
  app: {
    name: null,
    version: null,
    theme: "dark",
    openAtLogin: false,
    keepAwake: false,
    checkVersions: true,
    startupProjectWindow: {
      enabled: null,
      fullscreen: false,
      id: null,
      url: null,
    },
    description: null,
    service: {
      name: "Node-RED-Desktop",
      description: "Node-RED-Desktop",
      onFailureAction: "restart",
      onFailureDelay: "5 sec",
      startMode: "Automatic",
      logMode: "roll",
      logSizeThreshold: 10240,
      logKeepFiles: 5
    }
  },
  redundancy: {
    enabled: false,
    type: null,
    ip: null,
    port: null,
  }
});

// theme options
const themeOptions = [
  { title: "Dark", value: "dark" },
  { title: "Light", value: "light" },
  { title: "System default", value: "system" }
];

// lista de projetos
const projects = ref([]);

// erros
const errors = reactive({
  project: [],
  url: [],
  ip: [],
  port: [],
  serviceName: [],
  serviceDescription: [],
  serviceOnFailureDelay: [],
  serviceLogSizeThreshold: [],
  serviceLogKeepFiles: []
});

// carregar ao iniciar
onMounted(async () => {
  const payload = await window.api.get("/checkSettings");
  renderProjects(payload);
  rendersettingsJson(payload);
  appVersion.value = payload.appVersion || "";
  isPortable.value = payload.isPortable;
});

// substitui JSON inteiro do settingsJson
function rendersettingsJson(iPayload) {
  const cleanPayload = JSON.parse(JSON.stringify(iPayload));
  delete cleanPayload.appVersion;
  delete cleanPayload.isPortable;
  if (cleanPayload.app && !cleanPayload.app.theme) {
    cleanPayload.app.theme = "dark";
  }
  cleanPayload.app.checkVersions ??= true;
  if (cleanPayload.service && cleanPayload.app) {
    if (!cleanPayload.app.service) {
      cleanPayload.app.service = cleanPayload.service;
    }
    delete cleanPayload.service;
  }
  if (cleanPayload.app && !cleanPayload.app.service) {
    cleanPayload.app.service = {
      name: "Node-RED-Desktop",
      description: "Node-RED-Desktop",
      onFailureAction: "restart",
      onFailureDelay: "5 sec",
      startMode: "Automatic",
      logMode: "roll",
      logSizeThreshold: 10240,
      logKeepFiles: 5
    };
  } else if (cleanPayload.app && cleanPayload.app.service) {
    if (!cleanPayload.app.service.logMode) cleanPayload.app.service.logMode = "roll";
    if (cleanPayload.app.service.logSizeThreshold === undefined) cleanPayload.app.service.logSizeThreshold = 10240;
    if (cleanPayload.app.service.logKeepFiles === undefined) cleanPayload.app.service.logKeepFiles = 5;
  }
  Object.assign(settingsJson, cleanPayload);
}

// renderiza projetos no select
function renderProjects(payload) {
  projects.value = payload.projects.map(p => ({ name: p.name, id: p.id, url: p.UrlAdmin }));
}

function fillUrl(id) {
  settingsJson.app.startupProjectWindow.url = projects.value.find(p => p.id === id).url;
}

// -----------------------------
// VALIDAÇÃO
// -----------------------------
function validate() {
  Object.values(errors).forEach(arr => arr.length = 0);
  let ok = true;

  if (settingsJson.app.startupProjectWindow.enabled && !settingsJson.app.startupProjectWindow.id) {
    errors.project.push("Select a project.");
    ok = false;
  }

  if (settingsJson.app.startupProjectWindow.enabled && !settingsJson.app.startupProjectWindow.url?.trim()) {
    errors.url.push("The URL cannot be empty.");
    ok = false;
  }

  const ipRegex = /^(?:\d{1,3}\.){3}\d{1,3}$/;
  if (settingsJson.redundancy.enabled && !ipRegex.test(settingsJson.redundancy.ip)) {
    errors.ip.push("Invalid IP address.");
    ok = false;
  }

  if (settingsJson.redundancy.enabled && (!settingsJson.redundancy.port || settingsJson.redundancy.port <= 0)) {
    errors.port.push("Invalid port.");
    ok = false;
  }

  if (isWindows) {
    if (!settingsJson.app.service.name?.trim()) {
      errors.serviceName.push("The service name cannot be empty.");
      ok = false;
    }

    if (!settingsJson.app.service.description?.trim()) {
      errors.serviceDescription.push("The description cannot be empty.");
      ok = false;
    }

    if (!settingsJson.app.service.onFailureDelay?.trim()) {
      errors.serviceOnFailureDelay.push("The failure delay cannot be empty.");
      ok = false;
    }

    if (settingsJson.app.service.logMode === 'roll-by-size') {
      if (!settingsJson.app.service.logSizeThreshold || Number(settingsJson.app.service.logSizeThreshold) <= 0) {
        errors.serviceLogSizeThreshold.push("Size threshold must be greater than 0.");
        ok = false;
      }
      if (!settingsJson.app.service.logKeepFiles || Number(settingsJson.app.service.logKeepFiles) <= 0) {
        errors.serviceLogKeepFiles.push("Keep files must be greater than 0.");
        ok = false;
      }
    }
  }

  if (!ok) {
    notify.error("There are errors in the form. Check the fields.");
  }

  return ok;
}

// -----------------------------
// save
// -----------------------------
async function save() {
  if (!validate()) return false;

  const updated = JSON.parse(JSON.stringify(settingsJson));
  const result = await window.api.post("/ctl_serverConfig_settings_save", updated);

  if (result.status == true) {
    notify.success("Saved settings");
    theme.change(settingsJson.app.theme);
    return true;
  } else {
    notify.error("error while saving");
    return false;
  }
}

// serviço windows

async function service(mode) {

  if (mode == 'install') {
    const saved = await save();
    if (!saved) return;

    const payload = await window.api.post('/ctl_serverConfig_service');

    if (payload.status == true) {
      notify.success("Service create");
    } else {
      notify.error("Error service create");
    }

  }

  if (mode == 'delete') {
    const payload = await window.api.delete('/ctl_serverConfig_service');

    if (payload.status == true) {

      notify.success("Service deleted");
    } else {
      notify.error("Error service deleted");
    }
  }


}
</script>

<style scoped>
.settings-outlined-btn {
  background-color: transparent !important;
}

.action-btn {
  width: 160px;
  justify-content: start !important;
}
</style>
