import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

export const adminGuard: CanActivateFn = () => {
  const oidc = inject(OidcSecurityService);
  const router = inject(Router);

  return oidc.isAuthenticated$.pipe(
    switchMap(({ isAuthenticated }) => {
      if (!isAuthenticated) {
        return of(router.parseUrl('/login'));
      }

      return oidc.getPayloadFromIdToken().pipe(
        map((claims: any) => {
          const raw = claims?.['cognito:groups'];
          const groups = Array.isArray(raw)
            ? raw
            : typeof raw === 'string'
              ? raw.split(',').map((g: string) => g.trim()).filter(Boolean)
              : [];

          return groups.includes('Admin')
            ? true
            : router.parseUrl('/user-home-dashboard');
        })
      );
    })
  );
};
