import { Component, OnInit } from '@angular/core';
import { OidcSecurityService } from 'angular-auth-oidc-client';

@Component({
  selector: 'app-home',
  standalone: true,
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {
  constructor(public oidc: OidcSecurityService) {}

  ngOnInit(): void {
    this.oidc.checkAuth().subscribe({
      next: (result) => {
        console.log('Auth result:', result);
      },
      error: (err) => {
        console.error('Auth error:', err);
      },
    });
  }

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
