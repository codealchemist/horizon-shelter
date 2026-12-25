/**
 * One icon set for the whole game: Tabler outline icons (MIT, https://tabler.io/icons), bundled individually.
 * HTML gets inline SVG (`ic`, or emoji in text turned into icons by `iconize`); the map canvas gets cached images (`iconImage`).
 */
import alertTriangle from '@tabler/icons/outline/alert-triangle.svg?raw';
import arrowBackUp from '@tabler/icons/outline/arrow-back-up.svg?raw';
import bandage from '@tabler/icons/outline/bandage.svg?raw';
import battery2 from '@tabler/icons/outline/battery-2.svg?raw';
import batteryCharging from '@tabler/icons/outline/battery-charging.svg?raw';
import batteryOff from '@tabler/icons/outline/battery-off.svg?raw';
import drone from '@tabler/icons/outline/drone.svg?raw';
import antennaBarsOff from '@tabler/icons/outline/antenna-bars-off.svg?raw';
import robotOff from '@tabler/icons/outline/robot-off.svg?raw';
import settingsExclamation from '@tabler/icons/outline/settings-exclamation.svg?raw';
import bed from '@tabler/icons/outline/bed.svg?raw';
import homeShield from '@tabler/icons/outline/home-shield.svg?raw';
import bolt from '@tabler/icons/outline/bolt.svg?raw';
import buildingFactory from '@tabler/icons/outline/building-factory.svg?raw';
import buildingSkyscraper from '@tabler/icons/outline/building-skyscraper.svg?raw';
import buildingWarehouse from '@tabler/icons/outline/building-warehouse.svg?raw';
import bulb from '@tabler/icons/outline/bulb.svg?raw';
import check from '@tabler/icons/outline/check.svg?raw';
import clock from '@tabler/icons/outline/clock.svg?raw';
import crane from '@tabler/icons/outline/crane.svg?raw';
import download from '@tabler/icons/outline/download.svg?raw';
import droplet from '@tabler/icons/outline/droplet.svg?raw';
import eye from '@tabler/icons/outline/eye.svg?raw';
import firstAidKit from '@tabler/icons/outline/first-aid-kit.svg?raw';
import help from '@tabler/icons/outline/help.svg?raw';
import home from '@tabler/icons/outline/home.svg?raw';
import homeX from '@tabler/icons/outline/home-x.svg?raw';
import map from '@tabler/icons/outline/map.svg?raw';
import menu2 from '@tabler/icons/outline/menu-2.svg?raw';
import microscope from '@tabler/icons/outline/microscope.svg?raw';
import moon from '@tabler/icons/outline/moon.svg?raw';
import packageIcon from '@tabler/icons/outline/package.svg?raw';
import pick from '@tabler/icons/outline/pick.svg?raw';
import plane from '@tabler/icons/outline/plane.svg?raw';
import playerPause from '@tabler/icons/outline/player-pause.svg?raw';
import playerPlay from '@tabler/icons/outline/player-play.svg?raw';
import plug from '@tabler/icons/outline/plug.svg?raw';
import radar from '@tabler/icons/outline/radar.svg?raw';
import repeat from '@tabler/icons/outline/repeat.svg?raw';
import robot from '@tabler/icons/outline/robot.svg?raw';
import scale from '@tabler/icons/outline/scale.svg?raw';
import share from '@tabler/icons/outline/share.svg?raw';
import shield from '@tabler/icons/outline/shield.svg?raw';
import skull from '@tabler/icons/outline/skull.svg?raw';
import star from '@tabler/icons/outline/star.svg?raw';
import sun from '@tabler/icons/outline/sun.svg?raw';
import target from '@tabler/icons/outline/target.svg?raw';
import tool from '@tabler/icons/outline/tool.svg?raw';
import tornado from '@tabler/icons/outline/tornado.svg?raw';
import trendingUp from '@tabler/icons/outline/trending-up.svg?raw';
import truck from '@tabler/icons/outline/truck.svg?raw';
import upload from '@tabler/icons/outline/upload.svg?raw';
import user from '@tabler/icons/outline/user.svg?raw';
import users from '@tabler/icons/outline/users.svg?raw';
import walk from '@tabler/icons/outline/walk.svg?raw';
import wall from '@tabler/icons/outline/wall.svg?raw';
import world from '@tabler/icons/outline/world.svg?raw';
import x from '@tabler/icons/outline/x.svg?raw';
import zzz from '@tabler/icons/outline/zzz.svg?raw';
import deviceMobileRotated from '@tabler/icons/outline/device-mobile-rotated.svg?raw';
import layoutSidebarRight from '@tabler/icons/outline/layout-sidebar-right.svg?raw';
import deviceFloppy from '@tabler/icons/outline/device-floppy.svg?raw';
import biohazard from '@tabler/icons/outline/biohazard.svg?raw';
import mountain from '@tabler/icons/outline/mountain.svg?raw';
import ripple from '@tabler/icons/outline/ripple.svg?raw';
import flame from '@tabler/icons/outline/flame.svg?raw';
import diamond from '@tabler/icons/outline/diamond.svg?raw';
import buildingFortress from '@tabler/icons/outline/building-fortress.svg?raw';
import mapPlus from '@tabler/icons/outline/map-plus.svg?raw';
import steam from '@tabler/icons/outline/steam.svg?raw';
import photo from '@tabler/icons/outline/photo.svg?raw';
import trophy from '@tabler/icons/outline/trophy.svg?raw';
import circle from '@tabler/icons/outline/circle.svg?raw';

