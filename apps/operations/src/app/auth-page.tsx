import Image from 'next/image';
import type { ReactNode } from 'react';
import emblem from '../../../website/public/brand/working-logo/emblem.svg';
import resortImage from '../../../website/src/assets/hero-resort-render.webp';
import styles from './auth-page.module.css';

export function AuthPage({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className={styles.page}>
      <figure className={styles.imagePanel}>
        <Image
          src={resortImage}
          alt="Concept rendering of Fedenia Cove with whitewashed buildings and blue domes"
          fill
          sizes="(max-width: 47.99rem) 100vw, 54vw"
          loading="eager"
          fetchPriority="high"
          className={styles.resortImage}
        />
        <figcaption className={styles.imageCaption}>
          <p className={styles.imageLabel}>Fedenia Cove</p>
          <p className={styles.imageTitle}>Resort operations</p>
        </figcaption>
      </figure>
      <div className={styles.formPanel}>
        <div className={styles.formContent}>
          <Image src={emblem} alt="" width={972} height={962} className={styles.emblem} />
          <h1 id="auth-heading" className={styles.title}>{title}</h1>
          <p className={styles.description}>{description}</p>
          {children}
        </div>
      </div>
    </main>
  );
}
