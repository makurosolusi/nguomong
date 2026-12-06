import { createBrowserRouter } from "react-router";
import { PlaygroundPage } from "./features/playground/playground-page";
import { FEATURE_ROUTE_GROUPS } from "./routes/feature-routes";
import { defineFeatureRoutes } from "./routes/registry";
import { buildRoutes } from "./routes/tree";

const playgroundRoutes = defineFeatureRoutes("shell", [{ path: "playground", element: <PlaygroundPage inShell /> }]);

export const router = createBrowserRouter(buildRoutes([playgroundRoutes, ...FEATURE_ROUTE_GROUPS]));
