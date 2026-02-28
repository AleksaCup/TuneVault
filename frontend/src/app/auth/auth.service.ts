import { Injectable } from '@angular/core';
import { authConfig } from './auth.config';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { firstValueFrom, timeout } from 'rxjs';

type SignUpPayload = {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  birthdate: string; // YYYY-MM-DD
  password: string;
};

type AvailabilityResponse = {
  emailAvailable: boolean;
  usernameAvailable: boolean;
};

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly hostedUiDomain = 'https://eu-central-1qxttlku3n.auth.eu-central-1.amazoncognito.com';
  private readonly baseUrl = environment.apiUrl;
  private readonly requestTimeoutMs = 15000;

  constructor(
    private oidc: OidcSecurityService,
    private http: HttpClient
  ) {}

  async checkSignUpAvailability(
    email: string,
    username: string
  ): Promise<AvailabilityResponse> {
    return firstValueFrom(
      this.http
        .post<AvailabilityResponse>(`${this.baseUrl}/auth/availability`, {
          email: email.trim(),
          username: username.trim(),
        })
        .pipe(timeout(this.requestTimeoutMs))
    );
  }

  async signUp(payload: SignUpPayload): Promise<void> {
    await firstValueFrom(
      this.http
        .post<{ success: boolean }>(`${this.baseUrl}/auth/signup`, {
          username: payload.username.trim(),
          email: payload.email.trim(),
          firstName: payload.firstName.trim(),
          lastName: payload.lastName.trim(),
          birthdate: payload.birthdate.trim(),
          password: payload.password,
        })
        .pipe(timeout(this.requestTimeoutMs))
    );
  }

  async confirmSignUp(username: string, code: string): Promise<void> {
    await firstValueFrom(
      this.http
        .post<{ success: boolean }>(`${this.baseUrl}/auth/confirm`, {
          username: username.trim(),
          code: code.trim(),
        })
        .pipe(timeout(this.requestTimeoutMs))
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
