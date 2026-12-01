import { gsap } from 'gsap';
import { fromNullable } from '../../utils/fp';

export const canRunCheckersAnimations = (): boolean =>
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  !(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/**
 * Animates a Checker disc hopping onto its landing square (`isCapture` boosts arc & bounce).
 */
export function animateCheckerHop(pieceElement: HTMLElement | undefined,
                                  isCapture: boolean,
                                  crownedKing: boolean): void {
  if (!canRunCheckersAnimations()) return;

  fromNullable(pieceElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      {
        y: isCapture ? -22 : -11,
        scale: isCapture ? 1.24 : 1.12
      },
      {
        y: 0,
        scale: 1,
        duration: isCapture ? 0.34 : 0.22,
        ease: 'back.out(1.9)',
        clearProps: 'transform'
      }
    );

    if (crownedKing) {
      gsap.fromTo(
        el,
        { boxShadow: '0 0 0px rgba(251, 191, 36, 0)' },
        {
          boxShadow: '0 0 26px rgba(251, 191, 36, 0.9)',
          duration: 0.28,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
          clearProps: 'boxShadow'
        }
      );
    }
  });
}

/**
 * Animates the Checkers status banner when a multi-jump, coronation, or victory occurs.
 */
export function animateCheckersStatusBanner(bannerElement: HTMLElement | undefined): void {
  if (!canRunCheckersAnimations()) return;
  fromNullable(bannerElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.95, opacity: 0.78 },
      { scale: 1, opacity: 1, duration: 0.28, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
  });
}
