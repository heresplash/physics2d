import RAPIER from "@dimforge/rapier2d-compat";
import { Behaviour, type SymbolInstance } from "pixi-heresplash";
import { Graphics } from "pixi.js";

/**
 * Physics 2D — the plugin's entry script (bound to every scene of the
 * main timeline when the plugin is enabled).
 *
 * Every symbol instance on the timeline that uses the plugin becomes a
 * Rapier rigid body: its values come from `clip.pluginData("physics2d")`,
 * its colliders from the Collider markers inside the symbol or from the
 * art's box / circle. Each frame the world steps and the clips follow
 * their bodies.
 *
 * A game script reaches the world through the timeline's clip:
 *
 *   this.clip.on("physicsReady", (e) => { const world = e.value as PhysicsWorld; … });
 *   this.clip.on("collide", (e) => { const { a, b, force } = e.value; … });
 *   this.clip.on("break", (e) => { const { clip, force } = e.value; … });
 *
 * Lengths and speeds in this API are pixels and pixels per second;
 * angles are radians, as pixi's `rotation`.
 */
const PLUGIN = "physics2d";

interface WorldData {
	gravity: number;
	pixelsPerMeter: number;
	debugDraw: boolean;
}

interface BodyData {
	body: "dynamic" | "static" | "kinematic";
	density: number;
	friction: number;
	restitution: number;
	linearDamping: number;
	angularDamping: number;
	fixedRotation: boolean;
	bullet: boolean;
	breakForce: number;
	tag: string;
	shape: "box" | "circle" | "markers";
}

export interface Collision {
	a: SymbolInstance;
	b: SymbolInstance;
	/** how hard they touch, newtons (0 for the first touch of a sensor-like graze) */
	force: number;
}

/** a body hit harder than its Break force: already out of the world and hidden */
export interface Break {
	clip: SymbolInstance;
	force: number;
}

/** stacked bodies settle onto each other first: nothing breaks before this */
const SETTLE_MS = 1000;

export default class PhysicsWorld extends Behaviour {
	world: RAPIER.World | null = null;
	/** stops stepping (the clips stay where they are) */
	paused = false;
	private scale = 100;
	private events: RAPIER.EventQueue | null = null;
	private bodies = new Map<SymbolInstance, RAPIER.RigidBody>();
	private clips = new Map<number, SymbolInstance>();
	private debug: Graphics | null = null;
	private age = 0;
	private breaking = new Map<SymbolInstance, number>();

	private rapier: Promise<void> | null = null;
	private shown = false;

	onCreate(): void {
		this.rapier = RAPIER.init();
	}

	/** each time its scene is entered: a fresh world from the clips the scene shows now */
	onAddToStage(): void {
		this.shown = true;
		void this.rapier?.then(() => this.start());
	}

	onRemoveFromStage(): void {
		this.shown = false;
		this.stop();
	}

	private start(): void {
		if (this.clip.destroyed || !this.shown) return;
		this.stop();
		const data = (this.clip.asset.file.plugins?.[PLUGIN] ?? {}) as Partial<WorldData>;
		this.scale = data.pixelsPerMeter ?? 100;
		this.world = new RAPIER.World({ x: 0, y: data.gravity ?? 9.8 });
		this.events = new RAPIER.EventQueue(true);
		for (const clip of this.clip.clips()) this.add(clip);
		if (data.debugDraw) this.clip.addChild((this.debug = new Graphics()));
		(this.clip as SymbolInstance & { physics2d?: PhysicsWorld }).physics2d = this;
		this.clip.emitEvent("physicsReady", this);
	}

	/** the tag (Properties › Physics 2D › Tag) of a clip; "" = none */
	tagOf(clip: SymbolInstance): string {
		return clip.pluginData<BodyData>(PLUGIN)?.tag ?? "";
	}

	/** every clip with a body whose tag is `tag` */
	tagged(tag: string): SymbolInstance[] {
		return [...this.bodies.keys()].filter((clip) => this.tagOf(clip) === tag);
	}

	get pixelsPerMeter(): number {
		return this.scale;
	}

	bodyOf(clip: SymbolInstance): RAPIER.RigidBody | null {
		return this.bodies.get(clip) ?? null;
	}

