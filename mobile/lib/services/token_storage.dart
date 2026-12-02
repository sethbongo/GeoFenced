import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Stores the refresh token. Passwords are never stored.
abstract class TokenStorage {
  Future<String?> readRefreshToken();
  Future<void> writeRefreshToken(String token);
  Future<void> clear();
}

/// Android Keystore-backed storage via flutter_secure_storage.
class SecureTokenStorage implements TokenStorage {
  static const _key = 'geoattend_refresh_token';
  final FlutterSecureStorage _storage;
  SecureTokenStorage([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  @override
  Future<String?> readRefreshToken() => _storage.read(key: _key);
  @override
  Future<void> writeRefreshToken(String token) =>
      _storage.write(key: _key, value: token);
  @override
  Future<void> clear() => _storage.delete(key: _key);
}

class InMemoryTokenStorage implements TokenStorage {
  String? token;
  @override
  Future<String?> readRefreshToken() async => token;
  @override
  Future<void> writeRefreshToken(String t) async => token = t;
  @override
  Future<void> clear() async => token = null;
}
