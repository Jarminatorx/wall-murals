import { createKit } from "../../node_modules/panel-kit/components/index.js";
import { MODULE_ID } from "../core/ids.js";

export const kit = createKit({
  prefix: "wm", storeKey: `${MODULE_ID}.panel.collapsed`, collapsedByDefault: /^wm:pv:colour$/
});
