import Settings_file from '../services/Settings_file.js';
import Logger from '../services/Logger.js';

class ReorderProject {
  // A project that is not in orderedIds goes to the end.
  async reorder(orderedIds) {
    try {
      const position = ({ id }) => orderedIds.includes(id) ? orderedIds.indexOf(id) : orderedIds.length;
      await Settings_file.update(({ projects }) => {
        projects.sort((a, b) => position(a) - position(b));
      });
      return { status: true };
    } catch (error) {
      Logger.error('Could not save the order of the projects:', error);
      return { status: false, message: error.message };
    }
  }
}

export default new ReorderProject();
