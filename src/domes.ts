// Defense domes: their reach and how much damage they cut.
import { DEFENSE } from './config';
import { dist } from './dest';
import {
  Building,
  GameState,
  hpFrac,
  isActive,
  plotOf,
  standing,
} from './state';

export function defenseRadius(b: Building) {
  return DEFENSE.radius * (b.sector === 'perimeter' ? 1 + DEFENSE.perimeterRadiusBonus : 1);
}

/** Working defense domes covering a world position. */
export function domesOver(s: GameState, x: number, y: number): Building[] {
  return standing(s, 'defense').filter((d) => {
    const p = plotOf(d);
    return isActive(d) && dist(p.x, p.y, x, y) <= defenseRadius(d);
  });
}

/** Damage reduction at a world position from the domes over it (useless against floods); the limit is higher where enough overlap. */
export function coverageAt(s: GameState, x: number, y: number, energyRatio: number): number {
  const domes = domesOver(s, x, y);
  const red = domes.reduce((sum, d) => sum + DEFENSE.reductionPerDefense * hpFrac(d) * energyRatio, 0);
  return Math.min(domes.length >= DEFENSE.stackedDomes ? DEFENSE.stackedReductionCap : DEFENSE.reductionCap, red);
}
