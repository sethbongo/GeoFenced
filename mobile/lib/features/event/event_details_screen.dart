import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../providers/providers.dart';
import '../../routes/app_routes.dart';
import '../common/widgets.dart';

class EventDetailsScreen extends ConsumerWidget {
  final String eventId;
  const EventDetailsScreen({super.key, required this.eventId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final event = ref.watch(eventDetailProvider(eventId));
    return Scaffold(
      appBar: AppBar(title: const Text('Event details')),
      body: event.when(
        loading: () => const LoadingView(),
        error: (e, _) => ErrorView(
          message: errorText(e),
          onRetry: () => ref.invalidate(eventDetailProvider(eventId)),
        ),
        data: (e) => RefreshIndicator(
          onRefresh: () => ref.refresh(eventDetailProvider(eventId).future),
          child: _Details(event: e),
        ),
      ),
      bottomNavigationBar: event.maybeWhen(
        data: (e) => SafeArea(
          minimum: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: _CheckInAction(event: e),
        ),
        orElse: () => null,
      ),
    );
  }
}

class _CheckInAction extends StatelessWidget {
  final EventItem event;
  const _CheckInAction({required this.event});

  @override
  Widget build(BuildContext context) {
    if (event.attended) {
      return _Banner(
        icon: Icons.verified,
        color: AppColors.ok,
        background: AppColors.okTint,
        text:
            'Attendance recorded on ${fmtDateTime(event.myAttendance!.checkInTime)}.',
      );
    }
    if (event.myAttendance?.status == 'REVOKED') {
      return const _Banner(
        icon: Icons.block,
        color: AppColors.bad,
        background: AppColors.badTint,
        text: 'Your attendance was revoked by the organizer.',
      );
    }
    if (!event.acceptingAttendance) {
      final now = DateTime.now();
      final text = now.isBefore(event.attendanceStart)
          ? 'Check-in opens ${fmtDateTime(event.attendanceStart)}.'
          : 'This event is not accepting attendance.';
      return _Banner(
        icon: Icons.schedule,
        color: AppColors.inkSoft,
        background: AppColors.paper,
        text: text,
      );
    }
    return FilledButton.icon(
      key: const Key('scan-button'),
      onPressed: () =>
          Navigator.of(context).pushNamed(AppRoutes.scanner, arguments: event),
      icon: const Icon(Icons.qr_code_scanner),
      label: const Text('Scan QR to check in'),
    );
  }
}

class _Banner extends StatelessWidget {
  final IconData icon;
  final Color color;
  final Color background;
  final String text;
  const _Banner({
    required this.icon,
    required this.color,
    required this.background,
    required this.text,
  });
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: background,
      borderRadius: BorderRadius.circular(10),
    ),
    child: Row(
      children: [
        Icon(icon, color: color),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            text,
            style: TextStyle(color: color, fontWeight: FontWeight.w500),
          ),
        ),
      ],
    ),
  );
}

class _Details extends ConsumerWidget {
  final EventItem event;
  const _Details({required this.event});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final geofence = ref.watch(geofenceProvider(event.id));
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(
                event.title,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                ),
              ),
            ),
            StatusChip.event(event),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          '${event.category}, organized by ${event.organizerName}',
          style: const TextStyle(color: AppColors.muted),
        ),
        const SizedBox(height: 18),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                _Row(label: 'Date', value: fmtDate(event.startTime)),
                _Row(
                  label: 'Time',
                  value:
                      '${fmtTime(event.startTime)} – ${fmtTime(event.endTime)}',
                ),
                _Row(
                  label: 'Check-in window',
                  value:
                      '${fmtDateTime(event.attendanceStart)} – ${fmtTime(event.attendanceEnd)}',
                ),
                _Row(
                  label: 'Venue',
                  value: '${event.venueName}\n${event.venueAddress}',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        const Text(
          'Venue boundary',
          style: TextStyle(
            fontWeight: FontWeight.w600,
            color: AppColors.inkSoft,
          ),
        ),
        const SizedBox(height: 8),
        geofence.when(
          loading: () => const SizedBox(
            height: 120,
            child: LoadingView(label: 'Loading map…'),
          ),
          error: (e, _) => Text(
            errorText(e),
            style: const TextStyle(color: AppColors.muted),
          ),
          data: (g) => g == null
              ? const Text(
                  'No boundary configured yet.',
                  style: TextStyle(color: AppColors.muted),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    VenueMap(geofence: g),
                    const SizedBox(height: 6),
                    Text(
                      'You must be inside the outlined area, with GPS accuracy of ${g.gpsAccuracyLimit} m or better.',
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
        ),
        const SizedBox(height: 16),
        const Text(
          'About this event',
          style: TextStyle(
            fontWeight: FontWeight.w600,
            color: AppColors.inkSoft,
          ),
        ),
        const SizedBox(height: 6),
        Text(event.description),
        const SizedBox(height: 24),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  final String label;
  final String value;
  const _Row({required this.label, required this.value});
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 120,
          child: Text(label, style: const TextStyle(color: AppColors.muted)),
        ),
        Expanded(
          child: Text(value, style: const TextStyle(color: AppColors.ink)),
        ),
      ],
    ),
  );
}