	/** makes the body of a clip that uses the plugin (done for every clip
	 * on the timeline at the start; call it for clips you add later) */
	add(clip: SymbolInstance): RAPIER.RigidBody | null {
		const data = clip.pluginData<BodyData>(PLUGIN);
		if (!this.world || !data || this.bodies.has(clip)) return this.bodies.get(clip) ?? null;
		const s = this.scale;
		const desc = (data.body === "static" ? RAPIER.RigidBodyDesc.fixed() : data.body === "kinematic" ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic())
			.setTranslation(clip.x / s, clip.y / s)
			.setRotation(clip.rotation)
			.setLinearDamping(data.linearDamping)
			.setAngularDamping(data.angularDamping)
			.setCcdEnabled(data.bullet);
		if (data.fixedRotation) desc.lockRotations();
		const body = this.world.createRigidBody(desc);
		for (const collider of this.colliders(clip, data)) {
			this.world.createCollider(collider.setDensity(data.density).setFriction(data.friction).setRestitution(data.restitution).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS | RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS), body);
		}
		this.bodies.set(clip, body);
		this.clips.set(body.handle, clip);
		return body;
	}

	/** takes a clip's body out of the world (the clip itself stays) */
	remove(clip: SymbolInstance): void {
		const body = this.bodies.get(clip);
		if (!body || !this.world) return;
		this.clips.delete(body.handle);
		this.bodies.delete(clip);
		this.world.removeRigidBody(body);
	}

	setBodyType(clip: SymbolInstance, type: BodyData["body"]): void {
		this.bodies.get(clip)?.setBodyType(type === "static" ? RAPIER.RigidBodyType.Fixed : type === "kinematic" ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic, true);
	}

	/** puts a body somewhere, at rest */
	teleport(clip: SymbolInstance, x: number, y: number, rotation = 0): void {
		const body = this.bodies.get(clip);
		if (!body) return;
		body.setTranslation({ x: x / this.scale, y: y / this.scale }, true);
		body.setRotation(rotation, true);
		body.setLinvel({ x: 0, y: 0 }, true);
		body.setAngvel(0, true);
		this.follow(clip, body);
	}

	setVelocity(clip: SymbolInstance, vx: number, vy: number): void {
		this.bodies.get(clip)?.setLinvel({ x: vx / this.scale, y: vy / this.scale }, true);
	}

	/** pixels per second */
	speedOf(clip: SymbolInstance): number {
		const v = this.bodies.get(clip)?.linvel();
		return v ? Math.hypot(v.x, v.y) * this.scale : 0;
	}

	isSleeping(clip: SymbolInstance): boolean {
		return this.bodies.get(clip)?.isSleeping() ?? true;
	}

	onUpdate(dt: number): void {
		if (!this.world || !this.events || this.paused) return;
		// a long frame (a tab coming back) must not shoot bodies through walls
		this.world.timestep = Math.min(dt, 50) / 1000;
		this.age += dt;
		this.world.step(this.events);
		for (const [clip, body] of this.bodies) this.follow(clip, body);
		this.events.drainContactForceEvents((e) => this.collided(e.collider1(), e.collider2(), e.totalForceMagnitude()));
		this.events.drainCollisionEvents((h1, h2, started) => {
			if (started) this.collided(h1, h2, 0);
		});
		this.breakAll();
		if (this.debug) this.drawDebug(this.debug);
	}

	onDestroy(): void {
		this.stop();
	}

	private stop(): void {
		this.debug?.destroy();
		this.debug = null;
		this.world?.free();
		this.events?.free();
		this.world = null;
		this.events = null;
		this.bodies.clear();
		this.clips.clear();
		this.breaking.clear();
		this.age = 0;
	}

	private follow(clip: SymbolInstance, body: RAPIER.RigidBody): void {
		const p = body.translation();
		clip.x = p.x * this.scale;
		clip.y = p.y * this.scale;
		clip.rotation = body.rotation();
	}

	private collided(collider1: number, collider2: number, force: number): void {
		const clipOf = (handle: number) => {
			const body = this.world?.getCollider(handle)?.parent();
			return body ? this.clips.get(body.handle) : undefined;
		};
		const a = clipOf(collider1);
		const b = clipOf(collider2);
		if (!a || !b) return;
		this.clip.emitEvent("collide", { a, b, force } satisfies Collision);
		if (this.age < SETTLE_MS) return;
		for (const clip of [a, b]) {
			const limit = clip.pluginData<BodyData>(PLUGIN)?.breakForce ?? 0;
			if (limit > 0 && force >= limit) this.breaking.set(clip, Math.max(force, this.breaking.get(clip) ?? 0));
		}
	}

	/** after the step's events: a body may not leave the world while they are read */
	private breakAll(): void {
		for (const [clip, force] of this.breaking) {
			if (!this.bodies.has(clip)) continue;
			this.remove(clip);
			clip.visible = false;
			this.clip.emitEvent("break", { clip, force } satisfies Break);
		}
		this.breaking.clear();
	}

	/** the clip's colliders in its body's space (metres; the clip's scale applied) */
	private colliders(clip: SymbolInstance, data: BodyData): RAPIER.ColliderDesc[] {
		const s = this.scale;
		const sx = clip.scale.x;
		const sy = clip.scale.y;
		const lengthScale = Math.sqrt(Math.abs(sx * sy));
		const hull = (points: number[]) => RAPIER.ColliderDesc.convexHull(new Float32Array(points.map((v, i) => (v * (i % 2 ? sy : sx)) / s)));
		const ball = (x: number, y: number, r: number) => RAPIER.ColliderDesc.ball((r * lengthScale) / s).setTranslation((x * sx) / s, (y * sy) / s);
		const out: (RAPIER.ColliderDesc | null)[] = [];
		if (data.shape === "markers") {
			for (const m of clip.markers({ deep: false })) {
				const g = m.marker.g;
				if (m.type.name === "ColliderCircle") out.push(ball(g.x, g.y, g.r ?? 0));
				else if (m.type.name === "ColliderBox") out.push(hull([g.x, g.y, g.x + (g.w ?? 0), g.y, g.x + (g.w ?? 0), g.y + (g.h ?? 0), g.x, g.y + (g.h ?? 0)]));
				else if (m.type.name === "ColliderPolygon") out.push(hull((g.points ?? []).map((v, i) => v + (i % 2 ? g.y : g.x))));
			}
		} else {
			// the art's own box, before the clip's transform
			const b = clip.getLocalBounds();
			if (data.shape === "circle") out.push(ball(b.x + b.width / 2, b.y + b.height / 2, Math.max(b.width, b.height) / 2));
			else out.push(hull([b.x, b.y, b.x + b.width, b.y, b.x + b.width, b.y + b.height, b.x, b.y + b.height]));
		}
		return out.filter((c) => c !== null);
	}

	private drawDebug(g: Graphics): void {
		if (!this.world) return;
		const { vertices } = this.world.debugRender();
		g.clear();
		for (let i = 0; i < vertices.length; i += 4) g.moveTo(vertices[i] * this.scale, vertices[i + 1] * this.scale).lineTo(vertices[i + 2] * this.scale, vertices[i + 3] * this.scale);
		g.stroke({ width: 1, color: 0x22c55e });
	}
}
