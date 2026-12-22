module.exports = () => ({
  type: "watch",
  name: "BrewBotWatch",
  displayName: "BrewBot",
  bundleIdentifier: ".watchkitapp",
  deploymentTarget: "10.0",
  icon: "../../assets/icons/app-icon.png",
  frameworks: ["WatchConnectivity", "WidgetKit", "AVFoundation"],
  entitlements: {
    "com.apple.security.application-groups": ["group.run.openbot.mobile"],
    "keychain-access-groups": ["$(AppIdentifierPrefix)run.brewbot.mobile.watch"],
  },
  colors: {
    $accent: "#FFFFFF",
  },
});
