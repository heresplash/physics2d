# Physics 2D, a HereSplash plugin

Rigid bodies for symbols. Writing a plugin of your own? Read the
[plugin kit](https://github.com/heresplash/sdk/tree/main/packages/plugin-kit)
guide, then this repository: `plugin/plugin.json` first, then the two
scripts.

| File | What it shows |
| --- | --- |
| `plugin/plugin.json` | document fields (gravity, scale), symbol + instance fields (body, density, friction, break force, tag …), a symbol-only field (`shape`), three collider marker types, an export script, an entry script and an npm package |
| `plugin/scripts/PhysicsWorld.ts` | the entry script: a Rapier world per scene, one rigid body per instance that uses the plugin, colliders from the art's box or from the collider markers, bodies that break, `physicsReady` / `collide` / `break` events for the game |
| `plugin/export/physics-json.js` | an export script that resolves everything into `physics.json` (bodies with colliders in plain numbers) for engines that know nothing about symbols or markers |

## Install

`pnpm install && pnpm zip` writes `dist/physics2d.zip`. In the editor:
**Window › Plugins › Import…**, pick the zip, tick it to enable it in the
open document, give a few symbols a body and press Ctrl+Enter.

## What it adds

- **Properties › Physics 2D** on a symbol and on each instance: Body
  (dynamic / static / kinematic), Density, Friction, Bounce, damping,
  Fixed rotation, Bullet, **Break force** (newtons: a hit this hard
  breaks the body; 0 = never) and a free **Tag** your game looks for. An
  instance shows its symbol's values dimmed until you override one.
- On a symbol only: **Collider** = `box` or `circle` (fitted to the
  symbol's art) or `markers` (the collider markers drawn inside the
  symbol).
- On the document: Gravity (m/s², + = down), Pixels per metre, Draw
  colliders.
- Marker types **ColliderBox**, **ColliderCircle**, **ColliderPolygon**
  (convex): draw them on a marker layer inside a symbol whose Collider is
  `markers`.
- An entry script, `PhysicsWorld.ts`, that runs the world with
  [Rapier](https://rapier.rs) in Preview and in a published page.
- An export script, **Physics 2D → physics.json**.

## In the web player

`PhysicsWorld` gives every instance on the main timeline that uses the
plugin a body and moves the clip with it. Each scene gets a fresh world
when it starts playing (a scene per level works). A body hit harder than
its Break force leaves the world and hides; nothing breaks in the first
second, while stacked bodies settle. A game script bound to the same
scene talks to it through events:

```ts
this.clip.on("physicsReady", (e) => {
	const world = e.value;                       // the PhysicsWorld
	const ball = world.tagged("projectile")[0];  // clips by Tag
	world.setVelocity(ball, 900, -300);          // pixels per second
});
this.clip.on("collide", (e) => {
	const { a, b, force } = e.value;             // two clips, newtons
});
this.clip.on("break", (e) => {
	const { clip, force } = e.value;             // already hidden, out of the world
});
```

`world.add(clip)` / `remove(clip)`, `setBodyType`, `teleport`,
`speedOf`, `isSleeping`, `pixelsPerMeter`, `bodyOf(clip)` (the Rapier
body) and `world.world` (the Rapier world) are there for anything else.

## In a game engine: physics.json

**File › Export › Export with Script… › Physics 2D → physics.json**
writes the bodies of the exported timeline with everything resolved:

```json
{
	"plugin": "physics2d",
	"world": { "gravity": 9.8, "pixelsPerMeter": 100, "debugDraw": false },
	"bodies": [
		{
			"name": "crateRight", "symbol": "Crate",
			"x": 830, "y": 449, "rotation": 0,
			"body": "dynamic", "density": 3, "friction": 0.95, "restitution": 0.1,
			"linearDamping": 0, "angularDamping": 0, "fixedRotation": false, "bullet": false, "tag": "block",
			"shapes": [{ "type": "polygon", "points": [-31, -31, 31, -31, 31, 31, -31, 31] }]
		}
	]
}
```

Units are the document's pixels, y points down, `rotation` is degrees
clockwise. A shape is in its body's own space (the instance's scale is
already applied): `circle` = `x`, `y`, `r`; `polygon` = convex corners
`[x0, y0, x1, y1, …]`. `name` is the object's instance name — the same
name it has in the "Data and media" export, so an engine draws the
animation with its HereSplash player and pins each named object to its
body.

`breakForce` is in each body as well; what breaking means is up to the
engine.

A whole game on this plugin, three levels with wood, glass and stone, is
the editor's demo `game-pebble-fort`.

The slingshot game built on this data exists three times, from the same
export: for the web player (the editor's demo `plugin-physics-slingshot`),
for Godot and for Unity (the `examples/slingshot` folders of those
players' repositories).
