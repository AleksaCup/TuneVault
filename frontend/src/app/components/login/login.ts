import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [AsyncPipe, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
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
