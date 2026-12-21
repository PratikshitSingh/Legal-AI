# Date Night

A two-player 3D couple game for the browser (laptop or phone). Build two adult characters, then go on a date: walk, hug, kiss, slow dance, cuddle, roast each other, play three mini-games.

## Run it

No install, no build step. From this folder:

    python3 -m http.server 8000

Open http://localhost:8000. For a phone on the same Wi-Fi, use `http://<your computer's IP>:8000`. Double-clicking `index.html` won't work, because browsers block file loading that way.

## Controls

| | Move | Actions / yes | Back / no / stop |
|---|---|---|---|
| Player 1 (left) | WASD | E | Q |
| Player 2 (right) | Arrows | Enter | Right Shift or Backspace |

In one-player mode either set works. On a phone each side gets a stick and a button. Drag to turn the camera, scroll to zoom. Anything that touches the other character needs their yes first.

## How it works

- `src/human.js`: MakeHuman body and sliders. Clothes and hair are pinned to the body surface, so they follow any shape.
- `src/rig.js`: procedural animation. A motion says where hands, feet, hips and head go; inverse kinematics finds the joints.
- `src/motions.js`: every action. Add one here, then list it in `PAIR_MENU` or `SOLO_MENU` in `src/main.js`.
- `src/scenes.js`: the three places. `src/minigames.js`: the games. `src/audio.js`: synthesised sound.
- `tools/build_assets.py`: rebuilds `assets/` (instructions at the top). Needs `numpy` and `pillow`.

Characters are always clothed. The asset build drops intimate geometry and flattens that part of the skin textures.

## Credits and licences

- Three.js (MIT).
- Body, sliders and rig: MakeHuman / MPFB2 (CC0).
- Skins, hair, most clothes, eyes: MakeHuman team. The npm copy used here (`makehuman-data`, 2017) is labelled AGPL3. MakeHuman has since released its core assets as CC0. **Check this yourself before selling the game.**
- Three dresses by Mindfront (CC BY 4.0) and glasses by punkduck (CC BY 3.0). Keep this credit if you share the game.
- Per-file authors and licences: `credits` in `assets/manifest.json`.
