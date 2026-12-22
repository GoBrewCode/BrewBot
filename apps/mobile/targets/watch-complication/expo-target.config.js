module.exports = () => ({
  type: "watch-widget",
  name: "BrewBotWatchComplication",
  displayName: "BrewBot",
  bundleIdentifier: ".watchkitapp.widgets",
  deploymentTarget: "10.0",
  entitlements: {
    "com.apple.security.application-groups": ["group.run.openbot.mobile"],
    "keychain-access-groups": ["$(AppIdentifierPrefix)run.brewbot.mobile.watch"],
    "aps-environment": "development",
  },
  colors: {
    $accent: "#007CF7",
    $widgetBackground: "#000000",
  },
});
