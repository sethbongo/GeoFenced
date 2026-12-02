import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/formatting.dart';
import '../../core/theme.dart';
import '../../models/models.dart';
import '../../providers/providers.dart';
import '../../routes/app_routes.dart';
import '../common/widgets.dart';
import '../history/history_screen.dart';
import '../profile/profile_screen.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});
  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    const titles = ['Events', 'My attendance', 'Profile'];
    return Scaffold(
      appBar: AppBar(
        title: Text(titles[_tab]),
        actions: [
          IconButton(
            tooltip: 'Settings',
            icon: const Icon(Icons.settings_outlined),
            onPressed: () =>
                Navigator.of(context).pushNamed(AppRoutes.settings),
          ),
        ],
      ),
      body: IndexedStack(
        index: _tab,
        children: const [EventsTab(), HistoryScreen(), ProfileScreen()],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) {
          setState(() => _tab = i);
          if (i == 0) ref.invalidate(eventsProvider);
          if (i == 1) ref.invalidate(historyProvider);
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.event_outlined),
            selectedIcon: Icon(Icons.event),
            label: 'Events',
          ),
          NavigationDestination(
            icon: Icon(Icons.fact_check_outlined),
            selectedIcon: Icon(Icons.fact_check),
            label: 'History',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profile',
          ),
        ],
      ),
    );
  }
}

class EventsTab extends ConsumerWidget {
  const EventsTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final events = ref.watch(eventsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(eventsProvider.future),
      child: events.when(
        loading: () => const LoadingView(label: 'Loading events…'),
        error: (e, _) => ListView(
          children: [
            const SizedBox(height: 80),
            ErrorView(
              message: errorText(e),
              onRetry: () => ref.invalidate(eventsProvider),
            ),
          ],
        ),
        data: (list) {
          if (list.isEmpty) {
            return ListView(
              children: const [
                SizedBox(height: 80),
                EmptyView(
                  icon: Icons.event_busy_outlined,
                  title: 'No events right now',
                  message: 'Published events you can attend will appear here. Pull down to refresh.',
                ),
              ],
            );
          }
          final open = list.where((e) => e.acceptingAttendance).toList();
          final others = list.where((e) => !e.acceptingAttendance).toList();
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (open.isNotEmpty) ...[
                const _SectionTitle('Check-in open now'),
                for (final e in open) _EventCard(event: e),
                const SizedBox(height: 12),
              ],
              if (others.isNotEmpty) ...[
                const _SectionTitle('Upcoming'),
                for (final e in others) _EventCard(event: e),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String text;
  const _SectionTitle(this.text);
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(2, 4, 0, 10),
    child: Text(
      text,
      style: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: AppColors.inkSoft,
      ),
    ),
  );
}

class _EventCard extends StatelessWidget {
  final EventItem event;
  const _EventCard({required this.event});

  @override
  Widget build(BuildContext context) {
    final canCheckIn = event.acceptingAttendance && !event.attended;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () =>
              Navigator.of(context)
                  .pushNamed(AppRoutes.eventDetails, arguments: event.id),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        event.title,
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                          color: AppColors.ink,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    StatusChip.event(event),
                  ],
                ),
                const SizedBox(height: 8),
                _Meta(
                  icon: Icons.schedule,
                  text:
                      '${fmtDate(event.startTime)}, ${fmtTime(event.startTime)}–${fmtTime(event.endTime)}',
                ),
                const SizedBox(height: 4),
                _Meta(icon: Icons.place_outlined, text: event.venueName),
                if (canCheckIn) ...[
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: () =>
                        Navigator.of(context)
                            .pushNamed(AppRoutes.scanner, arguments: event),
                    icon: const Icon(Icons.qr_code_scanner),
                    label: const Text('Scan QR to check in'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Meta extends StatelessWidget {
  final IconData icon;
  final String text;
  const _Meta({required this.icon, required this.text});
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Icon(icon, size: 16, color: AppColors.muted),
      const SizedBox(width: 6),
      Expanded(
        child: Text(text, style: const TextStyle(color: AppColors.muted)),
      ),
    ],
  );
}
