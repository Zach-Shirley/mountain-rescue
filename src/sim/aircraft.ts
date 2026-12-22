export type AircraftId = 'finch' | 'heron' | 'bison';
export type KitId = 'longline' | 'thermal' | 'light' | 'floats' | 'skis' | 'antiice' | 'tank' | 'tagline';
export interface Aircraft {
  id: AircraftId;
  name: string;
  blurb: string;
  mass: number;
  lift: number; // kg, newtons at sea level
  quick: number; // how fast it leans
  yaw: number;
  tilt: number;
  drag: number;
  fuel: number;
  burn: number; // kg, kg per second at hover
  rotor: number;
  seats: number;
  slots: number;
  cable: number;
  reel: number;
  wash: number; // rotor wash strength
  size: number;
  unlock: number; // stars needed
}
export const AIRCRAFT: Record<AircraftId, Aircraft> = {
  finch: {
    id: 'finch',
    name: 'Finch',
    blurb:
      'Light and quick. Fits into tight places and barely disturbs what is below, but carries only two and gets thrown about by wind.',
    mass: 1500,
    lift: 30000,
    quick: 4.6,
    yaw: 1.25,
    tilt: 0.47,
    drag: 0.00135,
    fuel: 300,
    burn: 0.36,
    rotor: 5.4,
    seats: 2,
    slots: 2,
    cable: 45,
    reel: 3.4,
    wash: 1,
    size: 1,
    unlock: 0,
  },
  heron: {
    id: 'heron',
    name: 'Heron',
    blurb: 'Twin-engine all-rounder. Five seats, three kit slots, longer range and a calmer hover.',
    mass: 3000,
    lift: 54000,
    quick: 3.5,
    yaw: 1.0,
    tilt: 0.45,
    drag: 0.00118,
    fuel: 620,
    burn: 0.62,
    rotor: 6.8,
    seats: 5,
    slots: 3,
    cable: 55,
    reel: 3.2,
    wash: 1.45,
    size: 1.25,
    unlock: 10,
  },
  bison: {
    id: 'bison',
    name: 'Bison',
    blurb:
      'Tandem-rotor heavy lifter. Ten seats and steady as a rock in a gale. It is slow to answer, and its rotor wash reaches twice as far down.',
    mass: 7000,
    lift: 138000,
    quick: 2.4,
    yaw: 0.72,
    tilt: 0.4,
    drag: 0.0013,
    fuel: 1300,
    burn: 1.35,
    rotor: 9.2,
    seats: 10,
    slots: 3,
    cable: 65,
    reel: 3,
    wash: 2.1,
    size: 1.75,
    unlock: 22,
  },
};
export interface Kit {
  id: KitId;
  name: string;
  blurb: string;
  kg: number;
  after: number;
}
/** `after` is the number of missions finished before this kit is in the hangar. */
export const KIT: Record<KitId, Kit> = {
  tagline: { id: 'tagline', name: 'Tag line', blurb: 'A second line that calms the swing.', kg: 15, after: 2 },
  floats: { id: 'floats', name: 'Floats', blurb: 'Land on water. A little slower in the air.', kg: 90, after: 3 },
  tank: { id: 'tank', name: 'Long-range tank', blurb: '60% more fuel, and heavier until you burn it.', kg: 40, after: 5 },
  longline: {
    id: 'longline',
    name: 'Long line',
    blurb: '35 m more cable. Reach through trees and into crevasses while staying clear.',
    kg: 25,
    after: 10,
  },
  thermal: {
    id: 'thermal',
    name: 'Thermal camera',
    blurb: 'Finds people from three times as far, in the dark or under trees.',
    kg: 30,
    after: 10,
  },
  light: {
    id: 'light',
    name: 'Searchlight',
    blurb: 'Lights the ground under you at night and follows the person you are helping.',
    kg: 25,
    after: 7,
  },
  skis: { id: 'skis', name: 'Snow skis', blurb: 'Settle on slopes nearly twice as steep, and on soft snow.', kg: 40, after: 8 },
  antiice: {
    id: 'antiice',
    name: 'Anti-icing',
    blurb: 'Keeps the blades clear so you can fly through freezing cloud.',
    kg: 45,
    after: 8,
  },
};
