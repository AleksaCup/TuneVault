import { Component, OnInit } from '@angular/core';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-login',
  imports: [],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  isAuthenticated = false;

  constructor(public oidc: OidcSecurityService) {}

  login() {
    this.oidc.authorize();
  }

  logout() {
    this.oidc.logoffAndRevokeTokens();
  }

  showToken() {
    console.log('ACCESS TOKEN:', this.oidc.getAccessToken());
    console.log('ID TOKEN:', this.oidc.getIdToken());
  }
}
