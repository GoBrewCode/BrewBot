import { mountAppLogoLayers } from "@brewbot/brand/app-logo-layers";
import { APP_LOGO_EYE_COLOR } from "@brewbot/brand/app-logo-shape";

mountAppLogoLayers(document.body, document.body.dataset.color ?? "", APP_LOGO_EYE_COLOR);
