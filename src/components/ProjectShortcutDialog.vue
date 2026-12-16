<template>
  <v-dialog v-model="visible" max-width="520">
    <v-card>
      <v-toolbar flat density="compact">
        <v-toolbar-title>Create Desktop Shortcut</v-toolbar-title>
        <v-spacer />
        <v-btn icon @click="onClose"><v-icon>mdi-close</v-icon></v-btn>
      </v-toolbar>

      <v-card-text class="pt-4">
        <v-form @submit.prevent="onCreate">
          <v-text-field
            v-model="shortcutName"
            label="Shortcut name"
            density="compact"
            variant="outlined"
            :error-messages="nameError"
            hint="Created as a .lnk file on your Windows Desktop"
            persistent-hint
            class="mb-3"
          />

          <v-select
            v-model="mode"
            :items="modeOptions"
            item-title="title"
            item-value="value"
            label="Action"
            density="compact"
            variant="outlined"
            class="mb-2"
          />

          <div v-if="isWindowMode" class="mb-2">
            <v-checkbox
              v-model="autoStart"
              label="Start project if not running (--start)"
              density="compact"
              hide-details
              class="ma-0"
            />
            <v-checkbox
              v-model="fullscreen"
              label="Open window in fullscreen (--fullscreen true)"
              density="compact"
              hide-details
              class="ma-0"
            />
          </div>

          <v-text-field
            v-model="description"
            label="Description (optional)"
            density="compact"
            variant="outlined"
            :placeholder="`Node-RED Desktop - ${projectName}`"
            class="mt-2 mb-3"
          />

          <v-text-field
            :model-value="previewArgs"
            label="Executable parameters"
            density="compact"
            variant="filled"
            readonly
            hide-details
            class="shortcut-args-preview"
          />
        </v-form>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" color="grey" :disabled="saving" @click="onClose">Cancel</v-btn>
        <v-btn color="success" :disabled="!projectId" :loading="saving" @click="onCreate">Create Shortcut</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { notify } from "@/utils/notify.js";

const props = defineProps({
  modelValue: Boolean,
  projectName: {
    type: String,
    default: ""
  },
  projectDescription: {
    type: String,
    default: ""
  }
});

const emit = defineEmits(["update:modelValue"]);

const modeOptions = [
  { title: "Open Dashboard (--mode dashboard)", value: "dashboard" },
  { title: "Open Editor (--mode editor)", value: "editor" },
  { title: "Start Project in Background (--start)", value: "start" },
  { title: "Stop Project (--stop)", value: "stop" }
];

const visible = ref(props.modelValue);
const projectId = ref("");
const shortcutName = ref("");
const mode = ref("dashboard");
const autoStart = ref(true);
const fullscreen = ref(false);
const description = ref("");
const nameError = ref([]);
const saving = ref(false);

const isWindowMode = computed(() => mode.value === "dashboard" || mode.value === "editor");

const previewArgs = computed(() => {
  const parts = [`--project "${projectId.value}"`];

  if (mode.value === "stop") {
    parts.push("--stop");
    return parts.join(" ");
  }

  if (mode.value === "start") {
    parts.push("--start");
    return parts.join(" ");
  }

  parts.push(`--mode ${mode.value}`);
  if (autoStart.value) {
    parts.push("--start");
  }
  if (fullscreen.value) {
    parts.push("--fullscreen true");
  }
  return parts.join(" ");
});

watch(
  () => props.modelValue,
  async (val) => {
    visible.value = val;
    if (val) {
      resetForm();
      // The ID stays the same when the project gets a new name.
      const { projects } = await window.api.get("/checkSettings");
      projectId.value = projects.find(p => p.name === props.projectName)?.id || "";
      if (!projectId.value) nameError.value = ["Save the project first, then create the shortcut."];
    }
  }
);

watch(visible, (val) => {
  emit("update:modelValue", val);
});

function resetForm() {
  projectId.value = "";
  shortcutName.value = props.projectName || "";
  mode.value = "dashboard";
  autoStart.value = true;
  fullscreen.value = false;
  description.value = props.projectDescription || "";
  nameError.value = [];
}

function onClose() {
  visible.value = false;
}

async function onCreate() {
  nameError.value = [];
  const trimmedName = shortcutName.value.replace(/\.lnk$/i, "").replace(/[<>:"/\\|?*]/g, "").trim();
  if (!trimmedName) {
    nameError.value = ["Enter a valid shortcut name."];
    return;
  }

  saving.value = true;
  try {
    const result = await window.api.post("/ctl_project_createShortcut", {
      projectId: projectId.value,
      projectName: props.projectName,
      shortcutName: trimmedName,
      mode: mode.value,
      start: isWindowMode.value ? autoStart.value : mode.value === "start",
      fullscreen: isWindowMode.value ? fullscreen.value : false,
      description: description.value
    });

    if (result?.status) {
      notify.success(`Shortcut created on Desktop: ${trimmedName}.lnk`);
      visible.value = false;
    } else {
      notify.error(result?.message || "Failed to create shortcut.");
    }
  } catch (error) {
    notify.error(error?.message || "Failed to create shortcut.");
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.shortcut-args-preview :deep(input) {
  font-family: monospace;
  font-size: 0.82rem;
}
</style>
