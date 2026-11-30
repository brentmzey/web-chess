import { gsap } from 'gsap';
import { fromNullable } from '../../utils/fp';

/**
 * GSAP Choreography for the Wisconsin Bar Dice Tavern Theater (`gsap` v3.15+).
 * Safely degrades to instant no-ops in headless / test environments without live DOM nodes.
 */
export const canRunGsapDomAnimations = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

/**
 * Animates the leather dice cup lifting, rattling vigorously side-to-side, and slamming onto the
 * oak tavern rail while triggering an expanding shockwave ring on the felt.
 */
export function animateLeatherCupSlam(cupElement: HTMLElement | undefined,
                                      shockwaveElement?: HTMLElement): void {
  if (!canRunGsapDomAnimations()) return;

  fromNullable(cupElement).map(cup => {
    gsap.killTweensOf(cup);
    const tl = gsap.timeline();
    tl.fromTo(
      cup,
      { y: 0, rotation: 0, scale: 1 },
      { y: -22, rotation: -14, scale: 1.07, duration: 0.1, ease: 'power2.out' }
    )
      .to(cup, { x: -9, rotation: 15, duration: 0.055, ease: 'sine.inOut' })
      .to(cup, { x: 9, rotation: -16, duration: 0.055, ease: 'sine.inOut' })
      .to(cup, { x: -7, rotation: 12, duration: 0.05, ease: 'sine.inOut' })
      .to(cup, { x: 0, y: 6, rotation: 0, scale: 0.96, duration: 0.09, ease: 'power4.in' })
      .to(cup, { y: 0, scale: 1, duration: 0.28, ease: 'elastic.out(1.1, 0.45)' });
  });

  fromNullable(shockwaveElement).map(ring => {
    gsap.killTweensOf(ring);
    gsap.fromTo(
      ring,
      { scale: 0.55, opacity: 0.85 },
      { scale: 1.65, opacity: 0, duration: 0.48, ease: 'power2.out' }
    );
  });
}

/**
 * Animates freshly rolled (unheld) dice tumbling across the bar felt with staggered 3D spin
 * and elastic settle, pulsing Wild Aces (`1`s) with a warm golden aura.
 */
export function animateRolledDiceElements(diceElements: readonly HTMLElement[],
                                          heldMask: readonly boolean[],
                                          diceValues: readonly number[]): void {
  if (!canRunGsapDomAnimations() || diceElements.length === 0) return;

  diceElements.forEach((el, idx) => {
    const isHeld = Boolean(heldMask[idx]);
    if (isHeld) {
      gsap.fromTo(
        el,
        { scale: 1.04 },
        { scale: 1, duration: 0.18, ease: 'power1.out' }
      );
      return;
    }

    gsap.killTweensOf(el);
    const spinDir = idx % 2 === 0 ? 1 : -1;
    gsap.fromTo(
      el,
      {
        y: -28,
        x: spinDir * (10 + idx * 3),
        rotation: spinDir * 195,
        scale: 0.72,
        opacity: 0.65
      },
      {
        y: 0,
        x: 0,
        rotation: 0,
        scale: 1,
        opacity: 1,
        duration: 0.44,
        delay: idx * 0.035,
        ease: 'back.out(1.65)'
      }
    );

    if (diceValues[idx] === 1) {
      gsap.fromTo(
        el,
        { boxShadow: '0 0 0px rgba(251, 191, 36, 0)' },
        {
          boxShadow: '0 0 22px rgba(251, 191, 36, 0.75)',
          duration: 0.3,
          delay: 0.18 + idx * 0.035,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut'
        }
      );
    }
  });
}

/**
 * Spring animation when farming (locking/unlocking) a die on the rail.
 */
export function animateDieFarmToggle(dieElement: HTMLElement | undefined,
                                     isNowHeld: boolean): void {
  if (!canRunGsapDomAnimations()) return;
  fromNullable(dieElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { y: isNowHeld ? 4 : -6, scale: 0.92 },
      {
        y: isNowHeld ? -6 : 0,
        scale: 1,
        duration: 0.24,
        ease: 'back.out(2.1)'
      }
    );
  });
}

/**
 * Celebratory banner pop for Safe ("High Man Out"), Tiebreaker, or Final Two Showdown transitions.
 */
export function animateTavernBannerPop(bannerElement: HTMLElement | undefined): void {
  if (!canRunGsapDomAnimations()) return;
  fromNullable(bannerElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.94, opacity: 0.75 },
      { scale: 1, opacity: 1, duration: 0.34, ease: 'elastic.out(1, 0.55)' }
    );
  });
}
