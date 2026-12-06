import { defineFeatureRoutes } from "../../routes/registry";
import { SetupBody, SetupRoot } from "./setup-page";

/** `/setup`: the first-run claim and wizard, framed by the setup layout. */
export const setupRoutes = defineFeatureRoutes("setup", [{ path: "setup", Component: SetupRoot, children: [{ index: true, Component: SetupBody }] }]);
