# Desert Serpents

A 3D desert survival game about being the biggest snake left alive. It runs in the browser on PC and iPhone.

**[Play now](https://bigbeastbobe.github.io/desert-serpents/)**

![A King Cobra meets a Colossus](media/giant.jpg)

## Play it like an app on iPhone

1. Open the play link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open **Serpents** from its icon. It runs full screen and works offline.

The home screen app keeps its own save, so add it before you start earning coins.

## How it works

- **Every desert is new.** A generator builds a map about 1.8 km across from a single seed: dunes, mesas, oases, ruins and skeletons, with five kinds of land and five times of day.
- **Survival of the fittest.** Around 50 snakes hunt, flee, fight and grow, with or without you. They range from tiny Thread Snakes to a Colossus many times your size. Your rank shows where you stand.
- **They fight back.** Snakes circle, rear up and strike. Hit one while it rears up and you stun it.
- **Level up.** Eating makes you longer and stronger. Every second level you pick one of three mutations. A Titan comes for you every five levels.
- **One life.** Die and you lose your size, levels, mutations and that desert.
- **Coins last.** The further you get, the more coins you earn. Spend them on eight snakes, each deadlier than the last, and on permanent bloodline upgrades.

## Controls

| | PC | iPhone |
|---|---|---|
| Slither | WASD or arrow keys | Drag anywhere |
| Strike | Space or click | Strike button |
| Sprint | Shift | Hold Sprint |
| Switch camera | C | View button |
| Pause | Esc | Pause button |

Green names are food, yellow names are a fair fight, and red names can eat you.

## For developers

```
npm install
npm test        # game rules, map generator, shop, and bot playthroughs
npm run build   # bundles src/ into docs/, which GitHub Pages serves
npm run dev     # http://localhost:5188 (add ?seed=18 for a specific desert)
```

`src/world.js` generates the map, `src/sim.js` holds the game rules with no graphics in it, and `src/meta.js` is the shop. Everything you see is made by code: terrain, snakes, plants, textures and sound. `node test/career.js 1 45` plays whole careers with a bot to check the balance.

Built with [Three.js](https://threejs.org) (MIT). Fonts are Rakkas and Barlow Condensed (OFL).

![An oasis in the Rust Mesas](media/oasis.jpg)
