import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/features/auth/login_screen.dart';
import 'package:geoattend_mobile/features/event/event_details_screen.dart';
import 'package:geoattend_mobile/features/history/history_screen.dart';
import 'package:geoattend_mobile/features/home/home_screen.dart';
import 'package:geoattend_mobile/models/models.dart';
import 'package:geoattend_mobile/services/api_client.dart';
import 'package:material_ui/material_ui.dart';

import 'helpers/fakes.dart';

void main() {
  group('Login', () {
    testWidgets('validates input, signs in and opens the events list', (
      tester,
    ) async {
      final fakes = Fakes();
      await pumpScreen(tester, const LoginScreen(), fakes, signedIn: false);

      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pump();
      expect(find.text('Enter a valid email address.'), findsOneWidget);
      expect(fakes.auth.logins, isEmpty);

      await tester.enterText(
        find.byKey(const Key('login-email')),
        'ana@student.test',
      );
      await tester.enterText(
        find.byKey(const Key('login-password')),
        'Password123!',
      );
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pumpAndSettle();

      expect(fakes.auth.logins, ['ana@student.test']);
      expect(find.byType(HomeScreen), findsOneWidget);
      expect(find.text('Orientation Seminar'), findsOneWidget);
    });

    testWidgets('shows the server error for wrong credentials', (tester) async {
      final fakes = Fakes()..auth.failLogin = true;
      await pumpScreen(tester, const LoginScreen(), fakes, signedIn: false);
      await tester.enterText(
        find.byKey(const Key('login-email')),
        'ana@student.test',
      );
      await tester.enterText(find.byKey(const Key('login-password')), 'wrong');
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pumpAndSettle();
      expect(find.text('Invalid email or password.'), findsOneWidget);
      expect(find.byType(HomeScreen), findsNothing);
    });
  });

  group('Event listing', () {
    testWidgets('groups open and upcoming events and shows attendance status', (
      tester,
    ) async {
      final fakes = Fakes();
      fakes.events.events = [
        makeEvent(title: 'Open Event'),
        makeEvent(
          id: '11111111-1111-4111-8111-111111111111',
          title: 'Attended Event',
          myAttendance: MyAttendance(
            id: 'a',
            status: 'PRESENT',
            checkInTime: DateTime.now(),
          ),
        ),
        makeEvent(
          id: '22222222-2222-4222-8222-222222222222',
          title: 'Future Event',
          accepting: false,
          status: 'PUBLISHED',
        ),
      ];
      await pumpScreen(tester, const HomeScreen(), fakes);
      expect(find.text('Check-in open now'), findsOneWidget);
      expect(find.text('Upcoming'), findsWidgets);
      expect(find.text('Open Event'), findsOneWidget);
      expect(find.text('Attended'), findsOneWidget);
      // Only the open, not-yet-attended event offers a scan button.
      expect(find.text('Scan QR to check in'), findsOneWidget);
    });

    testWidgets('shows an empty state', (tester) async {
      final fakes = Fakes()..events.events = [];
      await pumpScreen(tester, const HomeScreen(), fakes);
      expect(find.text('No events right now'), findsOneWidget);
    });

    testWidgets('shows network errors with a retry button', (tester) async {
      final fakes = Fakes()
        ..events.error = const ApiException(
          code: 'NETWORK_ERROR',
          message: networkErrorMessage,
        );
      await pumpScreen(tester, const HomeScreen(), fakes);
      expect(find.text(networkErrorMessage), findsOneWidget);
      fakes.events.error = null;
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(find.text('Orientation Seminar'), findsOneWidget);
    });
  });

  group('Event details', () {
    testWidgets(
      'shows schedule, venue and the scan button while check-in is open',
      (tester) async {
        final fakes = Fakes();
        final e = fakes.events.events.first;
        await pumpScreen(tester, EventDetailsScreen(eventId: e.id), fakes);
        expect(find.text('Orientation Seminar'), findsOneWidget);
        expect(find.textContaining('University Gymnasium'), findsWidgets);
        expect(find.text('Check-in window'), findsOneWidget);
        expect(find.byKey(const Key('scan-button')), findsOneWidget);
      },
    );

    testWidgets('shows recorded attendance instead of the scan button', (
      tester,
    ) async {
      final fakes = Fakes();
      fakes.events.events = [
        makeEvent(
          myAttendance: MyAttendance(
            id: 'a',
            status: 'PRESENT',
            checkInTime: DateTime.utc(2026, 12, 10, 1),
          ),
        ),
      ];
      await pumpScreen(
        tester,
        EventDetailsScreen(eventId: fakes.events.events.first.id),
        fakes,
      );
      expect(find.byKey(const Key('scan-button')), findsNothing);
      expect(
        find.textContaining('Attendance recorded on Dec 10, 2026, 9:00 AM'),
        findsOneWidget,
      );
    });

    testWidgets('explains when check-in has not opened yet', (tester) async {
      final fakes = Fakes();
      fakes.events.events = [
        makeEvent(
          accepting: false,
          status: 'PUBLISHED',
          attendanceStart: DateTime.now().toUtc().add(const Duration(days: 1)),
        ),
      ];
      await pumpScreen(
        tester,
        EventDetailsScreen(eventId: fakes.events.events.first.id),
        fakes,
      );
      expect(find.textContaining('Check-in opens'), findsOneWidget);
      expect(find.byKey(const Key('scan-button')), findsNothing);
    });
  });

  group('Attendance history', () {
    testWidgets('lists records and opens the details sheet', (tester) async {
      final fakes = Fakes();
      fakes.attendance.records = [
        AttendanceRecord(
          id: 'rec-1',
          eventId: 'e1',
          eventTitle: 'Research Colloquium',
          venueName: 'CITC Auditorium',
          checkInTime: DateTime.utc(2026, 12, 1, 2, 30),
          attendanceDate: '2026-12-01',
          verificationMethod: 'GPS_VERIFIED',
          status: 'PRESENT',
          geofenceResult: 'INSIDE',
          gpsAccuracy: 7.6,
        ),
      ];
      await pumpScreen(tester, const Scaffold(body: HistoryScreen()), fakes);
      expect(find.text('Research Colloquium'), findsOneWidget);
      await tester.tap(find.text('Research Colloquium'));
      await tester.pumpAndSettle();
      expect(find.text('GPS verified'), findsOneWidget);
      expect(find.text('Inside the venue'), findsOneWidget);
      expect(find.text('±8 m'), findsOneWidget);
    });

    testWidgets('shows an empty state', (tester) async {
      await pumpScreen(tester, const Scaffold(body: HistoryScreen()), Fakes());
      expect(find.text('No attendance yet'), findsOneWidget);
    });
  });
}
