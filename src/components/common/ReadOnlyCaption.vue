<script setup lang="ts">
/**
 * The one-line reason a form's Save is disabled while the family is read-only (#95 R5.31).
 *
 * Presentational only: the caller decides when it shows (`BeanieFormModal`'s
 * `readOnlyLocked`, or a form built directly on `BaseModal` reading
 * `entitlementStore.isReadOnly`). One home for the wording and the ink, so the forms cannot
 * drift. Caption level, `ink-soft` on dark; it paints no background.
 */
import { useTranslation } from '@/composables/useTranslation';

const { t } = useTranslation();
</script>

<template>
  <p class="text-secondary-400 dark:text-ink-soft text-xs" role="note">
    {{ t('readOnly.form.caption') }}
  </p>
</template>
