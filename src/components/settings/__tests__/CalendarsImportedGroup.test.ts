/**
 * CalendarsImportedGroup (plan 2026-12-03, section 7): one row per calendar file import in
 * Settings -> Calendars, and the remove flow. Remove is for pod managers only; the confirm
 * states BOTH exact counts; every result gets a toast.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ref } from 'vue';
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils';
import CalendarsImportedGroup from '../CalendarsImportedGroup.vue';
import { confirm } from '@/composables/useConfirm';
import { showToast } from '@/composables/useToast';
import { playWhoosh } from '@/composables/useSounds';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, currentLanguage: ref('en') }),
}));
vi.mock('@/composables/useConfirm', () => ({ confirm: vi.fn(async () => true) }));
vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/composables/useSounds', () => ({ playWhoosh: vi.fn() }));

const imports = ref<Array<Record<string, unknown>>>([]);
const planRemoval = vi.fn();
const remove = vi.fn();
vi.mock('@/composables/useCalendarFileImports', () => ({
  useCalendarFileImports: () => ({ imports, planRemoval, remove }),
}));

const RECORD = {
  id: 'imp1',
  fileName: 'timetree-family.ics',
  sourceApp: 'timetree',
  importedAt: '2026-12-03T10:00:00.000Z',
  importedBy: 'm1',
  eventCount: 412,
  importerName: 'Dana',
};

enableAutoUnmount(afterEach);

function mountGroup(canManage = true) {
  return mount(CalendarsImportedGroup, {
    props: { canManage, headingClass: 'h' },
    global: {
      stubs: {
        BaseButton: {
          emits: ['click'],
          template: '<button class="bb" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  imports.value = [{ ...RECORD }];
  planRemoval.mockReturnValue({ remove: 398, keptEdited: 10, keptInUse: 3, plan: {} });
  remove.mockResolvedValue({ kind: 'ok', removed: 398, kept: 13 });
});

async function openAndRemove(w: ReturnType<typeof mountGroup>) {
  await w.get('[data-testid="calendar-card-toggle"]').trigger('click');
  await w.get('[data-testid="imported-file-remove"]').trigger('click');
  await flushPromises();
}

describe('CalendarsImportedGroup', () => {
  it('renders nothing when there are no imports', () => {
    imports.value = [];
    const w = mountGroup();
    expect(w.find('[data-testid="calendars-group-imported"]').exists()).toBe(false);
  });

  it('shows one row per import: file name, count line and the Imported pill', () => {
    const w = mountGroup();
    expect(w.get('[data-testid="calendar-card-name"]').text()).toBe('timetree-family.ics');
    expect(w.get('[data-testid="calendar-card-account"]').text()).toBe(
      'calendars.imported.account.other'
    );
    expect(w.get('[data-testid="calendar-card-status"]').text()).toBe('calendars.imported.status');
    expect(w.get('[data-testid="calendar-provider-mark"]').text()).toBe('📄');
  });

  it('a member who cannot manage the pod sees no Remove', async () => {
    const w = mountGroup(false);
    await w.get('[data-testid="calendar-card-toggle"]').trigger('click');
    expect(w.text()).toContain('calendars.imported.body');
    expect(w.find('[data-testid="imported-file-remove"]').exists()).toBe(false);
  });

  it('the confirm is a danger confirm stating both exact counts', async () => {
    const w = mountGroup();
    await openAndRemove(w);
    expect(planRemoval).toHaveBeenCalledWith('imp1');
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'calendarFile.remove.title',
        variant: 'danger',
        confirmLabel: 'calendarFile.remove.confirm',
        detail: 'calendarFile.remove.detail.remove.other calendarFile.remove.detail.kept.other',
      })
    );
  });

  it('leaves the kept half out when nothing is kept', async () => {
    planRemoval.mockReturnValue({ remove: 1, keptEdited: 0, keptInUse: 0, plan: {} });
    const w = mountGroup();
    await openAndRemove(w);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ detail: 'calendarFile.remove.detail.remove.one' })
    );
  });

  it('removes on confirm, whooshes and toasts the counts', async () => {
    const w = mountGroup();
    await openAndRemove(w);
    expect(remove).toHaveBeenCalledWith('imp1');
    expect(playWhoosh).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      'success',
      'calendarFile.remove.done.other',
      'calendarFile.remove.doneKept.other'
    );
  });

  it('does nothing when the person keeps them', async () => {
    vi.mocked(confirm).mockResolvedValueOnce(false);
    const w = mountGroup();
    await openAndRemove(w);
    expect(remove).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: 'missing' }, 'info', 'calendarFile.remove.missing'],
    [{ kind: 'forbidden' }, 'info', 'calendars.readOnly.noNames'],
    [{ kind: 'failed' }, 'error', 'calendarFile.remove.failed'],
  ])('toasts the %o result', async (result, type, title) => {
    remove.mockResolvedValue(result);
    const w = mountGroup();
    await openAndRemove(w);
    expect(showToast).toHaveBeenCalledWith(
      type,
      title,
      ...(type === 'error' ? [undefined, { silent: true }] : [])
    );
    expect(playWhoosh).not.toHaveBeenCalled();
  });

  it('an import already gone says so without a confirm', async () => {
    planRemoval.mockReturnValue(null);
    const w = mountGroup();
    await openAndRemove(w);
    expect(confirm).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('info', 'calendarFile.remove.missing');
  });
});
