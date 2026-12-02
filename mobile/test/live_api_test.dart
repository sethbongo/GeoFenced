// Opt-in integration test: the app's real ApiClient, repositories and Dart models against a running deployment.
// Requires the Docker stack with the demo seed (the seeded "Demo: Live Orientation Seminar" must be accepting attendance).
//
//   LIVE_API_BASE_URL=http://127.0.0.1:18080/api/v1 LIVE_ORGANIZER_PASSWORD=... flutter test test/live_api_test.dart
//
// Uses plain test() (no widget binding), so real HTTP is allowed.
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/services/api_client.dart';
import 'package:geoattend_mobile/services/repositories.dart';
import 'package:geoattend_mobile/services/token_storage.dart';

final String? baseUrl = Platform.environment['LIVE_API_BASE_URL'];
final String organizerPassword = Platform.environment['LIVE_ORGANIZER_PASSWORD'] ?? 'Password123!';

void main() {
  final skip = baseUrl == null ? 'Set LIVE_API_BASE_URL to run against a live server' : null;

  test('register, browse, check in and read history through the real API', () async {
    final storage = InMemoryTokenStorage();
    final api = ApiClient(baseUrl: baseUrl!, storage: storage);
    final auth = ApiAuthRepository(api);
    final events = ApiEventsRepository(api);
    final attendance = ApiAttendanceRepository(api);

    // 1. Register a fresh attendee (parses the real session payload; refresh token goes to storage).
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final user = await auth.register(
      fullName: 'Live API Test $stamp',
      email: 'live-$stamp@eval.geoattend.local',
      password: 'LiveTest123',
    );
    expect(user.role, 'ATTENDEE');
    expect(storage.token, isNotNull);

    // 2. Browse: list, details and venue geofence of the seeded live demo event.
    final list = await events.listAvailable();
    final demo = list.firstWhere((e) => e.title == 'Demo: Live Orientation Seminar');
    expect(demo.acceptingAttendance, isTrue, reason: 'Re-run the seed so the demo window is open');
    final detail = await events.getEvent(demo.id);
    expect(detail.myAttendance, isNull);
    final fence = await events.getGeofence(demo.id);
    expect(fence, isNotNull);
    expect(fence!.points.length, greaterThanOrEqualTo(4));
    expect(fence.points.first.$1, closeTo(8.485, 0.01)); // latitude first after conversion from GeoJSON

    // 3. The organizer issues a QR token (raw Dio, as the web console would).
    final dio = Dio(BaseOptions(baseUrl: baseUrl!));
    final login = await dio.post<Map<String, dynamic>>('/auth/login', data: {'email': 'organizer@geoattend.local', 'password': organizerPassword});
    final orgToken = (login.data!['data'] as Map<String, dynamic>)['accessToken'] as String;
    final issued = await dio.post<Map<String, dynamic>>(
      '/events/${demo.id}/qr-tokens',
      options: Options(headers: {'Authorization': 'Bearer $orgToken'}),
    );
    final qrData = (issued.data!['data'] as Map<String, dynamic>)['qrData'] as String;

    // 4. Check in from the demo venue centre; the success model is parsed from the real 201 response.
    final success = await attendance.checkIn(CheckInRequest(
      eventId: demo.id,
      qrData: qrData,
      latitude: 8.4852,
      longitude: 124.6564,
      accuracy: 6,
      locationTimestamp: DateTime.now(),
      isMocked: false,
    ));
    expect(success.attendeeName, user.fullName);
    expect(success.verificationMethod, 'GPS_VERIFIED');

    // A second check-in is rejected and parsed into ApiException with the server's code.
    await expectLater(
      attendance.checkIn(CheckInRequest(
        eventId: demo.id, qrData: qrData, latitude: 8.4852, longitude: 124.6564, accuracy: 6, locationTimestamp: DateTime.now(), isMocked: false,
      )),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'DUPLICATE_ATTENDANCE')),
    );

    // 5. History and session refresh.
    final history = await attendance.history();
    expect(history.single.eventId, demo.id);
    expect(history.single.geofenceResult, 'INSIDE');
    final before = storage.token;
    final refreshed = await api.refreshSession();
    expect(refreshed, isNotNull);
    expect(storage.token, isNot(before));

    await auth.logout();
    expect(storage.token, isNull);
  }, skip: skip, timeout: const Timeout(Duration(minutes: 2)));
}
