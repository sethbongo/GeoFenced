/// Build-time configuration. Override with:
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.10:18080/api/v1
/// The Android emulator reaches the host computer at 10.0.2.2.
class AppConfig {
  static const String defaultApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8080/api/v1',
  );

  static const String appVersion = '1.0.0';

  /// Location readings older than this are refreshed before submitting.
  static const Duration locationTimeout = Duration(seconds: 20);
}
