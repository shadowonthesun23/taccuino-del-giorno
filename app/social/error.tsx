'use client';

import { useEffect } from 'react';
import styles from './social.module.css';

export default function SocialError({ unstable_retry }: { error: Error; unstable_retry: () => void }) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') console.info('[social/client]', { stage: 'render_failed' });
  }, []);
  return <main className={styles.root}><div className={styles.error} role="alert">
    <p>Non riesco ad aprire la giornata.</p><button type="button" onClick={unstable_retry}>Riprova</button>
  </div></main>;
}