const RAW = {
  'alert-triangle': alertTriangle,
  'arrow-back-up': arrowBackUp,
  'bandage': bandage,
  'battery-2': battery2,
  'battery-charging': batteryCharging,
  'battery-off': batteryOff,
  'drone': drone,
  'antenna-bars-off': antennaBarsOff,
  'robot-off': robotOff,
  'settings-exclamation': settingsExclamation,
  'bed': bed,
  'bolt': bolt,
  truck,
  'building-factory': buildingFactory,
  'building-skyscraper': buildingSkyscraper,
  'building-warehouse': buildingWarehouse,
  'bulb': bulb,
  'check': check,
  'clock': clock,
  'crane': crane,
  'download': download,
  'droplet': droplet,
  'eye': eye,
  'first-aid-kit': firstAidKit,
  'help': help,
  'home': home,
  'home-x': homeX,
  'map': map,
  'menu-2': menu2,
  'microscope': microscope,
  'moon': moon,
  'package': packageIcon,
  'pick': pick,
  'plane': plane,
  'player-pause': playerPause,
  'player-play': playerPlay,
  'plug': plug,
  'radar': radar,
  'repeat': repeat,
  'robot': robot,
  'scale': scale,
  'share': share,
  'shield': shield,
  'skull': skull,
  'star': star,
  'sun': sun,
  'target': target,
  'tool': tool,
  'tornado': tornado,
  'trending-up': trendingUp,
  'upload': upload,
  'user': user,
  'users': users,
  'walk': walk,
  'wall': wall,
  'world': world,
  'x': x,
  'zzz': zzz,
  'device-mobile-rotated': deviceMobileRotated,
  'layout-sidebar-right': layoutSidebarRight,
  'device-floppy': deviceFloppy,
  'home-shield': homeShield,
  'biohazard': biohazard,
  'mountain': mountain,
  'ripple': ripple,
  'flame': flame,
  'diamond': diamond,
  'building-fortress': buildingFortress,
  'map-plus': mapPlus,
  'steam': steam,
  'photo': photo,
  'trophy': trophy,
  'circle': circle,
} as const;
export type IconName = keyof typeof RAW;

