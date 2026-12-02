import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../core/theme.dart';
import '../../models/models.dart';
import '../../providers/providers.dart';
import '../../routes/app_routes.dart';
import '../../services/camera_permission_service.dart';
import '../../services/qr_parser.dart';
import '../verification/verification_screen.dart';

typedef ScannerBuilder = Widget Function(
  BuildContext context,
  void Function(String raw) onCode,
);

/// Camera-based QR scanning. Scanning only reads the code — attendance is NOT marked here.
class ScannerScreen extends ConsumerStatefulWidget {
  final EventItem event;

  /// Replaceable in tests so no real camera is needed.
  final ScannerBuilder? scannerBuilder;
  const ScannerScreen({super.key, required this.event, this.scannerBuilder});

  @override
  ConsumerState<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends ConsumerState<ScannerScreen>
    with WidgetsBindingObserver {
  CameraPermissionState? _permission;
  bool _handled = false;
  String? _message;
  DateTime _lastMessage = DateTime.fromMillisecondsSinceEpoch(0);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkPermission(request: true);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Returning from system settings: re-check the permission.
    if (state == AppLifecycleState.resumed &&
        _permission != CameraPermissionState.granted) {
      _checkPermission(request: false);
    }
  }

  Future<void> _checkPermission({required bool request}) async {
    final service = ref.read(cameraPermissionServiceProvider);
    var status = await service.status();
    if (status == CameraPermissionState.denied && request) {
      status = await service.request();
    }
    if (mounted) setState(() => _permission = status);
  }

  void _onCode(String raw) {
    if (_handled) return;
    final payload = parseQrPayload(raw);
    if (payload == null) {
      final now = DateTime.now();
      if (now.difference(_lastMessage) > const Duration(seconds: 2)) {
        _lastMessage = now;
        setState(
          () => _message = 'This is not a GeoAttend attendance QR code. Scan the code shown by the organizer.',
        );
      }
      return;
    }
    _handled = true;
    Navigator.of(context).pushReplacementNamed(
      AppRoutes.verification,
      arguments: VerificationArgs(event: widget.event, qrData: payload.raw),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Scan attendance QR')),
    body: switch (_permission) {
      null => const Center(child: CircularProgressIndicator()),
      CameraPermissionState.granted => _scanner(context),
      CameraPermissionState.denied => _PermissionMessage(
        key: const Key('camera-denied'),
        title: 'Camera access is needed',
        message: 'GeoAttend uses the camera only to read the event QR code. Allow camera access to continue.',
        actionLabel: 'Allow camera',
        onAction: () => _checkPermission(request: true),
      ),
      CameraPermissionState.permanentlyDenied => _PermissionMessage(
        key: const Key('camera-permanently-denied'),
        title: 'Camera access is turned off',
        message: 'Camera permission was permanently denied. Open the app settings, allow Camera, then come back.',
        actionLabel: 'Open app settings',
        onAction: () =>
            ref.read(cameraPermissionServiceProvider).openSettings(),
      ),
    },
  );

  Widget _scanner(BuildContext context) {
    final camera =
        widget.scannerBuilder?.call(context, _onCode) ??
        MobileScanner(
          onDetect: (capture) {
            for (final code in capture.barcodes) {
              final raw = code.rawValue;
              if (raw != null) {
                _onCode(raw);
                break;
              }
            }
          },
          errorBuilder: (context, error) => _PermissionMessage(
            title: 'Camera unavailable',
            message: error.errorCode == MobileScannerErrorCode.permissionDenied
                ? 'Camera permission is denied. Allow it in the app settings.'
                : 'The camera could not be started. Close other camera apps and try again.',
            actionLabel: 'Open app settings',
            onAction: () =>
                ref.read(cameraPermissionServiceProvider).openSettings(),
          ),
        );
    return Stack(
      fit: StackFit.expand,
      children: [
        camera,
        Center(
          child: Container(
            width: 250,
            height: 250,
            decoration: BoxDecoration(
              border: Border.all(color: Colors.white, width: 3),
              borderRadius: BorderRadius.circular(16),
            ),
          ),
        ),
        Positioned(
          left: 16,
          right: 16,
          bottom: 24,
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppColors.ink.withValues(alpha: 0.88),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  widget.event.title,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  _message ?? 'Point the camera at the QR code on the organizer’s screen.',
                  key: const Key('scanner-message'),
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: _message != null
                        ? const Color(0xFFFFC9C4)
                        : Colors.white70,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _PermissionMessage extends StatelessWidget {
  final String title;
  final String message;
  final String actionLabel;
  final VoidCallback onAction;
  const _PermissionMessage({
    super.key,
    required this.title,
    required this.message,
    required this.actionLabel,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            Icons.no_photography_outlined,
            size: 48,
            color: AppColors.muted,
          ),
          const SizedBox(height: 14),
          Text(
            title,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(color: AppColors.muted),
          ),
          const SizedBox(height: 20),
          FilledButton(onPressed: onAction, child: Text(actionLabel)),
        ],
      ),
    ),
  );
}
