import { describe, expect, it } from 'vitest';
import { isValidTimeZone } from '@/utils/timeZone';
import { CLDR_ROW_COUNT, WINDOWS_TO_IANA, windowsZoneToIana } from '../windowsZones';

describe('windowsZones', () => {
  it('holds the full CLDR territory-001 table', () => {
    // CLDR 45/46 lists 139 Windows names; a big drop means rows were lost in an edit.
    expect(CLDR_ROW_COUNT).toBeGreaterThanOrEqual(135);
  });

  it('every IANA value is a zone this engine can format', () => {
    const bad = Object.entries(WINDOWS_TO_IANA).filter(([, iana]) => !isValidTimeZone(iana));
    expect(bad).toEqual([]);
  });

  it('maps the names classic Outlook writes most', () => {
    expect(windowsZoneToIana('Eastern Standard Time')).toBe('America/New_York');
    expect(windowsZoneToIana('Pacific Standard Time')).toBe('America/Los_Angeles');
    expect(windowsZoneToIana('GMT Standard Time')).toBe('Europe/London');
    expect(windowsZoneToIana('W. Europe Standard Time')).toBe('Europe/Berlin');
    expect(windowsZoneToIana('Singapore Standard Time')).toBe('Asia/Singapore');
    expect(windowsZoneToIana('AUS Eastern Standard Time')).toBe('Australia/Sydney');
    expect(windowsZoneToIana(' Tokyo Standard Time ')).toBe('Asia/Tokyo');
  });

  it('knows retired names older files still carry', () => {
    expect(windowsZoneToIana('Mexico Standard Time')).toBe('America/Mexico_City');
  });

  it('returns null for anything else (no fuzzy matching)', () => {
    expect(windowsZoneToIana('eastern standard time')).toBeNull();
    expect(windowsZoneToIana('(UTC+01:00) Amsterdam, Berlin')).toBeNull();
    expect(windowsZoneToIana('toString')).toBeNull();
    expect(windowsZoneToIana('')).toBeNull();
  });
});
