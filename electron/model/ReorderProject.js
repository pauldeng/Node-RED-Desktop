import Settings_file from '../services/Settings_file.js';
import Logger from '../services/Logger.js';

class ReorderProject {
  /**
   * Reorders the projects array in settings.json based on an array of project IDs.
   * @param {Array<string|number>} orderedIds - Array of project IDs in the desired order
   * @returns {Promise<{status: boolean, message?: string, projects?: Array}>}
   */
  async reorder(orderedIds) {
    try {
      if (!Array.isArray(orderedIds)) {
        return { status: false, message: 'Invalid payload: orderedIds must be an array' };
      }

      const reorderedProjects = await Settings_file.update((settings) => {
        const projectMap = new Map();
        settings.projects.forEach((project) => {
          if (project && project.id != null) {
            projectMap.set(String(project.id), project);
          }
        });

        const reordered = [];

        // Add projects in the specified new order
        for (const id of orderedIds) {
          const strId = String(id);
          if (projectMap.has(strId)) {
            reordered.push(projectMap.get(strId));
            projectMap.delete(strId);
          }
        }

        // Append any remaining projects that were not in orderedIds
        for (const remaining of projectMap.values()) {
          reordered.push(remaining);
        }

        settings.projects = reordered;
        return reordered;
      });
      Logger.info(`Projects successfully reordered. New count: ${reorderedProjects.length}`);

      return { status: true, projects: reorderedProjects };
    } catch (error) {
      Logger.error(`Error reordering projects: ${error}`);
      return { status: false, message: error.message };
    }
  }
}

export default new ReorderProject();
