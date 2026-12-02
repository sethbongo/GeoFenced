import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/config.dart';
import '../models/models.dart';
import '../services/api_client.dart';
import '../services/camera_permission_service.dart';
import '../services/location_service.dart';
import '../services/repositories.dart';
import '../services/token_storage.dart';

/// Overridden in main() with the loaded instance.
final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError('SharedPreferences not initialised'),
);

const _apiUrlKey = 'api_base_url';

/// Server address: build-time default, optionally changed in Settings (useful when testing on a phone over Wi-Fi).
class ApiBaseUrlNotifier extends Notifier<String> {
  @override
  String build() =>
      ref.watch(sharedPreferencesProvider).getString(_apiUrlKey) ??
      AppConfig.defaultApiBaseUrl;

  Future<void> set(String? url) async {
    final prefs = ref.read(sharedPreferencesProvider);
    if (url == null || url.trim().isEmpty) {
      await prefs.remove(_apiUrlKey);
      state = AppConfig.defaultApiBaseUrl;
    } else {
      await prefs.setString(_apiUrlKey, url.trim());
      state = url.trim();
    }
  }
}

final apiBaseUrlProvider = NotifierProvider<ApiBaseUrlNotifier, String>(
  ApiBaseUrlNotifier.new,
);

final tokenStorageProvider = Provider<TokenStorage>(
  (ref) => SecureTokenStorage(),
);

final apiClientProvider = Provider<ApiClient>((ref) {
  final client = ApiClient(
    baseUrl: ref.watch(apiBaseUrlProvider),
    storage: ref.watch(tokenStorageProvider),
  );
  client.onSessionExpired = () =>
      ref.read(authControllerProvider.notifier).sessionExpired();
  return client;
});

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => ApiAuthRepository(ref.watch(apiClientProvider)),
);
final eventsRepositoryProvider = Provider<EventsRepository>(
  (ref) => ApiEventsRepository(ref.watch(apiClientProvider)),
);
final attendanceRepositoryProvider = Provider<AttendanceRepository>(
  (ref) => ApiAttendanceRepository(ref.watch(apiClientProvider)),
);
final locationServiceProvider = Provider<LocationService>(
  (ref) => GeolocatorLocationService(),
);
final cameraPermissionServiceProvider = Provider<CameraPermissionService>(
  (ref) => PermissionHandlerCameraService(),
);

enum AuthStatus { unknown, authenticated, unauthenticated }

class AuthState {
  final AuthStatus status;
  final User? user;
  final String? message;
  const AuthState(this.status, {this.user, this.message});
}

class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() => const AuthState(AuthStatus.unknown);

  AuthRepository get _repo => ref.read(authRepositoryProvider);

  Future<void> restore() async {
    try {
      final user = await _repo.restoreSession();
      state = user == null
          ? const AuthState(AuthStatus.unauthenticated)
          : AuthState(AuthStatus.authenticated, user: user);
    } on ApiException {
      state = const AuthState(
        AuthStatus.unauthenticated,
        message: networkErrorMessage,
      );
    }
  }

  Future<void> login(String email, String password) async {
    final user = await _repo.login(email, password);
    state = AuthState(AuthStatus.authenticated, user: user);
  }

  Future<void> register({
    required String fullName,
    required String email,
    required String password,
    String? studentNumber,
  }) async {
    final user = await _repo.register(
      fullName: fullName,
      email: email,
      password: password,
      studentNumber: studentNumber,
    );
    state = AuthState(AuthStatus.authenticated, user: user);
  }

  void updateUser(User user) =>
      state = AuthState(AuthStatus.authenticated, user: user);

  Future<void> logout() async {
    await _repo.logout();
    state = const AuthState(AuthStatus.unauthenticated);
  }

  void sessionExpired() => state = const AuthState(
    AuthStatus.unauthenticated,
    message: 'Your session has expired. Please log in again.',
  );
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);

final eventsProvider = FutureProvider.autoDispose<List<EventItem>>(
  (ref) => ref.watch(eventsRepositoryProvider).listAvailable(),
);

final eventDetailProvider = FutureProvider.autoDispose
    .family<EventItem, String>(
      (ref, id) => ref.watch(eventsRepositoryProvider).getEvent(id),
    );

final geofenceProvider = FutureProvider.autoDispose.family<Geofence?, String>(
  (ref, id) => ref.watch(eventsRepositoryProvider).getGeofence(id),
);

final historyProvider = FutureProvider.autoDispose<List<AttendanceRecord>>(
  (ref) => ref.watch(attendanceRepositoryProvider).history(),
);
