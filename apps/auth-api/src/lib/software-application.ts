import { version } from "../../../../package.json";
import channelScreenshot from "../content/guides/media/openbot-101/a-channel.webp";
import { BREWBOT_SITE_URL, brewBotSoftwareApplication } from "./site-metadata";

export const BREWBOT_SOFTWARE_APPLICATION = brewBotSoftwareApplication({
  version,
  screenshot: new URL(channelScreenshot, BREWBOT_SITE_URL).toString(),
});
