import { notify } from "@/utils/notify.js";

const COLORS = { stopped: "blue-grey", starting: "light-green", running: "green", stopping: "orange", failed: "red" };

// A project that is stopped is not in the list.
export function workerStatus(list, id) {
  const worker = list.find(item => item.id === id);
  const text = worker?.state ?? "stopped";
  return { ...worker, text, color: COLORS[text] };
}

// action: start, stop or restart. A start ends when Node-RED runs or fails.
export async function controlWorker(action, { id, name }) {
  const result = await window.api.post(`/ctl_project_${action}Woker`, { id });
  if (!result.status) notify.error(`${name}: ${result.message}`);
}
