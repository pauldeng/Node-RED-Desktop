<template>
  <section class="log-panel">
    <div class="log-toolbar mb-2">
      <v-chip size="small" color="grey-lighten-2">File: {{ file || "-" }}</v-chip>
      <v-spacer />
      <v-btn size="small" variant="outlined" @click="refresh">Refresh</v-btn>
    </div>

    <v-alert v-if="error" type="error" density="compact" class="mb-2">{{ error }}</v-alert>

    <pre ref="content" class="log-content">{{ text || "No logs for this project." }}</pre>
  </section>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, onUnmounted, ref } from "vue";

const props = defineProps({ projectId: String });
// The scroll position, for a return to this tab. null: follow the end of the log.
const position = defineModel("position");

const content = ref(null);
const text = ref("");
const file = ref("");
const error = ref("");
let timer;

async function refresh() {
  const result = await window.api.post("/ctl_project_log_tail", { id: props.projectId, lines: 150 });
  const element = content.value;
  if (!element) return; // closed
  const first = !text.value;
  const atEnd = element.scrollHeight - element.scrollTop - element.clientHeight <= 6;
  text.value = result.text;
  file.value = result.file;
  error.value = result.error;
  await nextTick();
  if (first && position.value != null) element.scrollTop = position.value;
  else if (atEnd) element.scrollTop = element.scrollHeight;
}

onMounted(() => {
  refresh();
  timer = setInterval(() => { if (!document.hidden) refresh(); }, 1500);
});
onBeforeUnmount(() => {
  const { scrollTop, scrollHeight, clientHeight } = content.value;
  position.value = scrollHeight - scrollTop - clientHeight <= 6 ? null : scrollTop;
});
onUnmounted(() => clearInterval(timer));
</script>

<style scoped>
.log-toolbar {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.log-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.log-content {
  display: block;
  background: #111;
  color: #d6d6d6;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  padding: 12px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: auto;
  overflow-y: scroll;
  scrollbar-gutter: stable;
  scrollbar-width: auto;
  font-family: Consolas, "Courier New", monospace;
  font-size: 12px;
  line-height: 1.4;
  white-space: pre-wrap;
  margin: 0;
}

.log-content::-webkit-scrollbar {
  width: 10px;
  height: 10px;
}

.log-content::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.35);
  border-radius: 8px;
}

.log-content::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.08);
}
</style>
