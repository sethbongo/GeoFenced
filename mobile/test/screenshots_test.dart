// Renders the real app screens with sample data into PNG files for the user manual.
// Skipped in normal runs. Generate with:
//   SCREENSHOTS=1 flutter test test/screenshots_test.dart --update-goldens
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/features/auth/login_screen.dart';
import 'package:geoattend_mobile/features/auth/register_screen.dart';
import 'package:geoattend_mobile/features/event/event_details_screen.dart';
import 'package:geoattend_mobile/features/home/home_screen.dart';
import 'package:geoattend_mobile/features/profile/profile_screen.dart';
import 'package:geoattend_mobile/features/scanner/scanner_screen.dart';
import 'package:geoattend_mobile/features/history/history_screen.dart';
import 'package:geoattend_mobile/features/settings/settings_screen.dart';
import 'package:geoattend_mobile/features/splash/splash_screen.dart';
import 'package:geoattend_mobile/features/verification/verification_screen.dart';
import 'package:geoattend_mobile/models/models.dart';
import 'package:geoattend_mobile/services/api_client.dart';
import 'package:geoattend_mobile/services/camera_permission_service.dart';
import 'package:geoattend_mobile/services/location_service.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:geoattend_mobile/providers/providers.dart';

import 'helpers/fakes.dart';

final bool enabled = Platform.environment.containsKey('SCREENSHOTS');
const String out = '../../docs/02-user-manual/screenshots/mobile';

Future<void> loadFonts() async {
  var probe = File(Platform.resolvedExecutable).parent;
  while (!Directory('${probe.path}/bin/cache/artifacts/material_fonts').existsSync()) {
    if (probe.parent.path == probe.path) throw StateError('Flutter SDK fonts not found');
    probe = probe.parent;
  }
  final dir = '${probe.path}/bin/cache/artifacts/material_fonts';
  final roboto = FontLoader('Roboto');
  for (final f in ['roboto-thin.ttf', 'roboto-light.ttf', 'roboto-regular.ttf', 'roboto-medium.ttf', 'roboto-bold.ttf', 'roboto-black.ttf']) {
    final bytes = File('$dir/$f').readAsBytesSync();
    roboto.addFont(Future.value(ByteData.view(bytes.buffer)));
  }
  await roboto.load();
  final icons = FontLoader('MaterialIcons')..addFont(Future.value(ByteData.view(File('$dir/materialicons-regular.otf').readAsBytesSync().buffer)));
  await icons.load();
}

Widget fakeCameraView(BuildContext context, void Function(String) onCode) =>
    Container(color: const Color(0xFF2B2B2B), alignment: Alignment.center, child: const Icon(Icons.qr_code_2, size: 160, color: Colors.white24));

Future<void> capture(WidgetTester tester, Widget screen, String name, Fakes fakes, {bool signedIn = true, Future<void> Function()? after}) async {
  tester.view.physicalSize = const Size(1080, 2340);
  tester.view.devicePixelRatio = 2.75;
  addTearDown(tester.view.reset);
  await pumpScreen(tester, screen, fakes, signedIn: signedIn);
  if (after != null) await after();
  await tester.pumpAndSettle();
  await expectLater(find.byType(MaterialApp), matchesGoldenFile('$out/$name.png'));
}

