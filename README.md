# Mountain Rescue

A 3D helicopter rescue game that runs in the browser. Fly into the mountains, find people in trouble, hold a steady hover while the winch brings them up, and get them home before fuel, weather or time runs out.

**Play: https://zach-shirley.github.io/mountain-rescue/**

![Winching a swimmer from the lake](docs/winch.jpg)

![Flying up the valley](docs/valley.jpg)

Status: playable and complete. 15 missions, an endless call-out shift and free flight.

## How to play

| | Keyboard | Gamepad |
|---|---|---|
| Fly | W A S D or arrows | Left stick |
| Turn | Q E | Right stick left/right |
| Up, down | Space, Shift | Right stick up/down |
| Winch down, up | F, R | RT, LT |
| Drop water | X | X |
| Fine control | hold V | LB |
| View, next person, map | C, T, hold Tab | Y, B, Back |
| Pause, mute | P, M | Start |

Phones get two thumb sticks and winch buttons.

There are three flight modes. **Assisted** holds the hover for you. In **standard** you set the lean and stop your own drift. In **manual** you also work the lift lever. All three fly the same machine; only the amount of help changes.

Each mission gives up to three stars: everyone home, gentle hands, and a target time. Stars unlock two larger aircraft, and finished missions unlock kit such as floats for landing on water, a longer line, a thermal camera and blade heating. Each one opens a different way to do a job.

## What is inside

- An 8 km square map made by one script: valleys, eroded peaks, a cliff face, a glacier with a crevasse, forests with about 82,000 trees, a lake, a river, a village and a cable car.
- A flight model with thrust, drag, thin air, ground effect, rotor wash, icing, and the loss of lift you get by sinking into your own wash.
- A winch line built from 11 linked points. It swings with your flying, drags in the wind, snags on trees and pulls back on the aircraft.
- Wind that bends around ridges, falling cloud, snow and night, all of which change the flying.
- The rules (`src/sim`) never touch drawing code, so whole missions can be flown in a fraction of a second for testing.

## Run it

Needs Node 24.

```
npm install
npm run dev        # play locally
npm run build
npm test           # winch, saves, call-outs, every mission (about 3 minutes)
npm run test:browser   # needs Chrome and a build
```

`npm run bake` rebuilds the map from `tools/bake-terrain.ts`.

## What was tested

A test pilot flies every mission through the same controls a player has. It flies with steady hands, with keyboard taps and a normal reaction time, and with sloppy hands: late reactions, misjudged positions and keys held too long. In the last full run it finished all 150 flights in assisted mode, 149 of 150 in standard mode and all 60 in manual mode. Manual was flown with steady and keyboard hands only. The one failure was the sloppy pilot hitting rock on the last mission.

Standard mode first asked too much: the sloppy pilot finished only 8 of 30 flights, because the helicopter kept drifting until it was stopped by hand. Now it settles slowly once the stick is let go, and the pilot lets go when it is nearly still, as a person would. With both changes it finished 59 of 60, in about the same time as in assisted mode but with more bumps.

Average times in assisted mode, in the order the missions appear:

| Mission | New idea | Target | Steady | Keyboard | Sloppy |
|---|---|---|---|---|---|
| Twisted Ankle | Take off, fly, land | 2:25 | 1:45 | 2:04 | 2:22 |
| Soft Ground | The winch | 2:45 | 2:03 | 2:21 | 2:52 |
| Adrift | Rotor wash pushes things | 3:20 | 2:51 | 2:53 | 3:25 |
| Stopped Lift | A bigger crew and a moving target | 4:05 | 3:31 | 3:38 | 4:05 |
| Raven Face | Hover beside a cliff | 4:25 | 3:51 | 3:55 | 4:22 |
| Hot Water | Carry a load on the line | 4:35 | 3:45 | 3:57 | 4:44 |
| Night Shift | Flying in the dark | 6:15 | 4:52 | 5:25 | 6:05 |
| Whiteout | Snow and falling cloud | 6:15 | 4:58 | 5:26 | 6:11 |
| Wind on the Fell | Ridge wind and gusts | 7:30 | 5:33 | 6:31 | 7:36 |
| Lost in West Wood | Search, then reach through trees | 9:10 | 6:38 | 8:01 | 7:36 |
| Camp Fire | Water bucket | 10:50 | 7:27 | 9:30 | 12:32 |
| Buried | Bring the dog team first | 9:35 | 7:21 | 8:22 | 9:28 |
| Blue Ice | Long line into a crevasse | 7:40 | 5:36 | 6:39 | 8:16 |
| Handle With Care | Smooth flying against the clock | 8:40 | 6:53 | 7:33 | 8:12 |
| The Long Night | Everything at once | 15:20 | 12:47 | 13:34 | 15:08 |

Missions are ordered by measured difficulty for the sloppy pilot (time, patient condition and damage). Camp Fire and Buried measure about the same, and so do the last two.

Also checked:

- **Speed:** with a test pilot flying eight missions live at 1920 by 1080, Auto averaged 44 to 71 frames a second on built-in Intel UHD graphics (one frame in 20 was slower than 36 to 61) and 70 to 72, the limit, on an RTX 2060. `node tools/pace.ts` repeats this, and `node tools/perf.ts parts` shows what each part of the picture costs.
- **Same flights:** `node tools/fingerprint.ts` prints a code for the map and for the exact end of 60 flights. Changes to drawing or loading must leave every code the same.
- **Winch:** the same flight at 10, 20, 30, 60 and 144 frames a second, and with uneven frames, ends in exactly the same place for every aircraft and line length. The line never measured longer than its length, and swing dies away in still air.
- **Checkpoints:** restored flights match the original exactly.
- **Saves:** damaged and older saves load.
- **Browser:** the first mission flown with real key presses in Chrome, then menus, pause, retry, a simulated gamepad, touch at 375×812 and 812×375, and losing and regaining the graphics card.
- **First-time instructions:** an AI tester played the first mission using only what the screen shows. It found late braking advice, a harsh slope rule and a camera inside a building; those were confirmed and fixed.

Not tested: a real phone or tablet, a real gamepad, Safari or Firefox, how the sound is to listen to, and how hard the missions feel to people. The test pilot shows that a mission can be done. It does not show that it is fun.

## Known limits

- The sloppy pilot was not flown in manual mode, which is meant to demand more care.
- The map takes two to four seconds to load on the test computer, plus the download (about 2.7 MB). It needs a recent computer or phone.
- Picture quality is on Auto by default: it keeps the detail and makes the picture a little softer or sharper to hold about 40 frames a second or better. Low, Medium and High stay as chosen.
- Trees more than about 150 m away are simpler shapes, simpler again past 1 km, and closer ones are too on low detail. Window frames and other small trim on buildings are left out past about 400 m.

## Credits

Made by Zach Shirley with Claude (Anthropic) doing the design, code and testing work. All models, terrain, textures and sounds are generated by code in this repository; there are no outside art or audio files. Drawing uses [three.js](https://threejs.org) (MIT, notice in [third-party.txt](public/third-party.txt)).

All rights reserved; source is public to read.
