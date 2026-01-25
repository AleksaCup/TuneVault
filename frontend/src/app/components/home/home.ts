import { Component } from '@angular/core';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-home',
  imports: [],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  constructor(public oidc: OidcSecurityService) {}

    login() {
      this.oidc.authorize();
    }

    logout() {
      this.oidc.logoff();
    }

    showToken() {
      console.log('ACCESS TOKEN:', this.oidc.getAccessToken());
    }
}
