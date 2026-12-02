import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme.dart';
import '../../models/models.dart';
import '../../providers/providers.dart';
import '../../routes/app_routes.dart';
import '../../services/api_client.dart';
import '../../services/location_service.dart';
import '../../services/repositories.dart';
import '../result/result_screen.dart';

class VerificationArgs {
  final EventItem event;
  final String qrData;
  const VerificationArgs({required this.event, required this.qrData});
}

enum VerifyStep { services, permission, gps, server }

/// Obtains one GPS reading (only now, because the attendee started a check-in) and sends the
/// measurements with the QR data to the server, which makes the attendance decision.
class VerificationScreen extends ConsumerStatefulWidget {
  final EventItem event;
  final String qrData;
  const VerificationScreen({
    super.key,
    required this.event,
    required this.qrData,
  });

  @override
  ConsumerState<VerificationScreen> createState() => _VerificationScreenState();
}

class _VerificationScreenState extends ConsumerState<VerificationScreen> {
  VerifyStep _step = VerifyStep.services;
  LocationFailure? _failure;
  LocationReading? _reading;
  bool _running = false;
  bool _submitted = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _run());
  }

  Future<void> _run() async {
    if (_running || _submitted) return;
    setState(() {
      _running = true;
      _failure = null;
      _step = VerifyStep.services;
    });
    final location = ref.read(locationServiceProvider);
    try {
      if (!await location.isServiceEnabled()) {
        throw const LocationException(LocationFailure.servicesDisabled);
      }
      setState(() => _step = VerifyStep.permission);
      var permission = await location.checkPermission();
      if (permission == LocationPermissionState.denied) {
        permission = await location.requestPermission();
      }
      if (permission == LocationPermissionState.denied) {
        throw const LocationException(LocationFailure.permissionDenied);
      }
      if (permission == LocationPermissionState.deniedForever) {
        throw const LocationException(LocationFailure.permissionDeniedForever);
      }
      setState(() => _step = VerifyStep.gps);
      final reading = await location.getCurrentReading();
      if (!mounted) return;
      setState(() {
        _reading = reading;
        _step = VerifyStep.server;
      });
      await _submit(reading);
    } on LocationException catch (e) {
      if (mounted) setState(() => _failure = e.failure);
    } finally {
      if (mounted) setState(() => _running = false);
    }
  }

  Future<void> _submit(LocationReading r) async {
    if (_submitted) return; // prevents repeated accidental submissions
    _submitted = true;
    ResultArgs result;
    try {
      final success = await ref
          .read(attendanceRepositoryProvider)
          .checkIn(
            CheckInRequest(
              eventId: widget.event.id,
              qrData: widget.qrData,
              latitude: r.latitude,
              longitude: r.longitude,
              accuracy: r.accuracy,
              locationTimestamp: r.timestamp,
              isMocked: r.isMocked,
            ),
          );
      result = ResultArgs.success(event: widget.event, success: success);
    } on ApiException catch (e) {
      result = ResultArgs.rejected(
        event: widget.event,
        qrData: widget.qrData,
        code: e.code,
        message: e.message,
      );
    }
    ref.invalidate(eventsProvider);
    ref.invalidate(historyProvider);
    if (mounted) {
      Navigator.of(context)
          .pushReplacementNamed(AppRoutes.result, arguments: result);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_submitted,
    child: Scaffold(
      appBar: AppBar(title: const Text('Verifying attendance')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            widget.event.title,
            style: const TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'Your location is read once, now, to confirm you are inside the venue. It is not tracked afterwards.',
            style: TextStyle(color: AppColors.muted),
          ),
          const SizedBox(height: 20),
          _StepTile(
            label: 'Location services on',
            state: _stateFor(VerifyStep.services),
          ),
          _StepTile(
            label: 'Location permission',
            state: _stateFor(VerifyStep.permission),
          ),
          _StepTile(
            label: 'Getting GPS location',
            detail: _reading == null
                ? null
                : 'Accuracy ±${_reading!.accuracy.toStringAsFixed(0)} m',
            state: _stateFor(VerifyStep.gps),
          ),
          _StepTile(
            label: 'Checking with the server',
            state: _stateFor(VerifyStep.server),
          ),
          if (_failure != null) ...[
            const SizedBox(height: 20),
            _FailureCard(
              failure: _failure!,
              onRetry: _run,
              onOpenSettings: () =>
                  ref.read(locationServiceProvider).openAppSettings(),
              onOpenLocation: () =>
                  ref.read(locationServiceProvider).openLocationSettings(),
            ),
          ],
        ],
      ),
    ),
  );

  _TileState _stateFor(VerifyStep step) {
    if (step.index < _step.index) return _TileState.done;
    if (step.index > _step.index) return _TileState.pending;
    if (_failure != null) return _TileState.failed;
    return _TileState.active;
  }
}

enum _TileState { pending, active, done, failed }

class _StepTile extends StatelessWidget {
  final String label;
  final String? detail;
  final _TileState state;
  const _StepTile({required this.label, required this.state, this.detail});

  @override
  Widget build(BuildContext context) {
    final Widget icon = switch (state) {
      _TileState.pending => const Icon(
        Icons.radio_button_unchecked,
        color: AppColors.rule,
      ),
      _TileState.active => const SizedBox(
        width: 22,
        height: 22,
        child: CircularProgressIndicator(strokeWidth: 2.5),
      ),
      _TileState.done => const Icon(Icons.check_circle, color: AppColors.ok),
      _TileState.failed => const Icon(Icons.error, color: AppColors.bad),
    };
    return Semantics(
      label: '$label: ${state.name}',
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            SizedBox(width: 28, child: Center(child: icon)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 16,
                      color: state == _TileState.pending
                          ? AppColors.muted
                          : AppColors.ink,
                    ),
                  ),
                  if (detail != null)
                    Text(
                      detail!,
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 13,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FailureCard extends StatelessWidget {
  final LocationFailure failure;
  final VoidCallback onRetry;
  final VoidCallback onOpenSettings;
  final VoidCallback onOpenLocation;
  const _FailureCard({
    required this.failure,
    required this.onRetry,
    required this.onOpenSettings,
    required this.onOpenLocation,
  });

  @override
  Widget build(BuildContext context) => Container(
    key: Key('location-failure-${failure.name}'),
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: AppColors.badTint,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          LocationException(failure).message,
          style: const TextStyle(color: AppColors.bad, fontSize: 15),
        ),
        const SizedBox(height: 14),
        if (failure == LocationFailure.servicesDisabled)
          OutlinedButton(
            onPressed: onOpenLocation,
            child: const Text('Turn on location'),
          ),
        if (failure == LocationFailure.permissionDeniedForever)
          OutlinedButton(
            onPressed: onOpenSettings,
            child: const Text('Open app settings'),
          ),
        const SizedBox(height: 8),
        FilledButton(
          key: const Key('retry-location'),
          onPressed: onRetry,
          child: const Text('Retry location'),
        ),
      ],
    ),
  );
}
