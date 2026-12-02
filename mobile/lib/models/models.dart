DateTime? _date(dynamic v) => v == null ? null : DateTime.parse(v as String);

class User {
  final String id;
  final String fullName;
  final String email;
  final String? studentNumber;
  final String role;

  const User({
    required this.id,
    required this.fullName,
    required this.email,
    this.studentNumber,
    required this.role,
  });

  factory User.fromJson(Map<String, dynamic> j) => User(
    id: j['id'] as String,
    fullName: j['fullName'] as String,
    email: j['email'] as String,
    studentNumber: j['studentNumber'] as String?,
    role: j['role'] as String,
  );
}

class MyAttendance {
  final String id;
  final String status;
  final DateTime checkInTime;
  const MyAttendance({
    required this.id,
    required this.status,
    required this.checkInTime,
  });

  factory MyAttendance.fromJson(Map<String, dynamic> j) => MyAttendance(
    id: j['id'] as String,
    status: j['status'] as String,
    checkInTime: DateTime.parse(j['checkInTime'] as String),
  );
}

class EventItem {
  final String id;
  final String title;
  final String description;
  final String category;
  final DateTime startTime;
  final DateTime endTime;
  final DateTime attendanceStart;
  final DateTime attendanceEnd;
  final String venueName;
  final String venueAddress;
  final String status;
  final bool acceptingAttendance;
  final bool hasGeofence;
  final String organizerName;
  final MyAttendance? myAttendance;

  const EventItem({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.startTime,
    required this.endTime,
    required this.attendanceStart,
    required this.attendanceEnd,
    required this.venueName,
    required this.venueAddress,
    required this.status,
    required this.acceptingAttendance,
    required this.hasGeofence,
    required this.organizerName,
    this.myAttendance,
  });

  bool get attended =>
      myAttendance != null && myAttendance!.status == 'PRESENT';

  factory EventItem.fromJson(Map<String, dynamic> j) => EventItem(
    id: j['id'] as String,
    title: j['title'] as String,
    description: (j['description'] as String?) ?? '',
    category: (j['category'] as String?) ?? '',
    startTime: DateTime.parse(j['startTime'] as String),
    endTime: DateTime.parse(j['endTime'] as String),
    attendanceStart: DateTime.parse(j['attendanceStart'] as String),
    attendanceEnd: DateTime.parse(j['attendanceEnd'] as String),
    venueName: j['venueName'] as String,
    venueAddress: (j['venueAddress'] as String?) ?? '',
    status: j['status'] as String,
    acceptingAttendance: (j['acceptingAttendance'] as bool?) ?? false,
    hasGeofence: (j['hasGeofence'] as bool?) ?? false,
    organizerName:
        ((j['organizer'] as Map<String, dynamic>?)?['fullName'] as String?) ??
        '',
    myAttendance: j['myAttendance'] == null
        ? null
        : MyAttendance.fromJson(j['myAttendance'] as Map<String, dynamic>),
  );
}

/// Venue boundary. GeoJSON stores [longitude, latitude]; [points] are converted to (lat, lng) pairs.
class Geofence {
  final List<(double lat, double lng)> points;
  final int gpsAccuracyLimit;
  const Geofence({required this.points, required this.gpsAccuracyLimit});

  factory Geofence.fromJson(Map<String, dynamic> j) {
    final ring =
        ((j['boundary'] as Map<String, dynamic>)['coordinates'] as List).first
            as List;
    return Geofence(
      // GeoJSON position = [lng, lat]  ->  (lat, lng)
      points: ring.map((p) {
        final pos = p as List;
        return ((pos[1] as num).toDouble(), (pos[0] as num).toDouble());
      }).toList(),
      gpsAccuracyLimit: (j['gpsAccuracyLimit'] as num).toInt(),
    );
  }
}

class AttendanceRecord {
  final String id;
  final String eventId;
  final String eventTitle;
  final String venueName;
  final DateTime checkInTime;
  final String attendanceDate;
  final String verificationMethod;
  final String status;
  final String geofenceResult;
  final double? gpsAccuracy;
  final String? overrideReason;

  const AttendanceRecord({
    required this.id,
    required this.eventId,
    required this.eventTitle,
    required this.venueName,
    required this.checkInTime,
    required this.attendanceDate,
    required this.verificationMethod,
    required this.status,
    required this.geofenceResult,
    this.gpsAccuracy,
    this.overrideReason,
  });

  factory AttendanceRecord.fromJson(Map<String, dynamic> j) {
    final event = (j['event'] as Map<String, dynamic>?) ?? const {};
    return AttendanceRecord(
      id: j['id'] as String,
      eventId: j['eventId'] as String,
      eventTitle: (event['title'] as String?) ?? '',
      venueName: (event['venueName'] as String?) ?? '',
      checkInTime: _date(j['checkInTime'])!,
      attendanceDate: (j['attendanceDate'] as String?) ?? '',
      verificationMethod: j['verificationMethod'] as String,
      status: j['status'] as String,
      geofenceResult: j['geofenceResult'] as String,
      gpsAccuracy: (j['gpsAccuracy'] as num?)?.toDouble(),
      overrideReason: j['overrideReason'] as String?,
    );
  }
}

/// Backend confirmation of an accepted check-in (only created from a 201 response).
class CheckInSuccess {
  final String attendanceId;
  final String eventTitle;
  final String venueName;
  final String attendeeName;
  final DateTime checkInTime;
  final String verificationMethod;
  final String status;
  final double? gpsAccuracy;

  const CheckInSuccess({
    required this.attendanceId,
    required this.eventTitle,
    required this.venueName,
    required this.attendeeName,
    required this.checkInTime,
    required this.verificationMethod,
    required this.status,
    this.gpsAccuracy,
  });

  factory CheckInSuccess.fromJson(Map<String, dynamic> j) {
    final a = j['attendance'] as Map<String, dynamic>;
    return CheckInSuccess(
      attendanceId: a['id'] as String,
      eventTitle: a['eventTitle'] as String,
      venueName: (a['venueName'] as String?) ?? '',
      attendeeName: a['attendeeName'] as String,
      checkInTime: DateTime.parse(a['checkInTime'] as String),
      verificationMethod: a['verificationMethod'] as String,
      status: a['status'] as String,
      gpsAccuracy: (a['gpsAccuracy'] as num?)?.toDouble(),
    );
  }
}
