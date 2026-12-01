import { gsap } from 'gsap';
import { fromNullable } from '../../utils/fp';

/**
 * GSAP Choreography for the Wisconsin Bar Dice Tavern Theater (`gsap` v3.15+).
 * Safely degrades to instant no-ops in headless / test environments without live DOM nodes,
 * and honors `prefers-reduced-motion: reduce` by preserving final visible states without motion.
 */
export const canRunGsapDomAnimations = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

export const prefersReducedTavernMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const CUP_SLAM_IMPACT_DELAY_SEC = 0.33;

/**
 * Animates the leather dice cup lifting off the rail, rattling vigorously across 6 tavern beats,
 * and slamming down onto the mahogany bar (`t = 0.33s`) with squash-and-stretch impact and an
 * expanding golden shockwave ring.
 */
export function animateLeatherCupSlam(cupElement: HTMLElement | undefined,
                                      shockwaveElement?: HTMLElement): void {
  if (!canRunGsapDomAnimations() || prefersReducedTavernMotion()) return;

  fromNullable(cupElement).map(cup => {
    gsap.killTweensOf(cup);
    const tl = gsap.timeline();
    tl.fromTo(
      cup,
      { x: 0, y: 0, rotation: 0, scale: 1, scaleX: 1, scaleY: 1 },
      { x: -10, y: -28, rotation: -19, scale: 1.09, duration: 0.07, ease: 'power2.out' }
    )
      .to(cup, { x: 14, y: -33, rotation: 22, duration: 0.048, ease: 'sine.inOut' })
      .to(cup, { x: -15, y: -26, rotation: -23, duration: 0.048, ease: 'sine.inOut' })
      .to(cup, { x: 13, y: -32, rotation: 20, duration: 0.046, ease: 'sine.inOut' })
      .to(cup, { x: -12, y: -25, rotation: -18, duration: 0.044, ease: 'sine.inOut' })
      .to(cup, { x: 8, y: -35, rotation: 14, scale: 1.12, duration: 0.042, ease: 'sine.out' })
      .to(cup, {
        x: 0,
        y: 10,
        rotation: 0,
        scaleX: 1.1,
        scaleY: 0.89,
        duration: 0.075,
        ease: 'power4.in'
      })
      .to(cup, {
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        scale: 1,
        duration: 0.28,
        ease: 'elastic.out(1.15, 0.45)',
        clearProps: 'transform'
      });
  });

  fromNullable(shockwaveElement).map(ring => {
    gsap.killTweensOf(ring);
    gsap.fromTo(
      ring,
      { scale: 0.45, opacity: 0 },
      {
        scale: 1.95,
        opacity: 0,
        duration: 0.46,
        delay: CUP_SLAM_IMPACT_DELAY_SEC,
        ease: 'power2.out',
        onStart: () => {
          gsap.set(ring, { opacity: 0.9 });
        }
      }
    );
  });
}

/**
 * Keeps unheld dice tucked inside the rattling leather cup until `CUP_SLAM_IMPACT_DELAY_SEC` (`0.33s`),
 * then spills them out across the mahogany rail with staggered 3D spin and elastic bounce while
 * pulsing Wild Aces (`1`s) with a warm golden aura.
 */
export function animateRolledDiceElements(diceElements: readonly HTMLElement[],
                                          heldMask: readonly boolean[],
                                          diceValues: readonly number[]): void {
  if (!canRunGsapDomAnimations() || prefersReducedTavernMotion() || diceElements.length === 0) return;

  diceElements.forEach((el, idx) => {
    const isHeld = Boolean(heldMask[idx]);
    if (isHeld) {
      gsap.fromTo(
        el,
        { scale: 1.05 },
        {
          scale: 1,
          duration: 0.2,
          delay: CUP_SLAM_IMPACT_DELAY_SEC,
          ease: 'power1.out'
        }
      );
      return;
    }

    gsap.killTweensOf(el);
    const spinDir = idx % 2 === 0 ? 1 : -1;
    gsap.fromTo(
      el,
      {
        y: -24,
        x: -36 - idx * 10,
        rotation: spinDir * 225,
        scale: 0.42,
        opacity: 0
      },
      {
        y: 0,
        x: 0,
        rotation: 0,
        scale: 1,
        opacity: 1,
        duration: 0.44,
        delay: CUP_SLAM_IMPACT_DELAY_SEC + idx * 0.038,
        ease: 'back.out(1.65)',
        immediateRender: true,
        clearProps: 'transform,opacity'
      }
    );

    if (diceValues[idx] === 1) {
      gsap.fromTo(
        el,
        { boxShadow: '0 0 0px rgba(251, 191, 36, 0)' },
        {
          boxShadow: '0 0 24px rgba(251, 191, 36, 0.8)',
          duration: 0.28,
          delay: CUP_SLAM_IMPACT_DELAY_SEC + 0.16 + idx * 0.038,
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
 * Spring animation when farming (locking/unlocking) a die on the rail.
 */
export function animateDieFarmToggle(dieElement: HTMLElement | undefined,
                                     isNowHeld: boolean): void {
  if (!canRunGsapDomAnimations() || prefersReducedTavernMotion()) return;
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
  if (!canRunGsapDomAnimations() || prefersReducedTavernMotion()) return;
  fromNullable(bannerElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.94, opacity: 0.75 },
      { scale: 1, opacity: 1, duration: 0.34, ease: 'elastic.out(1, 0.55)' }
    );
  });
}
