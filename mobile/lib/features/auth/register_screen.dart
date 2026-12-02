import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/privacy.dart';
import '../../core/theme.dart';
import '../../providers/providers.dart';
import '../../routes/app_routes.dart';
import '../../services/api_client.dart';
import '../common/widgets.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});
  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _studentNumber = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _consent = false;
  bool _busy = false;
  String? _error;
  Map<String, String> _fieldErrors = {};

  @override
  void dispose() {
    for (final c in [_name, _email, _studentNumber, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _fieldErrors = {});
    if (_busy || !_form.currentState!.validate()) return;
    if (!_consent) {
      setState(
        () => _error = 'Please read and accept the privacy notice to continue.',
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(authControllerProvider.notifier)
          .register(
            fullName: _name.text,
            email: _email.text,
            password: _password.text,
            studentNumber: _studentNumber.text,
          );
      if (mounted) {
        Navigator.of(context)
            .pushNamedAndRemoveUntil(AppRoutes.home, (_) => false);
      }
    } catch (e) {
      setState(() {
        _error = errorText(e);
        if (e is ApiException) {
          _fieldErrors = {
            for (final f in ['fullName', 'email', 'password', 'studentNumber'])
              if (e.fieldError(f) != null) f: e.fieldError(f)!,
          };
        }
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _showNotice() => showDialog<void>(
    context: context,
    builder: (_) => AlertDialog(
      title: const Text('Privacy notice'),
      content: const SingleChildScrollView(child: Text(privacyNotice)),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close'),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Create account')),
    body: SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_error != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 16),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.badTint,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    _error!,
                    style: const TextStyle(color: AppColors.bad),
                  ),
                ),
              TextFormField(
                controller: _name,
                textCapitalization: TextCapitalization.words,
                decoration: InputDecoration(
                  labelText: 'Full name',
                  errorText: _fieldErrors['fullName'],
                ),
                validator: (v) => (v == null || v.trim().length < 2)
                    ? 'Enter your full name.'
                    : null,
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(
                  labelText: 'Email address',
                  errorText: _fieldErrors['email'],
                ),
                validator: (v) =>
                    (v == null ||
                        !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
                            .hasMatch(v.trim()))
                    ? 'Enter a valid email address.'
                    : null,
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _studentNumber,
                decoration: InputDecoration(
                  labelText: 'Student number (optional)',
                  errorText: _fieldErrors['studentNumber'],
                ),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _password,
                obscureText: true,
                decoration: InputDecoration(
                  labelText: 'Password',
                  helperText:
                      'At least 8 characters with a letter and a number.',
                  errorText: _fieldErrors['password'],
                ),
                validator: (v) {
                  if (v == null || v.length < 8) {
                    return 'Use at least 8 characters.';
                  }
                  if (!RegExp(r'[A-Za-z]').hasMatch(v) ||
                      !RegExp(r'[0-9]').hasMatch(v)) {
                    return 'Include a letter and a number.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _confirm,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Confirm password',
                ),
                validator: (v) =>
                    v != _password.text ? 'Passwords do not match.' : null,
              ),
              const SizedBox(height: 18),
              CheckboxListTile(
                value: _consent,
                onChanged: (v) => setState(() => _consent = v ?? false),
                controlAffinity: ListTileControlAffinity.leading,
                contentPadding: EdgeInsets.zero,
                title: const Text(
                  'I have read the privacy notice and agree that my location is checked when I check in to an event.',
                ),
              ),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  onPressed: _showNotice,
                  child: const Text('Read the privacy notice'),
                ),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.4,
                          color: Colors.white,
                        ),
                      )
                    : const Text('Create account'),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
