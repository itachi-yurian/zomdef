# Assets

The current art is **drawn in code at runtime** with Canvas 2D: the painters in `src/core/art/`
(characters, buildings, nature, terrain) draw each sprite once, and `src/core/AssetManager.js` caches
them (no image files are loaded, so there are no broken paths). Players are drawn live each frame.
To replace a sprite with real artwork, drop the file in the matching folder here
(`players/`, `zombies/`, `buildings/`, `environment/`, `weapons/`, `effects/`, `ui/`, `audio/`)
and change the corresponding lookup in `AssetManager`.
