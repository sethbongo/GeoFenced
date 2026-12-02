import '../models/models.dart';
import 'api_client.dart';

abstract class AuthRepository {
  Future<User?> restoreSession();
  Future<User> login(String email, String password);
  Future<User> register({
    required String fullName,
    required String email,
    required String password,
    String? studentNumber,
  });
  Future<User> updateProfile({required String fullName, String? studentNumber});
  Future<void> logout();
}

abstract class EventsRepository {
  Future<List<EventItem>> listAvailable();
  Future<EventItem> getEvent(String id);
  Future<Geofence?> getGeofence(String eventId);
}

/// Measurements sent to the server. The client never sends a verification result.
class CheckInRequest {
  final String eventId;
  final String qrData;
  final double latitude;
  final double longitude;
  final double accuracy;
  final DateTime locationTimestamp;
  final bool isMocked;
  const CheckInRequest({
    required this.eventId,
    required this.qrData,
    required this.latitude,
    required this.longitude,
    required this.accuracy,
    required this.locationTimestamp,
    required this.isMocked,
  });

  Map<String, dynamic> toJson() => {
    'eventId': eventId,
    'qrData': qrData,
    'latitude': latitude,
    'longitude': longitude,
    'accuracy': accuracy,
    'locationTimestamp': locationTimestamp.toUtc().toIso8601String(),
    'isMocked': isMocked,
  };
}

abstract class AttendanceRepository {
  /// Returns the backend confirmation; throws [ApiException] on rejection or network failure.
  Future<CheckInSuccess> checkIn(CheckInRequest request);
  Future<List<AttendanceRecord>> history();
}

class ApiAuthRepository implements AuthRepository {
  final ApiClient api;
  ApiAuthRepository(this.api);

  Future<User> _session(Map<String, dynamic> res) async {
    final data = res['data'] as Map<String, dynamic>;
    final user = User.fromJson(data['user'] as Map<String, dynamic>);
    if (user.role != 'ATTENDEE') {
      await api
          .post('/auth/logout', {'refreshToken': data['refreshToken']})
          .catchError((_) => <String, dynamic>{});
      throw const ApiException(
        status: 403,
        code: 'MOBILE_ROLE_NOT_ALLOWED',
        message: 'The mobile app is for attendees. Organizers and administrators use the web console.',
      );
    }
    await api.setSession(
      data['accessToken'] as String,
      data['refreshToken'] as String?,
    );
    return user;
  }

  @override
  Future<User?> restoreSession() async {
    final data = await api.refreshSession();
    if (data == null) return null;
    final user = User.fromJson(data['user'] as Map<String, dynamic>);
    return user.role == 'ATTENDEE' ? user : null;
  }

  @override
  Future<User> login(String email, String password) async => _session(
    await api.post('/auth/login', {
      'email': email.trim(),
      'password': password,
    }),
  );

  @override
  Future<User> register({
    required String fullName,
    required String email,
    required String password,
    String? studentNumber,
  }) async => _session(
    await api.post('/auth/register', {
      'fullName': fullName.trim(),
      'email': email.trim(),
      'password': password,
      if (studentNumber != null && studentNumber.trim().isNotEmpty)
        'studentNumber': studentNumber.trim(),
      'privacyConsent': true,
    }),
  );

  @override
  Future<User> updateProfile({
    required String fullName,
    String? studentNumber,
  }) async {
    final res = await api.patch('/auth/me', {
      'fullName': fullName.trim(),
      'studentNumber': (studentNumber == null || studentNumber.trim().isEmpty)
          ? null
          : studentNumber.trim(),
    });
    return User.fromJson(res['data'] as Map<String, dynamic>);
  }

  @override
  Future<void> logout() async {
    final token = await api.storage.readRefreshToken();
    try {
      await api.post('/auth/logout', {'refreshToken': ?token});
    } on ApiException {
      // Logging out locally is enough when the server cannot be reached.
    }
    await api.clearSession();
  }
}

class ApiEventsRepository implements EventsRepository {
  final ApiClient api;
  ApiEventsRepository(this.api);

  @override
  Future<List<EventItem>> listAvailable() async {
    final res = await api.get(
      '/events',
      query: {'pageSize': 50, 'sortBy': 'startTime', 'sortOrder': 'asc'},
    );
    return (res['data'] as List)
        .map((e) => EventItem.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  @override
  Future<EventItem> getEvent(String id) async => EventItem.fromJson(
    (await api.get('/events/$id'))['data'] as Map<String, dynamic>,
  );

  @override
  Future<Geofence?> getGeofence(String eventId) async {
    try {
      return Geofence.fromJson(
        (await api.get('/events/$eventId/geofence'))['data']
            as Map<String, dynamic>,
      );
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }
}

class ApiAttendanceRepository implements AttendanceRepository {
  final ApiClient api;
  ApiAttendanceRepository(this.api);

  @override
  Future<CheckInSuccess> checkIn(CheckInRequest request) async {
    final res = await api.post('/attendance/check-in', request.toJson());
    final data = res['data'] as Map<String, dynamic>?;
    if (data == null || data['result'] != 'ACCEPTED') {
      throw const ApiException(
        code: 'UNCONFIRMED',
        message:
            'The server did not confirm your attendance. Please try again.',
      );
    }
    return CheckInSuccess.fromJson(data);
  }

  @override
  Future<List<AttendanceRecord>> history() async {
    final res = await api.get('/attendance/me', query: {'pageSize': 100});
    return (res['data'] as List)
        .map((e) => AttendanceRecord.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}
