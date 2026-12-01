import { gsap } from 'gsap';
import { fromNullable } from '../../utils/fp';

/**
 * GSAP Ivory-and-Jade Tile Choreography for Sanctuary Mahjong (`gsap` v3.15+).
 * Gracefully degrades to instant no-ops in headless / non-DOM test runners.
 */
export const canRunMahjongAnimations = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

/**
 * Animates a newly discarded ivory tile sliding crisp onto the central jade river.
 */
export function animateMahjongRiverDiscard(tileElement: HTMLElement | undefined): void {
  if (!canRunMahjongAnimations()) return;
  fromNullable(tileElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { y: -18, scale: 1.16, opacity: 0.65 },
      { y: 0, scale: 1, opacity: 1, duration: 0.28, ease: 'back.out(1.7)' }
    );
  });
}

/**
 * Animates an exposed meld (Chow / Pung / Kong) or Mahjong winning banner slamming into view.
 */
export function animateMahjongCalloutBanner(bannerElement: HTMLElement | undefined): void {
  if (!canRunMahjongAnimations()) return;
  fromNullable(bannerElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.92, opacity: 0.7 },
      { scale: 1, opacity: 1, duration: 0.34, ease: 'elastic.out(1, 0.55)' }
    );
  });
}

/**
 * Animates Shanghai Solitaire tile selection lift or pair-match celebratory pulse.
 */
export function animateShanghaiTileTap(tileElement: HTMLElement | undefined,
                                       isSelected: boolean): void {
  if (!canRunMahjongAnimations()) return;
  fromNullable(tileElement).map(el => {
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { scale: 0.94 },
      {
        y: isSelected ? -5 : 0,
        scale: 1,
        duration: 0.2,
        ease: 'back.out(2.0)'
      }
    );
  });
}
