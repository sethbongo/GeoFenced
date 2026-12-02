import 'package:permission_handler/permission_handler.dart' as ph;

enum CameraPermissionState { granted, denied, permanentlyDenied }

abstract class CameraPermissionService {
  Future<CameraPermissionState> status();
  Future<CameraPermissionState> request();
  Future<void> openSettings();
}

class PermissionHandlerCameraService implements CameraPermissionService {
  CameraPermissionState _map(ph.PermissionStatus s) {
    if (s.isGranted || s.isLimited) return CameraPermissionState.granted;
    if (s.isPermanentlyDenied || s.isRestricted) {
      return CameraPermissionState.permanentlyDenied;
    }
    return CameraPermissionState.denied;
  }

  @override
  Future<CameraPermissionState> status() async =>
      _map(await ph.Permission.camera.status);
  @override
  Future<CameraPermissionState> request() async =>
      _map(await ph.Permission.camera.request());
  @override
  Future<void> openSettings() async => ph.openAppSettings();
}
