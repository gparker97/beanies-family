<script setup lang="ts">
import { ref, onMounted } from 'vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import BaseCard from '@/components/ui/BaseCard.vue';
import {
  canEnrollBiometric,
  listRegisteredPasskeys,
  removePasskey,
  renamePasskey,
} from '@/services/auth/passkeyService';
import { isNative } from '@/services/sync/capabilities';
import { useAuthStore } from '@/stores/authStore';
import { useSyncStore } from '@/stores/syncStore';
import { confirm as showConfirm } from '@/composables/useConfirm';
import { useTranslation } from '@/composables/useTranslation';
import { formatDate as formatDateUtil } from '@/utils/date';
import { raceTimeout } from '@/utils/timing';
import { reportError } from '@/utils/errorReporter';
import type { PasskeyRegistration } from '@/types/models';

const { t } = useTranslation();
const authStore = useAuthStore();
const syncStore = useSyncStore();

const supported = ref(false);
const platformAvailable = ref(false);
const passkeys = ref<PasskeyRegistration[]>([]);
const statusMessage = ref<{ text: string; type: 'success' | 'error' } | null>(null);
const isRegistering = ref(false);
const editingId = ref<string | null>(null);
const editLabel = ref('');

const native = isNative();

onMounted(async () => {
  // Phase 4: NEW enrolment is native-keystore only (the web WebAuthn+PRF path is
  // retired). On web the card explains that biometric lives in the installed app
  // (never "no authenticator detected" — the browser isn't broken, the mechanism
  // moved) and renders leftover registrations as management-only (rename/remove).
  platformAvailable.value = await canEnrollBiometric();
  await loadPasskeys();
  supported.value = native || passkeys.value.length > 0;
});

async function loadPasskeys() {
  if (authStore.currentUser?.memberId) {
    passkeys.value = await listRegisteredPasskeys(authStore.currentUser.memberId);
  }
}

async function handleRegister() {
  isRegistering.value = true;
  statusMessage.value = null;

  try {
    const result = await authStore.registerPasskeyForCurrentUser();

    if (result.success) {
      // Store PRF-wrapped family key in the .beanpod envelope for cross-device access
      if (result.passkeySecret) {
        syncStore.addPasskeySecret(result.passkeySecret);
        // Persist to the provider best-effort, but NEVER hang the button on it: a
        // Drive save can stall indefinitely (rejected token, deleted file, offline),
        // which left the button stuck on "verifying". The secret is already in the
        // in-memory envelope and rides the next successful save. (2026-07-14)
        await raceTimeout(syncStore.syncNow(true), 5000);
      }
      statusMessage.value = { text: t('passkey.registerSuccess'), type: 'success' };
      await loadPasskeys();
    } else if (result.cancelled) {
      // User dismissed the platform-authenticator prompt — silent.
      console.warn('[passkey] registration cancelled by user');
    } else {
      statusMessage.value = { text: result.error ?? t('passkey.registerError'), type: 'error' };
    }
  } catch {
    statusMessage.value = { text: t('passkey.registerError'), type: 'error' };
  } finally {
    isRegistering.value = false;
  }
}

async function handleRemove(credentialId: string) {
  if (
    !(await showConfirm({ title: 'confirm.removePasskeyTitle', message: 'passkey.removeConfirm' }))
  ) {
    return;
  }
  // ⚠️ THE FAMILY-WIDE REVOCATION FIRST, through the one store writer (the slot-wide
  // tombstone, mirrored into the document, R5.21). It used to run after this device's own
  // cleanup, so a `removePasskey` that threw (a keystore or IndexedDB failure) skipped the
  // revocation the person had just confirmed, and the rejection escaped unhandled.
  syncStore.removePasskeySecretsForCredential(credentialId);
  try {
    await removePasskey(credentialId);
  } catch (e) {
    reportError({
      surface: 'passkey-settings',
      message: 'removing a passkey from this device failed; its envelope wrap is revoked',
      error: e,
      severity: 'warning',
      context: { action: 'remove_passkey_failed' },
    });
    statusMessage.value = { text: t('error.generic'), type: 'error' };
  }
  await loadPasskeys();
}

function startEditing(passkey: PasskeyRegistration) {
  editingId.value = passkey.credentialId;
  editLabel.value = passkey.label;
}

function cancelEditing() {
  editingId.value = null;
  editLabel.value = '';
}

async function saveLabel(credentialId: string) {
  const trimmed = editLabel.value.trim();
  if (!trimmed) return;
  await renamePasskey(credentialId, trimmed);
  editingId.value = null;
  editLabel.value = '';
  await loadPasskeys();
}

function formatDate(dateStr: string): string {
  return formatDateUtil(dateStr);
}
</script>

