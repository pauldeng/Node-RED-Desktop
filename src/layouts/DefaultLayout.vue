<template>
  <v-app>
    <v-main class="ma-0 pa-0">
      <div class="main-top-menu" :class="{ 'title-bar': isWindows }">
        <v-tabs density="compact" class="ma-0 pa-0">
          <v-tab :to="{ name: 'projects' }" replace>PROJECTS</v-tab>
          <v-tab :to="{ name: 'settings' }" replace>SETTINGS</v-tab>
          <v-tab v-if="isWindows" :to="{ name: 'transfer' }" replace>IMPORT / EXPORT</v-tab>
        </v-tabs>
        <!-- Some Linux desktops show no tray icon, which has the other Quit. -->
        <v-btn v-if="!isWindows" class="quit" variant="text" prepend-icon="mdi-power" @click="quit">Quit</v-btn>
      </div>

      <section class="page-content pa-4">
        <router-view />
      </section>
    </v-main>
  </v-app>
</template>

<script setup>
import { watchEffect } from "vue";
import { useTheme } from "vuetify";

// The colour of the window buttons on Windows.
const theme = useTheme();
watchEffect(() => { document.querySelector('meta[name="theme-color"]').content = theme.current.value.colors.surface; });

const isWindows = window.api?.isWindows?.() === true;
const quit = () => window.api.post("/quit");
</script>

<style scoped>
.main-top-menu {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 1000;
  background: rgb(var(--v-theme-surface));
}

.quit {
  position: absolute;
  top: 0;
  right: 8px;
}

/* The title bar of the window: drag it to move the window. */
.title-bar {
  app-region: drag;
}

.title-bar .v-tabs {
  max-width: env(titlebar-area-width, 100%);
}

.title-bar .v-tab {
  app-region: no-drag;
}

.page-content {
  padding-top: 56px !important;
}

:deep(.v-application__wrap) {
  padding-top: 0 !important;
}
</style>

<style>
/* Keep dialogs and messages below the window buttons. Without a thin frame, the height is 0. */
.v-dialog.v-overlay,
.v-snackbar.v-overlay {
  padding-top: env(titlebar-area-height, 0px);
}

.v-dialog > .project-dialog-overlay-content,
.v-dialog > .transfer-dialog-overlay-content {
  height: calc(100vh - env(titlebar-area-height, 0px)) !important;
  max-height: calc(100vh - env(titlebar-area-height, 0px)) !important;
}
</style>
