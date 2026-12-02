import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geoattend_mobile/services/api_client.dart';
import 'package:geoattend_mobile/services/repositories.dart';
import 'package:geoattend_mobile/services/token_storage.dart';

import 'helpers/fakes.dart';

/// Records requests and replies with scripted responses (no real network).
class ScriptedAdapter implements HttpClientAdapter {
  final List<RequestOptions> requests = [];
  final List<(int, Object?)> Function(RequestOptions) script;
  final Map<String, int> _calls = {};
  ScriptedAdapter(this.script);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final replies = script(options);
    final n = _calls.update(options.path, (v) => v + 1, ifAbsent: () => 0);
    final (status, body) = replies[n.clamp(0, replies.length - 1)];
    if (status == 0) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

ApiClient client(ScriptedAdapter adapter, {TokenStorage? storage}) {
  final dio = Dio(
    BaseOptions(
      baseUrl: 'http://api.test/api/v1',
      headers: {'X-Client-Type': 'mobile'},
    ),
  );
  dio.httpClientAdapter = adapter;
  return ApiClient(
    baseUrl: 'http://api.test/api/v1',
    storage: storage ?? InMemoryTokenStorage(),
    dio: dio,
  );
}

final request = CheckInRequest(
  eventId: '3f0c9a52-6a0e-4d8e-9a4b-2f1d3c4b5a69',
  qrData: validQr,
  latitude: 8.485,
  longitude: 124.657,
  accuracy: 8,
  locationTimestamp: DateTime.utc(2026, 12, 10, 1),
  isMocked: false,
);

void main() {
  test('check-in submits measurements with the bearer token and parses the confirmation', () async {
    final adapter = ScriptedAdapter(
      (o) => [
        (
          201,
          {
            'data': {
              'result': 'ACCEPTED',
              'attendance': {
                'id': 'a1',
                'eventTitle': 'Seminar',
                'venueName': 'Hall',
                'attendeeName': 'Ana Reyes',
                'checkInTime': '2026-12-10T01:00:05.000Z',
                'verificationMethod': 'GPS_VERIFIED',
                'status': 'PRESENT',
                'gpsAccuracy': 8,
              },
            },
          },
        ),
      ],
    );
    final api = client(adapter);
    await api.setSession('access-1', 'refresh-1');
    final result = await ApiAttendanceRepository(api).checkIn(request);
    expect(result.attendeeName, 'Ana Reyes');
    final sent = adapter.requests.single;
    expect(sent.path, '/attendance/check-in');
    expect(sent.headers['Authorization'], 'Bearer access-1');
    expect(sent.data, request.toJson());
    expect((sent.data as Map).containsKey('result'), isFalse);
  });

  test(
    'a rejection becomes an ApiException with the server code and message',
    () async {
      final adapter = ScriptedAdapter(
        (o) => [
          (
            422,
            {
              'error': {
                'code': 'OUTSIDE_GEOFENCE',
                'message': 'Your current location is outside the event venue.',
              },
            },
          ),
        ],
      );
      expect(
        () => ApiAttendanceRepository(client(adapter)).checkIn(request),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'OUTSIDE_GEOFENCE')
              .having((e) => e.status, 'status', 422),
        ),
      );
    },
  );

  test('connection failures become NETWORK_ERROR', () async {
    final adapter = ScriptedAdapter((o) => [(0, null)]);
    expect(
      () => ApiAttendanceRepository(client(adapter)).checkIn(request),
      throwsA(
        isA<ApiException>()
            .having((e) => e.isNetwork, 'isNetwork', isTrue)
            .having((e) => e.message, 'message', networkErrorMessage),
      ),
    );
  });

  test(
    'an expired access token is refreshed once and the request retried',
    () async {
      final storage = InMemoryTokenStorage()..token = 'refresh-old';
      final adapter = ScriptedAdapter((o) {
        if (o.path == '/auth/refresh') {
          return [
            (
              200,
              {
                'data': {
                  'accessToken': 'access-new',
                  'refreshToken': 'refresh-new',
                  'user': {
                    'id': 'u1',
                    'fullName': 'Ana',
                    'email': 'a@b.c',
                    'role': 'ATTENDEE',
                  },
                },
              },
            ),
          ];
        }
        return [
          (
            401,
            {
              'error': {
                'code': 'TOKEN_EXPIRED',
                'message': 'Your session has expired.',
              },
            },
          ),
          (200, {'data': []}),
        ];
      });
      final api = client(adapter, storage: storage);
      await api.setSession('access-old', null);
      final history = await ApiAttendanceRepository(api).history();
      expect(history, isEmpty);
      expect(storage.token, 'refresh-new');
      expect(adapter.requests.map((r) => r.path), [
        '/attendance/me',
        '/auth/refresh',
        '/attendance/me',
      ]);
      expect(
        adapter.requests.last.headers['Authorization'],
        'Bearer access-new',
      );
    },
  );

  test('organizer accounts are refused by the mobile app', () async {
    final adapter = ScriptedAdapter(
      (o) => o.path == '/auth/logout'
          ? [(204, null)]
          : [
              (
                200,
                {
                  'data': {
                    'accessToken': 'x',
                    'refreshToken': 'y',
                    'user': {
                      'id': 'o1',
                      'fullName': 'Org',
                      'email': 'o@b.c',
                      'role': 'ORGANIZER',
                    },
                  },
                },
              ),
            ],
    );
    expect(
      () => ApiAuthRepository(client(adapter)).login('o@b.c', 'pw'),
      throwsA(
        isA<ApiException>().having(
          (e) => e.code,
          'code',
          'MOBILE_ROLE_NOT_ALLOWED',
        ),
      ),
    );
  });
}
