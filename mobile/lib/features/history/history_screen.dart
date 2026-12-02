import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../providers/providers.dart';
import '../common/widgets.dart';

class HistoryScreen extends ConsumerWidget {
  const HistoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final history = ref.watch(historyProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(historyProvider.future),
      child: history.when(
        loading: () => const LoadingView(label: 'Loading your attendance…'),
        error: (e, _) => ListView(
          children: [
            const SizedBox(height: 80),
            ErrorView(
              message: errorText(e),
              onRetry: () => ref.invalidate(historyProvider),
            ),
          ],
        ),
        data: (records) => records.isEmpty
            ? ListView(
                children: const [
                  SizedBox(height: 80),
                  EmptyView(
                    icon: Icons.fact_check_outlined,
                    title: 'No attendance yet',
                    message: 'Events you check in to will be listed here.',
                  ),
                ],
              )
            : ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: records.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (context, i) => _RecordTile(record: records[i]),
              ),
      ),
    );
  }
}

class _RecordTile extends StatelessWidget {
  final AttendanceRecord record;
  const _RecordTile({required this.record});

  @override
  Widget build(BuildContext context) {
    final present = record.status == 'PRESENT';
    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        leading: Icon(
          present ? Icons.verified : Icons.block,
          color: present ? AppColors.ok : AppColors.bad,
        ),
        title: Text(
          record.eventTitle,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Text(
          '${fmtDateTime(record.checkInTime)}\n${record.venueName}',
        ),
        isThreeLine: true,
        trailing: const Icon(Icons.chevron_right),
        onTap: () => showModalBottomSheet<void>(
          context: context,
          showDragHandle: true,
          isScrollControlled: true,
          builder: (_) => _RecordDetails(record: record),
        ),
      ),
    );
  }
}

class _RecordDetails extends StatelessWidget {
  final AttendanceRecord record;
  const _RecordDetails({required this.record});

  @override
  Widget build(BuildContext context) {
    Widget row(String l, String v) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 130,
            child: Text(l, style: const TextStyle(color: AppColors.muted)),
          ),
          Expanded(child: Text(v)),
        ],
      ),
    );
    return SafeArea(
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                record.eventTitle,
                style: const TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 10),
              row('Attendance date', record.attendanceDate),
              row('Checked in', fmtDateTime(record.checkInTime)),
              row('Venue', record.venueName),
              row(
                'Verification',
                record.verificationMethod == 'GPS_VERIFIED'
                    ? 'GPS verified'
                    : 'Manual override by organizer',
              ),
              row('Location check', switch (record.geofenceResult) {
                'INSIDE' => 'Inside the venue',
                'OUTSIDE' => 'Outside the venue',
                _ => 'Not checked',
              }),
              if (record.gpsAccuracy != null)
                row(
                  'GPS accuracy',
                  '±${record.gpsAccuracy!.toStringAsFixed(0)} m',
                ),
              row('Status', record.status == 'PRESENT' ? 'Present' : 'Revoked'),
              if (record.overrideReason != null)
                row('Organizer note', record.overrideReason!),
              row('Reference', record.id),
            ],
          ),
        ),
      ),
    );
  }
}
