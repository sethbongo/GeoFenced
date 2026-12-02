import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/features/result/result_screen.dart';
import 'package:geoattend_mobile/features/scanner/scanner_screen.dart';
import 'package:geoattend_mobile/features/verification/verification_screen.dart';
import 'package:geoattend_mobile/services/api_client.dart';
import 'package:geoattend_mobile/services/camera_permission_service.dart';
import 'package:geoattend_mobile/services/location_service.dart';
import 'package:material_ui/material_ui.dart';

import 'helpers/fakes.dart';

/// Fake camera: a button per code so tests can "scan" without hardware.
Widget fakeCamera(BuildContext context, void Function(String) onCode) => Column(
  children: [
    ElevatedButton(
      key: const Key('scan-invalid'),
      onPressed: () => onCode('https://example.com/not-ours'),
      child: const Text('invalid'),
    ),
    ElevatedButton(
      key: const Key('scan-valid'),
      onPressed: () => onCode(validQr),
      child: const Text('valid'),
    ),
  ],
);

void main() {
  group('Camera permission handling', () {
    testWidgets('denied permission shows an explanation and asks again', (
      tester,
    ) async {
      final fakes = Fakes();
      fakes.camera.state = CameraPermissionState.denied;
      await pumpScreen(
        tester,
        ScannerScreen(event: makeEvent(), scannerBuilder: fakeCamera),
        fakes,
      );
      expect(find.byKey(const Key('camera-denied')), findsOneWidget);

      fakes.camera.afterRequest = CameraPermissionState.granted;
      await tester.tap(find.text('Allow camera'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('scan-valid')), findsOneWidget);
    });

    testWidgets('permanently denied permission links to app settings', (
      tester,
    ) async {
      final fakes = Fakes();
      fakes.camera.state = CameraPermissionState.permanentlyDenied;
      await pumpScreen(
        tester,
        ScannerScreen(event: makeEvent(), scannerBuilder: fakeCamera),
        fakes,
      );
      expect(
        find.byKey(const Key('camera-permanently-denied')),
        findsOneWidget,
      );
      await tester.tap(find.text('Open app settings'));
      expect(fakes.camera.openedSettings, 1);
    });
  });

  group('QR scanning', () {
    testWidgets(
      'a non-GeoAttend code is rejected locally and never submitted',
      (tester) async {
        final fakes = Fakes();
        await pumpScreen(
          tester,
          ScannerScreen(event: makeEvent(), scannerBuilder: fakeCamera),
          fakes,
        );
        await tester.tap(find.byKey(const Key('scan-invalid')));
        await tester.pumpAndSettle();
        expect(
          find.textContaining('not a GeoAttend attendance QR code'),
          findsOneWidget,
        );
        expect(fakes.attendance.requests, isEmpty);
      },
    );

    testWidgets(
      'a valid code goes to GPS verification (scanning alone does not mark attendance)',
      (tester) async {
        final fakes = Fakes();
        fakes.location.permission = LocationPermissionState.denied;
        fakes.location.requestResult = LocationPermissionState.denied;
        await pumpScreen(
          tester,
          ScannerScreen(event: makeEvent(), scannerBuilder: fakeCamera),
          fakes,
        );
        await tester.tap(find.byKey(const Key('scan-valid')));
        await tester.pumpAndSettle();
        expect(find.byType(VerificationScreen), findsOneWidget);
        expect(fakes.attendance.requests, isEmpty);
        expect(find.text('Attendance successful'), findsNothing);
      },
    );
  });

  group('Location permission and GPS errors', () {
    Future<Fakes> runVerification(
      WidgetTester tester,
      void Function(Fakes f) setup,
    ) async {
      final fakes = Fakes();
      setup(fakes);
      await pumpScreen(
        tester,
        VerificationScreen(event: makeEvent(), qrData: validQr),
        fakes,
      );
      return fakes;
    }

    testWidgets('location services disabled', (tester) async {
      final f = await runVerification(
        tester,
        (f) => f.location.serviceEnabled = false,
      );
      expect(
        find.byKey(const Key('location-failure-servicesDisabled')),
        findsOneWidget,
      );
      expect(find.text('Turn on location'), findsOneWidget);
      expect(f.attendance.requests, isEmpty);
    });

    testWidgets('permission denied after asking', (tester) async {
      final f = await runVerification(tester, (f) {
        f.location.permission = LocationPermissionState.denied;
        f.location.requestResult = LocationPermissionState.denied;
      });
      expect(
        find.byKey(const Key('location-failure-permissionDenied')),
        findsOneWidget,
      );
      expect(f.attendance.requests, isEmpty);
    });

    testWidgets('permission permanently denied offers app settings', (
      tester,
    ) async {
      final f = await runVerification(
        tester,
        (f) => f.location.permission = LocationPermissionState.deniedForever,
      );
      expect(
        find.byKey(const Key('location-failure-permissionDeniedForever')),
        findsOneWidget,
      );
      await tester.tap(find.text('Open app settings'));
      expect(f.location.openedAppSettings, 1);
    });

    testWidgets('GPS timeout can be retried and then succeeds', (tester) async {
      final f = await runVerification(
        tester,
        (f) => f.location.readingFailure = LocationFailure.timeout,
      );
      expect(find.byKey(const Key('location-failure-timeout')), findsOneWidget);
      expect(
        find.textContaining('GPS location is unavailable'),
        findsOneWidget,
      );
      f.location.readingFailure = null;
      await tester.tap(find.byKey(const Key('retry-location')));
      await tester.pumpAndSettle();
      expect(f.location.readings, 2);
      expect(find.text('Attendance successful'), findsOneWidget);
    });
  });

  group('Attendance submission and results', () {
    testWidgets(
      'sends only measurements and shows the backend-confirmed success',
      (tester) async {
        final fakes = Fakes();
        fakes.location.reading = LocationReading(
          latitude: 8.4851,
          longitude: 124.6572,
          accuracy: 9.5,
          timestamp: DateTime.utc(2026, 12, 10, 1, 4, 50),
          isMocked: false,
        );
        await pumpScreen(
          tester,
          VerificationScreen(event: makeEvent(), qrData: validQr),
          fakes,
        );

        expect(fakes.attendance.requests, hasLength(1));
        final json = fakes.attendance.requests.single.toJson();
        expect(json, {
          'eventId': '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69',
          'qrData': validQr,
          'latitude': 8.4851,
          'longitude': 124.6572,
          'accuracy': 9.5,
          'locationTimestamp': '2026-12-10T01:04:50.000Z',
          'isMocked': false,
        });

        expect(find.byType(ResultScreen), findsOneWidget);
        expect(find.text('Attendance successful'), findsOneWidget);
        expect(find.text('Orientation Seminar'), findsOneWidget);
        expect(find.text('Ana Reyes'), findsOneWidget);
        expect(
          find.text('Dec 10, 2026, 9:05 AM'),
          findsOneWidget,
        ); // 01:05 UTC shown in Asia/Manila
        expect(find.text('GPS verified inside the venue'), findsOneWidget);
      },
    );

    testWidgets('shows the rejection reason from the server', (tester) async {
      final fakes = Fakes();
      fakes.attendance.rejectWith = const ApiException(
        status: 422,
        code: 'OUTSIDE_GEOFENCE',
        message: 'Your current location is outside the event venue.',
      );
      await pumpScreen(
        tester,
        VerificationScreen(event: makeEvent(), qrData: validQr),
        fakes,
      );
      expect(find.text('Attendance rejected'), findsOneWidget);
      expect(
        find.text('Your current location is outside the event venue.'),
        findsOneWidget,
      );
      expect(find.textContaining('Move inside the venue'), findsOneWidget);
      expect(find.byKey(const Key('scan-again')), findsOneWidget);
      expect(find.text('Attendance successful'), findsNothing);
    });

    testWidgets('expired QR message', (tester) async {
      final expired = Fakes()
        ..attendance.rejectWith = const ApiException(
          status: 400,
          code: 'QR_EXPIRED',
          message: 'This QR code has expired.',
        );
      await pumpScreen(
        tester,
        VerificationScreen(event: makeEvent(), qrData: validQr),
        expired,
      );
      expect(find.text('This QR code has expired.'), findsOneWidget);
      expect(find.byKey(const Key('scan-again')), findsOneWidget);
    });

    testWidgets('duplicate attendance message', (tester) async {
      final dup = Fakes()
        ..attendance.rejectWith = const ApiException(
          status: 409,
          code: 'DUPLICATE_ATTENDANCE',
          message: 'Your attendance for this event has already been recorded.',
        );
      await pumpScreen(
        tester,
        VerificationScreen(event: makeEvent(), qrData: validQr),
        dup,
      );
      expect(find.text('Already checked in'), findsOneWidget);
    });

    testWidgets('network failure never shows success and offers retry', (
      tester,
    ) async {
      final fakes = Fakes()
        ..attendance.rejectWith = const ApiException(
          code: 'NETWORK_ERROR',
          message: networkErrorMessage,
        );
      await pumpScreen(
        tester,
        VerificationScreen(event: makeEvent(), qrData: validQr),
        fakes,
      );
      expect(find.text(networkErrorMessage), findsOneWidget);
      expect(find.text('Attendance successful'), findsNothing);
      fakes.attendance.rejectWith = null;
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(find.text('Attendance successful'), findsOneWidget);
      expect(fakes.attendance.requests, hasLength(2));
    });
  });
}
