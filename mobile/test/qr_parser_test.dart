import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/services/qr_parser.dart';

import 'helpers/fakes.dart';

void main() {
  group('parseQrPayload', () {
    test('accepts a valid GeoAttend payload and extracts the event id', () {
      final p = parseQrPayload(validQr);
      expect(p, isNotNull);
      expect(p!.eventId, '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69');
      expect(p.raw, validQr);
    });

    test('trims whitespace and lower-cases the event id', () {
      final p = parseQrPayload(
        '  ${validQr.replaceFirst('3f0c9a52', '3F0C9A52')}\n',
      );
      expect(p?.eventId, '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69');
    });

    for (final bad in <String?>[
      null,
      '',
      'https://example.com',
      'GEOATTEND:2:3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69:Q2xhdWRlIGlzIG5vdCBhIHJlYWwgdG9rZW4gaGVyZQx',
      'GEOATTEND:1:not-a-uuid:Q2xhdWRlIGlzIG5vdCBhIHJlYWwgdG9rZW4gaGVyZQx',
      'GEOATTEND:1:3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69:short',
      'GEOATTEND:1:3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69:Q2xhdWRlIGlzIG5vdCBhIHJlYWwgdG9rZW4gaGVyZQx+extra',
      'x' * 300,
    ]) {
      test(
        'rejects "${bad == null ? 'null' : (bad.length > 40 ? '${bad.substring(0, 40)}…' : bad)}"',
        () {
          expect(parseQrPayload(bad), isNull);
        },
      );
    }
  });
}
