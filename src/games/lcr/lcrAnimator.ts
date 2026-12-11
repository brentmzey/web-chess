import { gsap } from 'gsap';
import { fromNullable } from '../../utils/fp';

/**
 * GSAP Choreography for the Left Center Right Dice Theater (`gsap` v3.15+).
 * Safely degrades to instant no-ops in headless / test environments without live DOM nodes,
 * and honors `prefers-reduced-motion: reduce` by preserving final visible states without motion.
 */
export const canRunGsapDomAnimations = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

export const prefersReducedLcrMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DICE_SPILL_IMPACT_DELAY_SEC = 0.18;

/**
 * Spills up to 3 rolled dice across the felt with staggered 3D spin and an elastic bounce landing.
 */
export function animateLcrDiceRoll(diceElements: readonly HTMLElement[]): void {
  if (!canRunGsapDomAnimations() || prefersReducedLcrMotion() || diceElements.length === 0) return;

  diceElements.forEach((el, idx) => {
    gsap.killTweensOf(el);
    const spinDir = idx % 2 === 0 ? 1 : -1;
    gsap.fromTo(
      el,
      { y: -30, x: (idx - 1) * -18, rotation: spinDir * 260, scale: 0.4, opacity: 0 },
      {
        y: 0,
        x: 0,
        rotation: 0,
        scale: 1,
        opacity: 1,
        duration: 0.4,
        delay: DICE_SPILL_IMPACT_DELAY_SEC + idx * 0.05,
        ease: 'back.out(1.7)',
        immediateRender: true,
        clearProps: 'transform,opacity'
      }
    );
  });
}

/**
 * Animates a chip (or stack count badge) flying from one seat's chip pile to a neighbor's, or into
 * the Center Pot when `toElement` is the pot. No-ops gracefully if either endpoint is off-screen.
 */
export function animateLcrChipPass(fromElement: HTMLElement | undefined,
                                   toElement: HTMLElement | undefined): void {
  if (!canRunGsapDomAnimations() || prefersReducedLcrMotion()) return;

  fromNullable(fromElement).flatMap(from => fromNullable(toElement).map(to => ({ from, to }))).map(({ from, to }) => {
    const fromRect = from.getBoundingClientRect();
    const toRect = to.getBoundingClientRect();
    const deltaX = toRect.left - fromRect.left;
    const deltaY = toRect.top - fromRect.top;

    const chip = document.createElement('div');
    chip.className = 'lcr-flying-chip';
    chip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(chip);
    gsap.set(chip, { position: 'fixed', left: fromRect.left, top: fromRect.top, zIndex: 9999 });
    gsap.to(chip, {
      x: deltaX,
      y: deltaY,
      duration: 0.5,
      ease: 'power2.inOut',
      onComplete: () => chip.remove()
    });
  });
}

/**
 * Pulses a seat's chip count badge whenever it changes (gain or loss), independent of the chip-fly
 * animation, so the number itself is always legible even on very small screens.
 */
export function animateLcrChipCountPulse(countElement: HTMLElement | undefined): void {
  if (!canRunGsapDomAnimations() || prefersReducedLcrMotion()) return;
  fromNullable(countElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 1.35 },
      { scale: 1, duration: 0.3, ease: 'back.out(2.2)' }
    );
  });
}

/**
 * Celebratory banner pop when a winner is crowned.
 */
export function animateLcrWinnerBannerPop(bannerElement: HTMLElement | undefined): void {
  if (!canRunGsapDomAnimations() || prefersReducedLcrMotion()) return;
  fromNullable(bannerElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.94, opacity: 0.75 },
      { scale: 1, opacity: 1, duration: 0.34, ease: 'elastic.out(1, 0.55)' }
    );
  });
}
