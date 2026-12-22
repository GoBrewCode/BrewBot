Pod::Spec.new do |s|
  s.name           = 'BrewBotPushKeys'
  s.version        = '1.0.0'
  s.summary        = 'Atomic writes of the BrewBot notification keys'
  s.description    = 'Replaces the notification keys file in one step, so the notification extension never reads a part of it.'
  s.license        = 'PolyForm-Noncommercial-1.0.0'
  s.author         = 'BrewBot'
  s.homepage       = 'https://openbot.run'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.swift"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