/** Emoji and symbols used across the game, and the icon that replaces each. */
export const EMOJI_ICON: Record<string, IconName> = {
  '⚠': 'alert-triangle',
  '🛡': 'shield',
  '💤': 'zzz',
  '✚': 'settings-exclamation', // a damaged robot
  '⛏': 'pick',
  '🧱': 'wall',
  '👷': 'robot',
  '⚡': 'bolt',
  '🛏': 'home-shield', // places: a bed and a spot to shelter in (see SHELTER)
  '📡': 'radar',
  '🔧': 'tool',
  '✈': 'drone', // the drone landing area
  '◎': 'target',
  '🔁': 'repeat',
  '📦': 'package',
  '📈': 'trending-up',
  '🏚': 'home-x',
  '✓': 'check',
  '🚶': 'walk',
  '🏠': 'home',
  '🌪': 'tornado',
  '🌍': 'world',
  '⬇': 'download',
  '✝': 'robot-off', // a robot destroyed
  '▶': 'player-play',
  '⏸': 'player-pause',
  '↩': 'arrow-back-up',
  '💡': 'bulb',
  '👥': 'users',
  '👤': 'user',
  '🏗': 'crane',
  '⬆': 'upload',
  '🩹': 'bandage',
  '🤖': 'robot',
  '🚰': 'droplet',
  '🗺': 'map',
  '🔮': 'eye',
  '🔬': 'microscope',
  '🔋': 'battery-2',
  '🪫': 'battery-off', // a battery run flat
  '📵': 'antenna-bars-off', // a robot that lost signal
  '🔌': 'battery-charging',
  '📤': 'share',
  '🏭': 'building-factory',
  '🏬': 'building-warehouse',
  '🏙': 'building-skyscraper',
  '🌙': 'moon',
  '☀': 'sun',
  '❔': 'help',
  '⚖': 'scale',
  '★': 'star',
  '☣': 'biohazard',
  '⛰': 'mountain',
  '🏆': 'trophy',
  '○': 'circle', // a goal step still to do
  '🌊': 'ripple',
  '♨': 'flame',
  '💎': 'diamond',
  '🏰': 'building-fortress',
  '🧭': 'map-plus',
  '🖼': 'photo',
  '💨': 'steam',
  '⏱': 'clock',
  '✕': 'x',
  '☰': 'menu-2',
  '📱': 'device-mobile-rotated',
  '💾': 'device-floppy',
  '🚚': 'truck',
};

const SVG = {} as Record<IconName, string>;
for (const [name, raw] of Object.entries(RAW) as [IconName, string][]) {
  SVG[name] = raw
    .replace(/\s+/g, ' ')
    .replace(/<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">')
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none" ?\/>/, '')
    .trim();
}

/** Inline SVG icon, sized to the text (1em) and coloured by `currentColor`. */
export function ic(name: IconName, cls = ''): string {
  return SVG[name].replace('<svg ', `<svg class="ic ${cls}" aria-hidden="true" focusable="false" `);
}

// Every emoji above, with an optional variation selector (U+FE0F) after it
const EMOJI_RE = new RegExp(`(${Object.keys(EMOJI_ICON).map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\uFE0F?`, 'gu');

/** Replace emoji in the text of an HTML string with icons. Tags (and their attributes) are left untouched. */
export function iconize(html: string): string {
  return html.split(/(<[^>]*>)/).map((part) => (part.startsWith('<') ? part : part.replace(EMOJI_RE, (_, e: string) => ic(EMOJI_ICON[e])))).join('');
}

const images = new Map<string, HTMLImageElement>();
/** The icon as an image for canvas drawing, in one colour. Ready a moment after the first call (check `complete`). */
export function iconImage(name: IconName, color: string): HTMLImageElement {
  const key = `${name}|${color}`;
  let img = images.get(key);
  if (!img) {
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SVG[name].replace(/currentColor/g, color))}`;
    images.set(key, img);
  }
  return img;
}
