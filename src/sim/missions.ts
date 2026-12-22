import type { MissionDef } from './game.ts';
import type { WeatherPlan } from './weather.ts';
const sky = (o: Partial<WeatherPlan>): WeatherPlan => ({ wind: [2, 2], from: 250, gust: 0.15, cloud: [2600, 2600], snow: [0, 0], haze: [14000, 14000], over: 1, hour: 10, ...o });

/** Fixed ids: saved stars are stored against them. Order is by measured difficulty (see README). */
export const MISSIONS: MissionDef[] = [
  {
    id: 'ankle', title: 'Twisted Ankle', idea: 'Take off, fly, land',
    brief: 'A walker has gone over on an ankle in the meadow below the lake. Clear morning, hardly any wind. Land close by, let them climb in, and fly them to the hospital.',
    start: 'base', yaw: -40, craft: 'finch', kit: [], weather: sky({ hour: 8.5, wind: [1.5, 1.5] }),
    people: [{ id: 'maya', name: 'Maya', look: 'hiker', at: { x: -768, z: 1766 }, by: 'land' }], par: 145,
    radio: [{ on: 'start', who: 'Control', text: 'Morning, Rescue One. Easy one to start. Follow the marker up the valley.' }, { on: 'aboard:maya', who: 'Maya', text: 'Thank you! It only hurts when I laugh.' }, { on: 'done', who: 'Control', text: 'Good flying. The hospital has them.' }],
  },
  {
    id: 'bog', title: 'Soft Ground', idea: 'The winch',
    brief: 'A birdwatcher is stuck waist-deep in the south moor. The ground will not take your weight, so stay up and send the winch down.',
    start: 'base', yaw: 60, craft: 'finch', kit: [], weather: sky({ hour: 11, wind: [2, 2] }),
    people: [{ id: 'owen', name: 'Owen', look: 'hiker', at: 'moor', by: 'winch' }], par: 165,
    radio: [{ on: 'start', who: 'Winch', text: "I'm on the hook today. Get above them, hold it steady, then lower me down." }, { on: 'hooked:owen', who: 'Winch', text: "Got them! Bring us up, and don't rush the stick." }],
  },
  {
    id: 'dinghy', title: 'Adrift', idea: 'Rotor wash pushes things',
    brief: 'A dinghy has lost its oars in the middle of the lake. Fly low and your rotor wash will chase it away from you, so hover high and use plenty of cable.',
    start: 'base', yaw: -40, craft: 'finch', kit: [], weather: sky({ hour: 15, wind: [4, 4], from: 200, gust: 0.2 }),
    people: [{ id: 'lena', name: 'Lena', look: 'swimmer', at: { x: -1560, z: 560 }, by: 'winch', raft: true }], par: 200,
    radio: [{ on: 'start', who: 'Winch', text: 'Stay well up. Too low and we blow them across the lake.' }],
  },
  {
    id: 'cablecar', title: 'Stopped Lift', idea: 'A bigger crew and a moving target',
    brief: 'The cable car has stopped halfway with three people on the roof hatch. The cabin sways in the wind and the lift cable runs right above it. Take the Heron so you only need one trip.',
    start: 'base', yaw: 20, craft: 'heron', kit: ['tagline'], weather: sky({ hour: 14, wind: [5, 5], from: 280, gust: 0.25 }),
    people: [{ id: 'priya', name: 'Priya', look: 'hiker', at: { cabin: 1 }, by: 'winch' }, { id: 'jon', name: 'Jon', look: 'skier', at: { cabin: 1 }, by: 'winch', after: undefined }, { id: 'ada', name: 'Ada', look: 'hiker', at: { cabin: 1 }, by: 'winch' }], par: 245,
    radio: [{ on: 'start', who: 'Control', text: 'You have the Heron today. She is heavier, so start your stops early.' }, { on: 'aboard:priya', who: 'Winch', text: 'One in. Straight back down for the next.' }],
  },
  {
    id: 'ledge', title: 'Raven Face', idea: 'Hover beside a cliff',
    brief: 'A climber is on a ledge a hundred metres up Raven Face. The rock is close on one side. Keep your blades out of it and let the cable do the reaching.',
    start: 'base', yaw: 30, craft: 'finch', kit: ['tagline'], weather: sky({ hour: 16.5, wind: [3, 3], from: 270, gust: 0.2 }),
    people: [{ id: 'tomas', name: 'Tomas', look: 'climber', at: 'ravenLow', by: 'winch' }], par: 265,
    radio: [{ on: 'start', who: 'Winch', text: 'Come in from the valley side, nose or tail to the wall. Never drift toward it.' }],
  },
  {
    id: 'supply', title: 'Hot Water', idea: 'Carry a load on the line',
    brief: 'The boiler at Lift Top Station has failed and eleven people are staying the night. Sling the new one up past Raven Face and set it down on the pad, gently.',
    start: 'base', yaw: 40, craft: 'finch', kit: ['tagline'], weather: sky({ hour: 12.5, wind: [4, 4], from: 260, gust: 0.2, cloud: [1900, 1900] }),
    people: [], cargo: [{ id: 'boiler', name: 'Boiler', kg: 260, at: { x: 100, z: 2394 }, to: 'liftTop' }], par: 275,
    radio: [{ on: 'slung:boiler', who: 'Winch', text: 'Load is on. It will swing if you are rough, so ease into it and ease out.' }],
  },
  {
    id: 'night', title: 'Night Shift', idea: 'Flying in the dark',
    brief: 'Two calls after dark: a fisher with chest pains on the east shore, and a night hiker stuck at Pine Bank. The searchlight shows you what is under you. Your instruments show you the rest.',
    start: 'base', yaw: -40, craft: 'heron', kit: ['light', 'longline', 'tagline'], weather: sky({ hour: 22.5, wind: [4, 4], from: 240, gust: 0.25, haze: [6000, 6000] }),
    people: [{ id: 'gus', name: 'Gus', look: 'worker', at: 'shore', by: 'land', drain: 0.09 }, { id: 'wren', name: 'Wren', look: 'hiker', at: 'forestC', by: 'winch', drain: 0.05 }], par: 375,
    radio: [{ on: 'start', who: 'Control', text: 'Gus is the urgent one. Watch your radar height: hills are hard to see tonight.' }],
  },
  {
    id: 'whiteout', title: 'Whiteout', idea: 'Snow and falling cloud',
    brief: 'A ski party is camped on the glacier tongue with a storm coming in. Snow will lift around you as you land, and the cloud is dropping. Follow the east valley and stay below it.',
    start: 'base', yaw: 20, craft: 'heron', kit: ['skis', 'antiice', 'light'], weather: sky({ hour: 15.5, wind: [6, 11], from: 330, gust: 0.35, cloud: [1200, 930], snow: [0.35, 0.95], haze: [3200, 1100], over: 330, freezing: true }),
    people: [{ id: 'elsa', name: 'Elsa', look: 'skier', at: { x: 1286, z: -1296 }, by: 'land', drain: 0.08 }, { id: 'piet', name: 'Piet', look: 'skier', at: { x: 1290, z: -1301 }, by: 'land', drain: 0.08 }, { id: 'sol', name: 'Sol', look: 'skier', at: { x: 1294, z: -1297 }, by: 'land', drain: 0.08 }], par: 375,
    radio: [{ on: 'start', who: 'Control', text: 'Cloud base is falling. If you lose sight of the ground, climb gently and turn back down the valley.' }],
  },
  {
    id: 'fell', title: 'Wind on the Fell', idea: 'Ridge wind and gusts',
    brief: 'Two fell runners are pinned on the ridge of Middle Fell. The wind doubles over the top and sinks hard behind it. Keep some height in hand and approach into the wind.',
    start: 'base', yaw: -20, craft: 'finch', kit: ['tagline'], weather: sky({ hour: 13, wind: [10, 13], from: 230, gust: 0.4, cloud: [1500, 1350], over: 240, haze: [9000, 7000] }),
    people: [{ id: 'kit', name: 'Kit', look: 'hiker', at: 'ridge', by: 'winch', drain: 0.05 }, { id: 'noor', name: 'Noor', look: 'hiker', at: { x: -585, z: -480 }, by: 'winch', drain: 0.05 }], par: 450,
    radio: [{ on: 'start', who: 'Control', text: 'Windy up there: gusting over the ridge. Point your nose into it.' }],
  },
  {
    id: 'woods', title: 'Lost in West Wood', idea: 'Search, then reach through trees',
    brief: 'A mushroom picker has not come home. The thermal camera will find them; the long line will reach down between the trees without putting your blades among them.',
    start: 'base', yaw: -60, craft: 'finch', kit: ['thermal', 'longline'], weather: sky({ hour: 18.6, wind: [4, 4], from: 210, gust: 0.25, haze: [6000, 5000], over: 300 }),
    people: [{ id: 'bea', name: 'Bea', look: 'hiker', at: 'forestA', by: 'winch', hidden: true, drain: 0.04, area: { x: -2120, z: 1660, r: 420 } }], par: 550,
    radio: [{ on: 'start', who: 'Control', text: 'Last phone signal was in West Wood. Fly circles over the search area.' }, { on: 'spotted:bea', who: 'Winch', text: 'Warm spot in that clearing. That is a person.' }],
  },
  {
    id: 'fire', title: 'Camp Fire', idea: 'Water bucket',
    brief: 'A camp fire has spread into Middle Wood and cut off two campers. Dip the bucket in the lake, drop it on the flames, then land and bring them out.',
    start: 'base', yaw: -40, craft: 'heron', kit: ['tagline'], bucket: true, weather: sky({ hour: 17.6, wind: [4, 4], from: 200, gust: 0.2, haze: [6000, 6000] }),
    fires: [{ id: 'f1', x: -486, z: 1052 }, { id: 'f2', x: -566, z: 1000 }, { id: 'f3', x: -574, z: 976 }],
    people: [{ id: 'cal', name: 'Cal', look: 'hiker', at: { x: -526, z: 1016 }, by: 'land', after: 'fires', drain: 0.03 }, { id: 'ivy', name: 'Ivy', look: 'hiker', at: { x: -521, z: 1018 }, by: 'land', after: 'fires', drain: 0.03 }], par: 650,
    radio: [{ on: 'start', who: 'Control', text: 'Bucket is fitted. Lower it into the lake to fill, then drop over each fire.' }, { on: 'filled', who: 'Winch', text: 'Bucket full. She will feel heavy.' }],
  },
  {
    id: 'avalanche', title: 'Buried', idea: 'Bring the dog team first',
    brief: 'An avalanche has crossed the hut trail. Fly the dog team in, let them search, then lift out whoever they find before the cold does its work.',
    start: 'base', yaw: -60, craft: 'heron', kit: ['skis', 'tagline', 'light'], weather: sky({ hour: 11, wind: [7, 10], from: 310, gust: 0.35, cloud: [1500, 1200], snow: [0.3, 0.6], haze: [5000, 2600], over: 420, freezing: true }),
    people: [{ id: 'team', name: 'Dog team', look: 'team', at: 'base', by: 'land', aboard: true, to: 'avalancheA' }, { id: 'finn', name: 'Finn', look: 'skier', at: { x: -1985, z: -2045 }, by: 'winch', after: 'team', drain: 0.1 }, { id: 'jo', name: 'Jo', look: 'skier', at: 'avalancheB', by: 'winch', after: 'team', drain: 0.1 }, { id: 'sam', name: 'Sam', look: 'skier', at: { x: -1890, z: -2100 }, by: 'winch', after: 'team', drain: 0.08 }], par: 575,
    radio: [{ on: 'start', who: 'Handler', text: 'Get us on the ground near the slide. Biscuit will do the rest.' }, { on: 'safe:team', who: 'Handler', text: 'She has found three. Winch them out, we will walk down.' }],
  },
  {
    id: 'crevasse', title: 'Blue Ice', idea: 'Long line into a crevasse',
    brief: 'A guide has fallen forty metres into a crevasse on the Warden Glacier. The gap is narrow. Lower the line straight down and keep it off the ice on the way back up.',
    start: 'base', yaw: 20, craft: 'finch', kit: ['longline', 'tagline'], weather: sky({ hour: 9.5, wind: [5, 7], from: 330, gust: 0.25, cloud: [1500, 1400], over: 240, haze: [9000, 9000], freezing: true }),
    people: [{ id: 'nils', name: 'Nils', look: 'climber', at: { crevasse: 0.5 }, by: 'winch', drain: 0.055 }], par: 460,
    radio: [{ on: 'start', who: 'Winch', text: 'It will be tight. Get the swing out before you lower me past the lip.' }],
  },
  {
    id: 'transfer', title: 'Handle With Care', idea: 'Smooth flying against the clock',
    brief: 'A guest at High Hut has a serious head injury. Every hard turn hurts them, and so does every wasted minute. Cloud is sinking into the west valley.',
    start: 'base', yaw: -60, craft: 'heron', kit: ['antiice', 'tank', 'light'], weather: sky({ hour: 19, wind: [7, 12], from: 300, gust: 0.35, cloud: [1450, 1080], snow: [0.1, 0.6], haze: [6000, 2200], over: 360, freezing: true }),
    people: [{ id: 'rosa', name: 'Rosa', look: 'hiker', at: { x: -1334, z: -2556 }, by: 'land', drain: 0.07, cond: 100, fragile: true }], par: 520, gentle: 55,
    radio: [{ on: 'aboard:rosa', who: 'Medic', text: 'Smooth as you can now. No sudden stops.' }],
  },
  {
    id: 'longnight', title: 'The Long Night', idea: 'Everything at once',
    brief: 'The storm has hit and every phone is ringing. A capsized boat, a climber on West Horn, a couple stuck in the upper valley and a forester in Pine Bank. Six people and five seats, so you will need two trips. Decide the order, watch your fuel, and bring them all home.',
    start: 'base', yaw: -40, craft: 'heron', kit: ['light', 'tank', 'antiice'], weather: sky({ hour: 23.5, wind: [10, 14], from: 290, gust: 0.42, cloud: [1250, 1000], snow: [0.2, 0.7], haze: [4200, 1800], over: 480, freezing: true }),
    people: [{ id: 'ruth', name: 'Ruth', look: 'swimmer', at: { x: -1700, z: 640 }, by: 'winch', raft: true, drain: 0.1 }, { id: 'eli', name: 'Eli', look: 'swimmer', at: { x: -1700, z: 700 }, by: 'winch', raft: true, drain: 0.1 }, { id: 'max', name: 'Max', look: 'climber', at: 'hornLedge', by: 'winch', drain: 0.06 }, { id: 'hana', name: 'Hana', look: 'hiker', at: { x: -2478, z: -1146 }, by: 'land', drain: 0.045 }, { id: 'teo', name: 'Teo', look: 'hiker', at: { x: -2482, z: -1149 }, by: 'land', drain: 0.045 }, { id: 'ines', name: 'Ines', look: 'worker', at: 'forestC', by: 'winch', drain: 0.045 }], par: 920, gentle: 60,
    radio: [{ on: 'start', who: 'Control', text: 'You are all we have tonight. The boat is worst off.' }, { on: 'done', who: 'Control', text: 'All home. Put the kettle on, Rescue One.' }],
  },
];
export const missionById = (id: string) => MISSIONS.find(m => m.id === id);
