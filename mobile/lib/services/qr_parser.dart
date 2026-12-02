/// GeoAttend QR payload: `GEOATTEND:1:<event UUID>:<43-character base64url token>`.
/// Parsing only checks the format; validity, expiry and the event are verified by the server.
class QrPayload {
  final String raw;
  final String eventId;
  const QrPayload(this.raw, this.eventId);
}

final RegExp _pattern = RegExp(
  r'^GEOATTEND:1:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([A-Za-z0-9_-]{43})$',
  caseSensitive: false,
);

QrPayload? parseQrPayload(String? raw) {
  if (raw == null) return null;
  final value = raw.trim();
  if (value.length > 200) return null;
  final m = _pattern.firstMatch(value);
  if (m == null) return null;
  return QrPayload(value, m.group(1)!.toLowerCase());
}
