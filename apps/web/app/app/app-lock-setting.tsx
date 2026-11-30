'use client';

import { useEffect, useState } from 'react';
import { appLockEnabled, biometricAvailable, setAppLock, verifyBiometric } from '../../lib/native';

/** In the Android/iOS app, on phones with Face ID / Touch ID / fingerprint: lock Superstar when you leave it. */
export function AppLockSetting() {
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    void biometricAvailable().then((ok) => { setAvailable(ok); setOn(appLockEnabled()); });
  }, []);
  if (!available) return null;
  const toggle = async () => {
    // Confirm with the biometric first, so nobody can switch the lock off on someone else's phone.
    if (!(await verifyBiometric(on ? 'Turn off App lock' : 'Turn on App lock'))) return;
    setAppLock(!on);
    setOn(!on);
  };
  return (
    <section className="panel">
      <h2>App lock</h2>
      <p>Ask for Face ID or your fingerprint when you open Superstar on this phone, and after a minute away.</p>
      <button type="button" className={on ? 'btn' : 'primary'} onClick={() => void toggle()}>{on ? 'Turn off App lock' : 'Turn on App lock'}</button>
    </section>
  );
}
