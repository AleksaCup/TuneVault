import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [AsyncPipe, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  constructor(public oidc: OidcSecurityService, private authService: AuthService) {}

  login() {
    this.oidc.authorize();
  }

  logout() {
    this.authService.logoutToHomepage();
  }

  showToken() {
    console.log('ACCESS TOKEN:', this.oidc.getAccessToken());
    console.log('ID TOKEN:', this.oidc.getIdToken());
  }
}
