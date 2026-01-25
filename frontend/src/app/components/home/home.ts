import { AsyncPipe, JsonPipe } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AsyncPipe, JsonPipe],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  constructor(
    public oidc: OidcSecurityService,
    private router: Router
  ) {}

  logout() {
    this.oidc.logoffAndRevokeTokens();
  }

  goToLogin() {
    this.router.navigate(['/login']);
  }
}
