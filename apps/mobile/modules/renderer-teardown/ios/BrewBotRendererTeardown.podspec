Pod::Spec.new do |s|
  s.name           = 'BrewBotRendererTeardown'
  s.version        = '1.0.0'
  s.summary        = 'Safe React Native renderer teardown for BrewBot'
  s.description    = 'Releases the old React Native renderer on the JavaScript thread when the app reloads or quits, after the rendering updates that wait for it.'
  s.license        = 'PolyForm-Noncommercial-1.0.0'
  s.author         = 'BrewBot'
  s.homepage       = 'https://openbot.run'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.source_files = '*.mm'

  install_modules_dependencies(s)
end
