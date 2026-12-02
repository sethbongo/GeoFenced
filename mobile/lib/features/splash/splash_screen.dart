import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme.dart';
import '../../providers/providers.dart';
import '../../routes/app_routes.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});
  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _init());
  }

  Future<void> _init() async {
    final auth = ref.read(authControllerProvider.notifier);
    await Future.wait([
      auth.restore(),
      Future<void>.delayed(const Duration(milliseconds: 600)),
    ]);
    if (!mounted) return;
    final state = ref.read(authControllerProvider);
    Navigator.of(context).pushReplacementNamed(
      state.status == AuthStatus.authenticated
          ? AppRoutes.home
          : AppRoutes.login,
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppColors.ink,
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const GeoAttendMark(size: 88),
          const SizedBox(height: 18),
          const Text(
            'GeoAttend',
            style: TextStyle(
              color: Colors.white,
              fontSize: 28,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            'Check in where it counts',
            style: TextStyle(color: Colors.white.withValues(alpha: 0.7)),
          ),
          const SizedBox(height: 36),
          const SizedBox(
            width: 22,
            height: 22,
            child: CircularProgressIndicator(
              strokeWidth: 2.4,
              color: Colors.white,
            ),
          ),
        ],
      ),
    ),
  );
}

/// Brand mark: a dashed venue perimeter around a location dot.
class GeoAttendMark extends StatelessWidget {
  final double size;
  const GeoAttendMark({super.key, this.size = 56});
  @override
  Widget build(BuildContext context) => SizedBox(
    width: size,
    height: size,
    child: CustomPaint(painter: _MarkPainter()),
  );
}

class _MarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 32;
    final pts = [
      const Offset(8, 11),
      const Offset(16, 6),
      const Offset(25, 10),
      const Offset(24, 22),
      const Offset(13, 26),
      const Offset(7, 20),
    ].map((o) => o * s).toList();
    final paint = Paint()
      ..color = const Color(0xFF8DB4F0)
      ..strokeWidth = 2 * s
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    for (var i = 0; i < pts.length; i++) {
      final a = pts[i];
      final b = pts[(i + 1) % pts.length];
      final len = (b - a).distance;
      final dir = (b - a) / len;
      for (double d = 0; d < len; d += 5.2 * s) {
        canvas.drawLine(
          a + dir * d,
          a + dir * (d + 3 * s).clamp(0, len),
          paint,
        );
      }
    }
    canvas.drawCircle(
      Offset(16, 16) * s,
      3.2 * s,
      Paint()..color = Colors.white,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
