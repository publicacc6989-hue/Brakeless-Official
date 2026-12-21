import test from 'node:test';
import assert from 'node:assert/strict';
import { isIOSDevice, isIOSSafari, isIPadOS } from './iosSupport';

test('isIOSDevice detects iPhone, iPod, iPad, and iPadOS 13+ desktop UA', () => {
  assert.equal(
    isIOSDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15', 'iPhone', 5),
    true
  );
  assert.equal(
    isIOSDevice('Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)', 'iPod', 5),
    true
  );
  assert.equal(
    isIPadOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 'MacIntel', 5),
    true
  );
  assert.equal(
    isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 'MacIntel', 5),
    true
  );
  assert.equal(
    isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', 'MacIntel', 0),
    false
  );
  assert.equal(
    isIOSDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36', 'Linux armv8l', 5),
    false
  );
});

test('isIOSSafari distinguishes Safari from Chrome/Edge/Firefox on iOS', () => {
  assert.equal(
    isIOSSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1', 'iPhone', 5),
    true
  );
  assert.equal(
    isIOSSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/130.0 Mobile/15E148 Safari/604.1', 'iPhone', 5),
    false
  );
  assert.equal(
    isIOSSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) EdgiOS/130.0 Mobile/15E148 Safari/604.1', 'iPhone', 5),
    false
  );
  assert.equal(
    isIOSSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) FxiOS/131.0 Mobile/15E148 Safari/604.1', 'iPhone', 5),
    false
  );
});
