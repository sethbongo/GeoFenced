import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/core/theme.dart';
import 'package:geoattend_mobile/models/models.dart';
import 'package:geoattend_mobile/providers/providers.dart';
import 'package:geoattend_mobile/routes/app_routes.dart';
import 'package:geoattend_mobile/services/api_client.dart';
import 'package:geoattend_mobile/services/camera_permission_service.dart';
import 'package:geoattend_mobile/services/location_service.dart';
import 'package:geoattend_mobile/services/repositories.dart';
import 'package:material_ui/material_ui.dart';

const validQr =
    'GEOATTEND:1:3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69:Q2xhdWRlIGlzIG5vdCBhIHJlYWwgdG9rZW4gaGVyZQx';
const testUser = User(
  id: 'u1',
  fullName: 'Ana Reyes',
  email: 'ana@student.test',
  studentNumber: '2026-00001',
  role: 'ATTENDEE',
);

EventItem makeEvent({
  String id = '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69',
  String title = 'Orientation Seminar',
  bool accepting = true,
  String status = 'ACTIVE',
  MyAttendance? myAttendance,
  DateTime? attendanceStart,
}) {
  final now = DateTime.now().toUtc();
  return EventItem(
    id: id,
    title: title,
    description: 'Welcome program for new students.',
    category: 'Seminar',
    startTime: now.subtract(const Duration(minutes: 30)),
    endTime: now.add(const Duration(hours: 2)),
    attendanceStart:
        attendanceStart ?? now.subtract(const Duration(minutes: 30)),
    attendanceEnd: now.add(const Duration(hours: 1)),
    venueName: 'University Gymnasium',
    venueAddress: 'Main Campus',
    status: status,
    acceptingAttendance: accepting,
    hasGeofence: true,
    organizerName: 'Maria Santos',
    myAttendance: myAttendance,
  );
}

class FakeAuthRepository implements AuthRepository {
  User? restoreResult;
  bool failLogin = false;
  final logins = <String>[];

  @override
  Future<User?> restoreSession() async => restoreResult;
  @override
  Future<User> login(String email, String password) async {
    logins.add(email);
    if (failLogin) {
      throw const ApiException(
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      );
    }
    return testUser;
  }

  @override
  Future<User> register({
    required String fullName,
    required String email,
    required String password,
    String? studentNumber,
  }) async => testUser;
  @override
  Future<User> updateProfile({
    required String fullName,
    String? studentNumber,
  }) async => User(
    id: 'u1',
    fullName: fullName,
    email: testUser.email,
    studentNumber: studentNumber,
    role: 'ATTENDEE',
  );
  @override
  Future<void> logout() async {}
}

class FakeEventsRepository implements EventsRepository {
  List<EventItem> events;
  Object? error;
  FakeEventsRepository([List<EventItem>? events])
    : events = events ?? [makeEvent()];

  @override
  Future<List<EventItem>> listAvailable() async {
    if (error != null) throw error!;
    return events;
  }

  @override
  Future<EventItem> getEvent(String id) async =>
      events.firstWhere((e) => e.id == id);
  @override
  Future<Geofence?> getGeofence(String eventId) async => null;
}

class FakeAttendanceRepository implements AttendanceRepository {
  final requests = <CheckInRequest>[];
  ApiException? rejectWith;
  List<AttendanceRecord> records = [];

  @override
  Future<CheckInSuccess> checkIn(CheckInRequest request) async {
    requests.add(request);
    if (rejectWith != null) throw rejectWith!;
    return CheckInSuccess(
      attendanceId: 'a1',
      eventTitle: 'Orientation Seminar',
      venueName: 'University Gymnasium',
      attendeeName: 'Ana Reyes',
      checkInTime: DateTime.utc(2026, 12, 10, 1, 5),
      verificationMethod: 'GPS_VERIFIED',
      status: 'PRESENT',
      gpsAccuracy: 8,
    );
  }

  @override
  Future<List<AttendanceRecord>> history() async => records;
}

class FakeLocationService implements LocationService {
  bool serviceEnabled = true;
  LocationPermissionState permission = LocationPermissionState.granted;
  LocationPermissionState requestResult = LocationPermissionState.granted;
  LocationFailure? readingFailure;
  int readings = 0;
  int openedAppSettings = 0;
  LocationReading reading = LocationReading(
    latitude: 8.485,
    longitude: 124.657,
    accuracy: 8.4,
    timestamp: DateTime.now(),
    isMocked: false,
  );

  @override
  Future<bool> isServiceEnabled() async => serviceEnabled;
  @override
  Future<LocationPermissionState> checkPermission() async => permission;
  @override
  Future<LocationPermissionState> requestPermission() async => requestResult;
  @override
  Future<LocationReading> getCurrentReading() async {
    readings++;
    if (readingFailure != null) throw LocationException(readingFailure!);
    return reading;
  }

  @override
  Future<void> openAppSettings() async => openedAppSettings++;
  @override
  Future<void> openLocationSettings() async {}
}

class FakeCameraPermissionService implements CameraPermissionService {
  CameraPermissionState state;
  CameraPermissionState? afterRequest;
  int openedSettings = 0;
  FakeCameraPermissionService(this.state);

  @override
  Future<CameraPermissionState> status() async => state;
  @override
  Future<CameraPermissionState> request() async =>
      state = afterRequest ?? state;
  @override
  Future<void> openSettings() async => openedSettings++;
}

class Fakes {
  final auth = FakeAuthRepository();
  final events = FakeEventsRepository();
  final attendance = FakeAttendanceRepository();
  final location = FakeLocationService();
  final camera = FakeCameraPermissionService(CameraPermissionState.granted);
  final List<dynamic> extraOverrides = [];

  List<dynamic> get overrides => [
    authRepositoryProvider.overrideWithValue(auth),
    eventsRepositoryProvider.overrideWithValue(events),
    attendanceRepositoryProvider.overrideWithValue(attendance),
    locationServiceProvider.overrideWithValue(location),
    cameraPermissionServiceProvider.overrideWithValue(camera),
    ...extraOverrides,
  ];
}

/// Pumps [home] inside the real theme and route table with fake services.
Future<ProviderContainer> pumpScreen(
  WidgetTester tester,
  Widget home,
  Fakes fakes, {
  bool signedIn = true,
}) async {
  final container = ProviderContainer(
    overrides: [...fakes.overrides.cast()],
    retry: (_, _) => null,
  );
  if (signedIn) {
    container.read(authControllerProvider.notifier).updateUser(testUser);
  }
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        home: home,
        onGenerateRoute: AppRoutes.onGenerateRoute,
      ),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}
