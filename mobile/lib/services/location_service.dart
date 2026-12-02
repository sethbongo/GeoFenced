import 'dart:async';

import 'package:geolocator/geolocator.dart';

import '../core/config.dart';

enum LocationPermissionState { granted, denied, deniedForever }

enum LocationFailure {
  servicesDisabled,
  permissionDenied,
  permissionDeniedForever,
  timeout,
  unavailable,
}

class LocationException implements Exception {
  final LocationFailure failure;
  const LocationException(this.failure);

  String get message => switch (failure) {
    LocationFailure.servicesDisabled =>
      'Location services are turned off. Turn on Location (GPS) to check in.',
    LocationFailure.permissionDenied => 'Location permission is denied. GeoAttend needs your location to confirm you are at the venue.',
    LocationFailure.permissionDeniedForever => 'Location permission is permanently denied. Open the app settings and allow location access.',
    LocationFailure.timeout => 'GPS location is unavailable right now. Move to an open area and try again.',
    LocationFailure.unavailable =>
      'GPS location is unavailable on this device. Try again.',
  };
}

/// One location measurement. Latitude and longitude are kept as named fields to avoid order mix-ups.
class LocationReading {
  final double latitude;
  final double longitude;
  final double accuracy;
  final DateTime timestamp;
  final bool isMocked;
  const LocationReading({
    required this.latitude,
    required this.longitude,
    required this.accuracy,
    required this.timestamp,
    required this.isMocked,
  });
}

abstract class LocationService {
  Future<bool> isServiceEnabled();
  Future<LocationPermissionState> checkPermission();
  Future<LocationPermissionState> requestPermission();

  /// One-shot reading, taken only when the attendee starts a check-in (no background tracking).
  Future<LocationReading> getCurrentReading();
  Future<void> openAppSettings();
  Future<void> openLocationSettings();
}

class GeolocatorLocationService implements LocationService {
  LocationPermissionState _map(LocationPermission p) => switch (p) {
    LocationPermission.always ||
    LocationPermission.whileInUse => LocationPermissionState.granted,
    LocationPermission.deniedForever => LocationPermissionState.deniedForever,
    _ => LocationPermissionState.denied,
  };

  @override
  Future<bool> isServiceEnabled() => Geolocator.isLocationServiceEnabled();
  @override
  Future<LocationPermissionState> checkPermission() async =>
      _map(await Geolocator.checkPermission());
  @override
  Future<LocationPermissionState> requestPermission() async =>
      _map(await Geolocator.requestPermission());

  @override
  Future<LocationReading> getCurrentReading() async {
    try {
      final p = await Geolocator.getCurrentPosition(
        locationSettings: AndroidSettings(
          accuracy: LocationAccuracy.best,
          timeLimit: AppConfig.locationTimeout,
        ),
      );
      return LocationReading(
        latitude: p.latitude,
        longitude: p.longitude,
        accuracy: p.accuracy,
        timestamp: p.timestamp,
        isMocked: p.isMocked,
      );
    } on LocationServiceDisabledException {
      throw const LocationException(LocationFailure.servicesDisabled);
    } on PermissionDeniedException {
      throw const LocationException(LocationFailure.permissionDenied);
    } on TimeoutException {
      throw const LocationException(LocationFailure.timeout);
    } on Exception {
      throw const LocationException(LocationFailure.unavailable);
    }
  }

  @override
  Future<void> openAppSettings() async => Geolocator.openAppSettings();
  @override
  Future<void> openLocationSettings() async =>
      Geolocator.openLocationSettings();
}
