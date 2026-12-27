// The Forecast and Goals card: its texts, and whether it is open (remembered on desktops).
import { t } from '../i18n';
import { shelterCounts } from '../people';
import { forecast, warningLevel } from '../sim';
import { GameState } from '../state';
import { fmt } from './helpers';

/** Small screens, where the card opens and closes on its own setting. */
export const compactCard = matchMedia('(max-width: 860px), (max-height: 500px)');
const preferenceKey = 'hs.forecastExpanded';

export function readForecastExpanded() {
  try { return localStorage.getItem(preferenceKey) !== 'false'; }
  catch { return true; }
}

export function saveForecastExpanded(expanded: boolean) {
  try { localStorage.setItem(preferenceKey, String(expanded)); } catch { /* storage disabled */ }
}

/** `summary`: the countdown or alert alone, also shown over the map. `details`: the rest of the open card. */
export function forecastHtml(s: GameState): { summary: string; details: string } {
  const fc = forecast(s);
  const lvl = warningLevel(s);
  const names = s.wave.events.map((e) => t('d.' + e)).join(' + ');
  let summary = `<b${fc.revealed ? ' class="danger"' : ''}>${t('forecast.in')} ${fmt(fc.secondsToImpact)}</b>`;
  let body: string;
  if (s.wave.impactTriggered && !s.wave.impactEnded) {
    summary = `<span class="alert">${t('forecast.now')}</span>`;
    body = `<div class="danger">${names}</div>`;
  } else if (s.wave.impactEnded) {
    summary = `<b>${t('nextWave')} ${fmt(s.wave.durationSec - s.wave.elapsedSec)}</b>`;
    body = t('phase.recovery');
  } else if (fc.revealed) {
    body = `<div class="danger">${names}</div>
      ${fc.riskSectors.length ? `<div class="muted">${t('forecast.riskSectors')}: ${fc.riskSectors.map((x) => t('s.' + x)).join(', ')}</div>` : ''}`;
  } else {
    body = `<div class="muted">${lvl === 0 ? t('forecast.unknown') : t('forecast.pending')}</div>`;
  }
  const shelterLine = `<div class="small muted">🛏 ${t(s.people.length === 1 ? 'cover.placesForRobot' : 'cover.placesForRobots').replace('{places}', String(shelterCounts(s).places)).replace('{robots}', String(s.people.length))}</div>`;
  const level = `<div class="lvl">${t('warningLevel')} ${lvl}${s.forcedWarning !== null ? '*' : ''}</div>`;
  return { summary, details: level + body + shelterLine };
}
