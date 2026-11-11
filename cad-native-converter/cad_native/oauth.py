"""Sign-in with Google, GitHub and Facebook (OAuth 2.0 authorization code flow, stdlib only).

Each provider is enabled by CAD_OAUTH_<PROVIDER>_CLIENT_ID and CAD_OAUTH_<PROVIDER>_CLIENT_SECRET.
The redirect URI registered with the provider is <CAD_OAUTH_REDIRECT_BASE>/auth/oauth/<provider>/callback
(default base: CAD_PUBLIC_ORIGIN + '/cad-api', the web app's API proxy). Endpoint URLs can be
overridden (CAD_OAUTH_<PROVIDER>_AUTHORIZE_URL / _TOKEN_URL / _USERINFO_URL / _EMAILS_URL) for
self-hosted gateways and tests. Only the profile fields needed to sign in are read: a stable
subject id, the email, whether the provider verified it, and a display name.
"""
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

PROVIDERS = {
    'google': {
        'label': 'Google',
        'authorize': 'https://accounts.google.com/o/oauth2/v2/auth',
        'token': 'https://oauth2.googleapis.com/token',
        'userinfo': 'https://openidconnect.googleapis.com/v1/userinfo',
        'scope': 'openid email profile',
    },
    'github': {
        'label': 'GitHub',
        'authorize': 'https://github.com/login/oauth/authorize',
        'token': 'https://github.com/login/oauth/access_token',
        'userinfo': 'https://api.github.com/user',
        'emails': 'https://api.github.com/user/emails',
        'scope': 'read:user user:email',
    },
    'facebook': {
        'label': 'Facebook',
        'authorize': 'https://www.facebook.com/v19.0/dialog/oauth',
        'token': 'https://graph.facebook.com/v19.0/oauth/access_token',
        'userinfo': 'https://graph.facebook.com/v19.0/me?fields=id,name,email',
        'scope': 'email,public_profile',
    },
}


class OAuthError(Exception):
    """A sign-in that cannot complete; code is shown to the user as a localized message."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


def config(provider):
    """Endpoints and credentials of an enabled provider, else None."""
    base = PROVIDERS.get(provider)
    if base is None:
        return None
    prefix = f'CAD_OAUTH_{provider.upper()}_'
    client_id, secret = os.environ.get(prefix + 'CLIENT_ID', '').strip(), os.environ.get(prefix + 'CLIENT_SECRET', '').strip()
    if not client_id or not secret:
        return None
    result = {**base, 'clientId': client_id, 'clientSecret': secret}
    for key, name in (('authorize', 'AUTHORIZE_URL'), ('token', 'TOKEN_URL'), ('userinfo', 'USERINFO_URL'), ('emails', 'EMAILS_URL')):
        if os.environ.get(prefix + name):
            result[key] = os.environ[prefix + name]
    return result


def listing():
    """Every supported provider; the sign-in page greys out those without credentials."""
    return [{'id': name, 'label': spec['label'], 'enabled': config(name) is not None} for name, spec in PROVIDERS.items()]


def authorize_url(provider, state, redirect_uri):
    spec = config(provider)
    params = {'client_id': spec['clientId'], 'redirect_uri': redirect_uri, 'response_type': 'code',
              'scope': spec['scope'], 'state': state}
    if provider == 'google':
        params['prompt'] = 'select_account'
    return spec['authorize'] + ('&' if '?' in spec['authorize'] else '?') + urlencode(params)


def _json(request):
    try:
        with urlopen(request, timeout=10) as response:
            if response.status != 200:
                raise OAuthError('OAUTH_PROVIDER_ERROR')
            return json.loads(response.read(1024 * 1024).decode('utf-8'))
    except (HTTPError, URLError, TimeoutError, ValueError, UnicodeError):
        raise OAuthError('OAUTH_PROVIDER_ERROR')


def _get(url, token):
    return _json(Request(url, headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json',
                                      'User-Agent': 'cad-native-sign-in'}))


def profile(provider, code, redirect_uri):
    """Exchange the authorization code and read {subject, email, emailVerified, name}."""
    spec = config(provider)
    if spec is None:
        raise OAuthError('OAUTH_DISABLED')
    form = urlencode({'client_id': spec['clientId'], 'client_secret': spec['clientSecret'], 'code': code,
                      'redirect_uri': redirect_uri, 'grant_type': 'authorization_code'}).encode()
    tokens = _json(Request(spec['token'], data=form, method='POST', headers={
        'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'cad-native-sign-in'}))
    token = tokens.get('access_token') if isinstance(tokens, dict) else None
    if not isinstance(token, str) or not token:
        raise OAuthError('OAUTH_PROVIDER_ERROR')
    info = _get(spec['userinfo'], token)
    if not isinstance(info, dict):
        raise OAuthError('OAUTH_PROVIDER_ERROR')
    if provider == 'google':
        subject, email, verified, name = info.get('sub'), info.get('email'), info.get('email_verified') is True, info.get('name')
    elif provider == 'github':
        subject, name = info.get('id'), info.get('name') or info.get('login')
        email, verified = None, False
        emails = _get(spec['emails'], token)
        if isinstance(emails, list):
            primary = next((e for e in emails if isinstance(e, dict) and e.get('primary') and e.get('verified')), None)
            chosen = primary or next((e for e in emails if isinstance(e, dict) and e.get('verified')), None)
            if chosen:
                email, verified = chosen.get('email'), True
    else:
        # Facebook returns only a confirmed address, but states no verification flag: it never
        # attaches itself to an existing password account by email alone.
        subject, email, verified, name = info.get('id'), info.get('email'), False, info.get('name')
    if subject in (None, ''):
        raise OAuthError('OAUTH_PROVIDER_ERROR')
    email = email.strip().lower() if isinstance(email, str) and '@' in email else None
    name = (name.strip() if isinstance(name, str) else '')[:100] or (email.split('@')[0] if email else provider.title())
    return {'subject': str(subject), 'email': email, 'emailVerified': bool(verified and email), 'name': name}
