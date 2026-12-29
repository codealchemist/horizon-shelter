// Robots: picking one, its orders (`p…`), the orders for a building's crew (`b…`), and pickups of damaged ones.
import {
  backToWork,
  canCancelCharge,
  canSetUntilFlat,
  orderCharge,
  orderSpare,
  setUntilFlat,
} from '../../batteries';
import { cancelRobotOrder } from '../../cancel';
import { restartWorker } from '../../cover';
import { releasePerson, shelterHere } from '../../crews';
import { sendForService, serviceWorn } from '../../maintenance';
import { leaveQueue, pickupHelpers, sendPickup } from '../../pickup';
import { sound } from '../../sound';
import { Person } from '../../state';
import { Actions, Click, playResult, selectedBuilding } from './types';

const robot = ({ s, arg }: Click) => s.people.find((q) => q.id === +arg);
/** Give an order to several robots. Returns whether any took it. */
const orderAll = (crew: Person[], order: (p: Person) => boolean) => crew.filter(order).length > 0;

/** Send the closest robot, or the closest idle one, to carry a damaged robot. */
const send = (which: 'closest' | 'idle') => (c: Click) => {
  const p = robot(c);
  playResult(p && sendPickup(c.s, p, pickupHelpers(c.s, p)[which]), 'order');
};

export const ROBOT_ACTIONS: Actions = {
  bback({ s, arg }) {
    const crew = s.people.filter((p) => p.parked && (p.job === arg || p.parked === arg));
    playResult(orderAll(crew, (p) => backToWork(s, p)), 'order');
  },
  bcharge({ s, arg }) {
    const crew = s.people.filter((p) => p.job === arg && canSetUntilFlat(p) && !p.parked && !p.chargeOrder);
    playResult(orderAll(crew, (p) => orderCharge(s, p, true)), 'order');
  },
  bflat({ s, arg }) {
    const crew = s.people.filter((p) => p.job === arg && canSetUntilFlat(p));
    const on = !crew.every((p) => p.untilFlat);
    playResult(orderAll(crew, (p) => setUntilFlat(s, p, on)), on ? 'order' : 'cancel');
  },
  brestart({ s, arg }) {
    const crew = s.people.filter((p) => p.localShelter && p.job === arg);
    playResult(orderAll(crew, (p) => restartWorker(s, p)), 'order');
  },
  bshelter(c) {
    const b = selectedBuilding(c);
    playResult(b && b.uid === c.arg && shelterHere(c.s, b), 'order');
  },
  pback(c) { const p = robot(c); playResult(p && backToWork(c.s, p), 'order'); },
  pcancel(c) { const p = robot(c); playResult(p && cancelRobotOrder(c.s, p), 'cancel'); },
  pcharge(c) {
    const p = robot(c), on = !p || !canCancelCharge(p);
    playResult(p && orderCharge(c.s, p, on), on ? 'order' : 'cancel');
    c.ui.refreshInfo();
  },
  pdeselect({ ui }) { ui.renderer.selectedPerson = null; },
  // a robot picked from a building's list keeps the building selected: closing the robot goes back to it
  person({ ui, arg }) {
    ui.pickups = false;
    ui.renderer.selectedPerson = +arg;
    ui.closeModal();
    ui.setTab('build');
    ui.drawer(true);
    sound.play('select');
  },
  pflat(c) {
    const p = robot(c), on = !p?.untilFlat;
    playResult(p && canSetUntilFlat(p) && setUntilFlat(c.s, p, on), on ? 'order' : 'cancel');
  },
  pfocus: ({ ui, arg }) => playResult(ui.focusRobot(+arg), 'select'),
  pickclose({ ui }) { ui.pickups = false; ui.renderer.selectedPerson = null; },
  pickups({ ui }) {
    ui.closeModal();
    ui.pickups = true;
    ui.renderer.selected = null;
    ui.renderer.selectedPerson = null;
    ui.setTab('build');
    ui.drawer(true);
  },
  pqueue(c) { const p = robot(c); playResult(p && leaveQueue(p), 'cancel'); },
  prelease(c) { const p = robot(c); playResult(p && releasePerson(c.s, p), 'cancel'); },
  prestart(c) {
    const p = robot(c);
    playResult(p?.localShelter && restartWorker(c.s, p), 'order');
  },
  psend: send('closest'),
  psendidle: send('idle'),
  pservice(c) {
    const p = robot(c), on = !p?.service;
    playResult(p && sendForService(c.s, p, on), on ? 'order' : 'cancel');
    c.ui.refreshInfo();
  },
  pshelter(c) {
    const p = robot(c);
    const b = c.s.buildings.find((x) => x.uid === p?.job);
    playResult(p && b && shelterHere(c.s, b, [p]), 'order');
  },
  pspare(c) { const p = robot(c); playResult(p && orderSpare(c.s, p), 'order'); },
  serviceworn({ ui, s }) { playResult(serviceWorn(s), 'order'); if (ui.modal) ui.renderModal(); },
};
