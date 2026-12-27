// The Build tab: a selected robot, a building's card, an empty plot or the city overview, whatever is picked.
import { buildingAtPlot, GameState } from '../../state';
import { Theme } from '../../theme';
import { buildingCard } from './building';
import { emptyPlotPanel, LandOpts, overviewPanel, Selection } from './plot';
import { personPanel } from './robot';

export function buildPanel(
  s: GameState, sel: Selection, theme: Theme, person: number | null = null,
  land: LandOpts = { reinforced: false, offer: null }, confirmUid: string | null = null,
): string {
  const picked = person !== null ? s.people.find((p) => p.id === person) : undefined;
  if (picked) return personPanel(s, picked);
  if (!sel) return overviewPanel(s, land);
  const b = buildingAtPlot(s, sel.sector, sel.slot);
  return b ? buildingCard(s, b, theme, confirmUid) : emptyPlotPanel(s, sel, theme, land);
}
