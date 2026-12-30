# 2026-12-31 ホーム画面ウィジェット（NakakaramoWidget）を Xcode のプロジェクトに足す。何度実行しても同じ（もうあれば何もしない）
require 'xcodeproj'
path = File.expand_path('../ios/App/App.xcodeproj', __dir__)
proj = Xcodeproj::Project.open(path)
app = proj.targets.find { |t| t.name == 'App' } or abort 'App が見つからない'
if proj.targets.any? { |t| t.name == 'NakakaramoWidget' }
  puts 'もう入っています'; exit 0
end
appcfg = app.build_configurations.find { |c| c.name == 'Release' }.build_settings
w = proj.new_target(:app_extension, 'NakakaramoWidget', :ios, '15.0')
grp = proj.main_group.find_subpath('NakakaramoWidget', true); grp.set_source_tree('<group>'); grp.set_path('NakakaramoWidget')
src = grp.new_reference('NakakaramoWidget.swift'); grp.new_reference('Info.plist'); grp.new_reference('NakakaramoWidget.entitlements')
w.add_file_references([src])
%w[WidgetKit SwiftUI].each { |f| w.add_system_framework(f) }
w.build_configurations.each do |c|
  b = c.build_settings
  b['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.nakakaramo.app.widget'
  b['PRODUCT_NAME'] = '$(TARGET_NAME)'
  b['INFOPLIST_FILE'] = 'NakakaramoWidget/Info.plist'
  b['CODE_SIGN_ENTITLEMENTS'] = 'NakakaramoWidget/NakakaramoWidget.entitlements'
  b['CODE_SIGN_STYLE'] = 'Automatic'
  b['DEVELOPMENT_TEAM'] = appcfg['DEVELOPMENT_TEAM'] || 'HPCK7MD4X7'
  b['MARKETING_VERSION'] = appcfg['MARKETING_VERSION']
  b['CURRENT_PROJECT_VERSION'] = appcfg['CURRENT_PROJECT_VERSION']
  b['SWIFT_VERSION'] = '5.0'
  b['TARGETED_DEVICE_FAMILY'] = '1'
  b['IPHONEOS_DEPLOYMENT_TARGET'] = '15.0'
  b['SKIP_INSTALL'] = 'YES'
  b['GENERATE_INFOPLIST_FILE'] = 'NO'
  b['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  b['ASSETCATALOG_COMPILER_WIDGET_BACKGROUND_COLOR_NAME'] = ''
  b['SWIFT_EMIT_LOC_STRINGS'] = 'YES'
end
app.add_dependency(w)
embed = app.copy_files_build_phases.find { |p| p.name == 'Embed Foundation Extensions' } || app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.dst_subfolder_spec = '13'
bf = embed.add_file_reference(w.product_reference, true)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
proj.save
puts '入れました'
