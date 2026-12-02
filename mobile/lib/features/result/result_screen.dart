import 'package:material_ui/material_ui.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../routes/app_routes.dart';
import '../verification/verification_screen.dart';

class ResultArgs {
  final EventItem event;
  final CheckInSuccess? success;
  final String? code;
  final String? message;
  final String? qrData;

  const ResultArgs._({
    required this.event,
    this.success,
    this.code,
    this.message,
    this.qrData,
  });

  /// Only built from a backend 201 confirmation.
  factory ResultArgs.success({
    required EventItem event,
    required CheckInSuccess success,
  }) => ResultArgs._(event: event, success: success);
  factory ResultArgs.rejected({
    required EventItem event,
    required String code,
    required String message,
    String? qrData,
  }) =>
      ResultArgs._(event: event, code: code, message: message, qrData: qrData);

  bool get accepted => success != null;
}

/// Extra guidance shown under the server's rejection message.
String? rejectionTip(String code) => switch (code) {
  'QR_EXPIRED' => 'QR codes change every few seconds. Scan the newest code on the organizer’s screen.',
  'INVALID_QR' || 'QR_REVOKED' =>
    'Ask the organizer to show the current QR code and scan again.',
  'QR_EVENT_MISMATCH' =>
    'Make sure you opened the same event that the organizer is displaying.',
  'OUTSIDE_GEOFENCE' =>
    'Move inside the venue shown on the event map, then scan again.',
  'LOW_GPS_ACCURACY' => 'Step away from walls or go near a window or open area, wait a moment, then scan again.',
  'STALE_LOCATION' =>
    'Your phone returned an old location. Scan again to take a fresh reading.',
  'MOCK_LOCATION_DETECTED' =>
    'Turn off any fake-GPS or developer mock-location apps.',
  'DUPLICATE_ATTENDANCE' => 'No action needed — you are already checked in.',
  'NETWORK_ERROR' => 'Your attendance was not recorded. Check your connection and try again while the QR code is still valid.',
  'EVENT_NOT_ACCEPTING' || 'ATTENDANCE_WINDOW_CLOSED' =>
    'Check the check-in window on the event details.',
  _ => null,
};

class ResultScreen extends StatelessWidget {
  final ResultArgs args;
  const ResultScreen({super.key, required this.args});

  @override
  Widget build(BuildContext context) {
    final ok = args.accepted;
    final duplicate = args.code == 'DUPLICATE_ATTENDANCE';
    final color = ok || duplicate ? AppColors.ok : AppColors.bad;
    return Scaffold(
      appBar: AppBar(
        title: Text(ok ? 'Checked in' : 'Check-in not recorded'),
        automaticallyImplyLeading: false,
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            const SizedBox(height: 12),
            Icon(
              ok
                  ? Icons.verified_rounded
                  : (duplicate ? Icons.info_rounded : Icons.cancel_rounded),
              size: 84,
              color: color,
            ),
            const SizedBox(height: 16),
            Text(
              ok
                  ? 'Attendance successful'
                  : (duplicate ? 'Already checked in' : 'Attendance rejected'),
              key: const Key('result-title'),
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 26,
                fontWeight: FontWeight.w700,
                color: color,
              ),
            ),
            const SizedBox(height: 20),
            if (ok) _successDetails(args.success!) else _rejection(),
            const SizedBox(height: 28),
            if (!ok && args.code == 'NETWORK_ERROR' && args.qrData != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: FilledButton(
                  onPressed: () => Navigator.of(context).pushReplacementNamed(
                    AppRoutes.verification,
                    arguments: VerificationArgs(
                      event: args.event,
                      qrData: args.qrData!,
                    ),
                  ),
                  child: const Text('Try again'),
                ),
              ),
            if (!ok &&
                !duplicate &&
                args.code != 'NETWORK_ERROR' &&
                args.event.acceptingAttendance)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: FilledButton.icon(
                  key: const Key('scan-again'),
                  onPressed: () => Navigator.of(context).pushReplacementNamed(
                    AppRoutes.scanner,
                    arguments: args.event,
                  ),
                  icon: const Icon(Icons.qr_code_scanner),
                  label: const Text('Scan again'),
                ),
              ),
            OutlinedButton(
              onPressed: () =>
                  Navigator.of(context)
                      .pushNamedAndRemoveUntil(AppRoutes.home, (_) => false),
              child: const Text('Back to events'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _successDetails(CheckInSuccess s) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          _Row('Event', s.eventTitle),
          _Row('Attendee', s.attendeeName),
          _Row('Date and time', fmtDateTime(s.checkInTime)),
          _Row(
            'Verification',
            s.verificationMethod == 'GPS_VERIFIED'
                ? 'GPS verified inside the venue'
                : 'Manual override',
          ),
          _Row('Status', s.status == 'PRESENT' ? 'Present' : s.status),
          if (s.gpsAccuracy != null)
            _Row('GPS accuracy', '±${s.gpsAccuracy!.toStringAsFixed(0)} m'),
        ],
      ),
    ),
  );

  Widget _rejection() {
    final tip = rejectionTip(args.code ?? '');
    return Column(
      children: [
        Text(
          args.message ?? 'The server did not confirm your attendance.',
          key: const Key('result-message'),
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 17, color: AppColors.ink),
        ),
        if (tip != null) ...[
          const SizedBox(height: 12),
          Text(
            tip,
            textAlign: TextAlign.center,
            style: const TextStyle(color: AppColors.muted),
          ),
        ],
        const SizedBox(height: 12),
        Text(
          'Event: ${args.event.title}',
          textAlign: TextAlign.center,
          style: const TextStyle(color: AppColors.muted, fontSize: 13),
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  final String label;
  final String value;
  const _Row(this.label, this.value);
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 7),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 110,
          child: Text(label, style: const TextStyle(color: AppColors.muted)),
        ),
        Expanded(
          child: Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.w500),
          ),
        ),
      ],
    ),
  );
}
