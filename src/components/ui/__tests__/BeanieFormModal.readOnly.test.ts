/**
 * BeanieFormModal in a read-only family (#95 R5.29, R5.31): the ONE choke point that locks a
 * form's Save (and Delete) before the person fills it in, rather than letting the write gate
 * refuse it at the end.
 *
 * Pinned here:
 *   - the lock itself: Save and Delete disabled with the shared caption; `worksWhenReadOnly`
 *     keeps Save; `deleteWorksWhenReadOnly` keeps Delete; nothing locks without a Pinia, before
 *     the entitlement store exists (no store, no write gate), or for a writable family; the lock
 *     follows the verdict live;
 *   - BOTH opt-out lists, read from the source. A modal joins a list only on purpose: its Save
 *     (or Delete) writes no family data, or is really Close/Done. Adding one means updating the
 *     list below and saying why in the modal.
 */
import { mount } from '@vue/test-utils';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { nextTick, reactive } from 'vue';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import BeanieFormModal from '../BeanieFormModal.vue';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/composables/useBreakpoint', () => ({
  useBreakpoint: () => ({ isMobile: { value: false } }),
}));
const entitlement = reactive({ isReadOnly: false });
vi.mock('@/stores/entitlementStore', () => ({ useEntitlementStore: () => entitlement }));

const baseProps = { open: true, title: 'Form', showDelete: true };

const saveButton = () =>
  [...document.body.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('action.save')
  )!;
const deleteButton = () =>
  document.body.querySelector<HTMLButtonElement>('[data-testid="form-modal-delete"]')!;
const caption = () => document.body.querySelector('[data-testid="form-modal-read-only"]');

describe('BeanieFormModal read-only lock', () => {
  let pinia: Pinia;
  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    // The store exists, as `App.vue` creates it at boot (its state key is how a form knows).
    pinia.state.value.entitlement = {};
    entitlement.isReadOnly = false;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('locks Save and Delete with the caption while read-only', () => {
    entitlement.isReadOnly = true;
    mount(BeanieFormModal, { props: baseProps, attachTo: document.body });
    expect(saveButton().disabled).toBe(true);
    expect(deleteButton().disabled).toBe(true);
    expect(caption()?.textContent).toContain('readOnly.form.caption');
  });

  it('worksWhenReadOnly keeps Save; Delete stays locked and the caption says why', () => {
    entitlement.isReadOnly = true;
    mount(BeanieFormModal, {
      props: { ...baseProps, worksWhenReadOnly: true },
      attachTo: document.body,
    });
    expect(saveButton().disabled).toBe(false);
    expect(deleteButton().disabled).toBe(true);
    expect(caption()).not.toBeNull();
  });

  it('worksWhenReadOnly with no Delete shows no caption at all', () => {
    entitlement.isReadOnly = true;
    mount(BeanieFormModal, {
      props: { ...baseProps, showDelete: false, worksWhenReadOnly: true },
      attachTo: document.body,
    });
    expect(saveButton().disabled).toBe(false);
    expect(caption()).toBeNull();
  });

  it('deleteWorksWhenReadOnly keeps Delete (member removal); Save stays locked', () => {
    entitlement.isReadOnly = true;
    mount(BeanieFormModal, {
      props: { ...baseProps, deleteWorksWhenReadOnly: true },
      attachTo: document.body,
    });
    expect(deleteButton().disabled).toBe(false);
    expect(saveButton().disabled).toBe(true);
  });

  it('a writable family locks nothing, and the lock follows the verdict live', async () => {
    mount(BeanieFormModal, { props: baseProps, attachTo: document.body });
    expect(saveButton().disabled).toBe(false);
    expect(caption()).toBeNull();

    entitlement.isReadOnly = true;
    await nextTick();
    expect(saveButton().disabled).toBe(true);
    expect(caption()).not.toBeNull();
  });

  it('never locks before the entitlement store exists (no store, no gate), and never creates it', () => {
    entitlement.isReadOnly = true;
    delete pinia.state.value.entitlement;
    mount(BeanieFormModal, { props: baseProps, attachTo: document.body });
    expect(saveButton().disabled).toBe(false);
    expect(caption()).toBeNull();
    expect('entitlement' in pinia.state.value).toBe(false);
  });

  it('never locks without an active Pinia', () => {
    entitlement.isReadOnly = true;
    setActivePinia(undefined as never);
    mount(BeanieFormModal, { props: baseProps, attachTo: document.body });
    expect(saveButton().disabled).toBe(false);
    expect(caption()).toBeNull();
  });
});

// ── The opt-out lists, read from the source ──────────────────────────────────

const SRC = join(process.cwd(), 'src');

function vueFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : vueFiles(full);
    return name.endsWith('.vue') ? [full] : [];
  });
}

/** Every `[:]<attr>[="expr"]` on a component tag, as `path: always` or `path: <expr>`. */
function optOuts(attr: string): string[] {
  const re = new RegExp(`(?<=\\s)(:?)${attr}(?:="([^"]*)")?(?=[\\s/>])`, 'g');
  return vueFiles(SRC)
    .flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(re)].map(
        (m) => `${relative(SRC, file)}: ${m[1] ? m[2] : 'always'}`
      )
    )
    .sort();
}

describe('the read-only opt-out lists', () => {
  it('Save works in read-only ONLY on these modals (no family-data write, or Save is Close/Done)', () => {
    expect(optOuts('works-when-read-only')).toEqual(
      [
        // A PIN or password change, feedback, a demo code: not family data.
        'components/family/ResetMemberPinModal.vue: always',
        'components/feedback/FeedbackModal.vue: always',
        'components/login/ReviewDemoCodeModal.vue: always',
        'components/settings/ChangePasswordSettings.vue: always',
        // Save is Close or Done; any write inside is its own control, gated on its own.
        'components/chores/ChoreBeanEditor.vue: always',
        'components/lists/ListCycleModal.vue: always',
        'components/lists/ListDetailModal.vue: always',
        'components/planner/ActivityViewEditModal.vue: always',
        'components/pod/MedicationViewModal.vue: always',
        'components/responsibilities/CardViewDrawer.vue: always',
        'components/settings/AiSettings.vue: always',
        'components/settings/CalendarImportModal.vue: always',
        'components/settings/CalendarSyncSettings.vue: always',
        'components/settings/RegionHolidaysDrawer.vue: always',
        'components/settings/RemindersSettings.vue: always',
        'components/settings/WallSettingsDrawer.vue: always',
        'components/settings/WallSetupCard.vue: always',
        'components/todo/TodoViewEditModal.vue: always',
        'components/transactions/TransactionViewEditModal.vue: always',
        ...Array(7).fill('pages/SettingsPage.vue: always'),
        // Only in the state where Save closes, opens or navigates.
        'components/family/FamilyMemberModal.vue: readOnly',
        'components/planner/ActivityModal.vue: readOnly',
        "components/pod/RecipeListSheet.vue: mode === 'review'",
        'components/responsibilities/CheckInDrawer.vue: !!completed',
        "components/settings/CalendarFileImportModal.vue: store.phase === 'done'",
      ].sort()
    );
  });

  it('Delete works in read-only ONLY when removing a member (a safety action, R5.29)', () => {
    expect(optOuts('delete-works-when-read-only')).toEqual([
      'components/family/FamilyMemberModal.vue: always',
    ]);
  });
});
