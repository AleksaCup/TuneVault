import { Injectable } from '@angular/core';
import { authConfig } from './auth.config';
import { OidcSecurityService } from 'angular-auth-oidc-client';

type SignUpPayload = {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  birthdate: string; // YYYY-MM-DD
  password: string;
};

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly hostedUiDomain = 'https://eu-central-1qxttlku3n.auth.eu-central-1.amazoncognito.com';
  private readonly cognitoRegion = this.extractRegion(authConfig.authority ?? '');
  private readonly cognitoApiUrl = `https://cognito-idp.${this.cognitoRegion}.amazonaws.com/`;

  constructor(private oidc: OidcSecurityService) {}

  private extractRegion(authority: string): string {
    const marker = 'cognito-idp.';
    const idx = authority.indexOf(marker);
    if (idx === -1) return 'eu-central-1';
    const rest = authority.slice(idx + marker.length);
    const end = rest.indexOf('.');
    return end === -1 ? rest : rest.slice(0, end);
  }

  private async callCognito<T>(target: string, body: Record<string, unknown>): Promise<T> {
    const res = await fetch(this.cognitoApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': target,
      },
      body: JSON.stringify(body),
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const message =
        (typeof data['message'] === 'string' && data['message']) ||
        (typeof data['Message'] === 'string' && data['Message']) ||
        'Cognito request failed';
      throw new Error(message);
    }

    return data as T;
  }

  async signUp(payload: SignUpPayload): Promise<void> {
    await this.callCognito(
      'AWSCognitoIdentityProviderService.SignUp',
      {
        ClientId: authConfig.clientId,
        Username: payload.username.trim(),
        Password: payload.password,
        UserAttributes: [
          { Name: 'email', Value: payload.email.trim() },
          { Name: 'given_name', Value: payload.firstName.trim() },
          { Name: 'family_name', Value: payload.lastName.trim() },
          { Name: 'birthdate', Value: payload.birthdate.trim() },
        ],
      }
    );
  }

  async confirmSignUp(username: string, code: string): Promise<void> {
    await this.callCognito(
      'AWSCognitoIdentityProviderService.ConfirmSignUp',
      {
        ClientId: authConfig.clientId,
        Username: username.trim(),
        ConfirmationCode: code.trim(),
      }
    );
  }

  logoutToHomepage() {
    this.oidc.logoffLocal();

    const clientId = authConfig.clientId;
    const logoutUri = encodeURIComponent(window.location.origin);
    const logoutUrl = `${this.hostedUiDomain}/logout?client_id=${clientId}&logout_uri=${logoutUri}`;

    window.location.assign(logoutUrl);
  }
}
