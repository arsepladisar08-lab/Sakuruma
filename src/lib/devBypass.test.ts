import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEV_BYPASS_TAP_TARGET,
  DEV_BYPASS_TAP_WINDOW_MS,
  activateDevBypass,
  clearDevBypass,
  getDevBypassPresetByToken,
  isAnyDevBypassActive,
  isDevBypassSessionActive,
  isDevBypassShortcut,
  isDevBypassToken,
  recordSecretTap,
} from './devBypass.ts';

describe('recordSecretTap', () => {
  it('unlocks on the 5th tap inside the sliding window and resets buffer', () => {
    let taps: number[] = [];
    for (let i = 0; i < DEV_BYPASS_TAP_TARGET - 1; i++) {
      const res = recordSecretTap(taps, 1000 + i * 300);
      assert.equal(res.unlocked, false);
      assert.equal(res.remaining, DEV_BYPASS_TAP_TARGET - (i + 1));
      taps = res.timestamps;
    }

    const finalRes = recordSecretTap(taps, 1000 + 4 * 300);
    assert.equal(finalRes.unlocked, true);
    assert.equal(finalRes.remaining, 0);
    assert.deepEqual(finalRes.timestamps, []);
  });

  it('prunes stale taps outside the 2.5s window so slow accidental clicks never unlock', () => {
    let taps: number[] = [];
    taps = recordSecretTap(taps, 1000).timestamps;
    taps = recordSecretTap(taps, 1200).timestamps;
    taps = recordSecretTap(taps, 1400).timestamps;
    taps = recordSecretTap(taps, 1600).timestamps;

    // Wait longer than DEV_BYPASS_TAP_WINDOW_MS before tapping again
    const afterWait = recordSecretTap(taps, 1600 + DEV_BYPASS_TAP_WINDOW_MS + 100);
    assert.equal(afterWait.unlocked, false);
    assert.equal(afterWait.timestamps.length, 1);
    assert.equal(afterWait.remaining, DEV_BYPASS_TAP_TARGET - 1);
  });
});

describe('isDevBypassShortcut', () => {
  it('matches Ctrl+Shift+D and Cmd+Shift+D regardless of letter case', () => {
    assert.equal(
      isDevBypassShortcut({ key: 'D', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }),
      true
    );
    assert.equal(
      isDevBypassShortcut({ key: 'd', ctrlKey: false, metaKey: true, shiftKey: true, altKey: false }),
      true
    );
  });

  it('rejects plain D, Ctrl+D without Shift, Alt combinations, and unrelated keys', () => {
    assert.equal(
      isDevBypassShortcut({ key: 'd', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }),
      false
    );
    assert.equal(
      isDevBypassShortcut({ key: 'd', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }),
      false
    );
    assert.equal(
      isDevBypassShortcut({ key: 'd', ctrlKey: true, metaKey: false, shiftKey: true, altKey: true }),
      false
    );
    assert.equal(
      isDevBypassShortcut({ key: 'k', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false }),
      false
    );
  });
});

describe('in-memory developer sandbox session isolation', () => {
  beforeEach(() => {
    clearDevBypass();
  });

  it('rejects forged sandbox tokens when the in-memory bypass has not been armed', () => {
    assert.equal(isDevBypassToken('dev_sandbox_suami'), true);
    assert.equal(isDevBypassSessionActive('dev_sandbox_suami'), false);
  });

  it('arms only the matching preset token and clears cleanly on logout', () => {
    assert.equal(isAnyDevBypassActive(), false);
    const { token, profile } = activateDevBypass('istri');
    assert.equal(isAnyDevBypassActive(), true);
    assert.equal(token, 'dev_sandbox_istri');
    assert.equal(profile.family_role, 'ISTRI');
    assert.equal(profile.role, 'MEMBER');
    assert.equal(profile.storage_mode, 'TRIAL');
    assert.equal(isDevBypassSessionActive(token), true);
    assert.equal(isDevBypassSessionActive('dev_sandbox_suami'), false);

    clearDevBypass();
    assert.equal(isAnyDevBypassActive(), false);
    assert.equal(isDevBypassSessionActive(token), false);
  });

  it('provides distinct family roles for suami, istri, and anak presets', () => {
    const suami = getDevBypassPresetByToken('dev_sandbox_suami');
    const istri = getDevBypassPresetByToken('dev_sandbox_istri');
    const anak = getDevBypassPresetByToken('dev_sandbox_anak');

    assert.equal(suami?.profile.family_role, 'KEPALA_KELUARGA');
    assert.equal(suami?.profile.role, 'ADMIN');
    assert.equal(istri?.profile.family_role, 'ISTRI');
    assert.equal(anak?.profile.family_role, 'ANAK');
    assert.equal(getDevBypassPresetByToken('sim_tok_usr_admin_01'), null);
  });
});
