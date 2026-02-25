import { Injectable } from '@angular/core';
import { jwtDecode } from "jwt-decode";
import { authConfig } from './auth.config';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly hostedUiDomain = 'https://eu-central-1qxttlku3n.auth.eu-central-1.amazoncognito.com';

  constructor(private oidc: OidcSecurityService) {}

  logoutToHomepage() {
    this.oidc.logoffLocal();

    const clientId = authConfig.clientId;
    const logoutUri = encodeURIComponent(window.location.origin);
    const logoutUrl = `${this.hostedUiDomain}/logout?client_id=${clientId}&logout_uri=${logoutUri}`;

    window.location.assign(logoutUrl);
  }
}
