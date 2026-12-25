import { MODULE_ID } from "../core/ids.js";
import { failures } from "../core/report.js";
import { eyeShadowOn } from "../host/settings.js";

const merged = (features, part) => Object.assign({}, ...features.map(feature => feature[part]));

/**
 * The module's API, gathered from the features: `api` is for other modules and macros, `debug` for finding faults. Each
 * feature's `report(light)` adds to `debug.diagnose(light)`, whose light is a source, its placeable or none.
 */
export function api(features) {
  function diagnose(light) {
    const out = { ...Object.assign({}, ...features.map(feature => feature.report?.(light))), failures: failures() };
    console.log(`${MODULE_ID} | diagnose ${JSON.stringify(out)}`);
    return out;
  }
  return {
    id: "api",
    init() {
      const module = game.modules.get(MODULE_ID);
      module.api = { ...merged(features, "api"), debug: { ...merged(features, "debug"), diagnose } };
      console.log(`${MODULE_ID} ${module.version} | eye shadows ${eyeShadowOn() ? "on" : "off"}`);
    }
  };
}
