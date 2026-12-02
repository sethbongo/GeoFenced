import 'package:dio/dio.dart';

import 'token_storage.dart';

class ApiException implements Exception {
  final int? status;
  final String code;
  final String message;
  final List<Map<String, dynamic>> details;
  const ApiException({
    this.status,
    required this.code,
    required this.message,
    this.details = const [],
  });

  bool get isNetwork => code == 'NETWORK_ERROR';

  String? fieldError(String field) {
    for (final d in details) {
      if (d['field'] == field) return d['message'] as String?;
    }
    return null;
  }

  @override
  String toString() => 'ApiException($status, $code, $message)';
}

const networkErrorMessage =
    'Network connection failed. Check your internet connection and try again.';

/// Dio wrapper: adds the bearer token, identifies the app as a mobile client (refresh token in the body),
/// refreshes an expired access token once, and converts every failure into [ApiException].
class ApiClient {
  final Dio dio;
  final TokenStorage storage;
  String? _accessToken;
  Future<bool>? _refreshing;
  void Function()? onSessionExpired;

  ApiClient({required String baseUrl, required this.storage, Dio? dio})
    : dio =
          dio ??
          Dio(
            BaseOptions(
              baseUrl: baseUrl,
              connectTimeout: const Duration(seconds: 10),
              receiveTimeout: const Duration(seconds: 20),
              sendTimeout: const Duration(seconds: 20),
              headers: {
                'X-Client-Type': 'mobile',
                'Accept': 'application/json',
              },
            ),
          ) {
    this.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (_accessToken != null) {
            options.headers['Authorization'] = 'Bearer $_accessToken';
          }
          handler.next(options);
        },
      ),
    );
  }

  String get baseUrl => dio.options.baseUrl;
  bool get hasAccessToken => _accessToken != null;

  Future<void> setSession(String accessToken, String? refreshToken) async {
    _accessToken = accessToken;
    if (refreshToken != null) await storage.writeRefreshToken(refreshToken);
  }

  Future<void> clearSession() async {
    _accessToken = null;
    await storage.clear();
  }

  /// Exchanges the stored refresh token for new tokens. Returns the session payload or null.
  Future<Map<String, dynamic>?> refreshSession() async {
    final token = await storage.readRefreshToken();
    if (token == null) return null;
    try {
      final res = await dio.post<Map<String, dynamic>>(
        '/auth/refresh',
        data: {'refreshToken': token},
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      await setSession(
        data['accessToken'] as String,
        data['refreshToken'] as String?,
      );
      return data;
    } on DioException catch (e) {
      final status = e.response?.statusCode;
      if (status == 401 || status == 403) await clearSession();
      if (status == null) throw _convert(e);
      return null;
    }
  }

  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, dynamic>? query,
  }) => _send(
    () => dio.get<Map<String, dynamic>>(path, queryParameters: query),
    path,
  );

  Future<Map<String, dynamic>> post(String path, [Object? body]) => _send(
    () => dio.post<Map<String, dynamic>>(path, data: body ?? const {}),
    path,
  );

  Future<Map<String, dynamic>> patch(String path, Object body) =>
      _send(() => dio.patch<Map<String, dynamic>>(path, data: body), path);

  Future<Map<String, dynamic>> _send(
    Future<Response<Map<String, dynamic>>> Function() request,
    String path,
  ) async {
    try {
      final res = await request();
      return res.data ?? const {};
    } on DioException catch (e) {
      final expired =
          e.response?.statusCode == 401 && !path.startsWith('/auth/');
      if (expired) {
        _refreshing ??= refreshSession()
            .then((s) => s != null)
            .whenComplete(() => _refreshing = null);
        if (await _refreshing!) {
          try {
            final res = await request();
            return res.data ?? const {};
          } on DioException catch (e2) {
            throw _convert(e2);
          }
        }
        onSessionExpired?.call();
      }
      throw _convert(e);
    }
  }

  static ApiException _convert(DioException e) {
    final res = e.response;
    if (res == null) {
      return const ApiException(
        code: 'NETWORK_ERROR',
        message: networkErrorMessage,
      );
    }
    final body = res.data;
    if (body is Map && body['error'] is Map) {
      final err = body['error'] as Map;
      return ApiException(
        status: res.statusCode,
        code: (err['code'] as String?) ?? 'ERROR',
        message: (err['message'] as String?) ?? 'Request failed.',
        details: ((err['details'] as List?) ?? const [])
            .whereType<Map>()
            .map((m) => Map<String, dynamic>.from(m))
            .toList(),
      );
    }
    return ApiException(
      status: res.statusCode,
      code: 'HTTP_${res.statusCode}',
      message:
          'The server returned an unexpected response (${res.statusCode}).',
    );
  }
}
