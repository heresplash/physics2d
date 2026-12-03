# physics2d (agent signpost)

Physics 2D, a HereSplash editor plugin (will be public, MIT): rigid
bodies for symbols, played with Rapier in the web player, exported as
`physics.json` for engines. `plugin/` IS the package the editor imports
(`plugin.json`, `scripts/PhysicsWorld.ts` = entry script, `export/` =
export script); `pnpm zip` → `dist/physics2d.zip`.

- `pnpm check` = type check (scripts against pixi-heresplash, pixi.js and
  `hm05-script.d.ts` from the `../hm05` checkout beside this repo, Rapier
  from npm) + zip.
- `plugin.json` follows `../hm05/packages/plugin-kit/plugin.schema.json`.
  Raise `version` on every change: documents that enabled the older one
  are offered Update.
- The proof is `../demos/plugin-physics-slingshot` (`cd ../demos/_tools &&
  node ../plugin-physics-slingshot/build.mjs`): it imports `plugin/`
  through the editor, builds the game and plays two shots. Its export
  feeds the Godot / Unity slingshot examples.
