<template>
  <section class="dialog-content">
    <v-form class="mt-4" lazy-validation>
      <template v-if="submitType === 'new'">
        <v-btn size="small" color="grey" class="mb-4" prepend-icon="mdi-git" :disabled="!hasGit" @click="selectGitFolder">
          Open Git folder
        </v-btn>
        <span v-if="!hasGit" class="ml-3">Git is not installed.</span>
      </template>

      <v-text-field v-if="local.gitFolder" label="Git folder" :model-value="local.gitFolder" readonly
        hint="The project uses the files in this folder. If you delete the project, this folder stays." persistent-hint class="mb-4" />

      <template v-if="submitType === 'new' && local.gitFolder">
        <v-select label="Flow file in the Git folder" :model-value="local.git.flowFile" :items="local.git.flowFiles"
          @update:model-value="file => inspectGit(local.gitFolder, file)" />

        <template v-if="local.git.flowFile">
          <v-text-field label="Credentials key" v-model="local.git.key" spellcheck="false" persistent-hint class="mb-4"
            :hint="local.git.encrypted
              ? `${local.git.credentialsFile} is encrypted. Enter its original key.`
              : local.git.key && 'Node-RED encrypts new passwords with this key. Make a copy of it: you need it to use the Git folder on a different PC.'" />
          <v-alert v-if="!local.git.encrypted && !local.git.key" type="warning" variant="tonal" class="mb-4">
            Without a key, Node-RED saves passwords as plain text in your Git folder. You can then push them.
          </v-alert>
          <v-alert v-if="local.git.plainText" type="warning" variant="tonal" class="mb-4">
            {{ local.git.credentialsFile }} contains passwords as plain text. Node-RED encrypts them when you change a password and deploy. The Git history keeps the old text.
          </v-alert>
          <v-alert v-if="local.git.addNames" type="info" variant="tonal" class="mb-4">
            Node-RED needs the names {{ local.git.flowFile }} and {{ local.git.credentialsFile }} in package.json. If you save, the app adds them to package.json in your Git folder and keeps its other data. Commit this change.
          </v-alert>
        </template>
      </template>

      <v-text-field label="Name" v-model="local.name" :readonly="submitType === 'update'" :error-messages="errors.name" />

      <v-textarea
        label="Description"
        v-model="local.description"
        auto-grow
        rows="3"
        max-rows="3"
      />

      <v-text-field label="Version" v-model="local.version" :error-messages="errors.version" />

      <v-text-field label="Port" type="number" v-model="local.uiPort" :error-messages="errors.uiPort" />

      <v-row>
        <v-col cols="12">
          <v-checkbox v-model="local.autoStart" label="Auto start" />
          <v-checkbox v-model="local.autoRestart" label="Auto restart" />
          <v-checkbox v-model="local.settings.https.enabled" label="Enabled HTTPS" />
          <v-checkbox v-model="local.settings.editorTheme.projects.enabled" label="Enable Git (Node-RED Projects)"
            :disabled="Boolean(local.gitFolder) || (!hasGit && !local.settings.editorTheme.projects.enabled)"
            :messages="hasGit ? [] : 'Git is not installed.'" />
          <v-checkbox v-model="local.adminAuth" label="Enabled security" />
          <v-switch
            v-model="networkAccess"
            label="Allow network access"
            color="primary"
            hint="Start the project again after a change."
            persistent-hint
          />
        </v-col>
      </v-row>

      <v-alert v-if="networkAccess && !local.adminAuth" type="warning" variant="tonal" class="mt-2 mb-4">
        Other devices on your network can open this editor without a login. They can change the flows and run commands on this PC. Select "Enabled security", or set "Allow network access" to off.
      </v-alert>

      <template v-if="local.adminAuth">
        <v-card class="mb-3" variant="outlined">
          <v-expansion-panels>
            <v-expansion-panel>
              <v-expansion-panel-title :class="{ 'security-users-title': hasEmptyUserError }">
                Security Users
                <span v-if="hasEmptyUserError" class="security-users-warning">
                  One or more users have validation errors
                </span>
              </v-expansion-panel-title>

              <v-expansion-panel-text>
                <v-expansion-panels multiple class="mb-3">
                  <v-expansion-panel
                    v-for="(user, index) in local.settings.adminAuth.users"
                    :key="`admin-auth-user-${index}`"
                    elevation="1"
                  >
                    <v-expansion-panel-title :class="{ 'security-user-title--error': userHasError(index) }">
                      {{ user.username || "User" }}
                    </v-expansion-panel-title>

                    <v-expansion-panel-text>
                      <v-row>
                        <v-col cols="12" md="4">
                          <v-text-field
                            label="User"
                            type="text"
                            v-model="user.username"
                            :error-messages="getUserMessages(index)"
                          />
                        </v-col>

                        <v-col cols="12" md="4">
                          <v-text-field
                            label="Password"
                            type="password"
                            v-model="user.password"
                            :error-messages="getPasswordMessages(index)"
                          />
                        </v-col>

                        <v-col cols="12" md="4">
                          <v-select
                            label="Role"
                            v-model="user.permissions"
                            :items="permissionOptions"
                            variant="outlined"
                          />
                        </v-col>
                      </v-row>

                      <v-btn
                        size="small"
                        color="red"
                        prepend-icon="mdi-delete"
                        :disabled="local.settings.adminAuth.users.length === 1"
                        @click="removeAdminUser(index)"
                      >
                        Delete
                      </v-btn>
                    </v-expansion-panel-text>
                  </v-expansion-panel>
                </v-expansion-panels>

                <v-btn
                  size="small"
                  color="grey"
                  prepend-icon="mdi-plus"
                  @click="addAdminUser"
                >
                  Add user
                </v-btn>
              </v-expansion-panel-text>
            </v-expansion-panel>
          </v-expansion-panels>
        </v-card>
      </template>

      <v-text-field label="http Admin Root" v-model="local.settings.httpAdminRoot" :error-messages="errors.httpAdminRoot" />

      <v-text-field label="http Node Root" v-model="local.settings.httpNodeRoot" :error-messages="errors.httpNodeRoot" />

      <v-text-field v-if="!local.gitFolder" label="Flow file name" v-model="local.settings.flowFile" :error-messages="errors.flowFile" />

      <v-text-field
        label="Folder static files"
        v-model="local.settings.StaticFolder"
        :error-messages="errors.StaticFolder"
        append-inner-icon="mdi-folder-open"
        title="Select static folder"
        @click:append-inner="selectStaticFolder"
      />

      <v-text-field label="Admin title" v-model="local.settings.editorTheme.page.title" :error-messages="errors.adminTitle" />

      <v-text-field
        label="Editor theme"
        v-model="local.settings.editorTheme.theme"
        hint="Install the theme module in the editor, then enter its ID here. Start the project again after a change."
        persistent-hint
        class="mb-4"
      />

      <v-text-field label="Url admin Node-RED" v-model="local.UrlAdmin" :error-messages="errors.UrlAdmin" />

      <v-text-field label="Url Dashboard Node-RED" v-model="local.UrlDashboard" :error-messages="errors.UrlDashboard" />

      <v-text-field
        label="HTTPS key file"
        v-model="local.settings.https.key"
        :error-messages="errors.httpsKey"
        append-inner-icon="mdi-folder-open"
        title="Select HTTPS key file"
        @click:append-inner="selectHttpsFile('key', 'Select HTTPS Key File', ['key', 'pem'])"
      />

      <v-text-field
        label="HTTPS cert file"
        v-model="local.settings.https.cert"
        :error-messages="errors.httpsCert"
        append-inner-icon="mdi-folder-open"
        title="Select HTTPS cert file"
        @click:append-inner="selectHttpsFile('cert', 'Select HTTPS Certificate File', ['crt', 'pem', 'cert'])"
      />
    </v-form>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { notify } from "@/utils/notify.js";

