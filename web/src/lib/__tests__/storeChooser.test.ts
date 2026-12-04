// chooserTarget() is the phone redirect for /download and /review. The rule has a SECOND copy:
// the 2 s `is:inline` fallback in web/src/components/StoreChooserPage.astro, which cannot import
// this module. A change here needs the same change there.
import { describe, expect, it } from 'vitest';
import { STORE_REVIEW_URL } from '@beanies/brand/nav';
import { chooserTarget } from '../storeChooser';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const DOWNLOAD = { ios: '/ios', android: '/android' };
const SEARCH = '?utm_source=substack&utm_medium=post';

describe('chooserTarget', () => {
  it('sends an iPhone and an iPad to the iOS target', () => {
    expect(chooserTarget(IPHONE, DOWNLOAD, '')).toBe('/ios');
    expect(chooserTarget(IPAD, DOWNLOAD, '')).toBe('/ios');
  });

  it('sends Android to the Android target', () => {
    expect(chooserTarget(ANDROID, DOWNLOAD, '')).toBe('/android');
  });

  it('keeps desktop and unknown devices on the page', () => {
    expect(chooserTarget(DESKTOP, DOWNLOAD, SEARCH)).toBeNull();
    expect(chooserTarget('', DOWNLOAD, SEARCH)).toBeNull();
  });

  it('carries the query string to a root-relative target (/download -> /ios, /android)', () => {
    expect(chooserTarget(IPHONE, DOWNLOAD, SEARCH)).toBe(`/ios${SEARCH}`);
    expect(chooserTarget(ANDROID, DOWNLOAD, SEARCH)).toBe(`/android${SEARCH}`);
  });

  it('never appends the query string to an absolute store URL (/review)', () => {
    expect(chooserTarget(IPHONE, STORE_REVIEW_URL, SEARCH)).toBe(
      'https://apps.apple.com/app/id6798513944?action=write-review'
    );
    expect(chooserTarget(ANDROID, STORE_REVIEW_URL, SEARCH)).toBe(STORE_REVIEW_URL.android);
  });

  it('treats a protocol-relative target as absolute', () => {
    expect(chooserTarget(IPHONE, { ios: '//example.com/x', android: '/android' }, SEARCH)).toBe(
      '//example.com/x'
    );
  });
});
