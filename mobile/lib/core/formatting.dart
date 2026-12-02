import 'package:intl/intl.dart';

/// All times are shown in Asia/Manila (UTC+08:00, no daylight saving time),
/// independent of the phone's own time zone.
DateTime toManila(DateTime utc) => utc.toUtc().add(const Duration(hours: 8));

String fmtDateTime(DateTime? d) =>
    d == null ? '—' : DateFormat('MMM d, y, h:mm a').format(toManila(d));
String fmtDate(DateTime? d) =>
    d == null ? '—' : DateFormat('EEE, MMM d, y').format(toManila(d));
String fmtTime(DateTime? d) =>
    d == null ? '—' : DateFormat('h:mm a').format(toManila(d));
