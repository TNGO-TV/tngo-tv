Pod::Spec.new do |s|
  s.name           = 'TngoChatCore'
  s.version        = '1.0.0'
  s.summary        = 'The encryption core of TNGO Social chat'
  s.description    = 'Built from crypto/chat-core with build-app.sh.'
  s.license        = 'Proprietary'
  s.author         = 'TNGO TV'
  s.homepage       = 'https://tngo.tv'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '*.{h,swift}'
  s.public_header_files = '*.h'
  s.vendored_frameworks = 'TngoChatCore.xcframework'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
