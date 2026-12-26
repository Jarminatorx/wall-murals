import { api } from "./features/api.js";
import * as eyeShadow from "./features/eye-shadow/index.js";
import { applyAll as applyFlatSight, flatSight } from "./features/flat-sight.js";
import { glassView } from "./features/glass-view/index.js";
import { flush, lightMasks, queueAll, queueMoving, queueNear } from "./features/light-masks/index.js";
import { followMotions, motion } from "./features/motion.js";
import { muralList } from "./features/mural-list.js";
import { wallTop } from "./features/wall-top.js";
import { start } from "./host/hook-table.js";
import { lastViewer } from "./murals/viewers.js";
import { offerWallWindow, wallSection, windows } from "./ui/index.js";

// Every hook reaches the features in this order. The list comes first: the others read it as the canvas opens.
const FEATURES = [
  muralList({
    stale: queueAll,
    rebuilt: followMotions,
    reheighted: applyFlatSight,
    doorsMoved(docs) {
      queueNear(docs);
      eyeShadow.redrawForDoors();
    },
    drawNow: flush
  }),
  lightMasks,
  motion({ posed: queueMoving }),
  wallTop,
  windows,
  wallSection,
  lastViewer,
  flatSight({ covered: eyeShadow.covers, picture: eyeShadow.pictureState }),
  glassView(eyeShadow),
  eyeShadow.feature({ activeChanged: applyFlatSight })
];

offerWallWindow();
start([...FEATURES, api(FEATURES)]);
