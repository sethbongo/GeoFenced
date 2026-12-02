import 'package:material_ui/material_ui.dart';

/// GeoAttend palette: navy and campus blue on white/light-gray surfaces.
class AppColors {
  static const ink = Color(0xFF10233F);
  static const inkSoft = Color(0xFF2A4166);
  static const campus = Color(0xFF1F5FBF);
  static const campusTint = Color(0xFFE8F0FB);
  static const paper = Color(0xFFF5F7FA);
  static const rule = Color(0xFFD8DEE8);
  static const muted = Color(0xFF5A6779);
  static const ok = Color(0xFF1E7A4C);
  static const okTint = Color(0xFFE5F4EC);
  static const bad = Color(0xFFB42318);
  static const badTint = Color(0xFFFDECEA);
  static const warn = Color(0xFF9A5B00);
  static const warnTint = Color(0xFFFDF3E1);
}

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.campus,
    primary: AppColors.campus,
    surface: Colors.white,
    error: AppColors.bad,
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(10));
  return ThemeData(
    useMaterial3: true,
    fontFamily: 'Roboto',
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.paper,
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.ink,
      foregroundColor: Colors.white,
      centerTitle: false,
      elevation: 0,
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: AppColors.rule),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(52),
        shape: shape,
        textStyle: const TextStyle(fontFamily: 'Roboto', fontSize: 16, fontWeight: FontWeight.w600),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(48),
        shape: shape,
        side: const BorderSide(color: AppColors.rule),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(8),
        borderSide: const BorderSide(color: AppColors.rule),
      ),
    ),
  );
}
