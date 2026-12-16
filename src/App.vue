<template>
  <router-view />
  <GlobalNotification />
</template>

<script setup>
import { useTheme } from "vuetify";
import GlobalNotification from "@/components/GlobalNotification.vue";

const theme = useTheme();
window.api.get("/checkSettings").then(({ app }) => theme.change(app.theme || "dark"));
</script>
