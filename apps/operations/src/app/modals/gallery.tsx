'use client';

import { Button } from '@heroui/react/button';
import { useLayoutEffect, useState } from 'react';
import { examples, groups, type Example } from './catalog';
import { DialogExample } from './example';
import styles from './gallery.module.css';

// Each thumbnail needs its own document for HeroUI's portal and focus management.
export function Thumbnail({ id }: { id: Example[0] }) {
  // The dialog portal is outside the inert wrapper in the parent gallery.
  useLayoutEffect(() => {
    if (window === window.parent) return;
    document.body.inert = true;
    return () => { document.body.inert = false; };
  }, []);
  return <div className={styles.canvas}><DialogExample id={id} close={() => {}} /></div>;
}

export function Gallery() {
  const [active, setActive] = useState<Example[0]>();
  return (
    <main className={styles.gallery}>
      <header>
        <h1>Modal gallery</h1>
        <p>Explore all {examples.length} dialogs. Previews use sample data and discard changes.</p>
      </header>
      {groups.map(({ title, examples: items }) => (
        <section key={title}>
          <h2>{title}</h2>
          <div className={styles.grid}>
            {items.map(([id, label, height]) => (
              <article key={id}>
                <Button className={styles.open} variant="outline" aria-haspopup="dialog" onPress={() => setActive(id)}>
                  <span className={styles.caption}>
                    <span>{String(examples.findIndex(item => item[0] === id) + 1).padStart(2, '0')}</span>
                    {label}
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M3 13 13 3M4 3h9v9" />
                    </svg>
                  </span>
                </Button>
                <div inert className={styles.preview} style={{ height: height * 0.75 }}>
                  <iframe loading="lazy" title={label} src={`/modals?preview=${id}`} />
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      {active && <DialogExample id={active} close={() => setActive(undefined)} />}
    </main>
  );
}
