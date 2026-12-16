import fs from "node:fs/promises";
import path from "node:path";
import Settings_file from "../services/Settings_file.js";

const MAX_BYTES = 256 * 1024;

class ProjectLog {
  // The last lines of the newest log file. Its name starts with the date.
  async getTail({ id, lines }) {
    try {
      const { projects } = await Settings_file.getFile();
      const folder = path.join(projects.find(project => project.id === id).settings.userDir, "logs");
      const names = await fs.readdir(folder).catch(() => []);
      const file = names.filter(name => /^\d{8}_log_nodered\.txt$/.test(name)).sort().at(-1);
      if (!file) return { status: true, text: "", file: null };

      const handle = await fs.open(path.join(folder, file));
      try {
        const { size } = await handle.stat();
        const buffer = Buffer.alloc(Math.min(size, MAX_BYTES));
        await handle.read(buffer, 0, buffer.length, size - buffer.length);
        const text = buffer.toString("utf8").replaceAll("\r\n", "\n").split("\n").slice(-lines).join("\n");
        return { status: true, text, file };
      } finally {
        await handle.close();
      }
    } catch (error) {
      return { status: false, error: error.message };
    }
  }
}

export default new ProjectLog();
