import { createReport } from "../../node_modules/panel-kit/lib/report.js";
import { MODULE_ID } from "./ids.js";

export const { errorOnce, failures } = createReport(MODULE_ID);
