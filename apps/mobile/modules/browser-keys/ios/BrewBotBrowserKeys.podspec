Pod::Spec.new do |s|
  s.name           = 'BrewBotBrowserKeys'
  s.version        = '1.0.0'
  s.summary        = 'Hardware keyboard input for the BrewBot browser view'
  s.description    = 'Gives the keys of a hardware keyboard to JavaScript while the browser view shows no screen keyboard.'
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