void main() {
  setUpAll(() async {
    if (!enabled) return;
    SharedPreferences.setMockInitialValues({});
    await loadFonts();
  });

  Fakes sample() {
    final f = Fakes();
    final now = DateTime.now().toUtc();
    f.events.events = [
      makeEvent(title: 'Freshmen Orientation Seminar'),
      makeEvent(id: '11111111-1111-4111-8111-111111111111', title: 'Research Colloquium 2026', accepting: false, status: 'PUBLISHED', attendanceStart: now.add(const Duration(days: 2))),
      makeEvent(id: '22222222-2222-4222-8222-222222222222', title: 'Intramurals Opening Program', accepting: false, status: 'PUBLISHED', attendanceStart: now.add(const Duration(days: 5))),
    ];
    f.attendance.records = [
      AttendanceRecord(id: 'b7f1c2d4-0000-4000-8000-000000000001', eventId: 'e1', eventTitle: 'Freshmen Orientation Seminar', venueName: 'University Gymnasium', checkInTime: now.subtract(const Duration(minutes: 3)), attendanceDate: '2026-12-02', verificationMethod: 'GPS_VERIFIED', status: 'PRESENT', geofenceResult: 'INSIDE', gpsAccuracy: 7.8),
      AttendanceRecord(id: 'b7f1c2d4-0000-4000-8000-000000000002', eventId: 'e2', eventTitle: 'Career Fair 2026', venueName: 'Main Hall', checkInTime: now.subtract(const Duration(days: 6)), attendanceDate: '2026-11-26', verificationMethod: 'MANUAL_OVERRIDE', status: 'PRESENT', geofenceResult: 'NOT_CHECKED', overrideReason: 'Phone battery died; verified at the desk'),
    ];
    return f;
  }

  testWidgets('01 splash', (t) async => capture(t, const SplashScreen(), '01-splash', sample(), signedIn: false), skip: !enabled);
  testWidgets('02 login', (t) async => capture(t, const LoginScreen(), '02-login', sample(), signedIn: false), skip: !enabled);
  testWidgets('03 register', (t) async => capture(t, const RegisterScreen(), '03-register', sample(), signedIn: false), skip: !enabled);
  testWidgets('04 home', (t) async => capture(t, const HomeScreen(), '04-home-events', sample()), skip: !enabled);
  testWidgets('05 event details', (t) async {
    final f = sample();
    await capture(t, EventDetailsScreen(eventId: f.events.events.first.id), '05-event-details', f);
  }, skip: !enabled);
  testWidgets('06 scanner', (t) async {
    await capture(t, ScannerScreen(event: sample().events.events.first, scannerBuilder: fakeCameraView), '06-qr-scanner', sample());
  }, skip: !enabled);
  testWidgets('06b camera denied', (t) async {
    final f = sample()..camera.state = CameraPermissionState.permanentlyDenied;
    await capture(t, ScannerScreen(event: f.events.events.first, scannerBuilder: fakeCameraView), '06b-camera-denied', f);
  }, skip: !enabled);
  testWidgets('07 gps verification error', (t) async {
    final f = sample()..location.serviceEnabled = false;
    await capture(t, VerificationScreen(event: f.events.events.first, qrData: validQr), '07-gps-verification-disabled', f);
  }, skip: !enabled);
  testWidgets('08 result success', (t) async {
    await capture(t, VerificationScreen(event: sample().events.events.first, qrData: validQr), '08-result-success', sample());
  }, skip: !enabled);
  testWidgets('08b result rejected', (t) async {
    final f = sample()..attendance.rejectWith = const ApiException(status: 422, code: 'OUTSIDE_GEOFENCE', message: 'Your current location is outside the event venue.');
    await capture(t, VerificationScreen(event: f.events.events.first, qrData: validQr), '08b-result-outside', f);
  }, skip: !enabled);
  testWidgets('09 history', (t) async {
    await capture(t, const HomeScreen(), '09-history', sample(), after: () async {
      await t.tap(find.text('History'));
    });
  }, skip: !enabled);
  testWidgets('10 profile', (t) async => capture(t, const Scaffold(body: SafeArea(child: ProfileScreen())), '10-profile', sample()), skip: !enabled);
  testWidgets('11 settings', (t) async {
    final f = sample()..location.permission = LocationPermissionState.granted;
    final prefs = await SharedPreferences.getInstance();
    f.extraOverrides.add(sharedPreferencesProvider.overrideWithValue(prefs));
    await capture(t, const SettingsScreen(), '11-settings', f);
  }, skip: !enabled);

  // Keep imports used when screenshots are disabled.
  test('screenshot generator is opt-in', () => expect(HistoryScreen, isNotNull));
}
