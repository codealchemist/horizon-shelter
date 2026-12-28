// What a building type adds to its card, on top of what every building shows. One file per type; `index.ts` lists them.
import { Building, GameState } from '../../../state';

/** A row of the card's facts box: label left, value right; a value too long for that goes under its label at full width (.bc-facts). */
export type Fact = [label: string, value: string];

export interface CardParts {
  /** Rows in the facts box, after the ones every building has. */
  facts?(s: GameState, b: Building): Fact[];
  /** A sentence after the building's description. */
  note?(): string;
  /** Sections between the crew and the robots tied to the building. */
  section?(s: GameState, b: Building): string;
}
