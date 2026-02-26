import { AsyncPipe, JsonPipe } from '@angular/common';
import {Component, OnInit} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { AuthService } from '../../auth/auth.service';
import { jwtDecode } from 'jwt-decode';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AsyncPipe, JsonPipe, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {

    constructor(public oidc: OidcSecurityService, private router: Router, private authService: AuthService) { }

ngOnInit(): void {
  this.oidc.checkAuth().subscribe((auth: any) => {
    if (!auth?.isAuthenticated) {
      this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }

    const groups = this.extractGroups(auth?.idToken, auth?.accessToken);
    const isAdmin = groups.includes('Admin');

    this.router.navigate(
      [isAdmin ? '/admin-home-dashboard' : '/user-home-dashboard'],
      { replaceUrl: true }
    );
  });
}


private extractGroups(idToken?: string, accessToken?: string): string[] {
  const read = (token?: string): string[] => {
    if (!token || typeof token !== 'string') return [];
    try {
      const claims = jwtDecode<Record<string, unknown>>(token);
      const raw = claims['cognito:groups'];
      if (Array.isArray(raw)) return raw.map(String);
      if (typeof raw === 'string') return raw.split(',').map((g) => g.trim());
      return [];
    } catch {
      return [];
    }
  };

  const fromId = read(idToken);
  if (fromId.length) return fromId;
  return read(accessToken);
}


  login() {
    this.oidc.authorize();
  }

  logout() {
    this.authService.logoutToHomepage();
  }
}
