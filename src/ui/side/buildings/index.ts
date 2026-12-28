// Which building types add something to their card. A new type gets its own file and a line here, in alphabetical order.
import { BuildingType } from '../../../config';
import { batteryCard } from './batteries';
import { CardParts } from './card';
import { defenseCard } from './defense';
import { dronePadCard } from './drone_pad';
import { repairShopCard } from './repair_shop';
import { robotFactoryCard } from './robot_factory';
import { truckDepotCard } from './truck_depot';

export const BUILDING_CARDS: Partial<Record<BuildingType, CardParts>> = {
  charging_bay: batteryCard,
  defense: defenseCard,
  drone_pad: dronePadCard,
  main_shelter: batteryCard,
  repair_shop: repairShopCard,
  robot_factory: robotFactoryCard,
  truck_depot: truckDepotCard,
};
