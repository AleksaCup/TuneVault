import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { map } from 'rxjs/operators';
import { AuthService } from '../../../auth/auth.service';

type OidcClaims = {
  given_name?: string;
  family_name?: string;
  name?: string;
  preferred_username?: string;
  email?: string;
  sub?: string;
};

@Component({
  selector: 'app-nav-bar',
  imports: [AsyncPipe],
  templateUrl: './nav-bar.html',
  styleUrl: './nav-bar.css',
})
export class NavBar {
  private readonly oidc = inject(OidcSecurityService);
  private readonly authService = inject(AuthService);

  readonly displayName$ = this.oidc.userData$.pipe(
    map((result) => {
      const maybeWrapped = result as { userData?: OidcClaims } | OidcClaims;
      const claims =
        (maybeWrapped as { userData?: OidcClaims }).userData ??
        (maybeWrapped as OidcClaims);

      const firstLast = [claims.given_name, claims.family_name]
        .filter((part) => !!part)
        .join(' ')
        .trim();

      return (
        firstLast ||
        claims.name ||
        claims.preferred_username ||
        claims.email ||
        claims.sub ||
        'User'
      );
    })
  );

  logout() {
    this.authService.logoutToHomepage();
  }
}