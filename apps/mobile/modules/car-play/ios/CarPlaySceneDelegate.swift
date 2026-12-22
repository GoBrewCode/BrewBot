import CarPlay
import UIKit

@MainActor
@objc(BrewBotCarPlaySceneDelegate)
public final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    startReact()
    CarPlayHost.shared.connect(interfaceController)
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    CarPlayHost.shared.disconnect()
  }

  private func startReact() {
    guard let starter = NSClassFromString("BrewBotHeadlessReact") as AnyObject? else { return }
    let selector = NSSelectorFromString("start")
    guard starter.responds(to: selector) else { return }
    _ = starter.perform(selector)
  }
}
