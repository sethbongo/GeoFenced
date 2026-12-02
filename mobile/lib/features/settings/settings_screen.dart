import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config.dart';
import '../../core/privacy.dart';
import '../../core/theme.dart';
import '../../providers/providers.dart';
import '../../services/camera_permission_service.dart';
import '../../services/location_service.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});
  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen>
    with WidgetsBindingObserver {
  CameraPermissionState? _camera;
  LocationPermissionState? _location;
  bool? _gpsOn;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  Future<void> _refresh() async {
    final cam = await ref.read(cameraPermissionServiceProvider).status();
    final loc = ref.read(locationServiceProvider);
    final perm = await loc.checkPermission();
    final on = await loc.isServiceEnabled();
    if (mounted) {
      setState(() {
        _camera = cam;
        _location = perm;
        _gpsOn = on;
      });
    }
  }

  Future<void> _editServer() async {
    final controller = TextEditingController(
      text: ref.read(apiBaseUrlProvider),
    );
    final result = await showDialog<String>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Server address'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'The GeoAttend API address, ending in /api/v1. Changing it signs you out.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(
                hintText: 'https://attend.example.edu/api/v1',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, ''),
            child: const Text('Use default'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, controller.text),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (result == null) return;
    final value = result.trim();
    if (value.isNotEmpty && !RegExp(r'^https?://').hasMatch(value)) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Enter an address starting with http:// or https://'),
          ),
        );
      }
      return;
    }
    final auth = ref.read(authControllerProvider);
    if (auth.status == AuthStatus.authenticated) {
      await ref.read(authControllerProvider.notifier).logout();
    }
    await ref.read(apiBaseUrlProvider.notifier).set(value);
  }

  String _camLabel(CameraPermissionState? s) => switch (s) {
    CameraPermissionState.granted => 'Allowed',
    CameraPermissionState.denied => 'Not allowed yet',
    CameraPermissionState.permanentlyDenied => 'Blocked — open settings',
    null => 'Checking…',
  };

  String _locLabel(LocationPermissionState? s) => switch (s) {
    LocationPermissionState.granted => 'Allowed while using the app',
    LocationPermissionState.denied => 'Not allowed yet',
    LocationPermissionState.deniedForever => 'Blocked — open settings',
    null => 'Checking…',
  };

  @override
  Widget build(BuildContext context) {
    final server = ref.watch(apiBaseUrlProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(
        padding: const EdgeInsets.symmetric(vertical: 8),
        children: [
          const _Header('Permissions'),
          ListTile(
            leading: const Icon(Icons.photo_camera_outlined),
            title: const Text('Camera'),
            subtitle: Text(
              '${_camLabel(_camera)}. Used only to scan event QR codes.',
            ),
            trailing: TextButton(
              onPressed: () =>
                  ref.read(cameraPermissionServiceProvider).openSettings(),
              child: const Text('Manage'),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.my_location),
            title: const Text('Location'),
            subtitle: Text(
              '${_locLabel(_location)}. Read once per check-in, never in the background.',
            ),
            trailing: TextButton(
              onPressed: () =>
                  ref.read(locationServiceProvider).openAppSettings(),
              child: const Text('Manage'),
            ),
          ),
          ListTile(
            leading: Icon(
              Icons.gps_fixed,
              color: _gpsOn == false ? AppColors.bad : null,
            ),
            title: const Text('Location services (GPS)'),
            subtitle: Text(
              _gpsOn == null
                  ? 'Checking…'
                  : (_gpsOn! ? 'On' : 'Off — turn on to check in'),
            ),
            trailing: TextButton(
              onPressed: () =>
                  ref.read(locationServiceProvider).openLocationSettings(),
              child: const Text('Open'),
            ),
          ),
          const Divider(),
          const _Header('Connection'),
          ListTile(
            leading: const Icon(Icons.dns_outlined),
            title: const Text('Server address'),
            subtitle: Text(server),
            trailing: const Icon(Icons.edit_outlined),
            onTap: _editServer,
          ),
          const Divider(),
          const _Header('Privacy and about'),
          ListTile(
            leading: const Icon(Icons.privacy_tip_outlined),
            title: const Text('Privacy notice'),
            subtitle: const Text('How GeoAttend uses your location (RA 10173)'),
            onTap: () => showDialog<void>(
              context: context,
              builder: (c) => AlertDialog(
                title: const Text('Privacy notice'),
                content: const SingleChildScrollView(
                  child: Text(privacyNotice),
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(c),
                    child: const Text('Close'),
                  ),
                ],
              ),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.info_outline),
            title: const Text('About GeoAttend'),
            subtitle: const Text(
              'Version ${AppConfig.appVersion}. Map data © OpenStreetMap contributors.',
            ),
            onTap: () => showLicensePage(
              context: context,
              applicationName: 'GeoAttend',
              applicationVersion: AppConfig.appVersion,
            ),
          ),
        ],
      ),
    );
  }
}

class _Header extends StatelessWidget {
  final String text;
  const _Header(this.text);
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
    child: Text(
      text,
      style: const TextStyle(
        fontWeight: FontWeight.w600,
        color: AppColors.campus,
      ),
    ),
  );
}
