// plugin/ → dist/<id>.zip, the file the editor's Plugins panel imports.
import { strToU8, zipSync } from "fflate";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const plugin = join(root, "plugin");

function filesOf(dir, out = {}) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) filesOf(path, out);
		else out[relative(plugin, path).split("\\").join("/")] = strToU8(readFileSync(path, "utf8"));
	}
	return out;
}

const { id, version } = JSON.parse(readFileSync(join(plugin, "plugin.json"), "utf8"));
mkdirSync(join(root, "dist"), { recursive: true });
const out = join(root, "dist", `${id}.zip`);
writeFileSync(out, zipSync(filesOf(plugin)));
console.log(`${id} ${version} → ${relative(root, out)}`);
