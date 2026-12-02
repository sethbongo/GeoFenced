import 'package:material_ui/material_ui.dart';

import '../features/auth/login_screen.dart';
import '../features/auth/register_screen.dart';
import '../features/event/event_details_screen.dart';
import '../features/home/home_screen.dart';
import '../features/result/result_screen.dart';
import '../features/scanner/scanner_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/splash/splash_screen.dart';
import '../features/verification/verification_screen.dart';
import '../models/models.dart';

class AppRoutes {
  static const splash = '/';
  static const login = '/login';
  static const register = '/register';
  static const home = '/home';
  static const eventDetails = '/event';
  static const scanner = '/scan';
  static const verification = '/verify';
  static const result = '/result';
  static const settings = '/settings';

  static Route<dynamic> onGenerateRoute(RouteSettings s) {
    Widget page;
    switch (s.name) {
      case splash:
        page = const SplashScreen();
      case login:
        page = const LoginScreen();
      case register:
        page = const RegisterScreen();
      case home:
        page = const HomeScreen();
      case eventDetails:
        page = EventDetailsScreen(eventId: s.arguments as String);
      case scanner:
        page = ScannerScreen(event: s.arguments as EventItem);
      case verification:
        final args = s.arguments as VerificationArgs;
        page = VerificationScreen(event: args.event, qrData: args.qrData);
      case result:
        page = ResultScreen(args: s.arguments as ResultArgs);
      case settings:
        page = const SettingsScreen();
      default:
        page = const SplashScreen();
    }
    return MaterialPageRoute(builder: (_) => page, settings: s);
  }
}