<template>
  <BaseCard :title="t('passkey.settingsTitle')">
    <div v-if="!supported" class="dark:text-ink-soft py-2 text-sm text-gray-500">
      {{ t('passkey.webRetired') }}
    </div>

    <div v-else class="space-y-4">
      <p v-if="native" class="dark:text-ink-soft text-sm text-gray-500">
        {{ t('passkey.settingsDescription') }}
      </p>

      <!-- Web with leftover registrations: the retirement explainer + cleanup hint,
           never an authenticator warning (the browser isn't broken — the mechanism
           moved to the installed app in Phase 4). -->
      <template v-if="!native">
        <p class="dark:text-ink-soft text-sm text-gray-500">{{ t('passkey.webRetired') }}</p>
        <p
          class="dark:text-ink-soft rounded-xl bg-[#AED6F1]/15 p-3 text-sm text-gray-600 dark:bg-[#AED6F1]/10"
        >
          {{ t('passkey.webLeftoverNote') }}
        </p>
      </template>

      <!-- Native: real authenticator status -->
      <div
        v-else
        class="flex items-center gap-2 text-sm"
        :class="
          platformAvailable
            ? 'dark:text-success-lift text-green-600'
            : 'dark:text-terracotta-lift text-amber-600'
        "
      >
        <svg
          v-if="platformAvailable"
          class="h-4 w-4"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M5 13l4 4L19 7"
          />
        </svg>
        <svg v-else class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z"
          />
        </svg>
        {{ platformAvailable ? t('passkey.settingsDescription') : t('passkey.noAuthenticator') }}
      </div>

      <!-- Registered passkeys -->
      <div v-if="passkeys.length > 0" class="space-y-2">
        <h4 class="dark:text-ink text-sm font-medium text-gray-900">
          {{ t('passkey.registeredPasskeys') }}
        </h4>
        <div
          v-for="passkey in passkeys"
          :key="passkey.credentialId"
          class="dark:border-line flex items-center gap-3 rounded-2xl border border-gray-200 px-4 py-3"
        >
          <div class="min-w-0 flex-1">
            <!-- Inline edit mode -->
            <template v-if="editingId === passkey.credentialId">
              <form
                class="flex items-center gap-1"
                @submit.prevent="saveLabel(passkey.credentialId)"
              >
                <input
                  v-model="editLabel"
                  type="text"
                  :placeholder="t('passkey.renameLabel')"
                  class="focus:border-primary-500 dark:border-line-strong dark:bg-surface-raised dark:text-ink w-48 rounded border border-gray-300 bg-white px-2 py-0.5 text-base text-gray-900 focus:outline-none"
                  @keydown.escape="cancelEditing"
                />
                <button
                  type="submit"
                  :aria-label="t('action.save')"
                  class="dark:text-success-lift rounded p-0.5 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20"
                >
                  <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  :aria-label="t('action.cancel')"
                  class="dark:hover:bg-surface-hover rounded p-0.5 text-gray-400 hover:bg-gray-100"
                  @click="cancelEditing"
                >
                  <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </form>
            </template>
            <!-- Display mode -->
            <template v-else>
              <div class="flex items-center gap-2">
                <p class="dark:text-ink truncate text-sm font-medium text-gray-900">
                  {{ passkey.label }}
                </p>
                <button
                  :aria-label="t('passkey.rename')"
                  :title="t('passkey.rename')"
                  class="dark:hover:bg-surface-hover dark:hover:text-ink-soft shrink-0 rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                  @click="startEditing(passkey)"
                >
                  <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                    />
                  </svg>
                </button>
              </div>
            </template>
            <p class="dark:text-ink-soft mt-0.5 text-xs text-gray-500">
              {{ formatDate(passkey.createdAt) }}
              <template v-if="passkey.lastUsedAt">
                &middot; {{ t('passkey.lastUsed') }} {{ formatDate(passkey.lastUsedAt) }}
              </template>
              <template v-else> &middot; {{ t('passkey.neverUsed') }} </template>
            </p>
            <span
              class="dark:text-success-lift mt-1 inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700 dark:bg-green-900/30"
            >
              {{ passkey.prfSupported ? t('passkey.prfFull') : t('passkey.prfCached') }}
            </span>
          </div>
          <button
            class="dark:text-danger-lift shrink-0 rounded-xl border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 dark:border-red-800 dark:hover:border-red-700 dark:hover:bg-red-900/20"
            @click="handleRemove(passkey.credentialId)"
          >
            {{ t('action.delete') }}
          </button>
        </div>
      </div>

      <div v-else class="dark:text-ink-faint py-2 text-sm text-gray-400">
        {{ t('passkey.noPasskeys') }}
      </div>

      <!-- Register button — native only (web enrolment is retired; a permanently
           disabled button would read as a defect) -->
      <BaseButton
        v-if="native"
        variant="secondary"
        :disabled="!platformAvailable || isRegistering"
        @click="handleRegister"
      >
        {{ isRegistering ? t('passkey.authenticating') : t('passkey.registerButton') }}
      </BaseButton>

      <!-- Status message -->
      <div
        v-if="statusMessage"
        class="rounded-lg p-3 text-sm"
        :class="
          statusMessage.type === 'success'
            ? 'dark:text-success-lift bg-green-50 text-green-700 dark:bg-green-900/20'
            : 'dark:text-terracotta-lift bg-amber-50 text-amber-700 dark:bg-amber-900/20'
        "
      >
        {{ statusMessage.text }}
      </div>
    </div>
  </BaseCard>
</template>
