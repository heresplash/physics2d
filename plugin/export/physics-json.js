// @ts-check
/*
 * Physics 2D — export script.
 *
 * Writes physics.json: the world settings and one body per symbol
 * instance on the exported timeline that uses the plugin, with its
 * colliders already worked out — so a game engine needs no knowledge of
 * symbols, markers or defaults. Read the pictures from the "Data + media"
 * export and match bodies to objects by `name`.
 *
 * Units are the document's pixels; angles are degrees, clockwise (y points
 * down). A collider is given in its BODY's space: the body sits at
 * (x, y) turned by `rotation`, the instance's scale is already inside the
 * collider's numbers. Polygons are convex, corners in order.
 */
const PLUGIN = "physics2d";
const round = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;

/** timeline space → the space of a body at (x, y) turned by `degrees`
 * @param {Hm05Script.Point} p @param {Hm05Script.Transform} t */
function toBody(p, t) {
	const a = (-t.rotation * Math.PI) / 180;
	const dx = p.x - t.x;
	const dy = p.y - t.y;
	return { x: round(dx * Math.cos(a) - dy * Math.sin(a)), y: round(dx * Math.sin(a) + dy * Math.cos(a)) };
}

/** @param {Hm05Script.Point[]} corners @param {Hm05Script.Transform} t */
const polygon = (corners, t) => ({ type: "polygon", points: corners.flatMap((c) => Object.values(toBody(c, t))) });

/** how much the object scales lengths (a circle stays a circle)
 * @param {Hm05Script.Transform} t */
const lengthScale = (t) => Math.sqrt(Math.abs(t.scaleX * t.scaleY));

export default hm05.defineExporter({
	name: "Physics 2D → physics.json",
	description: "World settings + one body per instance that uses Physics 2D, colliders worked out",
	version: "1.0.0",

	async run(api) {
		const frame = api.frames()[0]?.frame ?? 0;
		const world = /** @type {Record<string, unknown>} */ (api.plugins()[PLUGIN] ?? {});
		const markers = api.markers({ frame });
		const bodies = [];
		for (const o of api.objects({ frame, deep: false })) {
			const data = /** @type {Record<string, unknown> | undefined} */ (o.plugins?.[PLUGIN]);
			if (!data || !o.symbol) continue;
			const t = o.transform;
			const { shape, ...settings } = data;
			const shapes = [];
			if (shape === "markers") {
				for (const m of markers) {
					if (m.parent !== o.key) continue;
					if (m.type === "ColliderCircle") shapes.push({ type: "circle", ...toBody(m.points[0], t), r: round((m.geometry.r ?? 0) * lengthScale(t)) });
					else if (m.type === "ColliderBox" || m.type === "ColliderPolygon") shapes.push(polygon(m.points, t));
				}
				if (!shapes.length) api.log(`"${o.name ?? o.symbol.name}": Collider = markers, but the symbol has no Collider markers at frame ${frame}`);
			} else if (o.corners && o.center && o.localBounds) {
				if (shape === "circle") shapes.push({ type: "circle", ...toBody(o.center, t), r: round((Math.max(o.localBounds.width, o.localBounds.height) / 2) * lengthScale(t)) });
				else shapes.push(polygon(o.corners, t));
			}
			bodies.push({ name: o.name ?? o.layer.name, symbol: o.symbol.name, x: round(t.x), y: round(t.y), rotation: round(t.rotation), ...settings, shapes });
		}
		api.log(`${bodies.length} bodies`);
		await api.output.json("physics.json", { plugin: PLUGIN, version: "1.0.0", frame, world, bodies }, 2);
	},
});
