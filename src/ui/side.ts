// The side panel's tabs live in `src/ui/side/`, one file per panel. This file only re-exports them, so older imports and
// open branches keep working: import from the panel's own file instead.
export * from './side/build';
export * from './side/buildings/drone_pad';
export * from './side/buildings/robot_factory';
export * from './side/crew';
export * from './side/dev';
export * from './side/graphics';
export * from './side/pickup';
export * from './side/plot';
export * from './side/reports';
export * from './side/research';
export * from './side/robot';