const hasGit = ref(true);
onMounted(async () => { hasGit.value = await window.api.get("/git"); });

async function selectGitFolder() {
  const folder = await window.api.post("/ctl_project_select_path", { title: "Select the Git folder", folder: true });
  if (folder) await inspectGit(folder);
}

async function inspectGit(folder, flowFile) {
  const result = await window.api.post("/git/inspect", { folder, flowFile });
  if (!result.status) return notify.error(result.message);
  const { local } = props;
  if (local.gitFolder !== folder) local.name = local.settings.editorTheme.page.title = result.name;
  local.gitFolder = folder;
  local.git = { ...result, key: result.encrypted ? "" : result.newKey };
}

async function selectStaticFolder() {
  const folder = await window.api.post("/ctl_project_select_path", { title: "Select Static Files Folder", folder: true });
  if (folder) props.local.settings.StaticFolder = folder;
}

// field: key or cert
async function selectHttpsFile(field, title, extensions) {
  const file = await window.api.post("/ctl_project_select_path", {
    title,
    filters: [{ name: extensions.map(e => `*.${e}`).join(", "), extensions }, { name: "All Files", extensions: ["*"] }]
  });
  if (file) props.local.settings.https[field] = file;
}

const permissionOptions = [
  { title: "Admin", value: "*" },
  { title: "Reader", value: "read" }
];

function addAdminUser() {
  props.local.settings.adminAuth.users.push({ username: "", password: "", permissions: "*" });
}

function removeAdminUser(index) {
  props.local.settings.adminAuth.users.splice(index, 1);
}

const props = defineProps({
  local: {
    type: Object,
    required: true
  },
  errors: {
    type: Object,
    required: true
  },
  submitType: {
    type: String,
    required: true
  }
});

// A saved project without uiHost comes from an old version, and the network can connect to it.
const networkAccess = computed({
  get: () => !/^(127\.|localhost$|::1$)/.test(props.local.settings.uiHost ?? (props.submitType === "new" ? "127.0.0.1" : "")),
  set: (on) => (props.local.settings.uiHost = on ? "0.0.0.0" : "127.0.0.1")
});

const hasEmptyUserError = computed(() => props.errors.user.length > 0 || props.errors.password.length > 0);
const getUserMessages = index => props.errors.user.filter(message => message.startsWith(`User ${index + 1} `));
const getPasswordMessages = index => props.errors.password.filter(message => message.startsWith(`Password ${index + 1} `));
const userHasError = index => getUserMessages(index).length > 0 || getPasswordMessages(index).length > 0;

// Replace the port number in a URL string with a new port.
function replacePortInUrl(url, newPort) {
  if (!url) return url;
  // Matches the port in http(s)://host:PORT/... or http(s)://host/...
  return url.replace(/(https?:\/\/[^/:]+)(:\d+)?(\/|$)/, `$1:${newPort}$3`);
}

watch(
  () => props.local.uiPort,
  (newPort) => {
    const port = parseInt(newPort);
    if (!port || port <= 0) return;
    props.local.UrlAdmin = replacePortInUrl(props.local.UrlAdmin, port);
    props.local.UrlDashboard = replacePortInUrl(props.local.UrlDashboard, port);
  }
);

</script>

<style scoped>
.dialog-content {
  min-width: 0;
}

.security-users-title {
  color: #b71c1c;
}

.security-users-warning {
  color: #b71c1c;
  font-size: 0.85rem;
  font-weight: 600;
  margin-left: 8px;
}

.security-user-title--error {
  color: #b71c1c;
}
</style>
